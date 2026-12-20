import type { PaintStyle } from '#lib/utils/paints.ts';
import type { Paints } from '#lib/types/common.ts';

import { ProviderError } from '#lib/server/http.ts';
import { ulidDate } from '#lib/utils/ids.ts';
import { gql } from './shared.server';

interface Color {
	hex: string;
}

interface Gradient {
	repeating: boolean;
	stops: { at: number; color: Color }[];
}

type Layer =
	| (Gradient & { __typename: 'PaintLayerTypeLinearGradient'; angle: number })
	| (Gradient & { __typename: 'PaintLayerTypeRadialGradient'; shape: string })
	| { __typename: 'PaintLayerTypeSingleColor'; color: Color }
	| {
			__typename: 'PaintLayerTypeImage';
			images: { url: string; scale: number; frameCount: number }[];
	  };

interface PaintData {
	layers: { ty: Layer; opacity: number }[];
	shadows: { color: Color; offsetX: number; offsetY: number; blur: number }[];
}

interface STVPaint {
	id: string;
	name: string;
	description: string | null;
	tags: string[];
	data: PaintData;
}

const query = `query GlobalPaints {
	paints { paints { id name description tags data {
		layers {
			opacity
			ty {
				__typename
				... on PaintLayerTypeImage { images { url scale frameCount } }
				... on PaintLayerTypeSingleColor { color { hex } }
				... on PaintLayerTypeLinearGradient { angle repeating stops { at color { hex } } }
				... on PaintLayerTypeRadialGradient { shape repeating stops { at color { hex } } }
			}
		}
		shadows { color { hex } offsetX offsetY blur }
	} } }
}`;

const isCdnImage = (url: string) => /^https:\/\/cdn\.7tv\.app\/[\w./-]+$/.test(url);

/** wsrv.nl refuses images with more than 400 frames */
const PROXY_MAX_FRAMES = 400;

/** The 7TV CDN is slow, so its images go through wsrv.nl */
const proxied = (url: string, frames: number) =>
	frames > PROXY_MAX_FRAMES ? url : `https://wsrv.nl/?n=-1&url=${url}`;

function color({ hex }: Color, opacity = 1) {
	if (!/^#[\da-f]{6}([\da-f]{2})?$/i.test(hex)) return null;
	if (opacity >= 1) return hex;
	const alpha = hex.length === 9 ? parseInt(hex.slice(7), 16) : 255;
	return (
		hex.slice(0, 7) +
		Math.round(alpha * opacity)
			.toString(16)
			.padStart(2, '0')
	);
}

const layerImage = (ty: Extract<Layer, { __typename: 'PaintLayerTypeImage' }>) => {
	if (!Array.isArray(ty.images)) return null;
	const images = ty.images.filter(({ url, scale }) => scale === 1 && isCdnImage(url));
	return images.find(({ frameCount }) => frameCount > 1) ?? images[0] ?? null;
};

function background({ ty, opacity }: PaintData['layers'][number]) {
	if (!Number.isFinite(opacity) || opacity <= 0) return null;
	switch (ty.__typename) {
		case 'PaintLayerTypeImage': {
			const image = layerImage(ty);
			return image ? `url("${proxied(image.url, image.frameCount)}")` : null;
		}
		case 'PaintLayerTypeSingleColor': {
			const value = color(ty.color, opacity);
			return value && `linear-gradient(${value}, ${value})`;
		}
		case 'PaintLayerTypeLinearGradient':
		case 'PaintLayerTypeRadialGradient': {
			if (!Array.isArray(ty.stops)) return null;
			const stops = [];
			for (const stop of ty.stops) {
				const value = color(stop.color, opacity);
				const percent = stop.at * 100;
				if (value && Number.isFinite(percent)) stops.push(`${value} ${percent}%`);
			}
			if (stops.length === 0) return null;
			if (stops.length === 1) stops.push(stops[0]);
			const prefix = ty.repeating ? 'repeating-' : '';
			if (ty.__typename === 'PaintLayerTypeLinearGradient') {
				if (!Number.isFinite(ty.angle)) return null;
				return `${prefix}linear-gradient(${ty.angle}deg, ${stops.join(', ')})`;
			}
			const shape = ty.shape === 'CIRCLE' ? 'circle' : 'ellipse';
			return `${prefix}radial-gradient(${shape}, ${stops.join(', ')})`;
		}
	}
}

export function paintStyle({ layers, shadows }: PaintData): PaintStyle {
	const image = layers.map(background).filter(Boolean).reverse().join(', ');
	const filter = shadows
		.map(({ color: shade, offsetX, offsetY, blur }) => {
			const value = color(shade);
			if (!value || ![offsetX, offsetY, blur].every(Number.isFinite) || blur < 0) return null;
			return `drop-shadow(${value} ${offsetX}px ${offsetY}px ${blur}px)`;
		})
		.filter(Boolean)
		.join(' ');
	const single = layers.length === 1 ? layers[0] : null;
	const opacity =
		image && single?.ty.__typename === 'PaintLayerTypeImage' && single.opacity < 1
			? single.opacity
			: null;
	return { image, filter: filter || null, opacity };
}

const isAnimated = ({ layers }: PaintData) =>
	layers.some(
		({ ty }) => ty.__typename === 'PaintLayerTypeImage' && (layerImage(ty)?.frameCount ?? 0) > 1
	);

export async function get7TVGlobalPaints(): Promise<Paints[]> {
	const source = '[7TV] Global Paints';
	const data = await gql<{ paints: { paints: STVPaint[] } }>(source, 'GlobalPaints', query, {});
	const paints = data.paints?.paints;
	if (!Array.isArray(paints) || !paints.length) throw new ProviderError(source, 502);

	return paints.map((paint) => {
		if (
			!paint?.id ||
			!paint.name ||
			!Array.isArray(paint.data?.layers) ||
			!Array.isArray(paint.data.shadows)
		)
			throw new ProviderError(source, 502);

		return {
			id: paint.id,
			title: paint.name,
			provider: '7tv',
			description: paint.description?.trim() || null,
			tags: paint.tags,
			style: paintStyle(paint.data),
			animated: isAnimated(paint.data),
			createdAt: ulidDate(paint.id)
		};
	});
}
