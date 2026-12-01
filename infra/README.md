# Deploying MCPify on AWS (one EC2 box)

Everything runs on one EC2 instance with Docker Compose: Postgres, API, MCP server, the 3 demo portals, the dashboard
and Caddy (automatic HTTPS). **Laptops are not affected**: if the deployment fails, run `pnpm demo` locally as before.

What the deploy does differently from a laptop (all in `infra/docker-compose.prod.yml`, nothing to edit):
- every public URL comes from `DOMAIN` (`api.`, `mcp.`, `app.`, `hub.`, `scholarship.`, `fees.`, `buspass.`, `shop.`);
- the MCPify Hub is its own site at `https://hub.<DOMAIN>` (`HUB_HOST`): `/` shows the Hub with its own header, owner
  pages redirect to `https://app.<DOMAIN>`; the Hub sign-in cookie is shared by both (`HUB_COOKIE_DOMAIN`);
- the seeded tools point at `https://scholarship.<DOMAIN>` etc. instead of `localhost:5101-5104` (`PORTAL_*_URL`);
- the Human Seal uses `app.<DOMAIN>` (passkeys need HTTPS; register again there on each laptop);
- Hub sign-in by name is off (`HUB_DEV_LOGIN=0`): use GitHub sign-in (step 8);
- Claude calls are capped per day (`LLM_DAILY_CALL_LIMIT`, default 300); past it the non-AI fallbacks answer;
- the watchdog checks every 5 minutes; voice is optional (`--profile voice`).

## Steps
1. **Domain.** Buy one (e.g. `.xyz`), or use the free `<ip-with-dashes>.sslip.io` (no DNS needed; set it after step 3).
2. **Server.** AWS Console → region **Mumbai (ap-south-1)** → EC2 → Launch instance: Ubuntu 24.04, **t3.large**,
   new key pair `mcpify.pem`, security group: SSH from *My IP*, HTTP + HTTPS from anywhere, **30 GB gp3**.
3. **Fixed IP.** EC2 → Elastic IPs → Allocate → Associate with the instance.
4. **DNS** (skip for sslip.io): A record `*` (or `api`, `mcp`, `app`, `hub`, `voice`, `scholarship`, `fees`, `buspass`, `shop`) → the Elastic IP.
5. **Install.**
   ```bash
   chmod 400 mcpify.pem && ssh -i mcpify.pem ubuntu@<IP>
   sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2 git
   git clone https://github.com/RohanNK86/Khaos.git && cd Khaos     # private repo: https://<read-only token>@github.com/...
   ```
6. **Configure.** `cp .env.aws.example .env && nano .env`: `DOMAIN`, `POSTGRES_PASSWORD` and `LAB_TOKEN`
   (`openssl rand -hex 16`), optionally `ANTHROPIC_API_KEY`. Never commit this file.
7. **Start.** `./infra/deploy.sh up` (first build 10-15 min), then `./infra/deploy.sh status`: every URL should say 200.
8. **Hub sign-in.** github.com → Settings → Developer settings → OAuth Apps → New: homepage `https://hub.<DOMAIN>`,
   callback `https://api.<DOMAIN>/hub/auth/github/callback`. Put `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`,
   `HUB_MAINTAINERS=<your logins>` into `.env`, then `./infra/deploy.sh up` again.
9. **Use it.**
   - Dashboard `https://app.<DOMAIN>` (Human Seal: `/seal/setup` once per laptop), live view `https://mcp.<DOMAIN>/`.
   - Hub `https://hub.<DOMAIN>` (community tools; "For website owners →" links back to the dashboard).
     Every website's tools: `https://app.<DOMAIN>/sites` (owners) and `https://hub.<DOMAIN>/hub/sites` (everyone).
   - Claude: `claude mcp add --transport http mcpify https://mcp.<DOMAIN>/mcp`
   - Extension for the deployed portals (on a laptop):
     `MCPIFY_DEMO_ORIGINS=https://scholarship.<DOMAIN>,https://fees.<DOMAIN>,https://buspass.<DOMAIN>,https://shop.<DOMAIN> MCPIFY_API_BASE=https://api.<DOMAIN> pnpm --filter @mcpify/extension build`
     then Load unpacked `apps/extension/dist`. (A normal build stays on localhost.)

## Day to day (on the server)
`./infra/deploy.sh status | logs | reset | hub-demo | update | down`: `reset` puts the demo tools back to v1 before a rehearsal;
`hub-demo` (once) fills the Hub with 6 fictional users, 5 community tools (real health checks) and Q&A; add `meera` to
`HUB_MAINTAINERS` first if the two read-only tools should show as verified;
`update` pulls the latest `main` and rebuilds.

## Cost
t3.large in Mumbai ≈ $0.09/hour (≈ $2.15/day), disk ≈ $2.5/month, public IP ≈ $3.6/month. **Stop** the instance
between sessions (EC2 → Instance state → Stop), **terminate** it after the hackathon.

## Fallback: localhost
Nothing in the laptop setup changed: `docker compose up -d`, `pnpm demo`, `pnpm --filter @mcpify/dashboard dev`.
For a quick public MCP URL without AWS: `pnpm tunnel` (prints a temporary `https://….trycloudflare.com/mcp`).

## Later (optional)
Bedrock instead of the Claude API (`LLM_PROVIDER=bedrock`, `AWS_REGION`, an instance role), KMS for receipt signing
(`SIGNER=kms`, `KMS_KEY_ID`), S3 for blobs (`S3_BUCKET`).
