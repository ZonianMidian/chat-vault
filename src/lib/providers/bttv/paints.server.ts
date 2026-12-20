import type { Paints } from '#lib/types/common.ts';

import { imageAnimated } from '#lib/server/metadata/files.ts';

const TEXTURES =
	'https://raw.githubusercontent.com/night/BetterTTV/master/src/assets/username_effects';

/** Texture files and the color of the line around their letters */
const textures: [file: string, outline: string][] = [
	['peach.png', '#5c2a14'],
	['glacier.png', '#166258'],
	['arcane.png', '#2c1e84'],
	['phoenix.png', '#52000e'],
	['intergalactic.png', '#4e316c'],
	['crimson.png', '#3a0610'],
	['abyss.png', '#14247a'],
	['supernova.png', '#702838'],
	['evergreen.png', '#0e4a1e'],
	['sakura.png', '#8c2a63'],
	['midas.png', '#674911'],
	['iridescence.png', '#2f395f'],
	['onyx.png', '#050506']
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
		animated: false,
		style: {
			image: 'linear-gradient(75deg, transparent 40%, color-mix(in srgb, var(--user-color) 20%, white) 50%, transparent 60%)',
			filter: null,
			opacity: null,
			animation: 'shine'
		}
	},
	...(await Promise.all(
		textures.map(async ([file, outline]): Promise<Paints> => {
			const id = file.slice(0, file.lastIndexOf('.'));
			const url = `${TEXTURES}/${file}`;
			return {
				id,
				title: capitalized(id),
				provider: 'bttv',
				animated: (await imageAnimated(url)) ?? false,
				style: {
					image: `url("${url}")`,
					filter: null,
					opacity: null,
					tile: 96,
					animation: 'scroll',
					outline
				}
			};
		})
	)),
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
