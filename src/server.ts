/**
 * Universal Browser MCP Server
 * Express HTTP transport with streamable responses
 */

import express from 'express';
import { Server as HTTPServer } from 'http';
import { v4 as uuidv4 } from 'uuid';
import { config } from 'dotenv';

import BrowserPool from './browser-pool';
import StealthManager from './stealth-manager';
import MCPTools from './mcp-tools';

config();

const log = (level: string, msg: string, data?: any) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] [${level}] ${msg}`, data || '');
};

interface ToolCallRequest {
  tool: string;
  params: Record<string, any>;
  sessionId?: string;
}

interface ToolCallResponse {
  requestId: string;
  sessionId: string;
  tool: string;
  ok: boolean;
  d?: any;
  e?: string;
  metadata: {
    duration: number;
    timestamp: string;
  };
}

export class UniversalBrowserMCPServer {
  private app: express.Application;
  private server: HTTPServer | null = null;
  private browserPool: BrowserPool;
  private stealthManager: StealthManager;
  private tools: MCPTools;
  private port: number;

  constructor(port: number = 3000) {
    this.port = port;
    this.app = express();
    this.browserPool = new BrowserPool({
      minBrowsers: 2,
      maxBrowsers: 5,
      sessionTTL: 30 * 60 * 1000,
      stealthMode: true,
    });
    this.stealthManager = new StealthManager({
      defaultLevel: 'minimal',
      autoEscalate: true,
      userAgentRotation: true,
    });
    this.tools = new MCPTools();

    this.setupMiddleware();
    this.setupRoutes();
  }

  /**
   * Setup middleware
   */
  private setupMiddleware(): void {
    this.app.use(express.json({ limit: '10mb' }));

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
  private setupRoutes(): void {
    /**
     * POST /tool
     * Execute a single atomic tool
     */
    this.app.post('/tool', async (req: express.Request, res: express.Response) => {
      const requestId = uuidv4().slice(0, 8);
      const startTime = Date.now();

      try {
        const { tool, params, sessionId: incomingSessionId } = req.body as ToolCallRequest;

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
        const response: ToolCallResponse = {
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
      } catch (error) {
        const response: ToolCallResponse = {
          requestId,
          sessionId: 'error',
          tool: (req.body as any).tool || 'unknown',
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
    this.app.post('/workflow', async (req: express.Request, res: express.Response) => {
      const requestId = uuidv4().slice(0, 8);
      const startTime = Date.now();

      try {
        const { steps, sessionId: incomingSessionId } = req.body as {
          steps: ToolCallRequest[];
          sessionId?: string;
        };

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
        const results: any[] = [];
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
          } catch (error) {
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
      } catch (error) {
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
    this.app.post('/session/close', async (req: express.Request, res: express.Response) => {
      try {
        const { sessionId } = req.body as { sessionId: string };

        if (!sessionId) {
          res.status(400).json({ ok: false, e: 'Missing sessionId' });
          return;
        }

        await this.browserPool.closeSession(sessionId);
        res.json({ ok: true, sessionId });
      } catch (error) {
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
  async start(): Promise<void> {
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
    } catch (error) {
      log('error', '[Server] Startup failed:', error);
      throw error;
    }
  }

  /**
   * Graceful shutdown
   */
  async shutdown(): Promise<void> {
    log('info', '[Server] Shutting down...');

    if (this.server) {
      await new Promise<void>((resolve) => {
        this.server!.close(() => {
          log('info', '[Server] HTTP server closed');
          resolve();
        });
      });
    }

    await this.browserPool.shutdown();
    log('info', '[Server] Shutdown complete');
  }
}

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
  } catch (error) {
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

export default UniversalBrowserMCPServer;
