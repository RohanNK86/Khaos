// Builds the unpacked MV3 extension into dist/ (or another outdir for tests).
import { build } from "esbuild";
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

/** IN_PAGE_JS from the engine, inlined into the content script as code (no eval). */
async function inPageSource() {
  const file = createRequire(import.meta.url).resolve("@mcpify/engine/in-page");
  const out = await build({ entryPoints: [file], format: "esm", write: false, logLevel: "silent" });
  const mod = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
  return mod.IN_PAGE_JS;
}

function inPagePlugin(src) {
  return {
    name: "mcpify-in-page",
    setup(b) {
      b.onResolve({ filter: /^mcpify:in-page$/ }, () => ({ path: "in-page", namespace: "mcpify" }));
      b.onLoad({ filter: /.*/, namespace: "mcpify" }, () => ({
        contents: `export const installInPage = (window) => { const document = window.document; return ${src}; };`,
        loader: "js",
      }));
    },
  };
}

/** Comma-separated env list (e.g. MCPIFY_DEMO_ORIGINS=https://scholarship.x.xyz,https://fees.x.xyz). */
function envList(name) {
  return (process.env[name] ?? "").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
}

/**
 * @param {{ outdir?: string, extraDemoOrigins?: string[], minify?: boolean }} opts
 * extraDemoOrigins: test builds (random-port portals) and deployed demo portals (env MCPIFY_DEMO_ORIGINS).
 * apiBase: the API the panel uses until changed in Settings (env MCPIFY_API_BASE; default http://localhost:4000).
 */
export async function buildExtension({ outdir = here("./dist"), extraDemoOrigins = envList("MCPIFY_DEMO_ORIGINS"), minify = true, apiBase = process.env.MCPIFY_API_BASE || "" } = {}) {
  await rm(outdir, { recursive: true, force: true });
  await mkdir(join(outdir, "files"), { recursive: true });
  await build({
    entryPoints: { background: here("./src/background.ts"), sidepanel: here("./src/sidepanel.ts"), content: here("./src/content.ts") },
    outdir, bundle: true, format: "iife", platform: "browser", target: "chrome120", minify, sourcemap: false,
    define: { __MCPIFY_EXTRA_DEMO_ORIGINS__: JSON.stringify(extraDemoOrigins), __MCPIFY_DEFAULT_API__: JSON.stringify(apiBase) },
    plugins: [inPagePlugin(await inPageSource())],
    logLevel: "warning",
  });
  for (const f of ["sidepanel.html", "sidepanel.css"]) await copyFile(here(`./static/${f}`), join(outdir, f));
  // Deployed demo portals (env MCPIFY_DEMO_ORIGINS) get the same host access as the localhost portals.
  const manifest = JSON.parse(await readFile(here("./static/manifest.json"), "utf8"));
  const deployed = envList("MCPIFY_DEMO_ORIGINS").map((o) => `${o}/*`);
  manifest.host_permissions = [...new Set([...(manifest.host_permissions ?? []), ...deployed])];
  await writeFile(join(outdir, "manifest.json"), JSON.stringify(manifest, null, 2));
  // Demo sample files for upload steps (fixtures/files): no personal data.
  const files = here("../../fixtures/files/");
  for (const f of await readdir(files)) await copyFile(join(files, f), join(outdir, "files", f));
  return outdir;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(`built ${await buildExtension()}`);
