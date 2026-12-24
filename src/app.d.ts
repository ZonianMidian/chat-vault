import type { LocaleInfo } from '#lib/types/common.ts';
import type { LinkPreview } from '#lib/seo.ts';

declare global {
	const __VERSION__: string;
	const __COMMIT__: string | null;

	namespace App {
		interface Error {
			message: string;
			status?: number;
			source?: string;
			key?: string;
		}

		interface Locals {
			locale: string;
			theme: 'dark' | 'light' | null;
			origin: string;
		}

		interface PageData {
			origin: string;
			locale: string;
			theme: 'dark' | 'light' | null;
			locales: LocaleInfo[];
			paintProviders: readonly string[];
			linkPreview: LinkPreview | null;
		}
	}
}

export {};
