import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { buildProfile } from '../lib/profile.mjs';
import { mergeReadme, planSections, profileHash, renderSections } from '../lib/render.mjs';

function repo(files) {
  const root = mkdtempSync(join(tmpdir(), 'whackiest-'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), typeof content === 'string' ? content : JSON.stringify(content));
  }
  return root;
}

const generate = (root, existing = '') => {
  const p = buildProfile(root);
  return { p, md: mergeReadme(existing, renderSections(p), { title: p.title, tagline: p.description, hash: profileHash(p) }) };
};

test('fintech project gets transaction + security sections', () => {
  const root = repo({
    'package.json': { name: 'paysplit', description: 'Split bills and settle up over UPI', dependencies: { stripe: '1', express: '4', bcrypt: '5' } },
    'PROBLEM_STATEMENT.md': '# Problem\nFriends struggle to settle shared expenses. Build a payment and transaction tracker with a wallet, UPI payouts and fraud checks.',
    'src/pay.js': 'export async function checkout() { await stripe.charges.create({}); }\nexport function refund() {}\n// webhook handler\n',
    '.env.example': 'STRIPE_SECRET_KEY=\nPORT=3000 # http port\n',
  });
  const { p, md } = generate(root);
  assert.equal(p.categories.primary, 'fintech');
  assert.ok(planSections(p).includes('transactions'));
  assert.match(md, /## Transaction workflow[\s\S]*Stripe|stripe/);
  assert.match(md, /## Security considerations[\s\S]*`STRIPE_SECRET_KEY`/);
  assert.match(md, /## Problem statement/);
  assert.doesNotMatch(md, /## Models/);
});

test('AI/ML project gets models, datasets and evaluation', () => {
  const root = repo({
    'requirements.txt': 'torch==2.3\nscikit-learn\npandas\n',
    'PROBLEM_STATEMENT.md': 'Build a machine learning model for crop disease prediction from leaf images. Report accuracy and F1 on a held-out dataset.',
    'data/train.csv': 'a,b\n1,2\n',
    'eval/evaluate.py': 'print("accuracy", acc, "f1", f1, "precision", p)\n',
    'model.py': 'MODEL = "claude-haiku-5-5"\nimport torch\n',
  });
  const { p, md } = generate(root);
  assert.equal(p.categories.primary, 'ai-ml');
  for (const h of ['## Models', '## Datasets', '## Evaluation metrics']) assert.ok(md.includes(h), h);
  assert.match(md, /accuracy/);
  assert.match(md, /`data\/`/);
  assert.match(md, /pip install -r requirements.txt/);
});

test('developer tool gets commands and integrations', () => {
  const root = repo({
    'package.json': { name: 'gitbuddy', description: 'A CLI developer tool for git workflow automation', bin: { gitbuddy: 'cli.js' }, scripts: { build: 'tsc', lint: 'eslint .' }, dependencies: { commander: '12', '@modelcontextprotocol/sdk': '1' } },
    'cli.js': '#!/usr/bin/env node\n',
    '.github/workflows/ci.yml': 'on: push\n',
  });
  const { p, md } = generate(root);
  assert.equal(p.categories.primary, 'developer-tool');
  assert.match(md, /## Commands[\s\S]*`npm run build`/);
  assert.match(md, /## Integrations[\s\S]*Model Context Protocol/);
});

test('merge keeps human sections and skips topics they already cover', () => {
  const root = repo({ 'package.json': { name: 'shop', scripts: { dev: 'next dev' }, dependencies: { next: '15', react: '19' } } });
  const human = '# Shop\n\nOur hand-written intro paragraph about the shop.\n\n## Getting started\n\nRun `pnpm dev` and open the site.\n\n## Team\n\nAda and Linus.\n';
  const { md } = generate(root, human);
  assert.ok(md.startsWith('# Shop\n\nOur hand-written intro paragraph about the shop.'));
  assert.match(md, /## Getting started\n\nRun `pnpm dev` and open the site\./);
  assert.doesNotMatch(md, /## Installation/); // covered by "Getting started"
  assert.doesNotMatch(md, /## Overview/); // covered by the human intro
  assert.ok(md.indexOf('whackiest:begin glance') < md.indexOf('## Getting started'));
  assert.ok(md.lastIndexOf('whackiest:end') < md.indexOf('## Team')); // generated content stays above Team
});

test('regeneration is idempotent and human edits outside markers survive', () => {
  const root = repo({ 'package.json': { name: 'shop', dependencies: { express: '4' } }, 'src/a.test.js': '' });
  const first = generate(root).md;
  const edited = first.replace('# shop', '# shop\n\nA note someone added by hand.');
  const second = generate(root, edited).md;
  assert.equal(generate(root, second).md, second);
  assert.match(second, /A note someone added by hand\./);
});
