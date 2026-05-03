/**
 * AgenticDistiller: LLM-Optimized HTML→Markdown Converter
 * 5-Stage Pipeline: Sanitize → Extract → Convert → Preserve Actions → Optimize Tokens
 *
 * Design Goals:
 * - Aggressive pruning of non-content elements
 * - Action preservation for interactive elements ([ACTION: Click text])
 * - Token efficiency: <2KB output per 200KB input
 * - Graceful fallback on extraction failure
 */

import * as cheerio from 'cheerio';
import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';
import TurndownService from 'turndown';
import { v4 as uuidv4 } from 'uuid';

const log = (level: string, msg: string, data?: any) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] [${level}] ${msg}`, data || '');
};

interface DistillerOutput {
  success: boolean;
  markdown: string;
  url: string;
  title: string;
  actions: Array<{ selector: string; text: string; type: string }>;
  metadata: {
    inputBytes: number;
    outputBytes: number;
    reductionPercent: number;
    extractionMethod: 'readability' | 'fallback';
    stagesApplied: string[];
  };
}

export class AgenticDistiller {
  private turndownService: TurndownService;
  private actionMap: Map<string, { selector: string; text: string; type: string }> = new Map();

  constructor() {
    this.turndownService = new TurndownService({
      headingStyle: 'atx',
      hr: '---',
      bulletListMarker: '-',
      codeBlockStyle: 'fenced',
      emDelimiter: '*',
      strongDelimiter: '**',
    });

    // Custom rule: preserve interactive actions
    this.turndownService.addRule('action-button', {
      filter: ['button', 'a'],
      replacement: (content, node) => {
        const text = content.trim();
        const selector = this.generateSelector(node as any);
        const href = (node as any).getAttribute?.('href');
        const type = (node as any).nodeName?.toLowerCase?.() || 'unknown';

        if (text) {
          const actionId = uuidv4().slice(0, 8);
          this.actionMap.set(actionId, { selector, text, type });
          return `[ACTION_${type.toUpperCase()}:${text}|${selector}]`;
        }
        return '';
      },
    });

    // Custom rule: simplify tables
    this.turndownService.addRule('simple-table', {
      filter: 'table',
      replacement: (content) => {
        return `\n[TABLE]\n${content}\n[/TABLE]\n`;
      },
    });
  }

  /**
   * Stage 1: Aggressive HTML Sanitization
   * Remove script, style, nav, footer, iframe, svg, and meta bloat
   */
  private sanitizeHTML(html: string): string {
    const $ = cheerio.load(html);

    // Remove dangerous/bloated tags
    const blocklist = 'script, style, nav, footer, iframe, svg, noscript, .ad, [data-ad-slot]';
    $(blocklist).remove();

    // Remove empty elements
    $('*').each((_, elem) => {
      const $elem = $(elem);
      if ($elem.contents().length === 0 && !['br', 'hr', 'img'].includes((elem as any).name)) {
        $elem.remove();
      }
    });

    return $.html() || '';
  }

  /**
   * Stage 2: Content Extraction via @mozilla/readability
   * Fallback: Use basic text extraction if readability fails
   */
  private extractContent(html: string, url: string): { content: string; method: 'readability' | 'fallback' } {
    try {
      const dom = new JSDOM(html, { url });
      const reader = new Readability(dom.window.document);
      const article = reader.parse();

      if (article?.content) {
        return { content: article.content, method: 'readability' };
      }
    } catch (e) {
      log('info', '[Distiller] Readability extraction failed, using fallback');
    }

    // Fallback: Extract body text with basic structure preservation
    const $ = cheerio.load(html);
    const content = $('body').html() || $('*').text();
    return { content: content || '', method: 'fallback' };
  }

  /**
   * Stage 3: HTML → Markdown Conversion
   * TurndownService with custom rules
   */
  private convertToMarkdown(html: string): string {
    let markdown = this.turndownService.turndown(html);

    // Clean up excessive whitespace
    markdown = markdown.replace(/\n\n\n+/g, '\n\n').trim();

    // Remove image references (token inefficient)
    markdown = markdown.replace(/!\[.*?\]\(.*?\)/g, '[image]');

    // Simplify redundant formatting
    markdown = markdown.replace(/\*\*([*]*)\*\*/g, '**$1**');

    return markdown;
  }

  /**
   * Stage 4: Action Preservation
   * Extract interactive elements and mark them with special syntax
   */
  private preserveActions(html: string): string {
    const $ = cheerio.load(html);
    const actions: Array<{ selector: string; text: string; type: string }> = [];

    // Scan for buttons, links, and form fields
    $('button, a[href], input[type="submit"], select, textarea').each((_, elem) => {
      const $elem = $(elem);
      const text = $elem.text().trim() || $elem.attr('placeholder') || '';
      const selector = this.generateSelector(elem as any);
      const type = (elem as any).name?.toLowerCase?.() || 'unknown';

      if (text && text.length > 0) {
        actions.push({ selector, text, type });
      }
    });

    this.actionMap = new Map(actions.map((a) => [uuidv4().slice(0, 8), a]));
    return html;
  }

  /**
   * Stage 5: Token Optimization
   * Strip metadata, normalize whitespace, apply length limits
   */
  private optimizeTokens(markdown: string, maxTokens: number = 4000): string {
    // Remove HTML comments
    markdown = markdown.replace(/<!--.*?-->/g, '');

    // Remove excessive metadata tags
    markdown = markdown.replace(/\[METADATA:.*?\]/g, '');

    // Normalize whitespace and indentation
    markdown = markdown
      .split('\n')
      .map((line) => line.replace(/^\s+/, '').trim())
      .filter((line) => line.length > 0)
      .join('\n');

    // Estimate tokens (rough: 1 token ≈ 4 chars)
    const estimatedTokens = Math.ceil(markdown.length / 4);

    if (estimatedTokens > maxTokens) {
      // Truncate and add ellipsis
      const targetChars = maxTokens * 4;
      markdown = markdown.substring(0, targetChars) + '\n\n[...truncated]';
    }

    return markdown;
  }

  /**
   * Generate a minimal CSS selector for an element
   * Supports fuzzy matching for agent interaction
   */
  private generateSelector(elem: any): string {
    const getSelector = (el: any): string => {
      if (!el) return '';

      let selector = el.name || (el as HTMLElement).nodeName?.toLowerCase?.() || '';

      // Add ID if available
      const id = el.attribs?.id;
      if (id) return `#${id}`;

      // Add class if available
      const className = el.attribs?.class;
      if (className) {
        const classes = className.split(/\s+/).slice(0, 2).join('.');
        selector += `.${classes}`;
      }

      // Add data-testid or aria-label
      const testId = el.attribs?.['data-testid'];
      if (testId) selector += `[data-testid="${testId}"]`;

      const ariaLabel = el.attribs?.['aria-label'];
      if (ariaLabel) selector += `[aria-label="${ariaLabel}"]`;

      return selector;
    };

    return getSelector(elem);
  }

  /**
   * Main distillation pipeline
   * Orchestrates all 5 stages with error handling
   */
  async distill(html: string, url: string = 'unknown'): Promise<DistillerOutput> {
    const startTime = Date.now();
    const inputBytes = Buffer.byteLength(html, 'utf8');
    const stages: string[] = [];

    try {
      // Stage 1: Sanitize
      let processed = this.sanitizeHTML(html);
      stages.push('sanitize');

      // Stage 2: Extract
      const { content, method } = this.extractContent(processed, url);
      processed = content;
      stages.push(`extract_${method}`);

      // Stage 3: Convert to Markdown
      processed = this.convertToMarkdown(processed);
      stages.push('markdown_convert');

      // Stage 4: Preserve Actions
      this.preserveActions(html); // Run on original to capture all actions
      stages.push('action_preserve');

      // Stage 5: Optimize Tokens
      processed = this.optimizeTokens(processed);
      stages.push('token_optimize');

      const outputBytes = Buffer.byteLength(processed, 'utf8');

      return {
        success: true,
        markdown: processed,
        url,
        title: new JSDOM(html).window.document.title || 'Untitled',
        actions: Array.from(this.actionMap.values()),
        metadata: {
          inputBytes,
          outputBytes,
          reductionPercent: Math.round(((inputBytes - outputBytes) / inputBytes) * 100),
          extractionMethod: method,
          stagesApplied: stages,
        },
      };
    } catch (error) {
      log('error', '[Distiller] Fatal error:', error);
      // Final fallback: return raw text
      const text = new JSDOM(html).window.document.body?.textContent || '';
      return {
        success: false,
        markdown: text.substring(0, 2000),
        url,
        title: 'Error Processing',
        actions: [],
        metadata: {
          inputBytes,
          outputBytes: Buffer.byteLength(text, 'utf8'),
          reductionPercent: 0,
          extractionMethod: 'fallback',
          stagesApplied: stages,
        },
      };
    }
  }
}

export default AgenticDistiller;
