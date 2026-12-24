import { samplePages, FRAME_TIME, MAX_FRAMES, stillPage } from './images';
import { describe, expect, it } from 'vitest';
import { expandGradients } from './paint';
import sharp from 'sharp';

describe('paints of the previews', () => {
	it('does not hang with gradients that barely advance', () => {
		const list = '#000000ff 0%, #FFFFFFff 0.0001%';
		const css = expandGradients(`repeating-linear-gradient(0deg, ${list})`);
		expect(css.match(/#/g)!.length).toBeLessThan(700);
	});
});

describe('images of the previews', () => {
	it('follows the delay of each frame, up to a limit', () => {
		expect(samplePages([140, 70, 140])).toEqual([0, 0, 1, 2, 2]);
		expect(samplePages(Array(500).fill(FRAME_TIME))).toHaveLength(MAX_FRAMES);
	});

	it('leaves out an empty first frame in still images', async () => {
		const animation = (...opacities: number[]) =>
			sharp(Buffer.concat(opacities.map((alpha) => Buffer.alloc(8 * 8 * 4, alpha))), {
				raw: { width: 8, height: 8 * opacities.length, channels: 4, pageHeight: 8 }
			})
				.webp()
				.toBuffer();
		expect(await stillPage(await animation(0, 128, 255), 3)).toBe(1);
		expect(await stillPage(await animation(255, 0, 128), 3)).toBe(0);
	});
});
