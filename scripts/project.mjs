import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
export const PROJECT_ROOT = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
/** @param {string} root @returns {void} */
export function assertOwnGitRoot(root) {
  const gitRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: root, encoding: 'utf8' }).trim();
  if (realpathSync(gitRoot) !== PROJECT_ROOT) throw new Error('Run from the channel-reader repository.');
}
