<script lang="ts">
	import type { OfflineInfo, StreamInfo } from '#lib/types/common.ts';

	import { tooltip } from '#lib/tools/tooltip.svelte.ts';
	import { getFlagEmoji } from '#lib/tools/language.ts';
	import { locale, date, time, _ } from 'svelte-i18n';
	import { getElapsed } from '#lib/utils/index.ts';
	import { timeAgo } from '#lib/utils/duration.ts';
	import { Clock, Eye, X } from '@lucide/svelte';

	import MediaImage from '#lib/components/MediaImage.svelte';
	import Marquee from '#lib/components/Marquee.svelte';

	let {
		stream,
		offline = null
	}: {
		stream: StreamInfo | null;
		offline?: OfflineInfo | null;
	} = $props();

	const preview = $derived(stream ? stream.preview : (offline?.image ?? null));
	const title = $derived(stream ? stream.title : (offline?.title ?? null));
	const category = $derived(stream ? stream.category : (offline?.category ?? null));

	const streamedAt = $derived(
		!stream && offline?.streamedAt ? new Date(offline.streamedAt) : null
	);
	const hasDetails = $derived(!!stream || !!preview || !!title);

	let modal = $state<HTMLDialogElement>();
	let elapsed = $state('');

	$effect(() => {
		const startedAt = stream?.createdAt;
		if (!startedAt) return;

		const update = () => (elapsed = getElapsed(startedAt));

		update();
		const timer = setInterval(update, 1000);

		return () => clearInterval(timer);
	});
</script>

<button
	type="button"
	onclick={() => modal?.showModal()}
	disabled={!hasDetails}
	class="btn still:transition-none min-h-11 rounded-full font-semibold transition-[background-color,border-color,opacity,transform] duration-150 active:scale-[0.98] sm:min-h-10 {stream
		? 'border-transparent bg-[#d20f39] text-white hover:bg-[#b80d32]'
		: hasDetails
			? 'btn-soft'
			: 'btn-soft btn-disabled'}"
>
	{#if stream}
		<span class="flex items-center gap-2">
			<span class="relative flex h-2.5 w-2.5" aria-hidden="true">
				<span
					class="still:hidden absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75"
				></span>
				<span class="relative inline-flex h-full w-full rounded-full bg-white"></span>
			</span>
			<span>LIVE</span>
		</span>
	{:else}
		OFFLINE
	{/if}
</button>

{#if hasDetails}
	<dialog
		bind:this={modal}
		aria-label={title ?? $_('channel.preview')}
		class="modal modal-backdrop-blur inset-0 z-50 backdrop-brightness-50"
		onclick={(event) => {
			if (event.target === modal) modal?.close();
		}}
	>
		<div
			class="modal-box m-4 max-w-fit p-4 sm:p-6 md:p-8"
			style="max-width: min(700px, calc(100vw - 2rem));"
		>
			<form method="dialog">
				<button
					type="submit"
					aria-label={$_('common.close')}
					{@attach tooltip(() => ({ title: $_('common.close') }))}
					class="btn press btn-sm btn-circle bg-base-100/85 hover:bg-base-100 text-base-content absolute top-3 right-3 z-10 min-h-10 min-w-10 border-0 shadow sm:min-h-8 sm:min-w-8"
				>
					<X class="h-5 w-5" aria-hidden="true" />
				</button>
			</form>

			{#if preview}
				<figure class="mb-4">
					<MediaImage
						src={preview}
						alt={$_('channel.preview')}
						width={640}
						height={360}
						fit="cover"
						class="aspect-video w-full rounded-lg"
					/>
				</figure>
			{/if}

			<div class="px-2">
				{#if title}
					<h2 class="card-title mt-2 text-xl md:text-2xl" {title}>
						<Marquee text={title} always class="mx-0" />
					</h2>
				{/if}
				{#if stream || category || streamedAt}
					<div class="mt-3 flex flex-wrap gap-3">
						{#if category?.boxArt}
							<MediaImage
								src={category.boxArt}
								alt={category.name}
								width={60}
								height={80}
								fit="cover"
								class="h-20 w-15 rounded-sm"
							/>
						{/if}
						<div class="flex min-w-0 flex-1 flex-col justify-center space-y-1">
							{#if category}
								<a
									class="link text-ink-accent hover:text-ink-primary w-fit max-w-full truncate text-base font-semibold transition-colors md:text-xl"
									href={category.url}
									rel="external noopener noreferrer"
									target="_blank"
								>
									{category.name}
								</a>
							{/if}
							{#if stream}
								<p
									class="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm md:text-base"
								>
									<span
										class="bg-peach/12 inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium tabular-nums"
									>
										<Eye
											class="text-ink-peach h-3.5 w-3.5 shrink-0"
											aria-hidden="true"
										/>
										{$_('channel.viewers', {
											values: { count: stream.viewers }
										})}
									</span>
									{#if stream.language}
										<span aria-hidden="true">·</span>
										<span>
											{stream.language}
											{getFlagEmoji(stream.language)}
										</span>
									{/if}
									{#if stream.isMature}
										<span aria-hidden="true">·</span>
										<span class="badge badge-warning badge-sm">
											{$_('channel.mature')}
										</span>
									{/if}
								</p>
								{#if stream.createdAt}
									<p
										class="text-muted flex items-center gap-1.5 text-sm font-medium tabular-nums md:text-base"
									>
										<Clock class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
										{elapsed}
									</p>
								{/if}
							{/if}
							{#if streamedAt}
								<p
									class="text-muted flex w-fit items-center gap-1.5 text-sm font-medium md:text-base"
									{@attach tooltip(() => ({
										title: `${$date(streamedAt, { format: 'long' })} ${$time(streamedAt, { format: 'short' })}`
									}))}
								>
									<Clock class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
									{timeAgo(streamedAt, $locale ?? 'en', true)}
								</p>
							{/if}
						</div>
					</div>
				{/if}
			</div>
		</div>
	</dialog>
{/if}
