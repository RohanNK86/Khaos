// End-to-end: real git repo, real hooks, real commits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../commit.mjs', import.meta.url));
const env = { ...process.env, WHACKIEST_NONINTERACTIVE: '1', WHACKIEST_AI: '0', NO_COLOR: '1', GIT_EDITOR: 'true', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' };
delete env.WHACKIEST_SKIP;

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'whackiest-hooks-'));
  const git = (...args) => execFileSync('git', args, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '-b', 'main');
  git('config', 'commit.gpgsign', 'false');
  execFileSync('node', [CLI, 'install'], { cwd: dir, env, stdio: 'pipe' });
  const write = (p, s) => {
    mkdirSync(join(dir, p, '..'), { recursive: true });
    writeFileSync(join(dir, p), s);
  };
  const lastMessage = () => git('log', '-1', '--format=%B').trim();
  return { dir, git, write, lastMessage };
}

test('editor flow: suggestion is pre-filled and committed', () => {
  const { git, write, lastMessage } = setup();
  write('src/auth/login.js', 'export function googleLogin() {\n  return redirect();\n}\n');
  git('add', '.');
  git('commit', '-q'); // GIT_EDITOR=true accepts the pre-filled message as-is
  assert.equal(lastMessage().split('\n')[0], 'whack: add google login in auth');
});

test('-m without a prefix gets the classified prefix (non-interactive)', () => {
  const { git, write, lastMessage } = setup();
  write('README.md', '# hi\n\nInstall with npm.\n');
  git('add', '.');
  git('commit', '-q', '-m', 'Explain install steps');
  assert.equal(lastMessage(), 'scribble: explain install steps');
});

test('-m with a valid prefix is kept untouched', () => {
  const { git, write, lastMessage } = setup();
  write('src/a.js', 'export const a = 1;\n');
  git('add', '.');
  git('commit', '-q', '-m', 'experiment: try a thing');
  assert.equal(lastMessage(), 'experiment: try a thing');
});

test('commit-msg rejects a bad final message', () => {
  const { dir } = setup();
  const msg = join(dir, 'MSG');
  writeFileSync(msg, 'feat: nope\n');
  assert.throws(() => execFileSync('node', [CLI, 'hook', 'commit-msg', msg], { cwd: dir, env, stdio: 'pipe' }));
  writeFileSync(msg, 'whack: yes\n');
  execFileSync('node', [CLI, 'hook', 'commit-msg', msg], { cwd: dir, env, stdio: 'pipe' });
});

test('WHACKIEST_SKIP=1 bypasses everything', () => {
  const { dir, git, write, lastMessage } = setup();
  write('x.txt', 'x');
  git('add', '.');
  execFileSync('git', ['commit', '-q', '-m', 'whatever'], { cwd: dir, env: { ...env, WHACKIEST_SKIP: '1' }, stdio: 'pipe' });
  assert.equal(lastMessage(), 'whatever');
});
