#!/usr/bin/env node
// wHACKiest README generator: understands what a repo is about and writes a README that fits it.
//
//   node tools/whackiest/readme.mjs                write/update README.md in the current repo
//   node tools/whackiest/readme.mjs --check        exit 1 if README.md is out of date (CI gate)
//   node tools/whackiest/readme.mjs --dry-run      print the result instead of writing
//   node tools/whackiest/readme.mjs --profile      print the detected project profile as JSON
//   options: --root <dir>  --out <file>  --force (ignore the up-to-date check)  --no-ai
//
// Optional `.whackiest.json` in the repo root:
//   { "problemStatement": "docs/PROBLEM.md" | "<text>", "category": "fintech", "title": "...",
//     "description": "...", "readme": "README.md" }
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildProfile, CATEGORIES } from './lib/profile.mjs';
import { mergeReadme, planSections, profileHash, readMeta, renderSections } from './lib/render.mjs';
import { aiAvailable, askJson } from './lib/llm.mjs';

function parseArgs(argv) {
  const opts = { check: false, dryRun: false, force: false, ai: true, profile: false, root: null, out: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--check') opts.check = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--force') opts.force = true;
    else if (a === '--no-ai') opts.ai = false;
    else if (a === '--profile') opts.profile = true;
    else if (a === '--root') opts.root = argv[++i];
    else if (a === '--out') opts.out = argv[++i];
    else throw new Error(`unknown option ${a}`);
  }
  return opts;
}

function gitRoot() {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return process.cwd();
  }
}

function loadConfig(root) {
  const p = join(root, '.whackiest.json');
  if (!existsSync(p)) return {};
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch (err) {
    throw new Error(`.whackiest.json is not valid JSON: ${err.message}`);
  }
}

async function aiProse(profile, readme, sections) {
  const facts = {
    title: profile.title,
    description: profile.description,
    categories: profile.categories,
    technologies: profile.technologies,
    languages: profile.languages,
    components: profile.components.map(({ name, dir, description }) => ({ name, dir, description })),
    integrations: profile.integrations,
    ai: profile.ai,
    fintech: profile.fintech,
    security: profile.security,
    envVarNames: profile.env.map((e) => e.name),
  };
  const res = await askJson({
    system:
      'You write the narrative parts of a project README. Use only facts present in the material you are given: never invent features, numbers, metrics, URLs or claims. ' +
      'Plain, specific, active voice; no marketing filler. Markdown allowed inside fields; no top-level headings. Return an empty string for any field the material cannot support.',
    prompt:
      `Project category: ${CATEGORIES[profile.categories.primary]?.label} (secondary: ${profile.categories.secondary.join(', ') || 'none'}).\n` +
      `README sections planned: ${sections.join(', ')}.\n\n` +
      `## Problem statement (${profile.problem.source ?? 'none'})\n${profile.problem.text.slice(0, 6000)}\n\n` +
      `## Detected facts\n${JSON.stringify(facts).slice(0, 12000)}\n\n` +
      `## Existing README (human-written; stay consistent with it)\n${readme.slice(0, 6000)}`,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['tagline', 'overview', 'features', 'impact', 'use_case', 'transactions', 'security', 'models'],
      properties: {
        tagline: { type: 'string', description: 'one sentence, under 20 words' },
        overview: { type: 'string', description: 'one or two short paragraphs: what it is, for whom, why it matters' },
        features: {
          type: 'array',
          items: { type: 'object', additionalProperties: false, required: ['name', 'description'], properties: { name: { type: 'string' }, description: { type: 'string' } } },
        },
        impact: { type: 'string', description: 'who it serves and how (civic / health projects)' },
        use_case: { type: 'string', description: 'financial use case (fintech only)' },
        transactions: { type: 'string', description: 'transaction workflow as numbered steps (fintech only)' },
        security: { type: 'string', description: 'security / privacy considerations grounded in the material' },
        models: { type: 'string', description: 'what the AI models are used for (AI projects only)' },
      },
    },
    maxTokens: 6000,
  });
  if (!res) return {};
  const nonEmpty = (s) => (typeof s === 'string' && s.trim() ? s.trim() : undefined);
  return {
    tagline: nonEmpty(res.tagline),
    overview: nonEmpty(res.overview),
    features: (res.features ?? []).filter((f) => f.name && f.description),
    sections: { impact: nonEmpty(res.impact), 'use-case': nonEmpty(res.use_case), transactions: nonEmpty(res.transactions), security: nonEmpty(res.security), models: nonEmpty(res.models) },
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const root = resolve(opts.root ?? gitRoot());
  const config = loadConfig(root);
  const outPath = join(root, opts.out ?? config.readme ?? 'README.md');
  const profile = buildProfile(root, config);
  if (opts.profile) {
    console.log(JSON.stringify(profile, null, 2));
    return 0;
  }

  const existing = existsSync(outPath) ? readFileSync(outPath, 'utf8').replace(/\r\n?/g, '\n') : '';
  const hash = profileHash(profile);
  const upToDate = readMeta(existing) === hash;
  if (opts.check) {
    console.error(upToDate ? 'README is up to date.' : 'README is out of date: run `node tools/whackiest/readme.mjs`.');
    return upToDate ? 0 : 1;
  }
  if (upToDate && !opts.force) {
    console.error(`README is up to date (profile ${hash}); nothing to do. Use --force to regenerate.`);
    return 0;
  }

  const planned = planSections(profile);
  const prose = opts.ai && aiAvailable() ? await aiProse(profile, existing, planned) : {};
  const sections = renderSections(profile, prose);
  const next = mergeReadme(existing, sections, { title: profile.title, tagline: prose.tagline ?? profile.description, hash });

  const cats = [profile.categories.primary, ...profile.categories.secondary].map((c) => CATEGORIES[c]?.label ?? c).join(' + ');
  console.error(`Project: ${profile.title} · ${cats} · ${sections.length} sections planned${prose.overview ? ' · prose by Claude' : ' · heuristic prose'}`);
  if (opts.dryRun) {
    process.stdout.write(next);
    return 0;
  }
  if (next === existing) {
    console.error('README unchanged.');
    return 0;
  }
  writeFileSync(outPath, next);
  console.error(`Wrote ${outPath}`);
  return 0;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(`wHACKiest README: ${err.message}`);
    process.exit(2);
  },
);
