/**
 * BrowserPool: Persistent Playwright Browser Management
 * - Maintains 3-5 reusable browser instances
 * - Context-per-session for 30min TTL
 * - Connection pooling with lazy initialization
 * - Graceful cleanup and reinitialization on crash
 */
import { BrowserContext, Page } from 'playwright';
interface BrowserPoolConfig {
    minBrowsers: number;
    maxBrowsers: number;
    sessionTTL: number;
    stealthMode: boolean;
    headless: boolean;
}
export declare class BrowserPool {
    private browsers;
    private sessions;
    private config;
    private cleanupInterval;
    constructor(config?: Partial<BrowserPoolConfig>);
    /**
     * Initialize the browser pool
     * Launches minBrowsers instances immediately
     */
    initialize(): Promise<void>;
    /**
     * Launch a single browser instance
     */
    private launchBrowser;
    /**
     * Get or create a session context
     * Returns existing context if available, creates new one otherwise
     */
    getSessionContext(sessionId?: string): Promise<{
        sessionId: string;
        context: BrowserContext;
        page: Page;
    }>;
    /**
     * Get an available browser or launch a new one
     */
    private getOrCreateBrowser;
    /**
     * Close a specific page
     */
    closePage(page: Page): Promise<void>;
    /**
     * Close a session context
     */
    closeSession(sessionId: string): Promise<void>;
    /**
     * Periodic cleanup of expired sessions
     */
    private startCleanupInterval;
    /**
     * Shutdown the entire pool
     */
    shutdown(): Promise<void>;
    /**
     * Get pool statistics
     */
    getStats(): {
        activeBrowsers: number;
        activeSessions: number;
        sessionDetails: {
            sessionId: string;
            age: number;
            lastUsed: number;
            pageCount: number;
        }[];
    };
}
export default BrowserPool;
