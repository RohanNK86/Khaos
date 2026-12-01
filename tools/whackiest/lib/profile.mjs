// Builds a factual profile of a repository: what it is, what it is built with, how to run it.
// Everything here is derived from files in the repo; nothing is invented.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, posix } from 'node:path';

const SKIP_DIRS = /(^|\/)(node_modules|\.git|dist|build|out|\.next|coverage|vendor|target|__pycache__|\.venv|venv|\.turbo|\.cache)(\/|$)/;

export const CATEGORIES = {
  'ai-ml': { label: 'AI / ML', words: ['machine learning', 'deep learning', 'neural', 'model', 'llm', 'large language', 'prediction', 'classifier', 'training', 'inference', 'dataset', 'embedding', 'nlp', 'computer vision', 'agent', 'ai', 'gpt', 'claude', 'transformer', 'rag'], deps: ['@anthropic-ai/sdk', 'openai', 'torch', 'tensorflow', 'scikit-learn', 'sklearn', 'transformers', 'langchain', 'keras', 'xgboost', 'lightgbm', '@huggingface/inference', 'llamaindex', 'pandas', 'numpy', 'onnxruntime'] },
  fintech: { label: 'Fintech', words: ['payment', 'transaction', 'bank', 'banking', 'wallet', 'upi', 'loan', 'credit', 'invoice', 'ledger', 'fintech', 'finance', 'financial', 'kyc', 'fraud', 'trading', 'portfolio', 'expense', 'budget'], deps: ['stripe', 'razorpay', 'paypal', 'plaid', '@stripe/stripe-js', 'braintree', 'dinero.js', 'currency.js'] },
  'developer-tool': { label: 'Developer tool', words: ['developer', 'cli', 'sdk', 'api', 'library', 'plugin', 'extension', 'automation', 'mcp', 'model context protocol', 'devtool', 'git', 'ci', 'compiler', 'framework', 'workflow', 'integration'], deps: ['commander', 'yargs', 'oclif', 'clipanion', 'click', 'typer', '@modelcontextprotocol/sdk', 'cobra', 'inquirer', '@octokit/rest'] },
  'web-app': { label: 'Web application', words: ['web app', 'website', 'dashboard', 'portal', 'platform', 'users', 'frontend', 'backend', 'login', 'browser'], deps: ['react', 'next', 'vue', 'svelte', '@angular/core', 'express', 'fastify', 'hono', 'koa', 'django', 'flask', 'fastapi', 'nuxt', 'remix', 'astro'] },
  mobile: { label: 'Mobile app', words: ['mobile', 'android', 'ios', 'app store', 'smartphone'], deps: ['react-native', 'expo', 'flutter', '@capacitor/core', '@ionic/react'] },
  'civic-tech': { label: 'Civic / GovTech', words: ['government', 'citizen', 'public service', 'scheme', 'welfare', 'rural', 'digital divide', 'accessibility', 'inclusion', 'civic', 'municipal', 'aadhaar', 'e-governance'], deps: [] },
  healthtech: { label: 'HealthTech', words: ['health', 'patient', 'hospital', 'medical', 'clinic', 'diagnosis', 'doctor', 'fitness', 'mental health'], deps: ['fhir', '@medplum/core'] },
  edtech: { label: 'EdTech', words: ['student', 'learning', 'course', 'education', 'teacher', 'quiz', 'classroom', 'exam'], deps: [] },
  data: { label: 'Data / analytics', words: ['analytics', 'visualization', 'etl', 'pipeline', 'data warehouse', 'insights', 'report'], deps: ['d3', 'chart.js', 'recharts', 'plotly', 'apache-airflow', 'dbt-core', 'duckdb'] },
  blockchain: { label: 'Web3 / Blockchain', words: ['blockchain', 'smart contract', 'web3', 'token', 'nft', 'defi', 'ethereum', 'solana'], deps: ['ethers', 'web3', 'hardhat', 'viem', 'wagmi', '@solana/web3.js'] },
  iot: { label: 'IoT / Hardware', words: ['iot', 'sensor', 'device', 'arduino', 'raspberry', 'embedded', 'mqtt'], deps: ['mqtt', 'johnny-five', 'serialport'] },
};

// dependency name → display name (only well-known ones; unknown deps are not listed as "technologies")
const TECH = {
  typescript: 'TypeScript', react: 'React', next: 'Next.js', vue: 'Vue', svelte: 'Svelte', '@angular/core': 'Angular',
  express: 'Express', fastify: 'Fastify', hono: 'Hono', koa: 'Koa', vite: 'Vite', tailwindcss: 'Tailwind CSS',
  playwright: 'Playwright', '@playwright/test': 'Playwright', vitest: 'Vitest', jest: 'Jest', zod: 'Zod',
  '@anthropic-ai/sdk': 'Claude API (Anthropic SDK)', '@anthropic-ai/bedrock-sdk': 'Amazon Bedrock', openai: 'OpenAI API',
  '@modelcontextprotocol/sdk': 'Model Context Protocol (MCP)', pg: 'PostgreSQL', postgres: 'PostgreSQL', prisma: 'Prisma',
  'drizzle-orm': 'Drizzle ORM', mongoose: 'MongoDB', mongodb: 'MongoDB', redis: 'Redis', ioredis: 'Redis',
  '@aws-sdk/client-s3': 'AWS S3', 'socket.io': 'Socket.IO', ws: 'WebSockets', stripe: 'Stripe', razorpay: 'Razorpay',
  'react-native': 'React Native', expo: 'Expo', ethers: 'ethers.js', graphql: 'GraphQL', '@apollo/server': 'Apollo GraphQL',
  'chrome-types': 'Chrome Extension (MV3)', '@types/chrome': 'Chrome Extension (MV3)', esbuild: 'esbuild',
  '@simplewebauthn/server': 'WebAuthn (passkeys)', jose: 'JOSE / JWT', jsonwebtoken: 'JWT', 'next-auth': 'NextAuth',
  elevenlabs: 'ElevenLabs', '@elevenlabs/elevenlabs-js': 'ElevenLabs', twilio: 'Twilio', d3: 'D3.js', recharts: 'Recharts',
  flask: 'Flask', django: 'Django', fastapi: 'FastAPI', torch: 'PyTorch', tensorflow: 'TensorFlow', 'scikit-learn': 'scikit-learn',
  transformers: 'Hugging Face Transformers', langchain: 'LangChain', pandas: 'pandas', numpy: 'NumPy', streamlit: 'Streamlit',
};

const SECURITY_DEPS = ['helmet', 'bcrypt', 'bcryptjs', 'argon2', 'jsonwebtoken', 'jose', 'next-auth', 'passport', '@simplewebauthn/server', 'csurf', 'express-rate-limit', 'zod', 'joi', 'cors'];
const MODEL_RE = /["'`]((?:anthropic\.)?claude-[a-z0-9.-]+|gpt-[\w.-]+|gemini-[\w.-]+|text-embedding-[\w-]+|(?:meta-)?llama-?[\w.-]+|mistral-[\w.-]+|eleven_[\w]+)["'`]/g;
const METRIC_RE = /\b(accuracy|precision|recall|f1(?:[- ]score)?|auc|roc|bleu|rouge|mae|rmse|mse|latency|p50|p95|p99|success rate|pass rate|throughput|cost per run|model calls)\b/gi;

export function buildProfile(root, config = {}) {
  const files = listFiles(root);
  const read = (rel) => safeRead(join(root, rel));
  const manifests = files.filter((f) => /(^|\/)package\.json$/.test(f));
  const rootPkg = json(read('package.json')) ?? {};
  const workspacePkgs = manifests.filter((f) => f !== 'package.json').map((f) => ({ dir: posix.dirname(f), pkg: json(read(f)) ?? {} }));
  const pyDeps = pythonDeps(read('requirements.txt') + '\n' + read('pyproject.toml'));
  const allDeps = new Set([
    ...depNames(rootPkg),
    ...workspacePkgs.flatMap((w) => depNames(w.pkg)),
    ...pyDeps,
  ]);

  const problem = problemStatement(root, files, config, read);
  // Ignore our own generated blocks so the profile (and its hash) is stable across runs.
  const existingReadme = read(config.readme ?? 'README.md')
    .replace(/<!-- whackiest:begin ([\w-]+) -->[\s\S]*?<!-- whackiest:end \1 -->\n?/g, '')
    .replace(/<!-- whackiest:meta [^>]*-->\n?/g, '');
  const sourceFiles = files.filter((f) => /\.(m?[jt]sx?|py|go|rs|java|kt)$/.test(f) && !/\.d\.ts$/.test(f));
  const sample = sourceFiles.slice(0, 600).map((f) => read(f).slice(0, 40_000)).join('\n');

  const categories = scoreCategories({ problem: problem.text, readme: existingReadme, deps: allDeps, files, config });
  return {
    name: config.title ?? rootPkg.name ?? titleFromReadme(existingReadme) ?? posix.basename(root.replaceAll('\\', '/')),
    title: config.title ?? titleFromReadme(existingReadme) ?? rootPkg.name ?? posix.basename(root.replaceAll('\\', '/')),
    description: (config.description ?? rootPkg.description ?? firstParagraph(existingReadme) ?? firstParagraph(problem.text) ?? '').replace(/\*\*|__/g, ''),
    problem,
    categories,
    languages: languages(files),
    technologies: technologies(allDeps, files),
    packageManager: packageManager(files, rootPkg),
    runtime: runtime(root, rootPkg),
    components: components(workspacePkgs, read, root),
    commands: commands(rootPkg, workspacePkgs, read),
    env: envVars(read('.env.example') || read('.env.sample') || read('example.env')),
    ai: aiFacts(sample, files, allDeps, read),
    fintech: fintechFacts(sample, allDeps),
    security: SECURITY_DEPS.filter((d) => allDeps.has(d)),
    integrations: integrations(allDeps, files, sample),
    testing: testing(allDeps, files, rootPkg),
    deployment: deployment(files),
    license: licenseName(read('LICENSE') || read('LICENSE.md')),
    tree: topLevelTree(files),
    fileCount: files.length,
  };
}

// ---------- discovery ----------

export function listFiles(root) {
  try {
    const out = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
    const files = out.split('\0').filter(Boolean).filter((f) => !SKIP_DIRS.test(f));
    if (files.length) return files;
  } catch {}
  const res = [];
  const walk = (dir, rel) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (SKIP_DIRS.test(r)) continue;
      if (e.isDirectory()) walk(join(dir, e.name), r);
      else res.push(r);
    }
  };
  walk(root, '');
  return res;
}

function problemStatement(root, files, config, read) {
  if (config.problemStatement) {
    const asFile = read(config.problemStatement);
    return { source: asFile ? config.problemStatement : '.whackiest.json', text: asFile || config.problemStatement };
  }
  const explicit = ['PROBLEM_STATEMENT.md', 'problem-statement.md', 'PROBLEM.md', 'docs/PROBLEM_STATEMENT.md', 'docs/problem-statement.md', '.github/PROBLEM_STATEMENT.md'];
  for (const c of explicit) if (files.includes(c)) return { source: c, text: read(c) };
  const section = sectionBody(read('README.md'), /^(the )?problem( statement)?$|^motivation$|^why$/i);
  if (section) return { source: 'README.md#problem', text: section };
  for (const c of ['PRODUCT.md', 'docs/PRODUCT.md', 'ABOUT.md']) if (files.includes(c)) return { source: c, text: read(c) };
  return { source: null, text: '' };
}

function scoreCategories({ problem, readme, deps, files, config }) {
  const p = problem.toLowerCase();
  const r = readme.toLowerCase();
  const paths = files.join('\n').toLowerCase();
  const scores = Object.entries(CATEGORIES).map(([id, cat]) => {
    let s = 0;
    for (const w of cat.words) {
      const re = new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`, 'g');
      s += Math.min(6, (p.match(re) ?? []).length) * 3 + Math.min(6, (r.match(re) ?? []).length) + Math.min(3, (paths.match(re) ?? []).length) * 0.5;
    }
    for (const d of cat.deps) if (deps.has(d)) s += 4;
    return { id, label: cat.label, score: Math.round(s * 10) / 10 };
  });
  scores.sort((a, b) => b.score - a.score);
  if (config.category && CATEGORIES[config.category]) {
    const forced = scores.find((s) => s.id === config.category);
    scores.splice(scores.indexOf(forced), 1);
    scores.unshift({ ...forced, forced: true });
  }
  const top = scores[0];
  const secondary = scores.slice(1).filter((s) => s.score > 0 && s.score >= top.score * 0.45).slice(0, 2);
  return { primary: top.score > 0 ? top.id : 'web-app', secondary: secondary.map((s) => s.id), scores: scores.filter((s) => s.score > 0) };
}

function languages(files) {
  const map = { ts: 'TypeScript', tsx: 'TypeScript', mts: 'TypeScript', js: 'JavaScript', mjs: 'JavaScript', jsx: 'JavaScript', py: 'Python', go: 'Go', rs: 'Rust', java: 'Java', kt: 'Kotlin', rb: 'Ruby', php: 'PHP', cs: 'C#', swift: 'Swift', dart: 'Dart', sol: 'Solidity', css: 'CSS', scss: 'CSS', html: 'HTML', sql: 'SQL', sh: 'Shell' };
  const counts = {};
  for (const f of files) {
    const lang = map[f.split('.').pop()];
    if (lang) counts[lang] = (counts[lang] ?? 0) + 1;
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, share: Math.round((n / total) * 100) })).filter((l) => l.share >= 2);
}

function technologies(deps, files) {
  const set = new Set();
  for (const d of deps) if (TECH[d]) set.add(TECH[d]);
  if (files.some((f) => /(^|\/)Dockerfile/.test(f) || /docker-compose/.test(f))) set.add('Docker');
  if (files.some((f) => f.startsWith('.github/workflows/'))) set.add('GitHub Actions');
  if (files.some((f) => /\.tf$/.test(f))) set.add('Terraform');
  if (files.some((f) => /manifest\.json$/.test(f) && /extension/.test(f))) set.add('Chrome Extension (MV3)');
  if (files.some((f) => /(^|\/)infra\/.*(aws|cdk|cloudformation)|apprunner|ecs/i.test(f))) set.add('AWS');
  return [...set];
}

function packageManager(files, pkg) {
  if (pkg.packageManager) return pkg.packageManager.split('@')[0];
  if (files.includes('pnpm-lock.yaml')) return 'pnpm';
  if (files.includes('yarn.lock')) return 'yarn';
  if (files.includes('bun.lockb') || files.includes('bun.lock')) return 'bun';
  if (files.includes('package-lock.json') || files.includes('package.json')) return 'npm';
  if (files.includes('poetry.lock')) return 'poetry';
  if (files.includes('uv.lock')) return 'uv';
  if (files.includes('requirements.txt') || files.includes('pyproject.toml')) return 'pip';
  if (files.includes('go.mod')) return 'go';
  if (files.includes('Cargo.toml')) return 'cargo';
  return null;
}

function runtime(root, pkg) {
  const nvm = safeRead(join(root, '.nvmrc')).trim();
  if (nvm || pkg.engines?.node) return `Node.js ${nvm || pkg.engines.node}`;
  const py = safeRead(join(root, '.python-version')).trim();
  return py ? `Python ${py}` : null;
}

function components(workspacePkgs, read, root) {
  const names = new Set(workspacePkgs.map((w) => w.pkg.name).filter(Boolean));
  return workspacePkgs
    .filter((w) => w.pkg.name && !/(^|\/)(node_modules|fixtures|examples?)\//.test(w.dir))
    .map((w) => ({
      name: w.pkg.name,
      dir: w.dir,
      description: w.pkg.description || readmeSummary(read(`${w.dir}/README.md`)) || entryComment(root, w.dir) || '',
      internalDeps: depNames(w.pkg).filter((d) => names.has(d) && d !== w.pkg.name),
      bin: typeof w.pkg.bin === 'string' ? [w.pkg.name] : Object.keys(w.pkg.bin ?? {}),
    }))
    .sort((a, b) => a.dir.localeCompare(b.dir));
}

// "# @scope/name: what it is" → "what it is"; otherwise the first prose paragraph.
function readmeSummary(md) {
  const prose = md.replace(/```[\s\S]*?```/g, '');
  const sub = prose
    .split('\n')
    .filter((l) => /^#\s/.test(l))
    .map((l) => /^#\s+[^:—–]+?\s*(?::|—|–| - )\s*(.+)$/.exec(l)?.[1])
    .find(Boolean);
  if (sub) return sub.trim().replace(/^[a-z]+(?=\s)/, (w) => w[0].toUpperCase() + w.slice(1));
  const para = prose.split(/\n\s*\n/).map((p) => p.trim()).find((p) => /^[A-Z][a-z]/.test(p) && !/^[A-Z][\w ]{0,20}:/.test(p));
  return para ? firstParagraph(para) : '';
}

function entryComment(root, dir) {
  for (const f of ['src/index.ts', 'src/main.ts', 'src/index.js', 'index.js', 'main.py', '__init__.py']) {
    const text = safeRead(join(root, dir, f));
    const m = /^\s*(?:\/\/|#)\s*(.+)$|^\s*\/\*\*?\s*\n?\s*\*?\s*(.+)$/m.exec(text);
    if (m) return (m[1] ?? m[2]).trim();
  }
  return '';
}

function commands(rootPkg, workspacePkgs, read) {
  const scripts = Object.entries(rootPkg.scripts ?? {}).map(([name, cmd]) => ({ name, cmd }));
  const bins = workspacePkgs.flatMap((w) => (typeof w.pkg.bin === 'string' ? [w.pkg.name] : Object.keys(w.pkg.bin ?? {})));
  const make = [...read('Makefile').matchAll(/^([a-zA-Z][\w-]*):(?!=)/gm)].map((m) => m[1]);
  const pyScripts = [...(read('pyproject.toml').split(/\[project\.scripts\]/)[1] ?? '').matchAll(/^([\w-]+)\s*=/gm)].map((m) => m[1]);
  return { scripts, bins: [...new Set([...bins, ...pyScripts])], make };
}

function envVars(text) {
  const vars = [];
  let pendingComment = '';
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('#')) { pendingComment = line.replace(/^#+\s*/, ''); continue; }
    const m = /^([A-Z][A-Z0-9_]*)\s*=\s*([^#]*?)\s*(?:#\s*(.*))?$/.exec(line);
    if (m) {
      vars.push({ name: m[1], note: (m[3] || pendingComment || '').trim(), required: m[2] === '' });
      pendingComment = '';
    } else if (!line) pendingComment = '';
  }
  return vars;
}

function aiFacts(sample, files, deps, read) {
  const models = [...new Set([...sample.matchAll(MODEL_RE)].map((m) => m[1]))].filter((m) => !/-x+$|example/.test(m)).slice(0, 8);
  const datasets = files.filter((f) => /(^|\/)(data|datasets?|fixtures|corpus)\//i.test(f) && /\.(csv|jsonl?|parquet|tsv|arrow|txt)$/i.test(f));
  const evalFiles = files.filter((f) => /(^|\/)(bench(mark)?s?|evals?|evaluation)\//i.test(f));
  const evalText = evalFiles.slice(0, 80).map((f) => read(f)).join('\n');
  const metrics = [...new Set([...evalText.matchAll(METRIC_RE)].map((m) => m[1].toLowerCase()))].slice(0, 10);
  const providers = ['@anthropic-ai/sdk', '@anthropic-ai/bedrock-sdk', 'openai', 'torch', 'tensorflow', 'transformers', 'langchain', 'scikit-learn'].filter((d) => deps.has(d)).map((d) => TECH[d] ?? d);
  const datasetDirs = [...new Set(datasets.map((f) => f.split('/').slice(0, -1).join('/')))].map((dir) => ({ dir, files: datasets.filter((f) => f.startsWith(dir + '/')).length }));
  return { models, providers, datasets: datasetDirs.slice(0, 8), evalDirs: [...new Set(evalFiles.map((f) => f.split('/')[0]))], metrics };
}

function fintechFacts(sample, deps) {
  const providers = ['stripe', 'razorpay', 'paypal', 'plaid', 'braintree'].filter((d) => deps.has(d) || new RegExp(`\\b${d}\\b`, 'i').test(sample));
  const flows = [...new Set([...sample.matchAll(/\b(checkout|refund|payout|transfer|settlement|invoice|subscription|charge|webhook|ledger|reconcil\w*|kyc)\b/gi)].map((m) => m[1].toLowerCase()))];
  return { providers, flows };
}

function integrations(deps, files, sample) {
  const out = [];
  if (deps.has('@modelcontextprotocol/sdk')) out.push({ name: 'Model Context Protocol', detail: 'exposes tools to any MCP client (Claude, IDEs, agents)' });
  if (files.some((f) => /\.mcp\.json$/.test(f))) out.push({ name: 'MCP client config', detail: '`.mcp.json` registers the local server' });
  if (/navigator\.modelContext/.test(sample)) out.push({ name: 'WebMCP', detail: 'tools registered in-page via `navigator.modelContext`' });
  if (files.some((f) => /manifest\.json$/.test(f) && /extension/.test(f))) out.push({ name: 'Chrome extension', detail: 'Manifest V3 browser extension' });
  if (/whatsapp/i.test(files.join(' '))) out.push({ name: 'WhatsApp', detail: 'bot / messaging entry point' });
  if ([...deps].some((d) => /elevenlabs/.test(d)) || /elevenlabs/i.test(sample)) out.push({ name: 'ElevenLabs', detail: 'voice agent' });
  if (deps.has('@anthropic-ai/bedrock-sdk')) out.push({ name: 'Amazon Bedrock', detail: 'Claude via AWS' });
  if (files.some((f) => f.startsWith('.github/workflows/'))) out.push({ name: 'GitHub Actions', detail: files.filter((f) => f.startsWith('.github/workflows/')).map((f) => '`' + posix.basename(f) + '`').join(', ') });
  if (deps.has('stripe') || deps.has('razorpay')) out.push({ name: 'Payments', detail: [deps.has('stripe') && 'Stripe', deps.has('razorpay') && 'Razorpay'].filter(Boolean).join(', ') });
  if (/webhook/i.test(sample)) out.push({ name: 'Webhooks', detail: 'incoming/outgoing HTTP callbacks' });
  return out;
}

function testing(deps, files, pkg) {
  const frameworks = ['vitest', 'jest', 'mocha', 'playwright', '@playwright/test', 'cypress', 'pytest'].filter((d) => deps.has(d)).map((d) => TECH[d] ?? d);
  const testFiles = files.filter((f) => /\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)tests?\/.*\.py$|_test\.go$/.test(f)).length;
  return { frameworks: [...new Set(frameworks)], testFiles, command: pkg.scripts?.test ? 'test' : null };
}

function deployment(files) {
  const out = [];
  if (files.some((f) => /(^|\/)Dockerfile/.test(f))) out.push('Dockerfile');
  if (files.includes('docker-compose.yml') || files.includes('docker-compose.yaml') || files.includes('compose.yaml')) out.push('docker-compose');
  if (files.some((f) => f.startsWith('infra/'))) out.push('infra/');
  for (const f of ['vercel.json', 'netlify.toml', 'fly.toml', 'render.yaml', 'Procfile', 'app.yaml']) if (files.includes(f)) out.push(f);
  return out;
}

function topLevelTree(files) {
  const dirs = {};
  for (const f of files) {
    const parts = f.split('/');
    if (parts.length < 2 || parts[0].startsWith('.')) continue;
    const key = parts[0];
    dirs[key] ??= new Set();
    if (parts.length > 2) dirs[key].add(parts[1]);
  }
  return Object.entries(dirs).map(([dir, kids]) => ({ dir, children: [...kids].sort() })).sort((a, b) => a.dir.localeCompare(b.dir));
}

// ---------- small helpers ----------

export function sectionBody(md, headingRe) {
  const lines = md.split('\n');
  const start = lines.findIndex((l) => /^##+\s/.test(l) && headingRe.test(l.replace(/^#+\s*/, '').trim()));
  if (start < 0) return '';
  const level = lines[start].match(/^#+/)[0].length;
  const end = lines.findIndex((l, i) => i > start && new RegExp(`^#{1,${level}}\\s`).test(l));
  return lines.slice(start + 1, end < 0 ? undefined : end).join('\n').trim();
}

export function firstParagraph(md = '') {
  const paras = md
    .replace(/<!--[\s\S]*?-->/g, '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p && !/^(#|!\[|\[!\[|<|```|\||-{3,}|>\s*\*\*status)/i.test(p));
  const p = paras[0];
  if (!p) return null;
  const text = p.replace(/^>\s?/gm, '').replace(/\s*\n\s*/g, ' ').trim();
  return text.length > 280 ? `${text.slice(0, 277).replace(/\s+\S*$/, '')}…` : text;
}

function titleFromReadme(md) {
  return /^#\s+(.+)$/m.exec(md)?.[1].trim() ?? null;
}

function licenseName(text) {
  if (!text) return null;
  const m = /(MIT|Apache License|GNU GENERAL PUBLIC LICENSE|BSD \d-Clause|Mozilla Public License|ISC)/i.exec(text);
  return m ? m[1].replace(/GNU GENERAL PUBLIC LICENSE/i, 'GPL').replace('Apache License', 'Apache-2.0') : 'see LICENSE';
}

function depNames(pkg) {
  return Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies });
}

function pythonDeps(text) {
  return [...text.matchAll(/^\s*["']?([A-Za-z][\w.-]+)\s*(?:[=<>~!]=?|["',\]]|$)/gm)]
    .map((m) => m[1].toLowerCase())
    .filter((d) => !/^(name|version|description|requires|readme|authors|license|python|build-backend|dependencies)$/.test(d));
}

function json(text) {
  try { return JSON.parse(text); } catch { return null; }
}

function safeRead(p) {
  try {
    return statSync(p).size > 2_000_000 ? '' : readFileSync(p, 'utf8').replace(/\r\n?/g, '\n');
  } catch {
    return '';
  }
}

