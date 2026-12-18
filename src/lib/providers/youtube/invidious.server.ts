import type { Alternative } from './shared.server';

import { channelUrl, absolute, ORIGIN, toDate } from './shared.server';
import { ProviderError, requestJson } from '#lib/server/http.ts';
import { config } from '#lib/server/config.ts';

interface InvidiousImage {
	url?: string;
	width?: number;
}

interface InvidiousChannel {
	author?: string;
	authorId?: string;
	authorVerified?: boolean;
	authorBanners?: InvidiousImage[];
	authorThumbnails?: InvidiousImage[];
	subCount?: number;
	joined?: number;
	description?: string;
}

function invidiousBase(): string {
	const instance = config.youtube.invidious.trim().replace(/\/+$/, '');
	return /^https?:\/\//i.test(instance) ? instance : `https://${instance}`;
}

function invidiousApi<T>(path: string, query: Record<string, string> = {}): Promise<T> {
	const url = new URL(`${invidiousBase()}/api/v1/${path}`);
	url.search = new URLSearchParams(query).toString();

	return requestJson<T>('[YouTube] Invidious', url);
}

const widest = (images: InvidiousImage[] | undefined): string | null =>
	Array.isArray(images)
		? absolute(images.toSorted((a, b) => (b?.width ?? 0) - (a?.width ?? 0))[0]?.url)
		: null;

export const invidious: Alternative = {
	name: 'Invidious',

	async resolveId(name) {
		const handle = name.startsWith('@') ? name : `@${name}`;
		const { ucid } = await invidiousApi<{ ucid?: string }>('resolveurl', {
			url: `${ORIGIN}/${handle}`
		});

		return ucid ?? null;
	},

	async channel(channelId) {
		const channel = await invidiousApi<InvidiousChannel>(
			`channels/${encodeURIComponent(channelId)}`
		);
		if (!channel.authorId || !channel.author) return null;

		return {
			id: channel.authorId,
			name: channel.author,
			description: channel.description?.trim() || null,
			source: channelUrl(channel.authorId),
			avatar: widest(channel.authorThumbnails) ?? '',
			banner: widest(channel.authorBanners),
			followers: channel.subCount ?? 0,
			createdAt: toDate(channel.joined ? channel.joined * 1000 : undefined),
			verified: !!channel.authorVerified
		};
	},

	async search(query, limit) {
		const results = await invidiousApi<(InvidiousChannel & { type?: string })[]>('search', {
			q: query,
			type: 'channel'
		});

		if (!Array.isArray(results)) throw new ProviderError('[YouTube] Invidious', 502);
		return results
			.filter(
				(item): item is InvidiousChannel & { author: string; authorId: string } =>
					item?.type === 'channel' &&
					typeof item.authorId === 'string' &&
					typeof item.author === 'string'
			)
			.slice(0, limit)
			.map((item) => ({
				id: item.authorId,
				username: item.author,
				avatar: widest(item.authorThumbnails) ?? undefined,
				source: channelUrl(item.authorId),
				platform: 'youtube'
			}));
	}
};
