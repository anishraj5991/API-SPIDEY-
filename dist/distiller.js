"use strict";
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
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgenticDistiller = void 0;
const cheerio = __importStar(require("cheerio"));
const jsdom_1 = require("jsdom");
const readability_1 = require("@mozilla/readability");
const turndown_1 = __importDefault(require("turndown"));
const uuid_1 = require("uuid");
const log = (level, msg, data) => {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] [${level}] ${msg}`, data || '');
};
class AgenticDistiller {
    constructor() {
        this.actionMap = new Map();
        this.turndownService = new turndown_1.default({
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
                const selector = this.generateSelector(node);
                const href = node.getAttribute?.('href');
                const type = node.nodeName?.toLowerCase?.() || 'unknown';
                if (text) {
                    const actionId = (0, uuid_1.v4)().slice(0, 8);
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
    sanitizeHTML(html) {
        const $ = cheerio.load(html);
        // Remove dangerous/bloated tags
        const blocklist = 'script, style, nav, footer, iframe, svg, noscript, .ad, [data-ad-slot]';
        $(blocklist).remove();
        // Remove empty elements
        $('*').each((_, elem) => {
            const $elem = $(elem);
            if ($elem.contents().length === 0 && !['br', 'hr', 'img'].includes(elem.name)) {
                $elem.remove();
            }
        });
        return $.html() || '';
    }
    /**
     * Stage 2: Content Extraction via @mozilla/readability
     * Fallback: Use basic text extraction if readability fails
     */
    extractContent(html, url) {
        try {
            const dom = new jsdom_1.JSDOM(html, { url });
            const reader = new readability_1.Readability(dom.window.document);
            const article = reader.parse();
            if (article?.content) {
                return { content: article.content, method: 'readability' };
            }
        }
        catch (e) {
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
    convertToMarkdown(html) {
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
    preserveActions(html) {
        const $ = cheerio.load(html);
        const actions = [];
        // Scan for buttons, links, and form fields
        $('button, a[href], input[type="submit"], select, textarea').each((_, elem) => {
            const $elem = $(elem);
            const text = $elem.text().trim() || $elem.attr('placeholder') || '';
            const selector = this.generateSelector(elem);
            const type = elem.name?.toLowerCase?.() || 'unknown';
            if (text && text.length > 0) {
                actions.push({ selector, text, type });
            }
        });
        this.actionMap = new Map(actions.map((a) => [(0, uuid_1.v4)().slice(0, 8), a]));
        return html;
    }
    /**
     * Stage 5: Token Optimization
     * Strip metadata, normalize whitespace, apply length limits
     */
    optimizeTokens(markdown, maxTokens = 4000) {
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
    generateSelector(elem) {
        const getSelector = (el) => {
            if (!el)
                return '';
            let selector = el.name || el.nodeName?.toLowerCase?.() || '';
            // Add ID if available
            const id = el.attribs?.id;
            if (id)
                return `#${id}`;
            // Add class if available
            const className = el.attribs?.class;
            if (className) {
                const classes = className.split(/\s+/).slice(0, 2).join('.');
                selector += `.${classes}`;
            }
            // Add data-testid or aria-label
            const testId = el.attribs?.['data-testid'];
            if (testId)
                selector += `[data-testid="${testId}"]`;
            const ariaLabel = el.attribs?.['aria-label'];
            if (ariaLabel)
                selector += `[aria-label="${ariaLabel}"]`;
            return selector;
        };
        return getSelector(elem);
    }
    /**
     * Main distillation pipeline
     * Orchestrates all 5 stages with error handling
     */
    async distill(html, url = 'unknown') {
        const startTime = Date.now();
        const inputBytes = Buffer.byteLength(html, 'utf8');
        const stages = [];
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
                title: new jsdom_1.JSDOM(html).window.document.title || 'Untitled',
                actions: Array.from(this.actionMap.values()),
                metadata: {
                    inputBytes,
                    outputBytes,
                    reductionPercent: Math.round(((inputBytes - outputBytes) / inputBytes) * 100),
                    extractionMethod: method,
                    stagesApplied: stages,
                },
            };
        }
        catch (error) {
            log('error', '[Distiller] Fatal error:', error);
            // Final fallback: return raw text
            const text = new jsdom_1.JSDOM(html).window.document.body?.textContent || '';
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
exports.AgenticDistiller = AgenticDistiller;
exports.default = AgenticDistiller;
