import { describe, expect, it } from 'vitest';
import { publicOrigin } from './origin';

describe('publicOrigin', () => {
	const of = (url: string, configured: string | null = null) =>
		publicOrigin(new URL(url), configured);

	it('prefers the configured origin', () => {
		expect(of('http://127.0.0.1:4935/emote', 'https://vault.example')).toBe(
			'https://vault.example'
		);
	});

	it('answers https for a public host reached over plain http', () => {
		expect(of('http://vault.example/sitemap.xml')).toBe('https://vault.example');
		expect(of('https://vault.example/')).toBe('https://vault.example');
	});

	it.each(['http://localhost:4935', 'http://192.168.1.20', 'http://vault.example:4935'])(
		'leaves %s alone',
		(origin) => {
			expect(of(`${origin}/emote`)).toBe(origin);
		}
	);
});
