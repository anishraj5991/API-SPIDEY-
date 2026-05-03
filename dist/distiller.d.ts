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
interface DistillerOutput {
    success: boolean;
    markdown: string;
    url: string;
    title: string;
    actions: Array<{
        selector: string;
        text: string;
        type: string;
    }>;
    metadata: {
        inputBytes: number;
        outputBytes: number;
        reductionPercent: number;
        extractionMethod: 'readability' | 'fallback';
        stagesApplied: string[];
    };
}
export declare class AgenticDistiller {
    private turndownService;
    private actionMap;
    constructor();
    /**
     * Stage 1: Aggressive HTML Sanitization
     * Remove script, style, nav, footer, iframe, svg, and meta bloat
     */
    private sanitizeHTML;
    /**
     * Stage 2: Content Extraction via @mozilla/readability
     * Fallback: Use basic text extraction if readability fails
     */
    private extractContent;
    /**
     * Stage 3: HTML → Markdown Conversion
     * TurndownService with custom rules
     */
    private convertToMarkdown;
    /**
     * Stage 4: Action Preservation
     * Extract interactive elements and mark them with special syntax
     */
    private preserveActions;
    /**
     * Stage 5: Token Optimization
     * Strip metadata, normalize whitespace, apply length limits
     */
    private optimizeTokens;
    /**
     * Generate a minimal CSS selector for an element
     * Supports fuzzy matching for agent interaction
     */
    private generateSelector;
    /**
     * Main distillation pipeline
     * Orchestrates all 5 stages with error handling
     */
    distill(html: string, url?: string): Promise<DistillerOutput>;
}
export default AgenticDistiller;
