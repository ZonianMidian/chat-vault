import type { GlobalRecord } from '#lib/server/providers/types.ts';
import type { KickBadgeFile } from './globalBadges.server';

import { commitMessage, publishJson } from '#lib/server/git.ts';
import { inDateOrder } from '#lib/server/metadata/order.ts';
import { readableName } from './shared.server';

const PATH = 'src/lib/providers/kick/data/global-badge-dates.json';

const compareKeys = (a: string, b: string): number => a.localeCompare(b, 'en', { numeric: true });

export function badgeCommitMessage(keys: string[]): string {
	const names = keys.map((key) => readableName(key.replace('~', ' ')));
	const noun = names.length === 1 ? 'badge' : 'badges';
	const list = new Intl.ListFormat('en').format(names);

	return commitMessage(
		`feat(badges): add new Kick ${noun} ${list}`,
		`feat(badges): add ${names.length} new Kick ${noun}`,
		names
	);
}

/** Publishes the badges the repository lacks or only has a drawing of, see `publishJson` */
export const publishKickBadges = (
	found: Record<string, KickBadgeFile>,
	cwd?: string
): Promise<string | null> =>
	publishJson(
		[PATH],
		({ [PATH]: file }) => {
			const records = file as Record<string, GlobalRecord>;
			const missing = Object.keys(found)
				.filter((key) => !(key in records) || records[key].image?.startsWith('/'))
				.sort(compareKeys);
			if (!missing.length) return null;

			for (const key of missing) {
				const { image, createdAt = null, animated } = found[key];
				records[key] = {
					badgeName: null,
					addedAt: createdAt,
					removedAt: null,
					...(animated != null && { animated }),
					image,
					source: 'Kick'
				};
			}

			return {
				message: badgeCommitMessage(missing),
				files: { [PATH]: inDateOrder(records) }
			};
		},
		cwd
	);
