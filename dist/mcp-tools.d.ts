/**
 * Atomic MCP Tools for Universal Browser Agent
 * Minimal schema for token efficiency
 */
import { Page } from 'playwright';
export interface MCPToolResponse<T = any> {
    ok: boolean;
    d?: T;
    e?: string;
}
interface ExtractedData {
    md: string;
    url: string;
    a: Array<{
        t: string;
        s: string;
    }>;
}
interface ScreenshotData {
    img: string;
    url: string;
}
export declare class MCPTools {
    private distiller;
    constructor();
    /**
     * TOOL 1: Navigate
     */
    navigate(page: Page, url: string): Promise<MCPToolResponse<ExtractedData>>;
    /**
     * TOOL 2: Click
     */
    click(page: Page, selector: string, waitNav?: boolean): Promise<MCPToolResponse>;
    /**
     * TOOL 3: Type
     */
    type(page: Page, selector: string, text: string, submit?: boolean): Promise<MCPToolResponse>;
    /**
     * TOOL 4: Extract
     */
    extract(page: Page): Promise<MCPToolResponse<ExtractedData>>;
    /**
     * TOOL 5: Screenshot
     */
    screenshot(page: Page, fullPage?: boolean): Promise<MCPToolResponse<ScreenshotData>>;
    /**
     * TOOL 6: Evaluate
     */
    evaluate(page: Page, script: string, timeout?: number): Promise<MCPToolResponse<any>>;
    /**
     * Dispatch tool call
     */
    dispatchTool(tool: string, page: Page, params: Record<string, any>): Promise<MCPToolResponse<any>>;
}
export default MCPTools;
