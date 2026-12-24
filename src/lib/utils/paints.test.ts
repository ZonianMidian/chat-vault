import { describe, expect, it } from 'vitest';
import { motionKeyframes } from './paints';

const motion = {
	duration: 8000,
	easing: 'linear',
	frames: [
		{ offset: 0, position: '200% center' },
		{ offset: 0.5, position: '-200% center' }
	]
};

describe('paint motion', () => {
	it('leaves out values that could end the style element', () => {
		const frames = [{ offset: 0, position: '0 0}</style><script>' }];
		expect(
			motionKeyframes([
				{ image: '', filter: null, opacity: null, motion: { ...motion, frames } }
			])
		).toBe('');
	});
});
