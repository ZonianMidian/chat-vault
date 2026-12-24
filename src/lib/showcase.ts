import type { ChannelContent, Emotes, Set } from '#lib/types/common.ts';

/** Emotes that stand for a set or a channel in its link previews */
const SET_EMOTES = 10;
const CHANNEL_EMOTES = 6;

export type Shown = Pick<Emotes, 'image' | 'animated'>;

/** Emotes nobody approved and the ones stored in this site are left out */
const pick = (emotes: Emotes[], count: number): Shown[] =>
	emotes
		.filter(({ approved, image }) => approved !== false && /^(https:)?\/\//.test(image))
		.slice(0, count);

export const setShowcase = ({ emotes }: Pick<Set, 'emotes'>): Shown[] => pick(emotes, SET_EMOTES);

export function channelShowcase(content: ChannelContent): Shown[] {
	const { sub, subT2, subT3, follower, bits, special, campaign } = content;
	const groups = [sub, follower, subT2, subT3, bits, special, campaign];
	return pick(
		groups.flatMap((group) => group?.emotes ?? []),
		CHANNEL_EMOTES
	);
}

export const isMoving = (shown: Shown[]): boolean => shown.some(({ animated }) => animated);
