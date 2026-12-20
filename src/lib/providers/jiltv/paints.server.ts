import type { PaintStyle } from '#lib/utils/paints.ts';
import type { Paints } from '#lib/types/common.ts';
import type { JilTVUser } from './types';

import { transformUser, userFields, gql } from './shared.server';
import { imageAnimated } from '#lib/server/metadata/files.ts';
import { ProviderError } from '#lib/server/http.ts';
import { toIsoDate } from '#lib/utils/index.ts';

interface PaintDocument {
	shadows?: { x: number; y: number; blur: number; color: string }[];
	stroke?: { width: number; color: string } | null;
	fallback?: string;
	/** Seconds into the animation shown as a still image. Animated when missing */
	still?: number | null;
	/** Hash of the rendered texture, `<hash>.webp` animated and `<hash>-0.webp` still */
	texture?: string;
	mapping?: { mode: string };
}

interface JilTVPaint {
	id: string;
	name: string;
	description: string | null;
	data: PaintDocument;
	assetBase: string;
	ownerCount: number;
	createdAt: string;
	creator: JilTVUser | null;
	designers: JilTVUser[];
}

const query = `query GlobalPaints {
	paints {
		id name description data assetBase ownerCount createdAt
		creator { ${userFields} }
		designers { ${userFields} }
	}
}`;

const isColor = (value: unknown): value is string =>
	typeof value === 'string' && /^#[\da-f]{6}([\da-f]{2})?$/i.test(value);

/** A text stroke draws seams where parts of a glyph overlap, four offset shadows don't */
function outline(stroke: PaintDocument['stroke']): string[] {
	if (!stroke || !isColor(stroke.color) || !(stroke.width > 0)) return [];

	const { width, color } = stroke;
	return [`${width}px 0px`, `${-width}px 0px`, `0px ${width}px`, `0px ${-width}px`].map(
		(offset) => `drop-shadow(${color} ${offset} 0px)`
	);
}

function textureUrl({ data, assetBase }: JilTVPaint): string | null {
	if (assetBase !== 'https://cdn.jiltv.app' || !/^\w+$/.test(data.texture ?? '')) return null;
	return `${assetBase}/paints/${data.texture}${data.still == null ? '' : '-0'}.webp`;
}

function paintStyle(paint: JilTVPaint): PaintStyle {
	const { data } = paint;
	const texture = textureUrl(paint);
	const shadows = (Array.isArray(data.shadows) ? data.shadows : [])
		.filter(
			({ x, y, blur, color }) =>
				isColor(color) && [x, y, blur].every(Number.isFinite) && blur >= 0
		)
		.map(({ x, y, blur, color }) => `drop-shadow(${color} ${x}px ${y}px ${blur}px)`);
	const filter = [...outline(data.stroke), ...shadows].join(' ');

	return {
		image: texture
			? `url("${texture}")`
			: isColor(data.fallback)
				? `linear-gradient(${data.fallback}, ${data.fallback})`
				: '',
		filter: filter || null,
		opacity: null,
		...(texture && data.mapping?.mode === 'tile' && { repeat: 'x' as const })
	};
}

export async function getJilTVGlobalPaints(): Promise<Paints[]> {
	const source = '[JilTV] Global Paints';
	const { paints } = await gql<{ paints: JilTVPaint[] }>(source, query);
	if (!Array.isArray(paints) || !paints.length) throw new ProviderError(source, 502);

	return Promise.all(
		paints.map(async (paint): Promise<Paints> => {
			if (
				!paint?.id ||
				!paint.name ||
				!paint.data ||
				!Number.isInteger(paint.ownerCount) ||
				!Array.isArray(paint.designers)
			)
				throw new ProviderError(source, 502);

			const { id, name, description, ownerCount, createdAt, designers } = paint;
			const texture = textureUrl(paint);
			const creator = paint.creator ?? designers[0];
			const artists = designers
				.filter((designer) => designer.id !== creator?.id)
				.map((designer) => transformUser(source, designer));
			return {
				id,
				title: name,
				provider: 'jiltv',
				description: description?.trim() || null,
				style: paintStyle(paint),
				// A texture without a still frame may still be a single image
				animated: !!texture && ((await imageAnimated(texture)) ?? paint.data.still == null),
				uses: ownerCount,
				createdAt: toIsoDate(createdAt),
				...(creator && { creator: transformUser(source, creator) }),
				artists
			};
		})
	);
}
