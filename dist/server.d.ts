/**
 * Universal Browser MCP Server
 * Express HTTP transport with streamable responses
 */
export declare class UniversalBrowserMCPServer {
    private app;
    private server;
    private browserPool;
    private stealthManager;
    private tools;
    private port;
    constructor(port?: number);
    /**
     * Setup middleware
     */
    private setupMiddleware;
    /**
     * Setup routes
     */
    private setupRoutes;
    /**
     * Start server
     */
    start(): Promise<void>;
    /**
     * Graceful shutdown
     */
    shutdown(): Promise<void>;
}
export default UniversalBrowserMCPServer;
