/** Per-website catalog + "Add to my website" (adopting a Hub tool), 01-CONTRACTS §22. */
import { z } from "zod";
import { HubListingViewSchema } from "./hub.js";
import { SiteSchema, ToolSchema, type Tool } from "./schemas.js";

/** `Tool.createdFrom` of an official tool adopted from the Hub: `hub:<hubToolId>`. */
export const ADOPTED_PREFIX = "hub:";

export const adoptedCreatedFrom = (hubToolId: string): string => `${ADOPTED_PREFIX}${hubToolId}`;

/** The Hub tool an official tool was adopted from, if any. */
export function adoptedFrom(tool: Pick<Tool, "createdFrom">): string | undefined {
  return tool.createdFrom?.startsWith(ADOPTED_PREFIX) ? tool.createdFrom.slice(ADOPTED_PREFIX.length) : undefined;
}

/** POST /hub/tools/:id/adopt: the site the owner adds the tool to (must be the site it was recorded on). */
export const AdoptBodySchema = z.object({ siteId: z.string().min(1) });

export const CatalogOfficialSchema = z.object({
  tool: ToolSchema,
  /** The name agents see on the main MCP endpoint (`mcpToolName`). */
  mcpName: z.string(),
  /** Hub tool id when the owner adopted it from the Hub. */
  adoptedFrom: z.string().optional(),
});

/** GET /sites/:id/catalog: every MCP tool of one website. */
export const SiteCatalogSchema = z.object({
  site: SiteSchema,
  /** Latest version of every official tool (any status; only `approved` ones are served to agents). */
  official: z.array(CatalogOfficialSchema),
  /** Community (Hub) tools recorded for this site. */
  community: z.array(HubListingViewSchema),
});

export const AdoptResultSchema = z.object({ tool: ToolSchema, listing: HubListingViewSchema });

export type AdoptBody = z.infer<typeof AdoptBodySchema>;
export type CatalogOfficial = z.infer<typeof CatalogOfficialSchema>;
export type SiteCatalog = z.infer<typeof SiteCatalogSchema>;
export type AdoptResult = z.infer<typeof AdoptResultSchema>;
