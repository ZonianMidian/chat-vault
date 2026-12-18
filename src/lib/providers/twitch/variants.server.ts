import type { Variant, Emote } from '#lib/types/common.ts';

import { exists } from '#lib/server/http.ts';
import { emoteImage } from './shared.server';
import twitch from './index';

// prettier-ignore
const MODIFIERS = [
	'BE', 'BN', 'BT', 'BW', 'CL', 'EB', 'EG', 'EV', 'FB', 'FC', 'FF',
	'GR', 'HB', 'HE', 'HF', 'KI', 'LH', 'MC', 'PK', 'PM', 'RA', 'RB',
	'RD', 'SA', 'SF', 'SG', 'SM', 'SO', 'SQ', 'TK', 'UN', 'WD', 'WH'
];

/** Twitch has no list of an emote's modified versions, so each image is probed */
async function findModifiers(baseId: string): Promise<string[]> {
	const checks = await Promise.all(
		MODIFIERS.map(async (modifier) =>
			(await exists(emoteImage(`${baseId}_${modifier}`, '2.0'))) ? modifier : null
		)
	);

	return checks.filter((modifier): modifier is string => modifier !== null);
}

export async function getTwitchVariants(emote: Emote): Promise<Variant[]> {
	const baseId = twitch.baseEmoteId(emote.id);
	const current = emote.id === baseId ? null : emote.id.slice(-2);
	const baseName = emote.name.replace(/_[A-Z]{2}$/, '');

	const variants: Variant[] = (await findModifiers(baseId))
		.filter((modifier) => modifier !== current)
		.map((modifier) => ({
			id: `${baseId}_${modifier}`,
			name: `${baseName}_${modifier}`,
			image: emoteImage(`${baseId}_${modifier}`, '2.0'),
			provider: 'twitch',
			variant: modifier
		}));

	if (current) {
		variants.unshift({
			id: baseId,
			name: baseName,
			image: emote.altImage || emoteImage(baseId, '2.0'),
			provider: 'twitch',
			variant: ''
		});
	}

	return variants;
}
