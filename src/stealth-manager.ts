/**
 * StealthManager: Conditional Anti-Bot Detection Evasion
 * - Lightweight stealth by default (navigator spoofing, user-agent rotation)
 * - Fallback to full playwright-extra-plugin-stealth on bot detection
 * - Automatic escalation on 403/429 responses
 */

import { Page, BrowserContext } from 'playwright';

const log = (level: string, msg: string, data?: any) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] [${level}] ${msg}`, data || '');
};

type StealthLevel = 'minimal' | 'full';

interface StealthConfig {
  defaultLevel: StealthLevel;
  autoEscalate: boolean;
  userAgentRotation: boolean;
}

export class StealthManager {
  private config: StealthConfig;
  private contextStealthMap: Map<string, StealthLevel> = new Map();

  // Rotating user agents
  private userAgents = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15',
  ];

  constructor(config: Partial<StealthConfig> = {}) {
    this.config = {
      defaultLevel: 'minimal',
      autoEscalate: true,
      userAgentRotation: true,
      ...config,
    };
  }

  /**
   * Apply minimal stealth to a context
   */
  async applyMinimalStealth(context: BrowserContext, contextId: string): Promise<void> {
    try {
      const userAgent = this.config.userAgentRotation ? this.getRandomUserAgent() : this.userAgents[0];

      await context.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => false });
        Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });

        if ('chrome' in window) {
          (window as any).chrome = { runtime: {} };
        }

        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl');
        if (gl) {
          const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
          if (debugInfo) {
            (window as any).__webglDebugVendor = 'Google Inc.';
            (window as any).__webglDebugRenderer = 'Google Inc';
          }
        }
      });

      await context.addInitScript((userAgentStr) => {
        Object.defineProperty(navigator, 'userAgent', { get: () => userAgentStr });
        Object.defineProperty(navigator, 'appVersion', { get: () => userAgentStr });
      }, userAgent);

      this.contextStealthMap.set(contextId, 'minimal');
      log('debug', `[Stealth] Applied minimal stealth to context ${contextId}`);
    } catch (error) {
      log('warn', '[Stealth] Error applying minimal stealth:', error);
    }
  }

  /**
   * Apply full stealth
   */
  async applyFullStealth(context: BrowserContext, contextId: string): Promise<void> {
    try {
      await context.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => false });
        Object.defineProperty(navigator, 'plugins', { get: () => [] });
        Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });

        (window as any).BatteryManager = class {
          charging = true;
          chargingTime = 0;
          dischargingTime = Infinity;
          level = 1;
        };

        (window as any).chrome = { runtime: { id: 'ekpeggnofodfheiafpnkfeiofcjpfehp' } };

        const originalQuery = window.navigator.permissions.query;
        (window.navigator.permissions as any).query = (parameters: any) =>
          parameters.name === 'notifications'
            ? Promise.resolve({ state: Notification.permission } as any)
            : originalQuery(parameters);

        const handleToString = () => '[native code]';
        (window.Function.prototype.toString as any) = handleToString;

        const tzOffset = 'America/New_York';
        (window as any).Intl = {
          DateTimeFormat: class extends Intl.DateTimeFormat {
            constructor() {
              super('en-US', { timeZone: tzOffset });
            }
          },
        };
      });

      this.contextStealthMap.set(contextId, 'full');
      log('debug', `[Stealth] Applied full stealth to context ${contextId}`);
    } catch (error) {
      log('warn', '[Stealth] Error applying full stealth:', error);
    }
  }

  /**
   * Detect bot challenges
   */
  isBotChallenge(statusCode: number, headers?: Record<string, string>): boolean {
    if (statusCode === 403 || statusCode === 429) {
      return true;
    }

    if (headers) {
      const contentType = headers['content-type'] || '';
      if (
        contentType.includes('text/html') &&
        (headers['server']?.includes('cloudflare') || headers['server']?.includes('Imperva'))
      ) {
        return true;
      }
    }

    return false;
  }

  /**
   * Escalate stealth level
   */
  async escalateStealthLevel(page: Page, contextId: string): Promise<void> {
    const currentLevel = this.contextStealthMap.get(contextId) || 'minimal';

    if (currentLevel === 'minimal') {
      log('warn', `[Stealth] Escalating to full stealth for context ${contextId}`);
      const context = page.context();
      await this.applyFullStealth(context, contextId);

      try {
        await page.reload({ waitUntil: 'load' });
      } catch (error) {
        log('warn', '[Stealth] Page reload failed after escalation:', error);
      }
    }
  }

  /**
   * Initialize stealth for a page
   */
  async initializePage(page: Page, contextId: string): Promise<void> {
    const context = page.context();
    const level = this.config.defaultLevel;

    if (level === 'minimal') {
      await this.applyMinimalStealth(context, contextId);
    } else {
      await this.applyFullStealth(context, contextId);
    }

    if (this.config.autoEscalate) {
      page.on('response', async (response) => {
        if (this.isBotChallenge(response.status())) {
          await this.escalateStealthLevel(page, contextId);
        }
      });
    }
  }

  /**
   * Get random user agent
   */
  private getRandomUserAgent(): string {
    return this.userAgents[Math.floor(Math.random() * this.userAgents.length)];
  }

  /**
   * Get stealth level for a context
   */
  getStealthLevel(contextId: string): StealthLevel {
    return this.contextStealthMap.get(contextId) || 'minimal';
  }
}

export default StealthManager;
