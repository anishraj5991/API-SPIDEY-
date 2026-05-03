# Universal Browser MCP API Reference

## Quick Start

**Server:** `http://localhost:3000`

**Test:**
```bash
curl http://localhost:3000/health
```

---

## POST /tool

Execute a single atomic tool in an isolated context.

### Request
```json
{
  "tool": "navigate" | "click" | "type" | "extract" | "screenshot" | "evaluate",
  "params": { ... },
  "sessionId": "optional-uuid"
}
```

### Response
```json
{
  "requestId": "abc12345",
  "sessionId": "sess-uuid",
  "tool": "navigate",
  "ok": true,
  "d": { ... },
  "e": null,
  "metadata": { "duration": 1234, "timestamp": "ISO8601" }
}
```

---

## Tools Specification

### 1. navigate

**Navigate to URL and extract content**

```bash
curl -X POST http://localhost:3000/tool \
  -H "Content-Type: application/json" \
  -d '{
    "tool": "navigate",
    "params": {
      "url": "https://example.com"
    }
  }'
```

**Params:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `url` | string | ✓ | Full URL (http/https) |

**Returns:**
```json
{
  "md": "# Markdown\nContent...",
  "url": "https://example.com",
  "a": [
    { "t": "Click Me", "s": "button.cta" },
    { "t": "Learn More", "s": "a[href='/docs']" }
  ]
}
```

**Status Codes:**
- `200 OK` — Success
- `500 Internal Server Error` — Page load timeout, connection error

---

### 2. click

**Find and click an element**

```bash
curl -X POST http://localhost:3000/tool \
  -H "Content-Type: application/json" \
  -d '{
    "tool": "click",
    "params": {
      "selector": "button.submit",
      "waitNav": true
    },
    "sessionId": "sess-uuid"
  }'
```

**Params:**
| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `selector` | string | - | CSS selector or fuzzy text |
| `waitNav` | boolean | true | Wait for page navigation |

**Returns:** Same as navigate response

**Errors:**
- `Click failed: element not found` — Selector didn't match any element

---

### 3. type

**Fill a form field**

```bash
curl -X POST http://localhost:3000/tool \
  -H "Content-Type: application/json" \
  -d '{
    "tool": "type",
    "params": {
      "selector": "input[name=\"email\"]",
      "text": "user@example.com",
      "submit": false
    },
    "sessionId": "sess-uuid"
  }'
```

**Params:**
| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `selector` | string | - | CSS selector of input/textarea |
| `text` | string | - | Text to type |
| `submit` | boolean | false | Press Enter after typing |

**Returns:** Updated page state

---

### 4. extract

**Get current page markdown**

```bash
curl -X POST http://localhost:3000/tool \
  -H "Content-Type: application/json" \
  -d '{
    "tool": "extract",
    "params": {},
    "sessionId": "sess-uuid"
  }'
```

**Params:** None

**Returns:**
```json
{
  "md": "# Current Page\nMarkdown content...",
  "url": "https://example.com/current",
  "a": [...]
}
```

---

### 5. screenshot

**Capture page as PNG**

```bash
curl -X POST http://localhost:3000/tool \
  -H "Content-Type: application/json" \
  -d '{
    "tool": "screenshot",
    "params": {
      "fullPage": true
    },
    "sessionId": "sess-uuid"
  }'
```

**Params:**
| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `fullPage` | boolean | false | Capture entire page or viewport |

**Returns:**
```json
{
  "img": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAY...",
  "url": "https://example.com"
}
```

**Note:** Base64-encoded PNG. Save to file:
```typescript
const base64 = response.d.img;
const buffer = Buffer.from(base64, 'base64');
fs.writeFileSync('screenshot.png', buffer);
```

---

### 6. evaluate

**Execute JavaScript in page context**

```bash
curl -X POST http://localhost:3000/tool \
  -H "Content-Type: application/json" \
  -d '{
    "tool": "evaluate",
    "params": {
      "script": "document.title",
      "timeout": 5000
    },
    "sessionId": "sess-uuid"
  }'
```

**Params:**
| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `script` | string | - | JavaScript code (must be safe) |
| `timeout` | number | 5000 | Execution timeout (ms) |

**Returns:**
```json
{
  "result": "Page Title"
}
```

**Blocked Operations:**
- `localStorage`, `sessionStorage` access
- `location.href =` assignment
- `window.open()` calls

---

## POST /workflow

**Execute multiple tools atomically**

```bash
curl -X POST http://localhost:3000/workflow \
  -H "Content-Type: application/json" \
  -d '{
    "steps": [
      {
        "tool": "navigate",
        "params": { "url": "https://example.com/search" }
      },
      {
        "tool": "type",
        "params": {
          "selector": "input[type=\"search\"]",
          "text": "quantum computing",
          "submit": true
        }
      },
      {
        "tool": "extract",
        "params": {}
      }
    ],
    "sessionId": "optional"
  }'
```

**Response:**
```json
{
  "requestId": "xyz789",
  "sessionId": "sess-uuid",
  "ok": true,
  "steps": [
    { "tool": "navigate", "ok": true, "d": {...} },
    { "tool": "type", "ok": true, "d": {...} },
    { "tool": "extract", "ok": true, "d": {...} }
  ],
  "metadata": {
    "duration": 5432,
    "stepsExecuted": 3,
    "timestamp": "ISO8601"
  }
}
```

**Behavior:**
- Stops on first failure (unless `continueOnError: true`)
- Shares single session across all steps
- All-or-nothing atomicity (ideal for form submissions)

---

## POST /session/close

**Explicitly close a session and free resources**

```bash
curl -X POST http://localhost:3000/session/close \
  -H "Content-Type: application/json" \
  -d '{
    "sessionId": "sess-uuid"
  }'
```

**Response:**
```json
{
  "ok": true,
  "sessionId": "sess-uuid"
}
```

**Note:** Sessions auto-expire after 30 minutes. Call this to free resources earlier.

---

## GET /health

**Server health check**

```bash
curl http://localhost:3000/health
```

**Response:**
```json
{
  "status": "ok",
  "timestamp": "2026-05-03T05:51:17.000Z",
  "pool": {
    "activeBrowsers": 2,
    "activeSessions": 3,
    "sessionDetails": [
      {
        "sessionId": "sess-abc",
        "age": 123456,
        "lastUsed": 5432,
        "pageCount": 4
      },
      {
        "sessionId": "sess-def",
        "age": 234567,
        "lastUsed": 1234,
        "pageCount": 7
      }
    ]
  }
}
```

---

## GET /stats

**Full server statistics**

```bash
curl http://localhost:3000/stats
```

**Response:**
```json
{
  "ok": true,
  "server": {
    "uptime": 3600,
    "memory": {
      "rss": 250000000,
      "heapTotal": 100000000,
      "heapUsed": 50000000,
      "external": 5000000
    },
    "timestamp": "2026-05-03T05:51:17.000Z"
  },
  "pool": {
    "activeBrowsers": 2,
    "activeSessions": 3,
    "sessionDetails": [...]
  }
}
```

---

## Session Management

### Creating a Session
Sessions are created automatically on first tool call:
```bash
# Returns sessionId in response
curl -X POST http://localhost:3000/tool \
  -d '{ "tool": "navigate", "params": {"url": "..."} }'
# → { "sessionId": "sess-abc", ... }
```

### Reusing a Session
```bash
curl -X POST http://localhost:3000/tool \
  -d '{ 
    "tool": "click", 
    "params": {"selector": "..."}, 
    "sessionId": "sess-abc"  # ← Reuse
  }'
```

### Session Lifecycle
```
Created:   new session, max age 30min
Active:    can reuse for multiple tools
Expired:   age > 30min, auto-cleanup
Closed:    /session/close or server restart
```

---

## Error Handling

### Unified Error Response
```json
{
  "ok": false,
  "e": "Descriptive error message",
  "metadata": { "duration": 123, "timestamp": "..." }
}
```

### Common Errors

| Error | Cause | Solution |
|-------|-------|----------|
| `Navigate failed: timeout` | Page >30s to load | Retry or use different URL |
| `Click failed: element not found` | Selector invalid | Use correct selector or text |
| `Type failed: field not found` | Input missing | Check page loaded correctly |
| `Dangerous operation not allowed` | Script blocked | Avoid localStorage/location changes |
| `Browser pool exhausted` | All browsers busy | Scale up or wait for session cleanup |

### Retry Strategy
```typescript
async function retryTool(tool, params, maxRetries = 3) {
  for (let i = 0; i < maxRetries; i++) {
    const result = await executeTool(tool, params);
    if (result.ok) return result;
    
    await sleep(Math.pow(2, i) * 1000);  // Exponential backoff
  }
  throw new Error('Max retries exceeded');
}
```

---

## Performance Tips

### 1. Use Workflows for Sequences
❌ Bad (5 round-trips):
```bash
curl POST /tool (navigate)
curl POST /tool (click)
curl POST /tool (type)
curl POST /tool (click)
curl POST /tool (extract)
```

✅ Good (1 round-trip):
```bash
curl POST /workflow (5 steps atomic)
```

### 2. Reuse Sessions
❌ Bad (new browser context each time):
```bash
POST /tool (sessionId: undefined)
POST /tool (sessionId: undefined)
```

✅ Good (reuse context):
```bash
POST /tool (sessionId: "sess-abc")
POST /tool (sessionId: "sess-abc")
```

### 3. Cache Screenshots
```typescript
// Take once per page
const { img } = await screenshot();
// Reuse for multiple agent decisions
```

### 4. Close Unused Sessions
```bash
POST /session/close (sessionId: "sess-old")
```

---

## Response Headers

All responses include:

| Header | Description |
|--------|-------------|
| `X-Session-ID` | Current session UUID |
| `Content-Type` | `application/json` |
| `X-Response-Time` | Duration in ms |

**Example:**
```
HTTP/1.1 200 OK
Content-Type: application/json
X-Session-ID: sess-abc12345
```

---

## Rate Limiting (Future)

Not yet implemented. Recommendations:
- 100 requests/min per client IP
- 1000 requests/min globally
- Use client-side backoff for now

---

## Debugging

### Enable Verbose Logging
Set `LOG_LEVEL=debug` in environment:
```bash
LOG_LEVEL=debug pnpm run mcp:start
```

### Monitor Pool Usage
```bash
watch -n 1 'curl http://localhost:3000/stats | jq .pool'
```

### Test Tool Directly
```bash
curl -X POST http://localhost:3000/tool \
  -H "Content-Type: application/json" \
  -d '{"tool":"navigate","params":{"url":"https://example.com"}}' | jq .
```

---

**Full documentation:** See `MCP_README.md`, `ARCHITECTURE.md`, `DEPLOYMENT.md`
