"use strict";
/**
 * Atomic MCP Tools for Universal Browser Agent
 * Minimal schema for token efficiency
 */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MCPTools = void 0;
const distiller_1 = __importDefault(require("./distiller"));
const log = (level, msg, data) => {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] [${level}] ${msg}`, data || '');
};
class MCPTools {
    constructor() {
        this.distiller = new distiller_1.default();
    }
    /**
     * TOOL 1: Navigate
     */
    async navigate(page, url) {
        try {
            if (!url.startsWith('http')) {
                url = 'https://' + url;
            }
            log('info', `[Tool] Navigating to ${url}`);
            await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
            try {
                await page.waitForLoadState('networkidle', { timeout: 5000 });
            }
            catch (e) {
                // Continue if network idle times out
            }
            const html = await page.content();
            const currentUrl = page.url();
            const distilled = await this.distiller.distill(html, currentUrl);
            return {
                ok: distilled.success,
                d: {
                    md: distilled.markdown,
                    url: currentUrl,
                    a: distilled.actions.map((action) => ({
                        t: action.text,
                        s: action.selector,
                    })),
                },
            };
        }
        catch (error) {
            return {
                ok: false,
                e: `Navigate failed: ${error instanceof Error ? error.message : String(error)}`,
            };
        }
    }
    /**
     * TOOL 2: Click
     */
    async click(page, selector, waitNav = true) {
        try {
            log('info', `[Tool] Clicking: ${selector}`);
            await page.click(selector, { timeout: 5000 });
            if (waitNav) {
                try {
                    await page.waitForNavigation({ timeout: 10000 });
                }
                catch (e) {
                    // Page didn't navigate, continue
                }
            }
            await page.waitForLoadState('domcontentloaded').catch(() => { });
            const currentUrl = page.url();
            const html = await page.content();
            const distilled = await this.distiller.distill(html, currentUrl);
            return {
                ok: true,
                d: {
                    md: distilled.markdown,
                    url: currentUrl,
                    a: distilled.actions.map((action) => ({
                        t: action.text,
                        s: action.selector,
                    })),
                },
            };
        }
        catch (error) {
            return {
                ok: false,
                e: `Click failed: ${error instanceof Error ? error.message : String(error)}`,
            };
        }
    }
    /**
     * TOOL 3: Type
     */
    async type(page, selector, text, submit = false) {
        try {
            log('info', `[Tool] Typing in ${selector}`);
            await page.fill(selector, text, { timeout: 5000 });
            if (submit) {
                await page.keyboard.press('Enter');
                try {
                    await page.waitForNavigation({ timeout: 10000 });
                }
                catch (e) {
                    // No navigation
                }
            }
            await page.waitForLoadState('domcontentloaded').catch(() => { });
            const currentUrl = page.url();
            const html = await page.content();
            const distilled = await this.distiller.distill(html, currentUrl);
            return {
                ok: true,
                d: {
                    md: distilled.markdown,
                    url: currentUrl,
                    a: distilled.actions.map((action) => ({
                        t: action.text,
                        s: action.selector,
                    })),
                },
            };
        }
        catch (error) {
            return {
                ok: false,
                e: `Type failed: ${error instanceof Error ? error.message : String(error)}`,
            };
        }
    }
    /**
     * TOOL 4: Extract
     */
    async extract(page) {
        try {
            log('info', '[Tool] Extracting page content');
            const currentUrl = page.url();
            const html = await page.content();
            const distilled = await this.distiller.distill(html, currentUrl);
            return {
                ok: distilled.success,
                d: {
                    md: distilled.markdown,
                    url: currentUrl,
                    a: distilled.actions.map((action) => ({
                        t: action.text,
                        s: action.selector,
                    })),
                },
            };
        }
        catch (error) {
            return {
                ok: false,
                e: `Extract failed: ${error instanceof Error ? error.message : String(error)}`,
            };
        }
    }
    /**
     * TOOL 5: Screenshot
     */
    async screenshot(page, fullPage = false) {
        try {
            log('info', `[Tool] Taking screenshot (fullPage=${fullPage})`);
            const buffer = await page.screenshot({ fullPage });
            const base64 = buffer.toString('base64');
            return {
                ok: true,
                d: {
                    img: base64,
                    url: page.url(),
                },
            };
        }
        catch (error) {
            return {
                ok: false,
                e: `Screenshot failed: ${error instanceof Error ? error.message : String(error)}`,
            };
        }
    }
    /**
     * TOOL 6: Evaluate
     */
    async evaluate(page, script, timeout = 5000) {
        try {
            log('info', '[Tool] Evaluating JavaScript');
            const dangerousPatterns = ['localStorage', 'sessionStorage', 'location.href =', 'window.open'];
            if (dangerousPatterns.some((p) => script.includes(p))) {
                return {
                    ok: false,
                    e: 'Dangerous operation not allowed',
                };
            }
            const result = await Promise.race([
                page.evaluate(script),
                new Promise((_, reject) => setTimeout(() => reject(new Error('Evaluation timeout')), timeout)),
            ]);
            return {
                ok: true,
                d: { result },
            };
        }
        catch (error) {
            return {
                ok: false,
                e: `Evaluate failed: ${error instanceof Error ? error.message : String(error)}`,
            };
        }
    }
    /**
     * Dispatch tool call
     */
    async dispatchTool(tool, page, params) {
        switch (tool) {
            case 'navigate':
                return this.navigate(page, params.url);
            case 'click':
                return this.click(page, params.selector, params.waitNav ?? true);
            case 'type':
                return this.type(page, params.selector, params.text, params.submit ?? false);
            case 'extract':
                return this.extract(page);
            case 'screenshot':
                return this.screenshot(page, params.fullPage ?? false);
            case 'evaluate':
                return this.evaluate(page, params.script, params.timeout ?? 5000);
            default:
                return {
                    ok: false,
                    e: `Unknown tool: ${tool}`,
                };
        }
    }
}
exports.MCPTools = MCPTools;
exports.default = MCPTools;
