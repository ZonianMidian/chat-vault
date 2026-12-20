import { motionKeyframes, motionName, paintCss } from './paints';
import { describe, expect, it } from 'vitest';

const motion = {
	duration: 8000,
	easing: 'linear',
	frames: [
		{ offset: 0, position: '200% center' },
		{ offset: 0.5, position: '-200% center' }
	]
};

describe('paint motion', () => {
	it('names equal motions alike and writes their keyframes once', () => {
		const style = { image: '', filter: null, opacity: null, motion };
		const name = motionName(motion);
		expect(motionKeyframes([style, { ...style, motion: { ...motion } }])).toBe(
			`@keyframes ${name}{0%{background-position:200% center}50%{background-position:-200% center}}`
		);
		expect(paintCss(style, '#fff')).toContain(`animation: ${name} 8000ms linear infinite`);
	});

	it('leaves out values that could end the style element', () => {
		const frames = [{ offset: 0, position: '0 0}</style><script>' }];
		expect(
			motionKeyframes([
				{ image: '', filter: null, opacity: null, motion: { ...motion, frames } }
			])
		).toBe('');
	});
});
