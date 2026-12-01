// Thin wrappers over git for reading staged changes.
import { execFileSync } from 'node:child_process';

const MAX_TEXT_PER_FILE = 20_000;

export function git(args, opts = {}) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], ...opts });
}

export function tryGit(args) {
  try {
    return git(args).trim();
  } catch {
    return '';
  }
}

export const repoRoot = () => tryGit(['rev-parse', '--show-toplevel']);
export const currentBranch = () => tryGit(['rev-parse', '--abbrev-ref', 'HEAD']);
export const gitPath = (p) => tryGit(['rev-parse', '--git-path', p]);

/** Reads every staged change as a FileChange (see classify.mjs). */
export function stagedChanges() {
  const status = parseNameStatus(git(['diff', '--cached', '-M', '--name-status', '-z']));
  const stats = parseNumstat(git(['diff', '--cached', '-M', '--numstat', '-z']));
  const patches = parsePatch(git(['diff', '--cached', '-M', '--unified=0', '--no-color', '--no-ext-diff']));
  return status.map((s) => {
    const st = stats.get(s.path) ?? { added: 0, deleted: 0, binary: false };
    const patch = patches.get(s.path) ?? { addedText: '', removedText: '' };
    return { ...s, ...st, ...patch };
  });
}

function parseNameStatus(out) {
  const parts = out.split('\0').filter(Boolean);
  const res = [];
  for (let i = 0; i < parts.length; ) {
    const code = parts[i++];
    const status = code[0];
    if (status === 'R' || status === 'C') {
      res.push({ status, oldPath: parts[i++], path: parts[i++] });
    } else {
      res.push({ status, path: parts[i++] });
    }
  }
  return res;
}

function parseNumstat(out) {
  const map = new Map();
  const parts = out.split('\0');
  for (let i = 0; i < parts.length; i++) {
    const m = /^(-|\d+)\t(-|\d+)\t(.*)$/s.exec(parts[i]);
    if (!m) continue;
    let path = m[3];
    if (path === '') {
      i += 2; // rename: old\0new\0
      path = parts[i];
    }
    const binary = m[1] === '-';
    map.set(path, { added: binary ? 0 : Number(m[1]), deleted: binary ? 0 : Number(m[2]), binary });
  }
  return map;
}

function parsePatch(out) {
  const map = new Map();
  let cur = null;
  for (const line of out.split('\n')) {
    if (line.startsWith('diff --git ')) {
      cur = { addedText: '', removedText: '' };
      continue;
    }
    if (!cur) continue;
    if (line.startsWith('+++ ')) {
      const p = line.slice(4).replace(/^b\//, '');
      if (p !== '/dev/null') map.set(unquote(p), cur);
      continue;
    }
    if (line.startsWith('--- ')) {
      const p = line.slice(4).replace(/^a\//, '');
      if (p !== '/dev/null') map.set(unquote(p), cur); // deletions only have a --- path
      continue;
    }
    if (line.startsWith('+') && cur.addedText.length < MAX_TEXT_PER_FILE) cur.addedText += line.slice(1) + '\n';
    else if (line.startsWith('-') && cur.removedText.length < MAX_TEXT_PER_FILE) cur.removedText += line.slice(1) + '\n';
  }
  return map;
}

const unquote = (p) => (p.startsWith('"') && p.endsWith('"') ? p.slice(1, -1) : p);
