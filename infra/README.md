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

## Where every value goes
Three places, never mixed up. Secrets are typed into these places directly, never into chats or commits.

| Place | File / screen | Values |
|---|---|---|
| **Laptop** | repo `.env` (template `.env.example`, section 1) | `LLM_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`, `ELEVENLABS_API_KEY`, `ELEVENLABS_AGENT_ID`, `PUBLIC_MCP_URL` (set by `pnpm voice:up`) |
| **Server** | `~/Khaos/.env` on the EC2 box (template `.env.aws.example`) | `DOMAIN`, `POSTGRES_PASSWORD` + `LAB_TOKEN` (`openssl rand -hex 16` / `-hex 12`), `ANTHROPIC_API_KEY`, `ELEVENLABS_API_KEY`, `ELEVENLABS_AGENT_ID`, `HUB_MAINTAINERS`, later `GITHUB_CLIENT_ID` + `GITHUB_CLIENT_SECRET` |
| **GitHub** | repo → Settings → Secrets and variables → Actions | secret `AWS_DEPLOY_ROLE_ARN`; variables `DEPLOY_ENABLED`, `EC2_INSTANCE_ID`, `APP_DOMAIN`, optional `AWS_REGION` (default `ap-south-1`), `SERVER_REPO_DIR` (default `/home/ubuntu/Khaos`) |

GitHub never holds the app's own keys: the server keeps them in its `.env`, and CI/CD only tells the server to update.

## CI/CD (GitHub Actions)
- **CI** (`.github/workflows/ci.yml`, every push and pull request): typecheck, all tests (with Postgres), wHACKiest tests.
- **README** (`readme.yml`): refreshes the generated README sections.
- **CD** (`deploy.yml`): after **ci passes on `main`** (or "Run workflow" by hand), the server runs `git pull` +
  `./infra/deploy.sh up`, then every public URL is health-checked. It signs in to AWS with **OIDC** (short-lived, no AWS
  keys in GitHub) and reaches the box through **SSM Run Command** (no SSH port open to the internet). It is skipped
  until `DEPLOY_ENABLED=true`, so it is safe before the box exists.

One-time setup (AWS account owner, about 15 minutes):
1. **Instance role for SSM:** IAM → Roles → Create role → AWS service **EC2** → policy **AmazonSSMManagedInstanceCore** →
   name `mcpify-ec2-ssm`. EC2 → the instance → Actions → Security → **Modify IAM role** → `mcpify-ec2-ssm`.
   (Ubuntu 24.04 has the SSM agent; after a minute the instance shows under Systems Manager → Fleet Manager.)
2. **GitHub as an identity provider:** IAM → Identity providers → Add → OpenID Connect →
   URL `https://token.actions.githubusercontent.com`, audience `sts.amazonaws.com`.
3. **Deploy role:** IAM → Roles → Create role → Web identity → that provider, audience `sts.amazonaws.com` →
   name `mcpify-github-deploy`. Set its **trust policy** to (replace `<ACCOUNT_ID>`):
   ```json
   {"Version": "2012-10-17", "Statement": [{"Effect": "Allow",
     "Principal": {"Federated": "arn:aws:iam::<ACCOUNT_ID>:oidc-provider/token.actions.githubusercontent.com"},
     "Action": "sts:AssumeRoleWithWebIdentity",
     "Condition": {"StringEquals": {"token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
                                    "token.actions.githubusercontent.com:sub": [
                                      "repo:RohanNK86@188034132/Khaos@1469088205:ref:refs/heads/main",
                                      "repo:RohanNK86/Khaos:ref:refs/heads/main"]}}}]}
   ```
   This repo sends GitHub's *immutable* subject (owner and repo ids after `@`); the second line is the classic form.
   Check yours with `gh api repos/RohanNK86/Khaos/actions/oidc/customization/sub` (`sub_claim_prefix`). A wrong `sub`
   fails the deploy with "Not authorized to perform sts:AssumeRoleWithWebIdentity".
   Then add this **inline permission policy** (replace `<REGION>`, `<ACCOUNT_ID>` and `<INSTANCE_ID>`):
   ```json
   {"Version": "2012-10-17", "Statement": [
     {"Effect": "Allow", "Action": "ssm:SendCommand", "Resource": [
       "arn:aws:ec2:<REGION>:<ACCOUNT_ID>:instance/<INSTANCE_ID>",
       "arn:aws:ssm:<REGION>::document/AWS-RunShellScript"]},
     {"Effect": "Allow", "Action": ["ssm:GetCommandInvocation", "ssm:ListCommandInvocations"], "Resource": "*"}]}
   ```
4. **GitHub:** repo → Settings → Secrets and variables → Actions:
   secret `AWS_DEPLOY_ROLE_ARN` = the role's ARN; variables `EC2_INSTANCE_ID` = `i-…`, `APP_DOMAIN` = the server's
   `DOMAIN`, `DEPLOY_ENABLED` = `true`, and `AWS_REGION` when the box is not in `ap-south-1` (ours: `ap-southeast-2`).
5. **Test:** Actions → deploy → **Run workflow**. Green = the box pulled `main`, rebuilt and every URL answered 200.

Changing the domain later (e.g. sslip.io → your own): update `DOMAIN` in the server `.env`, run `./infra/deploy.sh up`,
then `./infra/deploy.sh reset` and `./infra/deploy.sh repoint` (saved tools, incl. Hub community tools, move to the new
portal addresses), and set the `APP_DOMAIN` variable to the same value.

## Cost
t3.large in Mumbai ≈ $0.09/hour (≈ $2.15/day), disk ≈ $2.5/month, public IP ≈ $3.6/month. **Stop** the instance
between sessions (EC2 → Instance state → Stop), **terminate** it after the hackathon.

## Fallback: localhost
Nothing in the laptop setup changed: `docker compose up -d`, `pnpm demo`, `pnpm --filter @mcpify/dashboard dev`.
For a quick public MCP URL without AWS: `pnpm tunnel` (prints a temporary `https://….trycloudflare.com/mcp`).

## Later (optional)
Bedrock instead of the Claude API (`LLM_PROVIDER=bedrock`, `AWS_REGION`, an instance role), KMS for receipt signing
(`SIGNER=kms`, `KMS_KEY_ID`), S3 for blobs (`S3_BUCKET`).
