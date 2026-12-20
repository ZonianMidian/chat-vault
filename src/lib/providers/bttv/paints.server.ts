import type { Paints } from '#lib/types/common.ts';

const TEXTURES =
	'https://raw.githubusercontent.com/night/BetterTTV/master/src/assets/username_effects';

/** Texture effects and the color of the line around their letters */
const textures: [id: string, outline: string][] = [
	['peach', '#5c2a14'],
	['glacier', '#166258'],
	['arcane', '#2c1e84'],
	['phoenix', '#52000e'],
	['intergalactic', '#4e316c'],
	['crimson', '#3a0610'],
	['abyss', '#14247a'],
	['supernova', '#702838'],
	['evergreen', '#0e4a1e'],
	['sakura', '#8c2a63'],
	['midas', '#674911'],
	['iridescence', '#2f395f'],
	['onyx', '#050506']
];

const capitalized = (id: string) => id[0].toUpperCase() + id.slice(1);

/**
 * BetterTTV Pro username effects. It has no API for them, the looks match
 * https://github.com/night/BetterTTV/tree/master/src/assets/username_effects
 */
export const getBTTVPaints = async (): Promise<Paints[]> => [
	{
		id: 'flare',
		title: 'Flare',
		provider: 'bttv',
		animated: true,
		style: {
			image: 'linear-gradient(75deg, transparent 40%, color-mix(in srgb, var(--user-color) 20%, white) 50%, transparent 60%)',
			filter: null,
			opacity: null,
			animation: 'shine'
		}
	},
	...textures.map(([id, outline]): Paints => ({
		id,
		title: capitalized(id),
		provider: 'bttv',
		animated: true,
		style: {
			image: `url("${TEXTURES}/${id}.png")`,
			filter: null,
			opacity: null,
			tile: 96,
			animation: 'scroll',
			outline
		}
	})),
	{
		id: 'glow',
		title: 'Glow',
		provider: 'bttv',
		animated: false,
		style: {
			image: '',
			filter: 'drop-shadow(0 0 10px color-mix(in srgb, var(--user-color) 80%, transparent))',
			opacity: null
		}
	}
];
