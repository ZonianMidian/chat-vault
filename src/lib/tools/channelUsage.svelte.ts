import { type UsagePage, USAGE_PAGES } from '#lib/utils/usage.ts';

/** Uses of a channel's emotes in its chat, requested page by page for one provider at a time */
export class ChannelUsage {
	#progress = $state.raw<Record<string, UsagePage & { page: number }>>({});
	readonly #pending: Record<string, Promise<boolean> | undefined> = {};
	readonly #platform: string;
	readonly #channelId: string;

	constructor(platform: string, channelId: string) {
		this.#platform = platform;
		this.#channelId = channelId;
	}

	/** What arrived so far. `more` means emotes without a count may still have one */
	of(provider: string): UsagePage | undefined {
		return this.#progress[provider];
	}

	/** Loads pages until every emote in `ids` has its count. Returns how to pause it */
	follow(provider: string, ids: string[]): () => void {
		let active = true;

		const run = async () => {
			while (active && this.#needsMore(provider, ids)) {
				if (!(await this.#next(provider))) return;
			}
		};
		void run();

		return () => {
			active = false;
		};
	}

	#needsMore(provider: string, ids: string[]): boolean {
		const { counts = {}, more = true, page = 0 } = this.#progress[provider] ?? {};
		return more && page < USAGE_PAGES && ids.some((id) => !Object.hasOwn(counts, id));
	}

	/** Pausing does not cancel the request in progress, so whoever resumes waits for the same one */
	#next(provider: string): Promise<boolean> {
		return (this.#pending[provider] ??= this.#load(provider).finally(() => {
			delete this.#pending[provider];
		}));
	}

	async #load(provider: string): Promise<boolean> {
		const previous = this.#progress[provider];
		const page = (previous?.page ?? 0) + 1;
		const channel = `platform=${this.#platform}&id=${encodeURIComponent(this.#channelId)}`;

		try {
			const res = await fetch(
				`/api/channel/usage?${channel}&provider=${provider}&page=${page}`
			);
			if (!res.ok) throw new Error(`Request failed: ${res.status}`);

			const { counts, more }: UsagePage = await res.json();
			this.#progress = {
				...this.#progress,
				[provider]: { counts: { ...previous?.counts, ...counts }, more, page }
			};
			return true;
		} catch (err) {
			console.error('[Channel] Usage:', err);
			return false;
		}
	}
}
