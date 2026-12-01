// Renders a README from a project profile, picking sections by project category, and merges it
// into an existing README without overwriting what people wrote.
//
// Generated sections live between <!-- whackiest:begin <id> --> and <!-- whackiest:end <id> -->.
// Everything outside those markers is human-owned and is never changed. A generated section is
// left out when a human-written section already covers the same topic.
import { createHash } from 'node:crypto';
import { CATEGORIES } from './profile.mjs';

export const GENERATOR_VERSION = '1';

const BLUEPRINTS = {
  'ai-ml': ['overview', 'problem', 'features', 'models', 'datasets', 'evaluation', 'architecture', 'tech', 'installation', 'usage', 'configuration', 'testing', 'structure'],
  fintech: ['overview', 'problem', 'use-case', 'transactions', 'security', 'features', 'architecture', 'tech', 'installation', 'usage', 'configuration', 'testing', 'deployment'],
  'web-app': ['overview', 'problem', 'features', 'architecture', 'tech', 'installation', 'usage', 'configuration', 'deployment', 'testing', 'structure'],
  'developer-tool': ['overview', 'problem', 'installation', 'commands', 'integrations', 'configuration', 'architecture', 'tech', 'testing', 'structure'],
  'civic-tech': ['overview', 'problem', 'impact', 'features', 'architecture', 'tech', 'installation', 'usage', 'security', 'configuration', 'testing'],
  healthtech: ['overview', 'problem', 'impact', 'features', 'security', 'architecture', 'tech', 'installation', 'usage', 'configuration', 'testing'],
};
// Distinctive sections a *secondary* category contributes.
const EXTRAS = {
  'ai-ml': ['models', 'evaluation'],
  fintech: ['transactions', 'security'],
  'developer-tool': ['commands', 'integrations'],
  'civic-tech': ['impact', 'security'],
  healthtech: ['security'],
  'web-app': ['features', 'architecture'],
};
const DEFAULT_BLUEPRINT = BLUEPRINTS['web-app'];

// title + regex of human headings that already cover the topic
const SECTIONS = {
  glance: ['At a glance', /at a glance|tl;?dr|summary/],
  overview: ['Overview', /overview|about|introduction|what is/],
  problem: ['Problem statement', /problem|motivation|^why/],
  impact: ['Who it serves', /impact|who it|audience|users|beneficiar/],
  'use-case': ['Financial use case', /use case|financial/],
  transactions: ['Transaction workflow', /transaction|payment flow|money flow/],
  features: ['Features', /features|capabilit|what it does|the solution|solution/],
  models: ['Models', /^models?$|^ai\b|llm|model card/],
  datasets: ['Datasets', /datasets?|^data$/],
  evaluation: ['Evaluation metrics', /evaluation|metrics|benchmark|results/],
  architecture: ['Architecture', /^architecture|components|packages|modules|system design/],
  tech: ['Tech stack', /tech|stack|built with|technolog/],
  installation: ['Installation', /install|getting started|set ?up|quick ?start|run it/],
  usage: ['Usage', /usage|how to use|running|run it/],
  commands: ['Commands', /commands|scripts|cli/],
  integrations: ['Integrations', /integrations?/],
  configuration: ['Configuration', /config|environment|env var/],
  security: ['Security considerations', /security|privacy|responsible|safety/],
  testing: ['Testing', /test/],
  deployment: ['Deployment', /deploy|hosting/],
  structure: ['Project structure', /structure|layout|repo map|folder/],
  license: ['License', /licen[cs]e/],
};
const TRAILING_HUMAN = /licen[cs]e|team|contribut|acknowledg|credits|authors|contact/i;

/** Which sections this project gets, in order. */
export function planSections(profile) {
  const { primary, secondary } = profile.categories;
  const ids = ['glance', ...(BLUEPRINTS[primary] ?? DEFAULT_BLUEPRINT)];
  for (const s of secondary) for (const extra of EXTRAS[s] ?? []) if (!ids.includes(extra)) ids.splice(ids.length - 1, 0, extra);
  ids.push('license');
  return ids;
}

/** @returns {{id:string, title:string, body:string}[]} */
export function renderSections(profile, prose = {}) {
  return planSections(profile)
    .map((id) => ({ id, title: SECTIONS[id][0], body: RENDER[id](profile, prose)?.trim() }))
    .filter((s) => s.body);
}

export function profileHash(profile) {
  return createHash('sha256').update(GENERATOR_VERSION + JSON.stringify(profile)).digest('hex').slice(0, 12);
}

// ---------- merge ----------

const BEGIN = (id) => `<!-- whackiest:begin ${id} -->`;
const END = (id) => `<!-- whackiest:end ${id} -->`;
const BLOCK_RE = /<!-- whackiest:begin ([\w-]+) -->[\s\S]*?<!-- whackiest:end \1 -->\n?/g;
const META_RE = /<!-- whackiest:meta [^>]*-->\n?/g;

const block = (s) => `${BEGIN(s.id)}\n## ${s.title}\n\n${s.body}\n${END(s.id)}\n`;

export function readMeta(readme) {
  const m = /<!-- whackiest:meta profile=(\w+)/.exec(readme ?? '');
  return m ? m[1] : null;
}

/**
 * @param {string} existing current README ('' if none)
 * @param {{id:string,title:string,body:string}[]} sections
 * @param {{title:string, tagline?:string, hash:string}} head
 */
export function mergeReadme(existing, sections, head) {
  const meta = `<!-- whackiest:meta profile=${head.hash} generator=v${GENERATOR_VERSION} · sections between whackiest:begin/end markers are regenerated; edit outside them, or delete a section's markers to own it -->\n`;
  if (!existing.trim()) {
    const intro = `# ${head.title}\n\n${head.tagline ? `> ${head.tagline}\n\n` : ''}`;
    return `${intro}${sections.map(block).join('\n')}\n${meta}`;
  }

  const humanOnly = existing.replace(BLOCK_RE, '').replace(META_RE, '');
  const humanHeadings = [...humanOnly.matchAll(/^#{2,3}\s+(.+)$/gm)].map((m) => m[1].replace(/[*_`]/g, '').trim().toLowerCase());
  const intro = humanOnly.split(/^##\s/m)[0].replace(/^#\s.*$/m, '');
  const hasIntro = intro.split('\n').some((l) => /^[A-Za-z*>_[]/.test(l.trim()) && l.trim().length > 20);
  const covered = (id) =>
    (id === 'overview' && hasIntro) || (id !== 'glance' && humanHeadings.some((h) => SECTIONS[id][1].test(h)));
  const wanted = sections.filter((s) => !covered(s.id));
  const byId = new Map(wanted.map((s) => [s.id, s]));

  // 1. refresh or drop blocks that already exist
  const present = new Set();
  let out = existing.replace(META_RE, '').replace(BLOCK_RE, (_m, id) => {
    const s = byId.get(id);
    if (!s) return '';
    present.add(id);
    return block(s);
  });

  // 2. add new blocks: glance right after the intro, the rest before trailing human sections
  const missing = wanted.filter((s) => !present.has(s.id));
  const glance = missing.find((s) => s.id === 'glance');
  const rest = missing.filter((s) => s.id !== 'glance');
  if (glance) out = insertAfterIntro(out, block(glance));
  if (rest.length) out = insertBeforeTrailing(out, rest.map(block).join('\n'), present);

  return `${out.replace(/\n{3,}/g, '\n\n').trimEnd()}\n\n${meta}`;
}

function insertAfterIntro(md, text) {
  const lines = md.split('\n');
  const firstH2 = lines.findIndex((l, i) => i > 0 && /^##\s/.test(l));
  if (firstH2 < 0) return `${md.trimEnd()}\n\n${text}`;
  // keep a horizontal rule that closes the intro above the glance block
  return [...lines.slice(0, firstH2), text, ...lines.slice(firstH2)].join('\n');
}

function insertBeforeTrailing(md, text, present) {
  const lines = md.split('\n');
  // after the last managed block if there is one, so generated sections stay together
  if (present.size) {
    const lastEnd = lines.reduce((acc, l, i) => (/<!-- whackiest:end /.test(l) && !/glance/.test(l) ? i : acc), -1);
    if (lastEnd >= 0) return [...lines.slice(0, lastEnd + 1), '', text, ...lines.slice(lastEnd + 1)].join('\n');
  }
  const trailing = lines.findIndex((l) => /^##\s/.test(l) && TRAILING_HUMAN.test(l));
  if (trailing < 0) return `${md.trimEnd()}\n\n${text}`;
  return [...lines.slice(0, trailing), text, ...lines.slice(trailing)].join('\n');
}

// ---------- section renderers ----------

const code = (s) => '`' + s + '`';
const clipCmd = (s) => (s.length > 100 ? `${s.slice(0, 99).replace(/\s+\S*$/, '')} …` : s);
const bullets = (items) => items.map((i) => `- ${i}`).join('\n');
const catLabel = (id) => CATEGORIES[id]?.label ?? id;
const pm = (p) => p.packageManager ?? 'npm';
const run = (p, script) => (pm(p) === 'npm' ? `npm run ${script}` : `${pm(p)} ${script}`);

const RENDER = {
  glance(p) {
    const rows = [
      ['Category', [catLabel(p.categories.primary), ...p.categories.secondary.map(catLabel)].join(' · ')],
      p.languages.length && ['Languages', p.languages.slice(0, 4).map((l) => `${l.name} (${l.share}%)`).join(', ')],
      p.technologies.length && ['Key technologies', p.technologies.slice(0, 8).join(', ')],
      p.runtime && ['Runtime', p.runtime],
      p.components.length && ['Components', `${p.components.length} workspace packages`],
      p.testing.testFiles && ['Tests', `${p.testing.testFiles} test files${p.testing.frameworks.length ? ` (${p.testing.frameworks.join(', ')})` : ''}`],
      p.problem.source && ['Problem statement', code(p.problem.source)],
    ].filter(Boolean);
    return `| | |\n|---|---|\n${rows.map(([k, v]) => `| **${k}** | ${v} |`).join('\n')}`;
  },
  overview: (p, ai) => ai.overview ?? p.description,
  problem(p) {
    if (!p.problem.text || p.problem.source?.startsWith('README')) return null;
    const body = p.problem.text.replace(/^#\s.*\n/, '').replace(/<!--[\s\S]*?-->/g, '').trim();
    const short = body.length > 1500 ? `${body.slice(0, 1500).replace(/\n[^\n]*$/, '')}\n\n…full text in ${code(p.problem.source)}.` : body;
    return short.replace(/^(#{1,4})\s/gm, (_m, h) => `${'#'.repeat(Math.min(6, h.length + 2))} `);
  },
  impact: (p, ai) => ai.sections?.impact ?? null,
  'use-case': (p, ai) => ai.sections?.['use-case'] ?? (p.fintech.flows.length ? `This project handles ${p.fintech.flows.slice(0, 5).join(', ')} flows.` : null),
  transactions(p, ai) {
    if (ai.sections?.transactions) return ai.sections.transactions;
    if (!p.fintech.flows.length && !p.fintech.providers.length) return null;
    return [
      p.fintech.providers.length && `**Payment providers:** ${p.fintech.providers.join(', ')}`,
      p.fintech.flows.length && `**Flows found in the code:** ${p.fintech.flows.map(code).join(', ')}`,
    ].filter(Boolean).join('\n\n');
  },
  security(p, ai) {
    const lines = [];
    if (ai.sections?.security) lines.push(ai.sections.security);
    if (p.security.length) lines.push(`**Safeguards in the dependency tree:** ${p.security.map(code).join(', ')}`);
    const secrets = p.env.filter((e) => /key|secret|token|password|private/i.test(e.name)).map((e) => code(e.name));
    if (secrets.length) lines.push(`**Secrets** (${secrets.join(', ')}) are read from the environment; never commit them. Copy ${code('.env.example')} to ${code('.env')} locally.`);
    return lines.join('\n\n') || null;
  },
  features(p, ai) {
    if (ai.features?.length) return bullets(ai.features.map((f) => `**${f.name}**: ${f.description}`));
    const withDesc = p.components.filter((c) => c.description);
    return withDesc.length ? bullets(withDesc.map((c) => `**${c.name.replace(/^@[^/]+\//, '')}**: ${c.description}`)) : null;
  },
  models(p, ai) {
    const { models, providers } = p.ai;
    if (!models.length && !providers.length && !ai.sections?.models) return null;
    return [
      ai.sections?.models,
      providers.length && `**Providers / frameworks:** ${providers.join(', ')}`,
      models.length && `**Model identifiers referenced in code:** ${models.map(code).join(', ')}`,
    ].filter(Boolean).join('\n\n');
  },
  datasets: (p) => (p.ai.datasets.length ? `| Location | Files |\n|---|---|\n${p.ai.datasets.map((d) => `| ${code(d.dir + '/')} | ${d.files} |`).join('\n')}` : null),
  evaluation(p) {
    const { evalDirs, metrics } = p.ai;
    if (!evalDirs.length && !metrics.length) return null;
    const benchScripts = p.commands.scripts.filter((s) => /bench|eval|smoke/.test(s.name)).map((s) => code(run(p, s.name)));
    return [
      evalDirs.length && `Evaluation code lives in ${evalDirs.map((d) => code(d + '/')).join(', ')}.`,
      metrics.length && `**Metrics tracked:** ${metrics.join(', ')}`,
      benchScripts.length && `**Run:** ${benchScripts.join(', ')}`,
    ].filter(Boolean).join('\n\n');
  },
  architecture(p) {
    if (!p.components.length) return null;
    const id = (n) => n.replace(/[^\w]/g, '_');
    const groups = {};
    for (const c of p.components) (groups[c.dir.split('/')[0]] ??= []).push(c);
    // A package nearly everything imports (shared types, utils) is noted once instead of drawn N times.
    const fanIn = {};
    for (const c of p.components) for (const d of c.internalDeps) fanIn[d] = (fanIn[d] ?? 0) + 1;
    const hubs = Object.keys(fanIn).filter((d) => p.components.length >= 6 && fanIn[d] >= p.components.length * 0.6);
    const edges = p.components.flatMap((c) => c.internalDeps.filter((d) => !hubs.includes(d)).map((d) => `  ${id(c.name)} --> ${id(d)}`));
    const hubNote = hubs.length ? ` ${hubs.map(code).join(', ')} is imported by almost every package, so it is left out of the graph.` : '';
    const mermaid = [
      '```mermaid',
      'flowchart LR',
      ...Object.entries(groups).flatMap(([g, cs]) => [`  subgraph ${g}`, ...cs.map((c) => `    ${id(c.name)}["${c.name.replace(/^@[^/]+\//, '')}"]`), '  end']),
      ...edges,
      '```',
    ].join('\n');
    const table = `| Component | Path | What it does |\n|---|---|---|\n${p.components.map((c) => `| **${c.name}** | ${code(c.dir)} | ${(c.description || '—').replace(/\|/g, '\\|')} |`).join('\n')}`;
    return `${edges.length ? `Internal dependencies between workspace packages (arrow = "imports").${hubNote}\n\n${mermaid}\n\n` : ''}${table}`;
  },
  tech(p) {
    if (!p.technologies.length && !p.languages.length) return null;
    return bullets([...p.languages.slice(0, 3).map((l) => `${l.name}`), ...p.technologies]);
  },
  installation(p) {
    const prereq = [p.runtime, p.packageManager && p.packageManager !== 'npm' && p.packageManager, p.deployment.includes('docker-compose') && 'Docker (for local services)'].filter(Boolean);
    const install = { pnpm: 'pnpm install', yarn: 'yarn install', bun: 'bun install', npm: 'npm install', pip: 'pip install -r requirements.txt', poetry: 'poetry install', uv: 'uv sync', go: 'go mod download', cargo: 'cargo build' }[pm(p)] ?? 'npm install';
    const steps = [install];
    if (p.env.length) steps.push('cp .env.example .env   # then fill in the values you need');
    if (p.deployment.includes('docker-compose')) steps.push('docker compose up -d');
    const start = ['dev', 'start', 'demo'].find((s) => p.commands.scripts.some((x) => x.name === s));
    if (start) steps.push(run(p, start));
    return `${prereq.length ? `**Prerequisites:** ${prereq.join(', ')}\n\n` : ''}\`\`\`bash\n${steps.join('\n')}\n\`\`\``;
  },
  usage(p) {
    const key = p.commands.scripts.filter((s) => /^(dev|start|demo|serve|build|run|cli)(:|$)/.test(s.name)).slice(0, 6);
    if (!key.length && !p.commands.bins.length) return null;
    return [
      key.length && `\`\`\`bash\n${key.map((s) => run(p, s.name)).join('\n')}\n\`\`\``,
      p.commands.bins.length && `**CLI binaries:** ${p.commands.bins.map(code).join(', ')}`,
    ].filter(Boolean).join('\n\n');
  },
  commands(p) {
    const { scripts, bins, make } = p.commands;
    if (!scripts.length && !bins.length && !make.length) return null;
    return [
      scripts.length && `| Command | Runs |\n|---|---|\n${scripts.map((s) => `| ${code(run(p, s.name))} | ${code(clipCmd(s.cmd).replace(/\|/g, '\\|'))} |`).join('\n')}`,
      bins.length && `**Installed binaries:** ${bins.map(code).join(', ')}`,
      make.length && `**Make targets:** ${make.map(code).join(', ')}`,
    ].filter(Boolean).join('\n\n');
  },
  integrations: (p) => (p.integrations.length ? bullets(p.integrations.map((i) => `**${i.name}**: ${i.detail}`)) : null),
  configuration(p) {
    if (!p.env.length) return null;
    return `Set these in ${code('.env')} (template: ${code('.env.example')}):\n\n| Variable | Notes |\n|---|---|\n${p.env.map((e) => `| ${code(e.name)} | ${(e.note || '').replace(/\|/g, '\\|')} |`).join('\n')}`;
  },
  testing(p) {
    if (!p.testing.testFiles && !p.testing.frameworks.length) return null;
    return `${p.testing.testFiles} test files${p.testing.frameworks.length ? ` using ${p.testing.frameworks.join(', ')}` : ''}.${p.testing.command ? `\n\n\`\`\`bash\n${run(p, 'test')}\n\`\`\`` : ''}`;
  },
  deployment: (p) => (p.deployment.length ? `Deployment assets: ${p.deployment.map(code).join(', ')}.` : null),
  structure(p) {
    if (!p.tree.length) return null;
    const lines = p.tree.flatMap((t) => [`${t.dir}/`, ...t.children.slice(0, 10).map((c, i, a) => `${i === a.length - 1 && t.children.length <= 10 ? '└──' : '├──'} ${c}`), ...(t.children.length > 10 ? [`└── … ${t.children.length - 10} more`] : [])]);
    return `\`\`\`text\n${lines.join('\n')}\n\`\`\``;
  },
  license: (p) => (p.license ? `${p.license}. See ${code('LICENSE')}.` : null),
};
