import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { radar } from "@mcpify/autopilot";
import type { Ctx } from "../context.js";
import { IdParams, parse } from "../http.js";

const Details = z.record(z.string().max(64), z.string().max(500));

/** Radar and life-event cascades (01-CONTRACTS §21). */
export function autopilotRoutes(app: FastifyInstance, { store, cascades, schemes, watchdog }: Ctx): void {
  /** Portal Weather: latest canary health per approved tool. */
  app.get("/watchdog", async () => watchdog.list());
  /** Run the canary now (dry runs only), for one tool or all of them. */
  app.post("/watchdog/check", async (req) => watchdog.check(parse(z.object({ toolId: z.string().optional() }), req.body ?? {}).toolId));

  /**
   * PRIVACY: `details` are a person's own data. They are used for this answer only:
   * never logged, never stored, never sent to a model.
   */
  app.post("/radar", async (req) => {
    const { details } = parse(z.object({ details: Details }), req.body);
    return radar(details, await store.listOfficialTools({ status: "approved" }), new Date(), schemes);
  });

  app.get("/cascades", async () => cascades.list());

  app.post("/cascades/match", async (req) => cascades.match(parse(z.object({ text: z.string().min(1).max(500) }), req.body).text));

  app.post("/cascades/:id/start", async (req) => {
    const { id } = parse(IdParams, req.params, "params");
    const body = parse(z.object({ details: Details.default({}), dryRun: z.boolean().default(false) }), req.body ?? {});
    return cascades.start(id, body.details, body.dryRun);
  });

  app.get("/cascades/runs/:id", async (req) => cascades.get(parse(IdParams, req.params, "params").id));

  app.post("/cascades/runs/:id/continue", async (req) => {
    const { id } = parse(IdParams, req.params, "params");
    return cascades.continueWith(id, parse(z.object({ details: Details }), req.body).details);
  });
}
