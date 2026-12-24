import type { KickBadgeFile } from './globalBadges.server';

import { readableName, BADGE_CDN } from './shared.server';
import { mkdtemp, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DATA = 'src/lib/providers/kick/data';
const BADGES = `${DATA}/badges.json`;
const DATES = `${DATA}/badge-dates.json`;

const TIMEOUT = 60_000;
const TITLE_LENGTH = 72;

const badgeName = (key: string): string => readableName(key.replace('~', ' '));

export function commitMessage(keys: string[]): string {
	const names = keys.map(badgeName);
	const noun = names.length === 1 ? 'badge' : 'badges';
	const list = new Intl.ListFormat('en').format(names);

	const title = `feat(badges): add new Kick ${noun} ${list}`;
	if (title.length <= TITLE_LENGTH) return title;

	return `feat(badges): add ${names.length} new Kick ${noun}\n\n${names.map((name) => `- ${name}`).join('\n')}`;
}

/** Same order and format as the files, so a commit only shows the new lines */
function serialize(entries: Record<string, unknown>): string {
	const sorted = Object.entries(entries).sort(([a], [b]) =>
		a.localeCompare(b, 'en', { numeric: true })
	);
	return `${JSON.stringify(Object.fromEntries(sorted), null, '\t')}\n`;
}

/**
 * Commits the badges missing from the default branch of `origin` and pushes them. The commit is
 * built on the remote branch with an index of its own, so the checkout, its staged files and its
 * unpushed commits are never touched. Resolves to the title, `null` when nothing was missing
 */
export async function publishKickBadges(
	found: Record<string, KickBadgeFile>,
	cwd = process.cwd()
): Promise<string | null> {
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
		const badges = JSON.parse(await git(['show', `${base}:${BADGES}`]));
		const dates = JSON.parse(await git(['show', `${base}:${DATES}`]));

		const missing = Object.keys(found)
			.filter((key) => !(key in badges))
			.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
		if (!missing.length) return null;

		for (const key of missing) {
			const { image, createdAt } = found[key];
			badges[key] = image.startsWith(BADGE_CDN) ? image.slice(BADGE_CDN.length) : image;
			if (createdAt && !dates[key]) {
				dates[key] = {
					badgeName: null,
					addedAt: createdAt,
					removedAt: null,
					source: 'Kick'
				};
			}
		}

		await git(['read-tree', base]);
		for (const [path, entries] of [
			[BADGES, badges],
			[DATES, dates]
		]) {
			const blob = await git(['hash-object', '-w', '--stdin'], serialize(entries));
			await git(['update-index', '--cacheinfo', `100644,${blob.trim()},${path}`]);
		}

		const tree = (await git(['write-tree'])).trim();
		const message = commitMessage(missing);
		const commit = (await git(['commit-tree', tree, '-p', base, '-F', '-'], message)).trim();
		await git(['push', '--quiet', 'origin', `${commit}:refs/heads/${branch}`]);

		return message.split('\n')[0];
	} finally {
		await rm(temporary, { recursive: true, force: true });
	}
}
