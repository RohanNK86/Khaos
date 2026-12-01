#!/usr/bin/env node
// wHACKiest commit assistant: classify staged changes and suggest `<prefix>: <description>`.
//
//   node tools/whackiest/commit.mjs install      install git hooks in the current repo
//   node tools/whackiest/commit.mjs uninstall    remove them
//   node tools/whackiest/commit.mjs suggest      print a suggestion for what is staged (--json for machines)
//   node tools/whackiest/commit.mjs hook <name>  entry point used by the hooks themselves
//
// Env: WHACKIEST_SKIP=1 bypasses every hook · WHACKIEST_AI=1 lets Claude refine the suggestion
//      (needs ANTHROPIC_API_KEY and @anthropic-ai/sdk) · NO_COLOR disables colour.
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, chmodSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { classify } from './lib/classify.mjs';
import { PREFIXES, PREFIX_NAMES, isValidMessage, prefixOf } from './lib/convention.mjs';
import { currentBranch, gitPath, repoRoot, stagedChanges, tryGit } from './lib/git.mjs';
import { aiAvailable, askJson } from './lib/llm.mjs';

const SELF = fileURLToPath(import.meta.url);
const HOOKS = ['pre-commit', 'prepare-commit-msg', 'commit-msg'];
const MARKER = '# managed-by: whackiest';
const useColor = !process.env.NO_COLOR && (Boolean(process.stderr.isTTY) || process.env.WHACKIEST_TTY === '1');
const c = (code) => (s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
const bold = c('1'), dim = c('2'), green = c('32'), yellow = c('33'), red = c('31'), cyan = c('36');
const log = (...a) => console.error(...a);

// ---------------- suggestion ----------------

async function buildSuggestion() {
  const files = stagedChanges();
  if (!files.length) return null;
  const heuristic = classify(files, { branch: currentBranch() });
  const ai = process.env.WHACKIEST_AI === '1' ? await aiRefine(files, heuristic) : null;
  return ai ? { ...heuristic, ...ai, source: 'ai', heuristic: heuristic.message } : { ...heuristic, source: 'heuristic' };
}

async function aiRefine(files, h) {
  if (!aiAvailable()) return null;
  const diff = files
    .filter((f) => !/lock|\.min\./.test(f.path))
    .map((f) => `### ${f.status} ${f.path} (+${f.added} -${f.deleted})\n${f.addedText.slice(0, 1500)}`)
    .join('\n')
    .slice(0, 12_000);
  const table = PREFIX_NAMES.map((p) => `${p}: ${PREFIXES[p].purpose}`).join('\n');
  const res = await askJson({
    system: `You write git commit messages in the wHACKiest convention "<prefix>: <description>".\nPrefixes:\n${table}\nDescription: imperative, lower-case, under 60 characters, says what changed for a reader, no trailing period.`,
    prompt: `A rule-based classifier suggested "${h.message}" (scores: ${JSON.stringify(h.ranked)}).\nConfirm or correct it from the staged diff below. If the change mixes categories, pick the dominant one and mention the rest in the body.\n\n${diff}`,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['prefix', 'description', 'body'],
      properties: {
        prefix: { type: 'string', enum: PREFIX_NAMES },
        description: { type: 'string' },
        body: { type: 'string' },
      },
    },
    maxTokens: 1000,
    timeoutMs: 15_000,
  });
  if (!res || !PREFIX_NAMES.includes(res.prefix) || !res.description?.trim()) return null;
  const description = res.description.trim().replace(/^\w+:\s*/, '').replace(/\.$/, '');
  return { prefix: res.prefix, description, message: `${res.prefix}: ${description}`, body: res.body.trim() || h.body };
}

function treeId() {
  return tryGit(['write-tree']); // hash of the index: identifies exactly what is staged
}

function cachePath() {
  return gitPath('whackiest-suggestion.json');
}

async function cachedSuggestion() {
  const tree = treeId();
  try {
    const cached = JSON.parse(readFileSync(cachePath(), 'utf8'));
    if (cached.tree === tree) return cached.suggestion;
  } catch {}
  const suggestion = await buildSuggestion();
  try {
    writeFileSync(cachePath(), JSON.stringify({ tree, suggestion }));
  } catch {}
  return suggestion;
}

function printSuggestion(s) {
  log('');
  log(`${bold(cyan('wHACKiest'))} ${dim('· staged changes classified')}${s.source === 'ai' ? dim(' (refined by Claude)') : ''}`);
  log(`  ${bold('Suggested:')} ${green(s.message)}  ${dim(`confidence ${Math.round(s.confidence * 100)}%`)}`);
  const top = s.ranked.slice(0, 4).map((r) => `${r.prefix} ${Math.round(r.score * 100)}%`).join(' · ');
  log(`  ${dim('Scores:')}    ${dim(top)}`);
  if (s.secondary?.length) {
    log(`  ${yellow('Mixed change')} — also looks like ${s.secondary.map((p) => bold(p)).join(', ')}. Consider splitting:`);
    for (const line of s.splitHint ?? []) log(`    ${dim('•')} ${line}`);
  }
  log('');
}

// ---------------- hooks ----------------

async function hookPreCommit() {
  const s = await cachedSuggestion();
  if (s) printSuggestion(s);
  return 0;
}

async function hookPrepareCommitMsg(msgFile, source) {
  if (['merge', 'squash', 'commit'].includes(source)) return 0; // merges, squashes, amend/-c keep git's message
  const s = await cachedSuggestion();
  if (!s) return 0;
  const current = readFileSync(msgFile, 'utf8');
  const userLines = current.split('\n').filter((l) => !l.startsWith('#'));
  const userFirst = userLines.find((l) => l.trim())?.trim() ?? '';

  if (!userFirst) {
    // Editor is about to open: pre-fill the suggestion, with the analysis as comments.
    writeFileSync(msgFile, `${s.message}\n\n${s.body}\n${analysisComment(s)}${current}`);
    return 0;
  }
  if (isValidMessage(userFirst)) {
    const mine = prefixOf(userFirst);
    if (mine && mine !== s.prefix) log(dim(`wHACKiest: you chose "${mine}", the classifier would say "${s.prefix}". Keeping yours.`));
    return 0;
  }

  const rest = current.slice(current.indexOf(userFirst) + userFirst.length);
  const prefixed = `${s.prefix}: ${lowerFirst(userFirst)}`;
  const chosen = process.env.WHACKIEST_TTY === '1' ? await reviewInteractively(s, userFirst, prefixed) : null;
  if (chosen === false) return 1;
  const finalLine = chosen ?? prefixed;
  writeFileSync(msgFile, finalLine + rest);
  if (chosen == null) log(`${cyan('wHACKiest')}: message had no prefix, committed as ${green(finalLine)}`);
  return 0;
}

async function reviewInteractively(s, userFirst, prefixed) {
  printSuggestion(s);
  log(`  Your message: ${bold(userFirst)}`);
  log(`  ${bold('[a]')} use suggestion   ${bold('[p]')} "${prefixed}"   ${bold('[e]')} edit   ${bold('[c]')} change prefix   ${bold('[x]')} abort`);
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    for (;;) {
      const ans = (await rl.question('  Choice [p]: ')).trim().toLowerCase() || 'p';
      if (ans === 'a') return s.message;
      if (ans === 'p') return prefixed;
      if (ans === 'x') return false;
      if (ans === 'e') {
        const line = (await rl.question(`  Message (${dim('blank keeps suggestion')}): `)).trim();
        const msg = line || s.message;
        if (isValidMessage(msg)) return msg;
        log(red(`  "${msg}" is not "<prefix>: <description>". Try again.`));
      }
      if (ans === 'c') {
        log(`  ${PREFIX_NAMES.map((p, i) => `${i + 1}) ${p}`).join('  ')}`);
        const n = Number((await rl.question('  Prefix number: ')).trim());
        const p = PREFIX_NAMES[n - 1];
        if (p) return `${p}: ${lowerFirst(userFirst)}`;
      }
    }
  } finally {
    rl.close();
  }
}

function hookCommitMsg(msgFile) {
  const first = readFileSync(msgFile, 'utf8').split('\n').find((l) => l.trim() && !l.startsWith('#'))?.trim() ?? '';
  if (isValidMessage(first)) return 0;
  log('');
  log(red(bold('✖ wHACKiest: commit message must be "<prefix>: <description>"')));
  log(`  Got: ${first ? bold(first) : dim('(empty)')}`);
  log('  Prefixes:');
  for (const p of PREFIX_NAMES) log(`    ${bold(p.padEnd(11))} ${dim(PREFIXES[p].purpose)}`);
  log(dim('  Run `node tools/whackiest/commit.mjs suggest` for a suggestion, or set WHACKIEST_SKIP=1 to bypass.'));
  log('');
  return 1;
}

function analysisComment(s) {
  const lines = [
    '',
    `wHACKiest suggestion (${s.source}, confidence ${Math.round(s.confidence * 100)}%). Edit freely; lines starting with # are ignored.`,
    `Scores: ${s.ranked.map((r) => `${r.prefix} ${Math.round(r.score * 100)}%`).join(', ')}`,
    ...(s.secondary?.length ? ['Mixed change; consider splitting into separate commits:', ...(s.splitHint ?? []).map((l) => `  ${l}`)] : []),
    `Prefixes: ${PREFIX_NAMES.join(', ')}`,
    '',
  ];
  return lines.map((l) => (l ? `# ${l}` : '#')).join('\n') + '\n';
}

const lowerFirst = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

// ---------------- install ----------------

function shim(name, scriptRef) {
  const run = `node "${scriptRef}" hook ${name} "$@"`;
  const tty = name === 'prepare-commit-msg'
    ? `if [ -z "$WHACKIEST_NONINTERACTIVE" ] && (exec </dev/tty) 2>/dev/null; then\n  WHACKIEST_TTY=1 exec ${run} </dev/tty\nfi\n`
    : '';
  return `#!/bin/sh\n${MARKER}\n[ "$WHACKIEST_SKIP" = "1" ] && exit 0\ncommand -v node >/dev/null 2>&1 || { echo "wHACKiest: node not found, skipping $0" >&2; exit 0; }\n${tty}exec ${run}\n`;
}

function install(force) {
  const root = repoRoot();
  if (!root) throw new Error('not inside a git repository');
  const hooksDir = resolve(root, gitPath('hooks'));
  mkdirSync(hooksDir, { recursive: true });
  const rel = relative(root, SELF).replaceAll('\\', '/');
  const scriptRef = rel.startsWith('..') ? SELF.replaceAll('\\', '/') : rel; // in-repo: portable relative path
  for (const name of HOOKS) {
    const target = resolve(hooksDir, name);
    if (existsSync(target) && !readFileSync(target, 'utf8').includes(MARKER)) {
      if (!force) {
        log(yellow(`skip ${name}: an existing hook is there (re-run with --force to back it up and replace)`));
        continue;
      }
      writeFileSync(`${target}.pre-whackiest`, readFileSync(target));
    }
    writeFileSync(target, shim(name, scriptRef));
    chmodSync(target, 0o755);
    log(`${green('✔')} ${name} → ${dim(target)}`);
  }
  log(`\n${bold('wHACKiest hooks installed.')} Stage something and run ${cyan('git commit')}.`);
}

function uninstall() {
  const hooksDir = resolve(repoRoot(), gitPath('hooks'));
  for (const name of HOOKS) {
    const target = resolve(hooksDir, name);
    if (existsSync(target) && readFileSync(target, 'utf8').includes(MARKER)) {
      rmSync(target);
      if (existsSync(`${target}.pre-whackiest`)) writeFileSync(target, readFileSync(`${target}.pre-whackiest`));
      log(`${green('✔')} removed ${name}`);
    }
  }
}

// ---------------- main ----------------

async function main(argv) {
  const [cmd, ...rest] = argv;
  if (process.env.WHACKIEST_SKIP === '1' && cmd === 'hook') return 0;
  switch (cmd) {
    case 'install': install(rest.includes('--force')); return 0;
    case 'uninstall': uninstall(); return 0;
    case 'suggest': {
      const s = await buildSuggestion();
      if (!s) { log('Nothing staged.'); return 1; }
      if (rest.includes('--json')) console.log(JSON.stringify(s, null, 2));
      else { printSuggestion(s); console.log(s.message); }
      return 0;
    }
    case 'hook': {
      const [name, ...args] = rest;
      if (name === 'pre-commit') return hookPreCommit();
      if (name === 'prepare-commit-msg') return hookPrepareCommitMsg(args[0], args[1] ?? '');
      if (name === 'commit-msg') return hookCommitMsg(args[0]);
      throw new Error(`unknown hook ${name}`);
    }
    default:
      log('usage: commit.mjs <install [--force] | uninstall | suggest [--json] | hook <name>>');
      return cmd ? 1 : 0;
  }
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (err) => {
    log(red(`wHACKiest: ${err.message}`));
    // A bug in the assistant must never block a commit, except the explicit format check.
    process.exit(process.argv[3] === 'commit-msg' ? 1 : 0);
  },
);
