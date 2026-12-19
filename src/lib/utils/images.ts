import type { ImageKind, ImageInfo } from '#lib/providers/types.ts';
import type { Sizes } from '#lib/types/common.ts';

import { getProvider, providers } from '#lib/providers/index.ts';
import { includesFromArray } from './text';
import { formatFileSize } from './format';

const imageProxy = 'https://wsrv.nl/?n=-1&url=';

const defaultDimensions: Record<ImageKind, number[]> = {
	emote: [32, 64, 128],
	badge: [18, 36, 72]
};

export function getImageSizes(
	kind: ImageKind,
	provider: string
): { width: number; height: number }[] {
	const sizes = getProvider(provider)?.images?.sizes?.[kind] ?? defaultDimensions[kind];

	return sizes.map((size) => ({
		width: size,
		height: size
	}));
}

const hostsOf = (key: 'blockedHosts' | 'slowHosts'): RegExp[] =>
	providers.flatMap(({ images }) => images?.[key] ?? []);

const blockedHosts = hostsOf('blockedHosts');
const slowHosts = hostsOf('slowHosts');

const matchesAny = (patterns: RegExp[], url: string): boolean =>
	patterns.some((pattern) => pattern.test(url));

const proxyImage = (url: string): string => imageProxy + encodeURIComponent(url);

export function displayImage(url: string): string {
	return matchesAny(blockedHosts, url) ? proxyImage(url) : url;
}

export const prefersCdn = (url: string): boolean => matchesAny(slowHosts, url);

/** Image rules of a provider, for previews */
export const imageRules = (provider: string): ImageInfo => getProvider(provider)?.images ?? {};

/**
 * wsrv.nl is faster than most provider CDNs, but refuses very long animations: callers fall back
 * to the original URL. Slow hosts keep WebP output because PNG output with `n=-1` stacks every
 * frame.
 */
export function cdnImage(url: string): string {
	if (!/^https?:\/\//i.test(url) || /^https?:\/\/wsrv\.nl\//i.test(url)) return url;

	return prefersCdn(url) || url.endsWith('.webp')
		? `${proxyImage(url)}&output=webp`
		: proxyImage(url);
}

export function resizeImageUrl(url: string, size: number): string {
	return `https://wsrv.nl/?url=${encodeURIComponent(url)}&w=${size}&h=${size}&n=-1&output=webp`;
}

export function getFavicon(url: string): { url: string; icon: string } {
	let fixed = url.trim();
	if (!/^https?:\/\//i.test(fixed)) {
		fixed = `https://${fixed}`;
	}

	const parsed = new URL(fixed);
	const path = parsed.pathname.replace(/\/+$/, '');
	const host = parsed.hostname.replace(/^www\./i, '');

	return {
		url: `${parsed.protocol}//${host}${path}`,
		icon: `https://favicon.yandex.net/favicon/${host}?size=32`
	};
}

export async function getImageInfo(url: string, proxy: boolean): Promise<Sizes> {
	if (includesFromArray(url, ['imgur', 'ivr', 'amazonaws'])) {
		proxy = true;
	} else if (includesFromArray(url, ['wsrv.nl']) || url.startsWith('/')) {
		proxy = false;
	}

	try {
		const response = await fetch(proxy ? cdnImage(url) : url);
		if (!response.ok) {
			throw new Error(`Image request failed: ${response.status}`);
		}

		const blob = await response.blob();
		const size = formatFileSize(blob.size);
		const objectUrl = URL.createObjectURL(blob);

		return await new Promise((resolve) => {
			const img = new Image();
			img.onload = () => resolve({ width: img.width, height: img.height, size, objectUrl });
			img.onerror = () => resolve({ width: null, height: null, size, objectUrl });
			img.src = objectUrl;
		});
	} catch {
		return { width: null, height: null, size: null, objectUrl: url };
	}
}
