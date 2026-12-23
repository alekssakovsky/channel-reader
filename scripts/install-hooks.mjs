import { chmodSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { assertOwnGitRoot, PROJECT_ROOT } from './project.mjs';

assertOwnGitRoot(process.cwd());
const hookDir = '.githooks';
/** @type {(args: string[]) => string} */
const git = args => execFileSync('git', args, { cwd: PROJECT_ROOT, encoding: 'utf8' }).trim();
let existing;
try {
  existing = git(['config', '--get', 'core.hooksPath']);
} catch (error) {
  if (error.status !== 1) throw error;
}
if (existing && existing !== hookDir) throw new Error('Review the existing core.hooksPath before replacing it.');
for (const hook of ['pre-commit', 'commit-msg']) {
  if (process.platform !== 'win32') chmodSync(resolve(PROJECT_ROOT, hookDir, hook), 0o755);
}
git(['config', '--local', 'core.hooksPath', hookDir]);
