import type { Paints, Paint } from '#lib/types/common.ts';
import type { ProviderId } from '#lib/providers/index.ts';

import { type LateUsage, paintUsage, withUses } from '../metadata/usage';
import { resolveProvider } from '#lib/providers/index.ts';
import { collectGlobals } from '../providers/globals';
import { withPaintMotion } from '../metadata/files';
import { getServerProvider } from '../providers';
import { RequestError } from '../http';

export interface PaintRef {
	provider: ProviderId;
	id: string;
}

/** With `late`, counts that miss their deadline are streamed to the page */
export function fetchAllGlobalPaints(late?: LateUsage, forProvider?: string): Promise<Paints[]> {
	return collectGlobals('Global Paints', ({ id, globalPaints }) => {
		if (!globalPaints || (forProvider && forProvider !== id)) return;

		return Promise.all([
			globalPaints().then((items) => (forProvider ? items : withPaintMotion(items))),
			paintUsage(id, undefined, late)
		]).then(([paints, usage]) => withUses(paints, usage));
	});
}

export function resolvePaint(provider: string, id: string): PaintRef {
	const canonical = resolveProvider(provider);
	if (!canonical || !getServerProvider(canonical)?.paint) {
		throw new RequestError(400, 'error.provider');
	}

	return { provider: canonical, id };
}

export async function fetchPaint({ provider, id }: PaintRef, late?: LateUsage): Promise<Paint> {
	const entry = getServerProvider(provider);
	if (!entry?.paint) throw new RequestError(400, 'error.provider');

	const globals = await fetchAllGlobalPaints(late, provider);
	return entry.paint(id, { globals });
}
