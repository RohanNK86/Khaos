# wHACKiest toolkit: commit classification + personalised READMEs

Brownie Challenge 1 for wHACKiest 2026 (team khaos). It has two parts and no runtime dependencies (Node ≥ 20, git):

| Part | Where | What it does |
|---|---|---|
| **Commit assistant** | `commit.mjs` + git hooks | Reads the staged diff, classifies it into a wHACKiest prefix, writes a commit message for you to review and edit, and rejects malformed messages |
| **README generator** | `readme.mjs` + `action.yml` | Works out what the project is (problem statement, category, stack, components, commands, config), then writes a README whose sections fit that kind of project. It never overwrites sections people wrote. |

Both work in any repository: copy `tools/whackiest/` or point `uses:` at it.

## 1 · Commit assistant

### Convention

| Prefix | Purpose | | Prefix | Purpose |
|---|---|---|---|---|
| `whack` | New features | | `blueprint` | Architecture and refactoring |
| `unbreak` | Bug fixes | | `scribble` | Documentation |
| `polish` | UI/UX improvements | | `tune` | Performance improvements |
| `brainwave` | AI/ML implementations | | `checkpoint` | Testing and validation |
| `experiment` | Experiments and prototypes | | | |

Format: `<prefix>: <description>`. Also accepted: `<prefix>(scope): …`, a leading `[name] ` author tag, and messages git generates itself (`Merge …`, `Revert "…"`, `fixup! …`).

### Install

```bash
pnpm hooks:install            # or: node tools/whackiest/commit.mjs install
```

This writes three small shims into the repo's hooks folder; nothing is committed. An existing non-wHACKiest hook is left alone unless you pass `--force`, in which case it is backed up to `<hook>.pre-whackiest`. To remove the hooks, run `node tools/whackiest/commit.mjs uninstall`.

### What happens on `git commit`

| Hook | Job |
|---|---|
| `pre-commit` | Classifies the staged changes and prints the suggestion, the per-prefix scores, and a **split hint** when the change mixes categories. The result is cached against the index tree hash. |
| `prepare-commit-msg` | **`git commit`** (editor): the suggestion and a body listing the files are pre-filled, and the analysis follows as `#` comments. Edit or accept it. **`git commit -m "…"` without a prefix**: in a terminal you choose `[a]` use the suggestion, `[p]` keep your text with the suggested prefix, `[e]` edit, `[c]` pick another prefix, or `[x]` abort. In a GUI or non-interactive session the suggested prefix is added and a note is printed. A message that already has a valid prefix is never changed. |
| `commit-msg` | Rejects any final message that isn't `<prefix>: <description>` and lists the prefixes. |

Merges, squashes and `--amend` keep git's own message. `WHACKIEST_SKIP=1 git commit …` bypasses every hook.

Run `pnpm commit:suggest` (or `node tools/whackiest/commit.mjs suggest --json`) to see the suggestion without committing.

### How classification works

Each staged file gets a weight (lines changed, capped; lockfiles near zero) and a probability split across prefixes:

- **Path rules** (strong): `docs/`, `*.md` → scribble · `*.test.*`, `tests/` → checkpoint · `experiments/`, `bench/` → experiment · `*.css`, assets → polish · CI, Docker, `infra/`, config, renames, deletions → blueprint · `*.ipynb`, model weights → brainwave.
- **Source signals** (from added lines): new files or new declarations → whack · fix/guard/null/timeout words, `?.` / `??`, and small balanced edits → unbreak · cache/memoize/batch/`Promise.all` → tune · an AI SDK import, model ids or prompts → brainwave · className/layout/a11y in UI files → polish · refactor/rename/heavy deletions → blueprint.
- **Branch name** (`fix/…`, `perf/…`, `docs/…`) adds a prior.

The highest weighted total becomes the prefix. Any other prefix with at least 20% is reported as a secondary category: the commit body lists those files and the hook suggests splitting the commit. The description comes from what actually changed: new function, class or route names (`handleGoogleLogin` → "google login"), the common folder, doc titles, or renamed paths. Examples: `whack: add google login in auth`, `checkpoint: add tests for payments`, `blueprint: update CI workflow`.

**Optional AI refinement:** `WHACKIEST_AI=1` plus `ANTHROPIC_API_KEY` (with `@anthropic-ai/sdk` resolvable) sends the classifier's guess and a trimmed diff to Claude (`claude-haiku-5-5`, override with `WHACKIEST_MODEL`). Claude confirms or corrects it through a JSON-schema structured output. This is opt-in because it sends code off the machine; lines that look like credentials are redacted first. If anything fails, the heuristic result is used.

## 2 · README generator

```bash
pnpm readme:generate          # write/update README.md
node tools/whackiest/readme.mjs --dry-run    # print instead of writing
node tools/whackiest/readme.mjs --profile    # show what it detected (JSON)
node tools/whackiest/readme.mjs --check      # exit 1 if out of date (CI gate)
```

**Understanding the project.** The problem statement comes from `PROBLEM_STATEMENT.md` (or `docs/…`, or `.whackiest.json`). If there isn't one, it falls back to the README's "Problem" section, then `PRODUCT.md`. The **category** is scored from the problem statement (weighted ×3), the README, dependencies and paths: AI/ML, Fintech, Developer tool, Web app, Mobile, Civic/GovTech, HealthTech, EdTech, Data, Web3 or IoT. One primary category is picked, plus up to two secondary ones. Facts gathered:

- languages, technologies and runtime
- workspace components, with descriptions from their READMEs and an import graph
- scripts, CLI binaries and make targets
- `.env.example` variables
- AI facts: model ids, datasets, eval dirs and metrics
- fintech facts: payment providers and transaction flows
- security libraries, integrations (MCP, WebMCP, GitHub Actions, …), tests, deployment and layout

**Sections adapt to the category:**

| Category | Sections it gets |
|---|---|
| AI / ML | Models, Datasets, Evaluation metrics, then architecture and setup |
| Fintech | Financial use case, Transaction workflow, Security considerations |
| Web app | Features, Architecture, Installation, Usage, Deployment |
| Developer tool | Installation, Commands, Integrations, Configuration |
| Civic / Health | Who it serves, Security & privacy |

Secondary categories add their own distinctive sections. For example, a web app that also uses AI gets Models and Evaluation.

**Keeping what people wrote.** Generated sections sit between `<!-- whackiest:begin id -->` and `<!-- whackiest:end id -->` markers. Rules:

- Text outside the markers is never touched.
- A generated section is skipped when a human heading already covers the topic. For example, "Run it" covers Installation and Usage, and "Tech stack" covers Tech.
- New sections go above trailing sections such as Team or License.
- To take ownership of a section, delete its markers.
- Runs are idempotent: a profile hash in the footer means an unchanged project produces no commit.

With `ANTHROPIC_API_KEY`, Claude writes the narrative fields: tagline, overview, features, impact, use case, transaction steps, security notes and model usage. It is told to use only the facts it is given. Every table, command and variable still comes from the repo itself.

### GitHub Action

This repo runs `.github/workflows/readme.yml` on pushes to `main` that touch something affecting the project's identity: manifests, apps/packages, docs, `.env.example`, and so on. Add the repo secret `ANTHROPIC_API_KEY` to turn on Claude-written prose. To use it in any other repository:

```yaml
on: { push: { branches: [main] }, workflow_dispatch: {} }
permissions: { contents: write }
jobs:
  readme:
    if: github.actor != 'github-actions[bot]'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: RohanNK86/Khaos/tools/whackiest@main
        with:
          anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}   # optional
          # commit: check   → fail the build instead of committing
```

Optional `.whackiest.json` in the target repo:

```json
{ "problemStatement": "docs/PROBLEM.md", "category": "fintech", "title": "PaySplit", "readme": "README.md" }
```

## Tests

```bash
pnpm test:whackiest   # node --test: classifier, category-specific READMEs, merge safety, real git hooks end to end
```
