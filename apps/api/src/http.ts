import type { FastifyError, FastifyInstance } from "fastify";
import { z } from "zod";

/** An error with an HTTP status; rendered as `{ error, details? }`. */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new HttpError(404, `${what} not found`);
/*
 * A 404 error for a resource that was not found.
OKAY EC2 DONE NEXT NEXT AL TECHNCL FASIBILLTY ND REALIBILTY I NED TO EXOOAIN WIGIVE AL NOT IN LEGHT A SHRT BUT KEY WORS







9:54 PM





Use these short points after saying “EC2 deployment is done”:
Technical feasibility
- EC2 Ubuntu server — stable cloud host
- Docker containers — API, MCP, dashboard, portals run separately
- Elastic IP + domain — fixed public access
- HTTPS / TLS — secure website access
- Amazon Bedrock — managed Claude AI, no model hosting
- S3 storage — web-recording JSON, evidence, receipts
- PostgreSQL / RDS roadmap — workflow and audit data
- MCP architecture — AI safely uses verified website tools
- Voice + WhatsApp + web — multi-channel access
- Self-healing — detects small website layout changes
Reliability
- Docker restart policy — service restarts if it crashes
- Health checks — detects unhealthy services
- Watchdog every 5 minutes — fake-data dry-run checks
- Rules first, LLM second — safe repair approach
- Sandbox validation — test a repair before applying
- Human approval — no blind form submission
- Audit trail — every action and receipt is recorded
- S3 backup — evidence is stored separately
- CloudWatch logs — error monitoring and alerts
- IAM permissions — secure access, no exposed keys
Scaling roadmap
- Today: EC2 + Docker — fast, low-cost hackathon deployment
- Next: Load Balancer + ECS Auto Scaling — handles many users
- Database: RDS Multi-AZ — stronger availability
- Storage: S3 — durable, scalable records
Say this:
“Our current EC2 deployment proves the system works in the cloud. Docker gives us isolated services, Bedrock provides managed AI, S3 stores evidence, and the Watchdog checks workflows every five minutes. For production scale, we can add AWS Load Balancer and ECS Auto Scaling without changing the core KhaOS product.”


    
9:54 PM








what kind off te docker images we are storing in the ECR







10:01 PM





In ECR, we store the KhaOS application Docker image—not user data.

For the current project, one built image can run different services using different startup commands:
khaos-app:latest
The same image contains the Node.js app code and dependencies, and ECS/EC2 starts it as:
- API service — backend, self-healing, Watchdog, database access
- MCP service — AI tool endpoint
- Dashboard service — admin/user web interface
- Portal service — demo scholarship, fees, and bus-pass portals
- Voice service — ElevenLabs voice integration, if enabled
So ECR stores:
Source code + Node.js runtime + pnpm dependencies + compiled frontend/backend
ECR does not store:
- user applications
- secrets/API keys
- database records
- web-recording JSON
- receipts
Those belong in:
 */
/** Validate an external input with a Zod schema; 400 with the issues on failure. */
export function parse<S extends z.ZodType>(schema: S, value: unknown, what = "request body"): z.infer<S> {
  const r = schema.safeParse(value);
  if (!r.success) throw new HttpError(400, `invalid ${what}`, r.error.issues);
  return r.data;
}

export const IdParams = z.object({ id: z.string().min(1) });
export const Limit = z.coerce.number().int().min(1).max(500).default(50);

/** Uniform `{ error, details }` responses for every failure. */
export function installErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((err: FastifyError | HttpError, req, reply) => {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    if (status >= 500) req.log.error(err);
    const details = err instanceof HttpError ? err.details : undefined;
    void reply.status(status).send({ error: status >= 500 && !(err instanceof HttpError) ? "internal error" : err.message, ...(details !== undefined ? { details } : {}) });
  });
  app.setNotFoundHandler((req, reply) => {
    void reply.status(404).send({ error: `no route ${req.method} ${req.url}` });
  });
}

/** The value, or a 404 for `what`. */
export function found<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw notFound(what);
  return value;
}
