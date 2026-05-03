"use strict";
/**
 * Universal Browser MCP Server
 * Express HTTP transport with streamable responses
 */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.UniversalBrowserMCPServer = void 0;
const express_1 = __importDefault(require("express"));
const uuid_1 = require("uuid");
const dotenv_1 = require("dotenv");
const browser_pool_1 = __importDefault(require("./browser-pool"));
const stealth_manager_1 = __importDefault(require("./stealth-manager"));
const mcp_tools_1 = __importDefault(require("./mcp-tools"));
(0, dotenv_1.config)();
const log = (level, msg, data) => {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] [${level}] ${msg}`, data || '');
};
class UniversalBrowserMCPServer {
    constructor(port = 3000) {
        this.server = null;
        this.port = port;
        this.app = (0, express_1.default)();
        this.browserPool = new browser_pool_1.default({
            minBrowsers: 2,
            maxBrowsers: 5,
            sessionTTL: 30 * 60 * 1000,
            stealthMode: true,
        });
        this.stealthManager = new stealth_manager_1.default({
            defaultLevel: 'minimal',
            autoEscalate: true,
            userAgentRotation: true,
        });
        this.tools = new mcp_tools_1.default();
        this.setupMiddleware();
        this.setupRoutes();
    }
    /**
     * Setup middleware
     */
    setupMiddleware() {
        this.app.use(express_1.default.json({ limit: '10mb' }));
        this.app.use((req, res, next) => {
            const start = Date.now();
            res.on('finish', () => {
                const duration = Date.now() - start;
                log('info', `${req.method} ${req.path} ${res.statusCode} ${duration}ms`);
            });
            next();
        });
        this.app.get('/health', (req, res) => {
            const stats = this.browserPool.getStats();
            res.json({
                status: 'ok',
                timestamp: new Date().toISOString(),
                pool: stats,
            });
        });
    }
    /**
     * Setup routes
     */
    setupRoutes() {
        /**
         * POST /tool
         * Execute a single atomic tool
         */
        this.app.post('/tool', async (req, res) => {
            const requestId = (0, uuid_1.v4)().slice(0, 8);
            const startTime = Date.now();
            try {
                const { tool, params, sessionId: incomingSessionId } = req.body;
                if (!tool || !params) {
                    res.status(400).json({
                        ok: false,
                        e: 'Missing tool or params',
                    });
                    return;
                }
                // Get or create session
                const { sessionId, page } = await this.browserPool.getSessionContext(incomingSessionId);
                // Initialize stealth
                await this.stealthManager.initializePage(page, sessionId);
                // Execute tool
                const result = await this.tools.dispatchTool(tool, page, params);
                // Format response
                const response = {
                    requestId,
                    sessionId,
                    tool,
                    ok: result.ok,
                    d: result.d,
                    e: result.e,
                    metadata: {
                        duration: Date.now() - startTime,
                        timestamp: new Date().toISOString(),
                    },
                };
                res.setHeader('Content-Type', 'application/json');
                res.setHeader('X-Session-ID', sessionId);
                res.json(response);
                // Close page after tool execution
                await this.browserPool.closePage(page);
            }
            catch (error) {
                const response = {
                    requestId,
                    sessionId: 'error',
                    tool: req.body.tool || 'unknown',
                    ok: false,
                    e: error instanceof Error ? error.message : String(error),
                    metadata: {
                        duration: Date.now() - startTime,
                        timestamp: new Date().toISOString(),
                    },
                };
                res.status(500).json(response);
            }
        });
        /**
         * POST /workflow
         * Execute multi-step workflow in single session
         */
        this.app.post('/workflow', async (req, res) => {
            const requestId = (0, uuid_1.v4)().slice(0, 8);
            const startTime = Date.now();
            try {
                const { steps, sessionId: incomingSessionId } = req.body;
                if (!Array.isArray(steps) || steps.length === 0) {
                    res.status(400).json({
                        ok: false,
                        e: 'Missing or empty steps array',
                    });
                    return;
                }
                // Get session
                const { sessionId, page } = await this.browserPool.getSessionContext(incomingSessionId);
                // Initialize stealth
                await this.stealthManager.initializePage(page, sessionId);
                // Execute all steps
                const results = [];
                for (const step of steps) {
                    try {
                        const result = await this.tools.dispatchTool(step.tool, page, step.params);
                        results.push({
                            tool: step.tool,
                            ok: result.ok,
                            d: result.d,
                            e: result.e,
                        });
                        if (!result.ok && !step.params.continueOnError) {
                            break;
                        }
                    }
                    catch (error) {
                        results.push({
                            tool: step.tool,
                            ok: false,
                            e: error instanceof Error ? error.message : String(error),
                        });
                        break;
                    }
                }
                const response = {
                    requestId,
                    sessionId,
                    ok: results.every((r) => r.ok),
                    steps: results,
                    metadata: {
                        duration: Date.now() - startTime,
                        timestamp: new Date().toISOString(),
                        stepsExecuted: results.length,
                    },
                };
                res.setHeader('X-Session-ID', sessionId);
                res.json(response);
                // Close page after workflow
                await this.browserPool.closePage(page);
            }
            catch (error) {
                res.status(500).json({
                    requestId,
                    ok: false,
                    e: error instanceof Error ? error.message : String(error),
                    metadata: {
                        duration: Date.now() - startTime,
                        timestamp: new Date().toISOString(),
                    },
                });
            }
        });
        /**
         * POST /session/close
         * Close a session
         */
        this.app.post('/session/close', async (req, res) => {
            try {
                const { sessionId } = req.body;
                if (!sessionId) {
                    res.status(400).json({ ok: false, e: 'Missing sessionId' });
                    return;
                }
                await this.browserPool.closeSession(sessionId);
                res.json({ ok: true, sessionId });
            }
            catch (error) {
                res.status(500).json({
                    ok: false,
                    e: error instanceof Error ? error.message : String(error),
                });
            }
        });
        /**
         * GET /stats
         */
        this.app.get('/stats', (req, res) => {
            const stats = this.browserPool.getStats();
            res.json({
                ok: true,
                server: {
                    uptime: process.uptime(),
                    memory: process.memoryUsage(),
                    timestamp: new Date().toISOString(),
                },
                pool: stats,
            });
        });
    }
    /**
     * Start server
     */
    async start() {
        try {
            await this.browserPool.initialize();
            this.server = this.app.listen(this.port, () => {
                log('info', `[Server] Universal Browser MCP listening on port ${this.port}`);
                log('info', '[Server] Endpoints:');
                log('info', '  POST   /tool       - Execute single atomic tool');
                log('info', '  POST   /workflow   - Execute multi-step workflow');
                log('info', '  POST   /session/close - Close a session');
                log('info', '  GET    /health     - Health check');
                log('info', '  GET    /stats      - Pool statistics');
            });
        }
        catch (error) {
            log('error', '[Server] Startup failed:', error);
            throw error;
        }
    }
    /**
     * Graceful shutdown
     */
    async shutdown() {
        log('info', '[Server] Shutting down...');
        if (this.server) {
            await new Promise((resolve) => {
                this.server.close(() => {
                    log('info', '[Server] HTTP server closed');
                    resolve();
                });
            });
        }
        await this.browserPool.shutdown();
        log('info', '[Server] Shutdown complete');
    }
}
exports.UniversalBrowserMCPServer = UniversalBrowserMCPServer;
// Main entry point
async function main() {
    const port = parseInt(process.env.PORT || '3000');
    const server = new UniversalBrowserMCPServer(port);
    process.on('SIGTERM', async () => {
        await server.shutdown();
        process.exit(0);
    });
    process.on('SIGINT', async () => {
        await server.shutdown();
        process.exit(0);
    });
    try {
        await server.start();
    }
    catch (error) {
        process.exit(1);
    }
}
if (require.main === module) {
    main();
}
exports.default = UniversalBrowserMCPServer;
