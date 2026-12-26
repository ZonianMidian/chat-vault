import type { PageServerLoad } from './$types';

import { fetchSpecialEmoteArchive } from '#lib/server/emotes/fetchSpecials.ts';
import { critical, nonEmpty } from '#lib/server/load.ts';

export const load: PageServerLoad = (event) =>
	critical(event, { emotes: nonEmpty(fetchSpecialEmoteArchive()) });
