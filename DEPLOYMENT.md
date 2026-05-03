# Universal Browser MCP Server — Deployment Guide

## Quick Start

### Local Development
```bash
# Install dependencies
pnpm install

# Install Playwright browsers
npx playwright install

# Start dev server with hot reload
pnpm run mcp:dev
```

Server runs at `http://localhost:3000`

### Production Build
```bash
# Build TypeScript
pnpm run mcp:build

# Start server
pnpm run mcp:start
```

## Docker Deployment

### Dockerfile
```dockerfile
FROM node:20-slim

# Install system dependencies
RUN apt-get update && apt-get install -y \
  libglib2.0-0 \
  libsm6 \
  libxrender1 \
  libxext6 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy package files
COPY package.json pnpm-lock.yaml ./
RUN npm install -g pnpm && pnpm install --frozen-lockfile

# Copy source
COPY src ./src
COPY tsconfig.mcp.json .

# Build
RUN pnpm run mcp:build

# Install Playwright browsers
RUN npx playwright install

# Expose port
EXPOSE 3000

# Start
CMD ["node", "dist/server.js"]
```

### Build & Run
```bash
# Build image
docker build -t universal-browser-mcp:latest .

# Run container
docker run \
  -p 3000:3000 \
  -e NODE_ENV=production \
  -e PORT=3000 \
  universal-browser-mcp:latest
```

## Cloud Deployment

### AWS EC2
```bash
# Launch Ubuntu 22.04 LTS (t3.medium or larger)
# SSH in, then:

sudo apt-get update
sudo apt-get install -y nodejs npm git

# Clone repo
git clone <repo>
cd universal-browser-mcp

# Install deps
npm install -g pnpm
pnpm install
npx playwright install

# Build & start
pnpm run mcp:build

# Use PM2 for process management
pnpm add -g pm2
pm2 start dist/server.js --name "mcp-server"
pm2 save
pm2 startup
```

### Vercel (Serverless — NOT RECOMMENDED)
This MCP server requires persistent browser state and long connections. Vercel serverless has:
- 60s execution limit (breaks long-running scrapes)
- No background processes
- No persistent memory between invocations

**Use a container-based platform instead** (AWS, DigitalOcean, Heroku, etc.)

### DigitalOcean App Platform (Recommended)
1. Push code to GitHub
2. Create App Platform app
3. Connect GitHub repo
4. Add environment variables:
   ```
   NODE_ENV=production
   PORT=3000
   ```
5. Build: `pnpm install && pnpm run mcp:build && npx playwright install`
6. Run: `node dist/server.js`
7. Scale to Pro tier if handling 50+ concurrent sessions

## Performance Tuning

### Memory Management
Each Playwright context uses ~50-100MB. Tune maxBrowsers:
```typescript
// For 1GB RAM instance (default)
maxBrowsers: 5,   // 5 browsers × 100 context sessions = 500MB

// For 4GB RAM instance
maxBrowsers: 10,  // Larger deployments

// For 8GB+ RAM instance
maxBrowsers: 20,
```

### Connection Pooling
Modify browser pool config in `src/server.ts`:
```typescript
sessionTTL: 15 * 60 * 1000,  // Reduce to 15min for memory efficiency
```

### Load Balancing
Deploy multiple instances behind Nginx/HAProxy:
```nginx
upstream mcp_backends {
    server mcp-server-1:3000;
    server mcp-server-2:3000;
    server mcp-server-3:3000;
    keepalive 32;
}

server {
    listen 80;
    location / {
        proxy_pass http://mcp_backends;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_connect_timeout 30;
        proxy_send_timeout 60;
        proxy_read_timeout 60;
    }
}
```

## Monitoring & Logging

### Health Checks
Kubernetes/orchestration can use:
```bash
curl http://localhost:3000/health
```

### Metrics Collection
Stats endpoint provides pool utilization:
```bash
curl http://localhost:3000/stats | jq .pool
```

### Log Aggregation
All logs output to stdout with timestamps (Pino format):
```
[2026-05-03T05:51:17.000Z] [info] [Server] Universal Browser MCP listening on port 3000
[2026-05-03T05:51:20.123Z] [info] POST /tool navigate 1234ms
```

Use CloudWatch, Datadog, or ELK Stack to aggregate.

## Troubleshooting

### "Playwright was just installed" Error
```bash
npx playwright install
```

### High Memory Usage
- Reduce `maxBrowsers` in config
- Monitor `GET /stats` for leaked sessions
- Ensure client calls `/session/close` explicitly

### Bot Detection (403 Errors)
Server auto-escalates stealth on 403/429. If still blocked:
1. Check response headers in logs
2. Add site to `StealthManager` exception list
3. Implement request retry with exponential backoff (client-side)

### Performance Degradation
1. Check `GET /stats` for session count
2. Monitor memory usage
3. Verify cleanup interval is working (5min cycles)
4. Consider horizontal scaling with load balancer

## Security Best Practices

### API Access Control
Implement authentication before production:

```typescript
// In server.ts middleware
app.use((req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token || !verifyToken(token)) {
    res.status(401).json({ ok: false, e: 'Unauthorized' });
    return;
  }
  next();
});
```

### Rate Limiting
Use express-rate-limit for abuse prevention:

```typescript
import rateLimit from 'express-rate-limit';

const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100  // 100 requests per minute
});

app.use('/tool', limiter);
app.use('/workflow', limiter);
```

### Network Security
- Deploy behind VPC/security groups
- Use HTTPS (reverse proxy with TLS)
- Validate input in tool params
- Sanitize user scripts in `evaluate()` tool

## Horizontal Scaling

### Session State Distribution
For multi-instance deployments, consider Redis-backed sessions:

```typescript
// Pseudo-code
const redis = new Redis(process.env.REDIS_URL);
const sessionStore = new RedisStore({ client: redis });

// Sessions persist across instances
const { sessionId } = await getOrCreateSessionFromStore(sessionStore);
```

### Load Distribution
Use round-robin DNS or load balancer to distribute `/tool` and `/workflow` requests across instances.

---

**Ready to deploy?** Start with single EC2/DigitalOcean instance, then scale horizontally as traffic grows.
