import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const text = readFileSync(process.argv[2], 'utf8').trimEnd();
/** @type {{id: string, title: string, status: string, assignee: string, priority: number, labels: string[]}[]} */
const tasks = JSON.parse(readFileSync(new URL('./tasks.json', import.meta.url), 'utf8'));
const subject = /^\[(ARCHITECTURE|BACKEND|FRONTEND|TEST|DOCS|TOOLING)\]: (CR-[1-9]\d*) (\S[^\r\n]*)$/u.exec(text);
const task = tasks.find(candidate => candidate.id === subject?.[2]);
if (!task || !subject || !/[A-Za-z]/u.test(subject[3]) || /\p{Script=Cyrillic}/u.test(subject[3])) {
  throw new Error('Use [TYPE]: CR-N followed by an English description on a single line.');
}
if (!['Todo', 'In Progress'].includes(task.status) || !task.assignee?.trim() ||
    ![1, 2, 3, 4].includes(task.priority) || !Array.isArray(task.labels) ||
    !task.labels.length || !task.labels.every(label => typeof label === 'string' && label.trim())) {
  throw new Error('Review the task status, assignee, priority and labels before committing.');
}
const author = execFileSync('git', ['var', 'GIT_AUTHOR_IDENT'], { encoding: 'utf8' });
if (!author.startsWith('alekssakovsky <almaguante@gmail.com> ')) throw new Error('Check the local Git author.');
