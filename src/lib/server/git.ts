import { mkdtemp, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { createQueue } from './queue';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const TIMEOUT = 60_000;
const TITLE_LENGTH = 72;

export type JsonFile = Record<string, unknown>;

export interface JsonCommit {
	message: string;
	/** Entries rather than objects, which can't hold numeric keys in any other order */
	files: Record<string, [string, unknown][]>;
}

const stringify = (entries: [string, unknown][]): string => {
	const lines = entries.map(
		([key, value]) =>
			`\t${JSON.stringify(key)}: ${JSON.stringify(value, null, '\t').replaceAll('\n', '\n\t')}`
	);
	return `{\n${lines.join(',\n')}\n}\n`;
};

// Each commit starts from the remote branch, so two at once would reject one another
const queued = createQueue(1);

/** `short` when it fits in a title, else `long` with the `details` in the body */
export function commitMessage(short: string, long: string, details: string[]): string {
	if (short.length <= TITLE_LENGTH) return short;
	return `${long}\n\n${details.map((line) => `- ${line}`).join('\n')}`;
}

/**
 * Commits changes to JSON files on the default branch of `origin` and pushes them. `edit` gets the
 * files as they are there, and returns `null` when nothing has to change. The commit is built with
 * an index of its own, so the checkout, its staged files and its unpushed commits are never
 * touched. Resolves to the commit title, or `null`
 */
export const publishJson = (
	paths: string[],
	edit: (files: Record<string, JsonFile>) => JsonCommit | null,
	cwd = process.cwd()
): Promise<string | null> =>
	queued(async () => {
		const temporary = await mkdtemp(join(tmpdir(), 'chat-vault-'));

		const git = (args: string[], input = '') =>
			new Promise<string>((resolve, reject) => {
				const child = execFile(
					'git',
					args,
					{
						cwd,
						timeout: TIMEOUT,
						windowsHide: true,
						maxBuffer: 16 * 1024 * 1024,
						env: {
							...process.env,
							GIT_INDEX_FILE: join(temporary, 'index'),
							GIT_TERMINAL_PROMPT: '0',
							GCM_INTERACTIVE: 'never'
						}
					},
					(err, stdout, stderr) => {
						if (!err) return resolve(stdout);
						// Remote URLs can carry a token
						const reason = (stderr || err.message).replace(/\/\/[^/@\s]+@/g, '//');
						reject(new Error(`git ${args[0]} failed: ${reason.trim()}`));
					}
				);
				child.stdin?.on('error', () => {});
				child.stdin?.end(input);
			});

		try {
			const remote = await git(['ls-remote', '--symref', 'origin', 'HEAD']);
			const branch = /^ref: refs\/heads\/(\S+)\tHEAD$/m.exec(remote)?.[1];
			const base = /^([\da-f]{40,64})\tHEAD$/m.exec(remote)?.[1];
			if (!branch || !base) throw new Error('origin has no default branch');

			await git(['fetch', '--quiet', '--no-write-fetch-head', 'origin', branch]);
			const current: Record<string, JsonFile> = {};
			for (const path of paths)
				current[path] = JSON.parse(await git(['show', `${base}:${path}`]));

			const commit = edit(current);
			if (!commit) return null;

			await git(['read-tree', base]);
			for (const [path, content] of Object.entries(commit.files)) {
				const blob = (
					await git(['hash-object', '-w', '--stdin'], stringify(content))
				).trim();
				await git(['update-index', '--cacheinfo', `100644,${blob},${path}`]);
			}

			const tree = (await git(['write-tree'])).trim();
			// commit-tree ignores commit.gpgSign
			const signed = await git([
				'config',
				'--type=bool',
				'--default=false',
				'--get',
				'commit.gpgSign'
			]);
			const sign = signed.trim() === 'true' ? ['-S'] : [];
			const id = (
				await git(['commit-tree', tree, '-p', base, ...sign, '-F', '-'], commit.message)
			).trim();
			await git(['push', '--quiet', 'origin', `${id}:refs/heads/${branch}`]);

			return commit.message.split('\n')[0];
		} finally {
			await rm(temporary, { recursive: true, force: true });
		}
	});
