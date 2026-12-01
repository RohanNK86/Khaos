/** Server-only: the repo's demo fixtures (synthetic personas, cascades, listing-only schemes, golden tools). */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { CascadeSchema, ToolSchema, type Cascade, type Tool } from "@mcpify/contracts";
import { parsePersonas, parseSchemes, type Persona, type SchemeListing } from "@mcpify/autopilot";

/** The repo root: the nearest folder above the working directory that has fixtures/personas.json. */
function fixturesDir(): string | undefined {
  let dir = process.env.MCPIFY_ROOT ?? process.cwd();
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(dir, "fixtures", "personas.json"))) return join(dir, "fixtures");
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return undefined;
}

const read = (file: string): unknown => {
  const dir = fixturesDir();
  if (!dir || !existsSync(join(dir, file))) return undefined;
  return JSON.parse(readFileSync(join(dir, file), "utf8"));
};

export function personas(): Persona[] {
  const json = read("personas.json");
  return json ? parsePersonas(json) : [];
}

export function schemes(): SchemeListing[] {
  const json = read("schemes.json");
  return json ? parseSchemes(json) : [];
}

export function cascades(): Cascade[] {
  const dir = fixturesDir();
  if (!dir || !existsSync(join(dir, "cascades"))) return [];
  return readdirSync(join(dir, "cascades")).filter((f) => f.endsWith(".json")).map((f) => CascadeSchema.parse(read(`cascades/${f}`)));
}

export function fixtureTools(): Tool[] {
  const dir = fixturesDir();
  if (!dir) return [];
  return readdirSync(join(dir, "tools")).filter((f) => f.endsWith(".json")).map((f) => ToolSchema.parse(read(`tools/${f}`)));
}
