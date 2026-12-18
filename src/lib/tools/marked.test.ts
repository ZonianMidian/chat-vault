import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './marked';

describe('renderMarkdown', () => {
	it('keeps internal and http(s) links', () => {
		expect(renderMarkdown('[a](/emote/7tv/1)')).toContain('href="/emote/7tv/1"');
		expect(renderMarkdown('[a](https://example.com)')).toContain(
			'target="_blank" rel="noopener noreferrer"'
		);
	});

	it('drops protocol-relative and script links', () => {
		for (const href of ['//evil.com', 'javascript:alert(1)', '/\\evil.com']) {
			const html = renderMarkdown(`[a](${href})`);
			expect(html).not.toContain('<a');
		}
	});

	it('escapes raw html', () => {
		expect(renderMarkdown('<img src=x onerror=alert(1)>')).not.toContain('<img');
	});
});
