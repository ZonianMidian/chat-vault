import { prefersCdn, cdnImage } from '#lib/utils/images.ts';
import { escapeHtml } from '#lib/utils/text.ts';
import { Marked } from 'marked';

const isExternalLink = (href: string): boolean => /^https?:\/\//i.test(href);
const isSafeLink = (href: string): boolean => isExternalLink(href) || /^\/(?![/\\])/.test(href);

const marked = new Marked({
	renderer: {
		html({ text }) {
			return escapeHtml(text);
		},
		link({ href, title, tokens }) {
			const text = this.parser.parseInline(tokens);
			if (!isSafeLink(href)) return text;

			const attributes = [
				`href="${escapeHtml(href)}"`,
				title ? `title="${escapeHtml(title)}"` : '',
				isExternalLink(href) ? 'target="_blank" rel="noopener noreferrer"' : ''
			];

			return `<a ${attributes.filter(Boolean).join(' ')}>${text}</a>`;
		},
		image({ href, title, text }) {
			if (!isSafeLink(href)) return escapeHtml(text);

			const src = prefersCdn(href) ? cdnImage(href) : href;
			const attributes = [
				`src="${escapeHtml(src)}"`,
				`alt="${escapeHtml(text)}"`,
				title ? `title="${escapeHtml(title)}"` : '',
				'loading="lazy"'
			];

			return `<img ${attributes.filter(Boolean).join(' ')}>`;
		}
	}
});

export function renderMarkdown(md: string): string {
	return marked.parse(md, { async: false });
}
