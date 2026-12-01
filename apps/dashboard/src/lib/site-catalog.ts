/** Server-only: the per-website catalog (§22) from `GET /sites/:id/catalog`, or composed from the tool list on mock data. */
import { mcpToolName, type Site, type SiteCatalog, type Tool } from "@mcpify/contracts";
import { hub } from "./hub";
import type { DataSource } from "./source";

function safeName(site: Site, tool: Tool): string {
  try {
    return mcpToolName(site, tool);
  } catch {
    return `${site.slug}__${tool.name}`;
  }
}

/** Mock data (or an older API) has no Hub: official tools only. */
function fromTools(site: Site, tools: Tool[]): SiteCatalog {
  return { site, official: tools.filter((t) => t.siteId === site.id).map((tool) => ({ tool, mcpName: safeName(site, tool) })), community: [] };
}

export async function siteCatalog(source: DataSource, site: Site, tools?: Tool[]): Promise<SiteCatalog> {
  if (!source.mock) {
    const live = await hub.catalog(site.id).catch(() => undefined);
    if (live) return live;
  }
  return fromTools(site, tools ?? (await source.client.listTools({ siteId: site.id })));
}
