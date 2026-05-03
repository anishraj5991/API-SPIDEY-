"use strict";
/**
 * BrowserPool: Persistent Playwright Browser Management
 * - Maintains 3-5 reusable browser instances
 * - Context-per-session for 30min TTL
 * - Connection pooling with lazy initialization
 * - Graceful cleanup and reinitialization on crash
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.BrowserPool = void 0;
const playwright_1 = require("playwright");
const uuid_1 = require("uuid");
// Simple logger to avoid pino ESM issues
const log = (level, msg, data) => {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] [${level}] ${msg}`, data || '');
};
class BrowserPool {
    constructor(config = {}) {
        this.browsers = [];
        this.sessions = new Map();
        this.cleanupInterval = null;
        this.config = {
            minBrowsers: 2,
            maxBrowsers: 5,
            sessionTTL: 30 * 60 * 1000, // 30 minutes
            stealthMode: true,
            headless: true,
            ...config,
        };
        this.startCleanupInterval();
    }
    /**
     * Initialize the browser pool
     * Launches minBrowsers instances immediately
     */
    async initialize() {
        try {
            for (let i = 0; i < this.config.minBrowsers; i++) {
                const browser = await this.launchBrowser();
                this.browsers.push(browser);
            }
            log('info', `[BrowserPool] Initialized with ${this.browsers.length} browsers`);
        }
        catch (error) {
            log('error', '[BrowserPool] Initialization failed:', error);
            throw error;
        }
    }
    /**
     * Launch a single browser instance
     */
    async launchBrowser() {
        const args = [
            '--disable-blink-features=AutomationControlled',
            '--disable-web-resources',
            '--disable-images', // Optional: faster loading without images
        ];
        return playwright_1.chromium.launch({
            headless: this.config.headless,
            args,
        });
    }
    /**
     * Get or create a session context
     * Returns existing context if available, creates new one otherwise
     */
    async getSessionContext(sessionId) {
        const sid = sessionId || (0, uuid_1.v4)();
        // Return existing context if valid
        const existing = this.sessions.get(sid);
        if (existing && Date.now() - existing.createdAt.getTime() < this.config.sessionTTL) {
            existing.lastUsed = new Date();
            existing.pageCount++;
            const page = await existing.context.newPage();
            return { sessionId: sid, context: existing.context, page };
        }
        // Create new context
        const browser = await this.getOrCreateBrowser();
        const context = await browser.newContext();
        // Store session
        const sessionContext = {
            sessionId: sid,
            context,
            createdAt: new Date(),
            lastUsed: new Date(),
            pageCount: 1,
        };
        this.sessions.set(sid, sessionContext);
        log('info', `[BrowserPool] New session created: ${sid}`);
        const page = await context.newPage();
        return { sessionId: sid, context, page };
    }
    /**
     * Get an available browser or launch a new one
     */
    async getOrCreateBrowser() {
        // Return first available browser
        if (this.browsers.length > 0) {
            return this.browsers[0];
        }
        // Launch new browser if below max
        if (this.browsers.length < this.config.maxBrowsers) {
            const browser = await this.launchBrowser();
            this.browsers.push(browser);
            log('info', `[BrowserPool] Launched browser #${this.browsers.length}`);
            return browser;
        }
        throw new Error('Browser pool exhausted');
    }
    /**
     * Close a specific page
     */
    async closePage(page) {
        try {
            await page.close();
        }
        catch (error) {
            log('warn', '[BrowserPool] Error closing page:', error);
        }
    }
    /**
     * Close a session context
     */
    async closeSession(sessionId) {
        const session = this.sessions.get(sessionId);
        if (session) {
            try {
                await session.context.close();
                this.sessions.delete(sessionId);
                log('info', `[BrowserPool] Closed session: ${sessionId}`);
            }
            catch (error) {
                log('warn', '[BrowserPool] Error closing session:', error);
            }
        }
    }
    /**
     * Periodic cleanup of expired sessions
     */
    startCleanupInterval() {
        this.cleanupInterval = setInterval(() => {
            const now = Date.now();
            const expired = [];
            for (const [sid, session] of this.sessions) {
                if (now - session.createdAt.getTime() > this.config.sessionTTL) {
                    expired.push(sid);
                }
            }
            expired.forEach((sid) => {
                this.closeSession(sid);
            });
            if (expired.length > 0) {
                log('info', `[BrowserPool] Cleaned up ${expired.length} expired sessions`);
            }
        }, 5 * 60 * 1000); // Every 5 minutes
    }
    /**
     * Shutdown the entire pool
     */
    async shutdown() {
        if (this.cleanupInterval) {
            clearInterval(this.cleanupInterval);
        }
        // Close all sessions
        for (const [sid] of this.sessions) {
            await this.closeSession(sid);
        }
        // Close all browsers
        for (const browser of this.browsers) {
            try {
                await browser.close();
            }
            catch (error) {
                log('warn', '[BrowserPool] Error closing browser:', error);
            }
        }
        this.browsers = [];
        log('info', '[BrowserPool] Shutdown complete');
    }
    /**
     * Get pool statistics
     */
    getStats() {
        return {
            activeBrowsers: this.browsers.length,
            activeSessions: this.sessions.size,
            sessionDetails: Array.from(this.sessions.values()).map((s) => ({
                sessionId: s.sessionId,
                age: Date.now() - s.createdAt.getTime(),
                lastUsed: Date.now() - s.lastUsed.getTime(),
                pageCount: s.pageCount,
            })),
        };
    }
}
exports.BrowserPool = BrowserPool;
exports.default = BrowserPool;
