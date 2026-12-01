// The wHACKiest commit convention: one prefix per kind of change.
export const PREFIXES = {
  whack: { purpose: 'New features', verb: 'add' },
  unbreak: { purpose: 'Bug fixes', verb: 'fix' },
  polish: { purpose: 'UI/UX improvements', verb: 'improve' },
  brainwave: { purpose: 'AI/ML implementations', verb: 'implement' },
  experiment: { purpose: 'Experiments and prototypes', verb: 'prototype' },
  blueprint: { purpose: 'Architecture and refactoring', verb: 'restructure' },
  scribble: { purpose: 'Documentation', verb: 'update' },
  tune: { purpose: 'Performance improvements', verb: 'optimize' },
  checkpoint: { purpose: 'Testing and validation', verb: 'add tests for' },
};

export const PREFIX_NAMES = Object.keys(PREFIXES);

// `<prefix>: <description>`, optionally `<prefix>(scope): ...`.
// A leading `[name] ` author tag is tolerated so team-tagged commits still pass.
export const COMMIT_RE = new RegExp(
  `^(?:\\[[^\\]]+\\]\\s+)?(${PREFIX_NAMES.join('|')})(?:\\([\\w./-]+\\))?!?: \\S.*`,
);

// Messages git itself creates; never block or rewrite them.
export const PASSTHROUGH_RE = /^(Merge |Revert "|fixup! |squash! |amend! |Initial commit)/;

export function isValidMessage(firstLine) {
  return COMMIT_RE.test(firstLine) || PASSTHROUGH_RE.test(firstLine);
}

export function prefixOf(firstLine) {
  return COMMIT_RE.exec(firstLine)?.[1] ?? null;
}
