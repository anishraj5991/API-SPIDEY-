/**
 * Example: Autonomous Agent Client for Universal Browser MCP
 * Demonstrates multi-step browsing workflows with intelligent decision-making
 */

import axios, { AxiosInstance } from 'axios';

interface MCPResponse<T = any> {
  ok: boolean;
  d?: T;
  e?: string;
  requestId?: string;
  sessionId?: string;
}

interface ExtractedData {
  md: string;
  url: string;
  a: Array<{ t: string; s: string }>;
}

/**
 * Autonomous Browser Agent
 * Orchestrates multi-step navigation, extraction, and interaction
 */
export class BrowserAgent {
  private client: AxiosInstance;
  private sessionId: string | null = null;
  private maxIterations: number = 10;

  constructor(mcpUrl: string = 'http://localhost:3000') {
    this.client = axios.create({
      baseURL: mcpUrl,
      timeout: 60000,
    });
  }

  /**
   * Execute a single tool
   */
  private async executeTool<T = any>(tool: string, params: Record<string, any>): Promise<MCPResponse<T>> {
    try {
      const response = await this.client.post('/tool', {
        tool,
        params,
        sessionId: this.sessionId,
      });

      // Update session ID from response
      if (response.data.sessionId) {
        this.sessionId = response.data.sessionId;
      }

      return response.data;
    } catch (error: any) {
      return {
        ok: false,
        e: error.message,
      };
    }
  }

  /**
   * Navigate to a URL and extract content
   */
  async navigate(url: string): Promise<ExtractedData | null> {
    console.log(`[Agent] Navigating to: ${url}`);
    const result = await this.executeTool<ExtractedData>('navigate', { url });

    if (result.ok && result.d) {
      console.log(`[Agent] Successfully loaded. Available actions: ${result.d.a.length}`);
      return result.d;
    }

    console.error(`[Agent] Navigation failed: ${result.e}`);
    return null;
  }

  /**
   * Click an element by fuzzy-matching text
   */
  async clickByText(text: string, data: ExtractedData): Promise<ExtractedData | null> {
    // Find action matching text (case-insensitive)
    const action = data.a.find((a) => a.t.toLowerCase().includes(text.toLowerCase()));

    if (!action) {
      console.error(`[Agent] No action found matching: "${text}"`);
      console.log(`[Agent] Available actions: ${data.a.map((a) => a.t).join(', ')}`);
      return null;
    }

    console.log(`[Agent] Clicking: "${action.t}" (selector: ${action.s})`);
    const result = await this.executeTool<ExtractedData>('click', {
      selector: action.s,
      waitNav: true,
    });

    if (result.ok && result.d) {
      return result.d;
    }

    console.error(`[Agent] Click failed: ${result.e}`);
    return null;
  }

  /**
   * Fill a form field and optionally submit
   */
  async typeInField(selectorOrLabel: string, text: string, submit: boolean = false): Promise<ExtractedData | null> {
    console.log(`[Agent] Typing: "${text}" into ${selectorOrLabel}`);
    const result = await this.executeTool<ExtractedData>('type', {
      selector: selectorOrLabel,
      text,
      submit,
    });

    if (result.ok && result.d) {
      return result.d;
    }

    console.error(`[Agent] Type failed: ${result.e}`);
    return null;
  }

  /**
   * Extract structured data from current page
   */
  async extract(): Promise<ExtractedData | null> {
    console.log(`[Agent] Extracting page data...`);
    const result = await this.executeTool<ExtractedData>('extract', {});

    if (result.ok && result.d) {
      console.log(`[Agent] Extracted ${result.d.md.length} characters of content`);
      return result.d;
    }

    console.error(`[Agent] Extraction failed: ${result.e}`);
    return null;
  }

  /**
   * Take a screenshot for visual verification
   */
  async screenshot(): Promise<string | null> {
    console.log(`[Agent] Taking screenshot...`);
    const result = await this.executeTool<{ img: string }> ('screenshot', { fullPage: false });

    if (result.ok && result.d) {
      console.log(`[Agent] Screenshot captured (${result.d.img.length} chars)`);
      return result.d.img;
    }

    console.error(`[Agent] Screenshot failed: ${result.e}`);
    return null;
  }

  /**
   * Evaluate JavaScript in page context (safe subset)
   */
  async evaluate(script: string): Promise<any> {
    console.log(`[Agent] Evaluating: ${script.substring(0, 50)}...`);
    const result = await this.executeTool<{ result: any }>('evaluate', { script });

    if (result.ok && result.d) {
      return result.d.result;
    }

    console.error(`[Agent] Evaluation failed: ${result.e}`);
    return null;
  }

  /**
   * Close the session and free resources
   */
  async cleanup(): Promise<void> {
    if (this.sessionId) {
      console.log(`[Agent] Closing session: ${this.sessionId}`);
      try {
        await this.client.post('/session/close', { sessionId: this.sessionId });
      } catch (error) {
        console.warn(`[Agent] Session close failed (non-fatal):`, error);
      }
      this.sessionId = null;
    }
  }
}

/**
 * Example 1: Search and Extract News
 */
export async function exampleSearchNews() {
  const agent = new BrowserAgent();

  try {
    // Navigate to search page
    let data = await agent.navigate('https://news.google.com');
    if (!data) return;

    // Search for a topic
    data = await agent.typeInField('input[placeholder*="Search"]', 'artificial intelligence', true);
    if (!data) return;

    // Click first result
    data = await agent.clickByText('View full coverage', data);
    if (!data) return;

    // Extract article markdown
    const article = await agent.extract();
    if (article) {
      console.log('\n--- EXTRACTED ARTICLE ---');
      console.log(article.md.substring(0, 500));
    }
  } finally {
    await agent.cleanup();
  }
}

/**
 * Example 2: E-commerce Price Tracking
 */
export async function examplePriceTracking() {
  const agent = new BrowserAgent();

  try {
    // Navigate to product
    let data = await agent.navigate('https://www.example-shop.com/product/laptop');
    if (!data) return;

    // Interact with options
    data = await agent.clickByText('Color', data);
    if (!data) return;

    data = await agent.clickByText('Blue', data);
    if (!data) return;

    // Extract price using JavaScript
    const price = await agent.evaluate(`
      document.querySelector('[data-price]')?.textContent ||
      document.querySelector('.price')?.textContent ||
      'N/A'
    `);

    console.log(`\n--- PRODUCT PRICE ---`);
    console.log(`Price: ${price}`);
  } finally {
    await agent.cleanup();
  }
}

/**
 * Example 3: Form Filling & Submission
 */
export async function exampleFormSubmission() {
  const agent = new BrowserAgent();

  try {
    // Navigate to form
    let data = await agent.navigate('https://example.com/contact');
    if (!data) return;

    // Fill form fields
    data = await agent.typeInField('input[name="name"]', 'John Doe');
    if (!data) return;

    data = await agent.typeInField('input[name="email"]', 'john@example.com');
    if (!data) return;

    data = await agent.typeInField('textarea[name="message"]', 'Hello, this is a test message.');
    if (!data) return;

    // Click submit button
    data = await agent.clickByText('Submit', data);
    if (!data) return;

    // Verify success
    const successMessage = await agent.extract();
    if (successMessage?.md.includes('success')) {
      console.log('\n--- FORM SUBMISSION SUCCESSFUL ---');
    }
  } finally {
    await agent.cleanup();
  }
}

/**
 * Example 4: Conditional Navigation (Decision Tree)
 */
export async function exampleConditionalNavigation() {
  const agent = new BrowserAgent();

  try {
    let data = await agent.navigate('https://example.com/dashboard');
    if (!data) return;

    // Parse markdown to make decisions
    const hasNotifications = data.md.includes('notification') || data.md.includes('alert');

    if (hasNotifications) {
      console.log('\n[Agent Decision] Notifications detected, checking...');
      data = await agent.clickByText('Notifications', data);
      if (!data) return;
    } else {
      console.log('\n[Agent Decision] No notifications, proceeding to inbox...');
      data = await agent.clickByText('Inbox', data);
      if (!data) return;
    }

    // Extract final state
    const finalState = await agent.extract();
    if (finalState) {
      console.log('\n--- FINAL PAGE STATE ---');
      console.log(`URL: ${finalState.url}`);
      console.log(`Actions available: ${finalState.a.length}`);
    }
  } finally {
    await agent.cleanup();
  }
}

/**
 * Example 5: Retry Logic with Exponential Backoff
 */
export async function exampleRetryLogic() {
  const agent = new BrowserAgent();
  const maxRetries = 3;
  let attempt = 0;

  try {
    while (attempt < maxRetries) {
      const data = await agent.navigate('https://example.com/api-endpoint');

      if (data) {
        console.log(`\n--- SUCCESS ON ATTEMPT ${attempt + 1} ---`);
        break;
      }

      attempt++;
      if (attempt < maxRetries) {
        const delay = Math.pow(2, attempt) * 1000;
        console.log(`[Agent] Retrying in ${delay}ms...`);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    if (attempt === maxRetries) {
      console.error('[Agent] Max retries exceeded');
    }
  } finally {
    await agent.cleanup();
  }
}

/**
 * Main: Run examples
 */
async function main() {
  console.log('=== Universal Browser MCP Agent Examples ===\n');

  // Uncomment example to run
  // await exampleSearchNews();
  // await examplePriceTracking();
  // await exampleFormSubmission();
  // await exampleConditionalNavigation();
  // await exampleRetryLogic();

  console.log('\nExamples ready! Uncomment in main() to run.');
}

if (require.main === module) {
  main().catch(console.error);
}

export default BrowserAgent;
