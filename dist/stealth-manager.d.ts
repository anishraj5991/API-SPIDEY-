/**
 * StealthManager: Conditional Anti-Bot Detection Evasion
 * - Lightweight stealth by default (navigator spoofing, user-agent rotation)
 * - Fallback to full playwright-extra-plugin-stealth on bot detection
 * - Automatic escalation on 403/429 responses
 */
import { Page, BrowserContext } from 'playwright';
type StealthLevel = 'minimal' | 'full';
interface StealthConfig {
    defaultLevel: StealthLevel;
    autoEscalate: boolean;
    userAgentRotation: boolean;
}
export declare class StealthManager {
    private config;
    private contextStealthMap;
    private userAgents;
    constructor(config?: Partial<StealthConfig>);
    /**
     * Apply minimal stealth to a context
     */
    applyMinimalStealth(context: BrowserContext, contextId: string): Promise<void>;
    /**
     * Apply full stealth
     */
    applyFullStealth(context: BrowserContext, contextId: string): Promise<void>;
    /**
     * Detect bot challenges
     */
    isBotChallenge(statusCode: number, headers?: Record<string, string>): boolean;
    /**
     * Escalate stealth level
     */
    escalateStealthLevel(page: Page, contextId: string): Promise<void>;
    /**
     * Initialize stealth for a page
     */
    initializePage(page: Page, contextId: string): Promise<void>;
    /**
     * Get random user agent
     */
    private getRandomUserAgent;
    /**
     * Get stealth level for a context
     */
    getStealthLevel(contextId: string): StealthLevel;
}
export default StealthManager;
