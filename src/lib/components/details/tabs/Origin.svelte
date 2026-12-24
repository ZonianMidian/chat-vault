<script lang="ts">
	import type { Origin } from '#lib/types/common.ts';

	import { ExternalLink, Languages, Undo2 } from '@lucide/svelte';
	import { translateOrigin } from '#lib/translate.remote.ts';
	import { tooltip } from '#lib/tools/tooltip.svelte.ts';
	import { renderMarkdown } from '#lib/tools/marked.ts';
	import { expand } from '#lib/tools/motion.ts';
	import { locale, _ } from 'svelte-i18n';

	import TabContent from '#lib/components/TabContent.svelte';

	let { origins, isActive }: { origins: Origin[]; isActive: boolean } = $props();

	interface Translation {
		text: string;
		notes: string | null;
	}

	let translations = $state<Record<string, Translation>>({});
	let translated = $state<Record<string, boolean>>({});
	let translating = $state<Record<string, boolean>>({});
	let failed = $state<Record<string, boolean>>({});

	const language = $derived(($locale ?? 'en').split('-')[0]);

	function extractPlaceholders(text: string | null | undefined) {
		const placeholders: string[] = [];
		const replaced = (text ?? '').replace(
			/\*\*\S+\s\[\[!\[Emote\]\S+\]\*\*|!?\[([^\]]+)\]\(([^)]+)\)/g,
			(match) => `[[#${placeholders.push(match) - 1}]]`
		);

		return { replaced, placeholders };
	}

	function restorePlaceholders(text: string, placeholders: string[]): string {
		return text.replace(/\[\[#(\d+)\]\]/g, (_, idx) => placeholders[Number(idx)] ?? '');
	}

	async function requestTranslation(origin: Origin, target: string): Promise<Translation> {
		const text = extractPlaceholders(origin.text);
		const notes = extractPlaceholders(origin.notes);

		const result = await translateOrigin({ texts: [text.replaced, notes.replaced], target });

		return {
			text: restorePlaceholders(result[0], text.placeholders),
			notes: origin.notes ? restorePlaceholders(result[1], notes.placeholders) : null
		};
	}

	async function toggleTranslation(idx: number, origin: Origin) {
		const key = `${idx}-${language}`;

		if (translated[key]) {
			translated[key] = false;
			return;
		}

		if (translating[key]) return;

		translating[key] = true;
		failed[key] = false;

		try {
			translations[key] ??= await requestTranslation(origin, language);
			translated[key] = true;
		} catch (err) {
			failed[key] = true;
			console.error('[Origin] Translation:', err);
		} finally {
			translating[key] = false;
		}
	}
</script>

<TabContent {isActive}>
	<div
		class={[
			'grid grid-cols-1 gap-6',
			{ 'animate-tab-in': isActive, 'md:grid-cols-2': origins.length > 1 }
		]}
	>
		{#each origins as origin, idx (`${origin.provider}-${idx}`)}
			{const key = $derived(`${idx}-${language}`)}
			{const translation = $derived(translated[key] ? translations[key] : null)}
			{const action = $derived(
				translation ? $_('emote.origin.undo') : $_('emote.origin.translate')
			)}

			<div
				class="bg-base-300 border-base-content/10 flex flex-col gap-2 rounded-lg border p-4"
			>
				<div class="mb-1 flex items-center gap-2">
					<span
						class="bg-base-200 border-success/25 text-ink-success rounded-md border px-2 py-0.5 text-xs font-semibold"
					>
						{origin.provider}
					</span>
					<div class="ml-auto flex items-center gap-1">
						<button
							type="button"
							class="btn press btn-ghost btn-xs btn-square text-ink-accent hover:bg-accent/15 min-h-9 min-w-9 sm:min-h-7 sm:min-w-7"
							aria-label={action}
							disabled={translating[key]}
							{@attach tooltip(() => ({ title: action }))}
							onclick={() => toggleTranslation(idx, origin)}
						>
							{#if translating[key]}
								<span class="loading loading-spinner loading-xs" aria-hidden="true"
								></span>
							{:else}
								{#key !!translation}
									<span class="animate-icon-pop inline-flex">
										{#if translation}
											<Undo2 class="h-4 w-4" aria-hidden="true" />
										{:else}
											<Languages class="h-4 w-4" aria-hidden="true" />
										{/if}
									</span>
								{/key}
							{/if}
						</button>

						<a
							href={origin.source}
							target="_blank"
							rel="external noopener noreferrer"
							aria-label={$_('emote.origin.source')}
							{@attach tooltip(() => ({ title: $_('emote.origin.source') }))}
							class="group press btn btn-ghost btn-xs btn-square text-ink-accent hover:bg-accent/15 min-h-9 min-w-9 sm:min-h-7 sm:min-w-7"
						>
							<ExternalLink
								class="still:transition-none h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
								aria-hidden="true"
							/>
						</a>
					</div>
				</div>
				{#if failed[key]}
					<p role="alert" transition:expand class="text-ink-error text-xs font-medium">
						{$_('emote.origin.translate_failed')}
					</p>
				{/if}
				{#if origin.text}
					<div
						class="text-base-content markdown-content text-sm wrap-anywhere whitespace-pre-line"
					>
						<!-- eslint-disable-next-line svelte/no-at-html-tags -->
						{@html renderMarkdown(translation?.text ?? origin.text)}
					</div>
				{/if}
				{#if origin.notes}
					<div
						class="text-muted markdown-content text-xs wrap-anywhere whitespace-pre-line"
					>
						<!-- eslint-disable-next-line svelte/no-at-html-tags -->
						{@html renderMarkdown(translation?.notes ?? origin.notes)}
					</div>
				{/if}
				{#if origin.artist}
					<div class="text-base-content mt-2 text-xs">
						{$_('emote.origin.author')}:
						<a
							href={`https://twitch.tv/${origin.artist}`}
							target="_blank"
							rel="external noopener noreferrer"
							class="link text-ink-info hover:text-ink-accent font-medium transition-colors"
						>
							{origin.artist}
						</a>
					</div>
				{/if}
			</div>
		{/each}
	</div>
</TabContent>
