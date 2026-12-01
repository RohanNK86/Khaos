import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../lib/classify.mjs';
import { isValidMessage, prefixOf } from '../lib/convention.mjs';

const file = (path, o = {}) => ({ path, status: 'M', added: 5, deleted: 0, addedText: '', removedText: '', ...o });

test('docs-only change → scribble, names the guide', () => {
  const r = classify([file('docs/installation.md', { added: 30 })]);
  assert.equal(r.prefix, 'scribble');
  assert.equal(r.message, 'scribble: update installation guide');
});

test('new source file with new exported function → whack', () => {
  const r = classify([
    file('src/auth/googleLogin.ts', { status: 'A', added: 60, addedText: 'export async function handleGoogleLogin(req) {\n  return oauth.redirect(req);\n}\n' }),
  ]);
  assert.equal(r.prefix, 'whack');
  assert.equal(r.message, 'whack: add google login in auth');
});

test('small balanced edit with null guard → unbreak', () => {
  const r = classify([
    file('src/api/client.ts', {
      added: 3, deleted: 2,
      addedText: 'if (!res?.data) return null;\nconst timeout = opts.timeout ?? 5000;\n',
      removedText: 'return res.data;\nconst timeout = opts.timeout;\n',
    }),
  ]);
  assert.equal(r.prefix, 'unbreak');
  assert.match(r.message, /^unbreak: fix /);
});

test('stylesheet change → polish', () => {
  const r = classify([file('src/styles/dashboard.css', { added: 40, deleted: 12 })]);
  assert.equal(r.prefix, 'polish');
  assert.match(r.message, /^polish: improve .*styling$/);
});

test('test files → checkpoint', () => {
  const r = classify([file('src/payments.test.ts', { status: 'A', added: 80 })]);
  assert.equal(r.prefix, 'checkpoint');
  assert.equal(r.message, 'checkpoint: add tests for payments');
});

test('LLM call code → brainwave', () => {
  const r = classify([
    file('src/predict.ts', {
      status: 'A', added: 20,
      addedText: "import Anthropic from '@anthropic-ai/sdk';\nexport async function predictChurn(x) {\n  return client.messages.create({ model: 'claude-haiku-5-5', messages: [prompt] });\n}\n",
    }),
  ]);
  assert.equal(r.prefix, 'brainwave');
  assert.equal(r.message, 'brainwave: implement predict churn');
});

test('caching / memoisation → tune', () => {
  const r = classify([
    file('src/search.ts', { added: 8, deleted: 3, addedText: 'const cache = new Map();\nconst memoized = memoize(lookup);\nawait Promise.all(batch.map(fetchOne));\n// cache results to cut latency\n' }),
  ]);
  assert.equal(r.prefix, 'tune');
});

test('rename only / config only → blueprint', () => {
  assert.equal(classify([file('src/new/place.ts', { status: 'R', oldPath: 'src/old/place.ts', added: 0 })]).message, 'blueprint: move old/place.ts to new/place.ts');
  assert.equal(classify([file('.github/workflows/ci.yml', { added: 4 })]).message, 'blueprint: update CI workflow');
});

test('experiments folder → experiment', () => {
  assert.equal(classify([file('experiments/vector-search.ts', { status: 'A', added: 50 })]).prefix, 'experiment');
});

test('mixed change: dominant prefix wins, others reported with a split hint', () => {
  const r = classify([
    file('src/checkout/pay.ts', { status: 'A', added: 120, addedText: 'export function createCheckout() {}\n' }),
    file('docs/payments.md', { status: 'A', added: 70 }),
  ]);
  assert.equal(r.prefix, 'whack');
  assert.ok(r.secondary.includes('scribble'));
  assert.ok(r.ambiguous);
  assert.ok(r.splitHint.some((l) => l.startsWith('scribble: docs/payments.md')));
  assert.match(r.body, /Also documentation \(scribble\)/);
});

test('lockfile never dominates', () => {
  const r = classify([
    file('pnpm-lock.yaml', { added: 3000, deleted: 2000 }),
    file('src/feature.ts', { status: 'A', added: 40, addedText: 'export function shareLink() {}\n' }),
  ]);
  assert.equal(r.prefix, 'whack');
});

test('branch name nudges ambiguous changes', () => {
  const files = [file('src/util.ts', { added: 4, deleted: 4 })];
  assert.equal(classify(files, { branch: 'perf/faster-lookup' }).prefix, 'tune');
});

test('message format validation', () => {
  assert.ok(isValidMessage('whack: add google login'));
  assert.ok(isValidMessage('unbreak(api): resolve API timeout issue'));
  assert.ok(isValidMessage('[sinchana] polish: improve dashboard layout'));
  assert.ok(isValidMessage('Merge branch main into dev'));
  assert.ok(!isValidMessage('feat: add google login'));
  assert.ok(!isValidMessage('whack:no space'));
  assert.ok(!isValidMessage('fixed stuff'));
  assert.equal(prefixOf('tune: cache lookups'), 'tune');
});
