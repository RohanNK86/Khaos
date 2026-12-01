// Classifies a set of staged file changes into a wHACKiest prefix and drafts a message.
// Pure: takes parsed diff data, returns a suggestion. No git, no I/O.
import { PREFIXES, PREFIX_NAMES } from './convention.mjs';

const RX = {
  docs: /(^|\/)(docs?|documentation)\/|\.(md|mdx|rst|adoc)$|(^|\/)(LICENSE|CHANGELOG|AUTHORS|CONTRIBUTING)(\.\w+)?$/i,
  test: /(^|\/)(__tests__|tests?|e2e|spec|cypress)\/|\.(test|spec)\.[cm]?[jt]sx?$|(_test\.(go|py)|(^|\/)test_[^/]+\.py)$|(^|\/)(vitest|jest|playwright|cypress)\.config\./i,
  experiment: /(^|\/)(experiments?|sandbox|playground|prototypes?|poc|scratch|spikes?|bench(marks?)?)\//i,
  mlFile: /\.(ipynb|pt|pth|onnx|h5|pkl|joblib|safetensors|gguf|tflite)$/i,
  mlDir: /(^|\/)(ml|models?|llm|ai|prompts?|embeddings?|training|inference|nlp|agents?)\//i,
  style: /\.(css|scss|sass|less|styl|svg|png|jpe?g|gif|webp|ico|woff2?|ttf)$|(^|\/)(styles?|themes?|assets|public|static)\/|tailwind\.config\./i,
  uiFile: /\.(tsx|jsx|vue|svelte|astro|html)$|(^|\/)(components?|ui|pages|views|layouts?)\//i,
  config: /(^|\/)(infra|deploy|\.github|docker|k8s|helm|terraform|\.husky|\.githooks)\/|(^|\/)(Dockerfile|Makefile|docker-compose[^/]*|package\.json|pnpm-workspace\.yaml|tsconfig[^/]*\.json|\.editorconfig|\.prettierrc[^/]*|\.eslintrc[^/]*|eslint\.config\.\w+|pyproject\.toml|setup\.cfg|go\.mod|Cargo\.toml)$|\.(ya?ml|toml|ini)$/i,
  lockfile: /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|poetry\.lock|Cargo\.lock|go\.sum|uv\.lock)$/,
  source: /\.([cm]?[jt]sx?|py|go|rs|java|kt|rb|php|cs|swift|c|cc|cpp|h|vue|svelte|sh|sql)$/i,
};

const SIGNALS = {
  unbreak: /\b(fix(e[sd])?|bug|crash|broken|error|exception|null|undefined|NaN|guard|edge[- ]case|regression|workaround|typo|off[- ]by[- ]one|timeout|retry|fallback|invalid|missing)\b|\?\.|\?\?|\bcatch\s*\(/gi,
  tune: /\b(cache[ds]?|memoi[sz]e|useMemo|useCallback|debounce|throttle|lazy|Promise\.all(Settled)?|batch(e[sd]|ing)?|pool|worker|perf(ormance)?|optimi[sz]e[ds]?|latency|faster|concurren(t|cy)|stream(ing)?|precompute)\b/gi,
  brainwave: /\b(anthropic|openai|claude-[\w-]+|gpt-\d|torch|tensorflow|keras|sklearn|scikit|transformers|langchain|llama|huggingface|embedding[s]?|vector(store|db)?|inference|fine[- ]?tun\w*|prompt|tokeni[sz]er|model\.(fit|predict)|messages\.(create|parse|stream))\b/gi,
  polish: /\b(className|style[ds]?|aria-[\w-]+|tooltip|animation|transition|hover|responsive|layout|padding|margin|color|font|theme|dark[- ]mode|a11y|accessib\w+)\b/gi,
  blueprint: /\b(refactor\w*|rename[ds]?|extract(ed)?|interface|abstract|module|architecture|decouple[ds]?|restructur\w*|move[ds]?)\b/gi,
  experiment: /\b(experiment(al)?|prototype|poc|spike|hack|try(ing)?|draft|wip|TODO)\b/gi,
};

// Importing an AI/ML library is strong evidence on its own, however long the file is.
const AI_IMPORT = /(?:from\s+|import\s+|require\(\s*)['"]?(@anthropic-ai\/[\w-]+|anthropic|openai|torch|tensorflow|keras|sklearn|transformers|langchain[\w/-]*|@langchain\/[\w-]+|@huggingface\/[\w-]+|llamaindex|xgboost|lightgbm|onnxruntime[\w-]*)\b/;

const DECL_RE = [
  /(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s+([A-Za-z_$][\w$]*)/g,
  /(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/g,
  /(?:export\s+)?(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g,
  /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/gm,
  /^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/gm,
];
const ROUTE_RE = /\.(?:get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]/g;
const WEAK_VERBS = new Set(['handle', 'get', 'set', 'use', 'on', 'do', 'make', 'build', 'create', 'render', 'run', 'init', 'to', 'is']);
const MAX_FILE_WEIGHT = 400;

/** @typedef {{path:string, oldPath?:string, status:string, added:number, deleted:number, addedText:string, removedText:string, binary?:boolean}} FileChange */

/**
 * @param {FileChange[]} files
 * @param {{branch?: string}} [ctx]
 */
export function classify(files, ctx = {}) {
  const totals = Object.fromEntries(PREFIX_NAMES.map((p) => [p, 0]));
  const perFile = files.map((f) => {
    const shares = fileShares(f);
    const weight = fileWeight(f);
    for (const [cat, share] of Object.entries(shares)) totals[cat] += share * weight;
    return { file: f, category: argmax(shares), shares, weight };
  });

  applyBranchHint(totals, ctx.branch);
  const sum = Object.values(totals).reduce((a, b) => a + b, 0) || 1;
  const ranked = PREFIX_NAMES.map((p) => ({ prefix: p, score: totals[p] / sum }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score);
  const primary = ranked[0]?.prefix ?? 'whack';
  const confidence = ranked[0]?.score ?? 0;
  const secondary = ranked.slice(1).filter((r) => r.score >= 0.2).map((r) => r.prefix);

  const groups = groupBy(perFile, (p) => p.category);
  const description = describe(primary, groups[primary] ?? perFile, perFile);
  return {
    prefix: primary,
    description,
    message: `${primary}: ${description}`,
    body: buildBody(groups, primary, secondary),
    confidence: round(confidence),
    ambiguous: confidence < 0.55 || secondary.length > 0,
    secondary,
    ranked: ranked.map((r) => ({ ...r, score: round(r.score) })),
    files: perFile.map((p) => ({ path: p.file.path, status: p.file.status, category: p.category })),
    splitHint: secondary.length ? splitHint(groups, primary, secondary) : null,
  };
}

function fileShares(f) {
  const p = f.path;
  if (RX.lockfile.test(p)) return { blueprint: 1 };
  if (RX.experiment.test(p)) return { experiment: 1 };
  if (RX.test.test(p)) return { checkpoint: 1 };
  if (RX.docs.test(p)) return { scribble: 1 };
  if (RX.mlFile.test(p)) return { brainwave: 1 };
  if (f.status === 'D') return { blueprint: 1 };
  if (f.status === 'R' && f.added + f.deleted < 10) return { blueprint: 1 };
  if (RX.style.test(p) && !RX.source.test(p)) return { polish: 1 };
  if (RX.config.test(p) && !RX.source.test(p)) return { blueprint: 1 };
  return sourceShares(f);
}

function sourceShares(f) {
  const text = f.addedText;
  const hits = (cat) => count(SIGNALS[cat], text);
  const lines = Math.max(1, f.added);
  const density = (n) => Math.min(3, (n / lines) * 10); // signal per 10 added lines, capped
  const newDecls = declarations(text).filter((d) => !declarations(f.removedText).includes(d)).length;
  const balanced = f.status === 'M' && f.added > 0 && f.deleted > 0 && f.added + f.deleted <= 40;

  const s = {
    whack: (f.status === 'A' ? 3 : 0.6) + Math.min(3, newDecls * 0.8),
    unbreak: density(hits('unbreak')) + (balanced ? 0.8 : 0) + (f.status === 'A' ? -1 : 0),
    tune: density(hits('tune')) * 1.2,
    brainwave: density(hits('brainwave')) * 1.5 + (RX.mlDir.test(f.path) ? 2.5 : 0) + (AI_IMPORT.test(text) ? 3.5 : 0),
    polish: (RX.uiFile.test(f.path) ? 0.8 : 0) + density(hits('polish')) * 0.8,
    blueprint: density(hits('blueprint')) +
      (f.status === 'R' ? 2 : 0) +
      (f.deleted > 30 && f.deleted > f.added * 1.5 ? 2 : 0),
    experiment: density(hits('experiment')) * 0.6,
  };
  return normalise(s);
}

function fileWeight(f) {
  if (RX.lockfile.test(f.path)) return 2; // lockfiles follow other changes; never let them dominate
  if (f.binary) return 8;
  return Math.min(MAX_FILE_WEIGHT, Math.max(1, f.added + f.deleted));
}

function applyBranchHint(totals, branch) {
  if (!branch) return;
  const map = {
    unbreak: /^(fix|bug|hotfix|patch)/i, whack: /^(feat|feature)/i, scribble: /^docs?/i,
    polish: /^(ui|ux|style|design)/i, tune: /^perf/i, checkpoint: /^tests?/i,
    blueprint: /^(refactor|chore|arch)/i, brainwave: /^(ai|ml)/i, experiment: /^(exp|spike|poc)/i,
  };
  const sum = Object.values(totals).reduce((a, b) => a + b, 0);
  // The developer named the branch: a real prior, but file evidence can still outvote it.
  for (const [cat, re] of Object.entries(map)) if (re.test(branch)) totals[cat] += sum * 0.6;
}

// ---------- description ----------

function describe(prefix, group, all) {
  const files = group.map((g) => g.file);
  const scope = commonScope(files.map((f) => f.path));
  switch (prefix) {
    case 'scribble': return docsDescription(files);
    case 'checkpoint': return `${files.every((f) => f.status === 'A') ? 'add' : 'extend'} tests for ${testSubject(files) ?? scope}`;
    case 'blueprint': return blueprintDescription(files, scope);
    case 'polish': return `improve ${subjectOf(files) ?? scope} ${/\.(css|scss|less)$/.test(files[0]?.path ?? '') ? 'styling' : 'UI'}`;
    default: {
      const module = newModuleSubject(files, scope);
      if (module) return clip(`${PREFIXES[prefix].verb} ${module}`);
      const subject = subjectOf(files) ?? scope;
      const where = scope && !subject.includes(scope) && scope !== subject ? ` in ${scope}` : '';
      return clip(`${PREFIXES[prefix].verb} ${subject}${where}`);
    }
  }
}

// Several new files under one folder read better as "add <folder> with <entry points>"
// than as the name of whichever function happened to be largest.
function newModuleSubject(files, scope) {
  const added = files.filter((f) => f.status === 'A');
  if (added.length < 3 || added.length < files.length * 0.6 || scope === 'project') return null;
  const depth = (p) => p.split('/').length;
  const shallowest = Math.min(...added.map((f) => depth(f.path)));
  const entries = added
    .filter((f) => depth(f.path) === shallowest && RX.source.test(f.path) && !RX.test.test(f.path))
    .map((f) => humanise(stem(f.path)).toLowerCase())
    .filter((s) => s && s !== scope);
  const uniq = [...new Set(entries)].slice(0, 3);
  return uniq.length ? `${scope} ${uniq.join(uniq.length === 2 ? ' and ' : ', ')}` : `${scope} module`;
}

function docsDescription(files) {
  if (files.length === 1) {
    const f = files[0];
    return clip(`${f.status === 'A' ? 'add' : 'update'} ${docName(f.path)}`);
  }
  const names = [...new Set(files.map((f) => docName(f.path)))];
  return clip(names.length <= 2 ? `update ${names.join(' and ')}` : `update ${commonScope(files.map((f) => f.path))} docs`);
}

function docName(path) {
  const base = path.split('/').pop().replace(/\.(md|mdx|rst|adoc|txt)$/i, '');
  if (/^readme$/i.test(base)) {
    const dir = path.split('/').slice(-2, -1)[0];
    return dir ? `${dir} README` : 'README';
  }
  return `${humanise(base).toLowerCase()} guide`.replace(/ guide guide$/, ' guide');
}

function blueprintDescription(files, scope) {
  const renamed = files.filter((f) => f.status === 'R');
  if (renamed.length === 1 && files.length === 1) return clip(`move ${short(renamed[0].oldPath)} to ${short(renamed[0].path)}`);
  if (files.every((f) => RX.config.test(f.path) || RX.lockfile.test(f.path))) {
    const names = [...new Set(files.filter((f) => !RX.lockfile.test(f.path)).map((f) => configName(f.path)))];
    return clip(`update ${names.slice(0, 2).join(' and ') || 'dependencies'}${names.length > 2 ? ' and more' : ''}`);
  }
  if (files.every((f) => f.status === 'D')) return clip(`remove ${files.length === 1 ? short(files[0].path) : `unused ${scope} files`}`);
  return clip(`refactor ${subjectOf(files) ?? scope}`);
}

function configName(path) {
  if (/\.github\/workflows\//.test(path)) return 'CI workflow';
  if (/package\.json$/.test(path)) return 'package scripts and dependencies';
  if (/docker/i.test(path)) return 'Docker setup';
  if (/^infra\//.test(path)) return 'infrastructure';
  if (/tsconfig/.test(path)) return 'TypeScript config';
  return `${short(path)} config`;
}

function testSubject(files) {
  const stems = files.map((f) => f.path.split('/').pop().replace(/\.(test|spec)\.[cm]?[jt]sx?$|^test_|_test\.\w+$|\.\w+$/g, ''));
  const uniq = [...new Set(stems)].filter(Boolean);
  return uniq.length === 1 ? humanise(uniq[0]).toLowerCase() : null;
}

function subjectOf(files) {
  const routes = files.flatMap((f) => [...f.addedText.matchAll(ROUTE_RE)].map((m) => m[1]));
  const decls = files
    .slice()
    .sort((a, b) => b.added - a.added)
    .flatMap((f) => declarations(f.addedText).filter((d) => !declarations(f.removedText).includes(d)));
  const name = decls.find((d) => d.length > 3) ?? null;
  if (name) return humanise(name, true).toLowerCase();
  if (routes.length) return `${routes[0]} endpoint`;
  if (files.length === 1) return humanise(stem(files[0].path)).toLowerCase();
  return null;
}

function declarations(text) {
  return DECL_RE.flatMap((re) => [...text.matchAll(re)].map((m) => m[1]));
}

function commonScope(paths) {
  if (!paths.length) return 'project';
  const parts = paths.map((p) => p.split('/').slice(0, -1));
  const common = [];
  for (let i = 0; parts.every((p) => p[i] !== undefined && p[i] === parts[0][i]); i++) common.push(parts[0][i]);
  const meaningful = common.filter((c) => !/^(src|lib|app|apps|packages|internal|pkg|source)$/i.test(c));
  if (meaningful.length) return humanise(meaningful[meaningful.length - 1]).toLowerCase();
  if (paths.length === 1) return humanise(stem(paths[0])).toLowerCase();
  return 'project';
}

// ---------- body / hints ----------

function buildBody(groups, primary, secondary) {
  const lines = [];
  for (const cat of [primary, ...secondary]) {
    const g = groups[cat];
    if (!g) continue;
    const label = cat === primary ? PREFIXES[cat].purpose : `Also ${PREFIXES[cat].purpose.toLowerCase()} (${cat})`;
    lines.push(`${label}:`);
    for (const p of g.slice(0, 6)) lines.push(`- ${p.file.path}`);
    if (g.length > 6) lines.push(`- …and ${g.length - 6} more`);
  }
  return lines.join('\n');
}

function splitHint(groups, primary, secondary) {
  return [primary, ...secondary]
    .filter((c) => groups[c])
    .map((c) => `${c}: ${groups[c].map((p) => p.file.path).slice(0, 4).join(', ')}${groups[c].length > 4 ? ', …' : ''}`);
}

// ---------- helpers ----------

export function humanise(name, dropVerb = false) {
  const words = String(name)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[\s_\-.]+/)
    .filter(Boolean);
  if (dropVerb && words.length > 1 && WEAK_VERBS.has(words[0].toLowerCase())) words.shift();
  return words.join(' ');
}

function stem(path) {
  const base = path.split('/').pop();
  const s = base.replace(/\.[^.]+$/, '');
  return /^(index|main|mod|__init__)$/.test(s) ? path.split('/').slice(-2, -1)[0] ?? s : s;
}
const short = (p = '') => p.split('/').slice(-2).join('/');
const clip = (s) => (s.length > 72 ? `${s.slice(0, 71).trimEnd()}…` : s);
const count = (re, text) => (text.match(re) ?? []).length;
const round = (n) => Math.round(n * 100) / 100;
function argmax(o) { return Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'whack'; }
function normalise(s) {
  const clean = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, Math.max(0, v)]));
  const total = Object.values(clean).reduce((a, b) => a + b, 0) || 1;
  return Object.fromEntries(Object.entries(clean).map(([k, v]) => [k, v / total]));
}
function groupBy(arr, key) {
  return arr.reduce((acc, x) => ((acc[key(x)] ??= []).push(x), acc), {});
}
