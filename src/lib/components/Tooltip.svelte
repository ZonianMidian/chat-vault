<script lang="ts">
	import { type TooltipTone, tooltipState, TOOLTIP_ID } from '#lib/tools/tooltip.svelte.ts';

	import MediaImage from '#lib/components/MediaImage.svelte';
	import UsageCount from '#lib/components/UsageCount.svelte';

	const GAP = 8;
	const MARGIN = 8;

	const toneClasses: Record<TooltipTone, string> = {
		info: 'text-ink-info',
		value: 'text-ink-primary',
		error: 'text-ink-error'
	};

	let element = $state<HTMLElement>();
	let position = $state({ x: 0, y: 0 });

	const current = $derived(tooltipState.current);
	const content = $derived(current?.content());

	$effect(() => {
		if (!element || !current || !content) return;

		element.showPopover();

		const anchor = current.anchor.getBoundingClientRect();
		const { offsetWidth: width, offsetHeight: height } = element;
		const { clientWidth, clientHeight } = document.documentElement;

		const x = anchor.left + anchor.width / 2 - width / 2;
		const above = anchor.top - height - GAP;
		const below = anchor.bottom + GAP;
		const fits = above >= MARGIN || below + height > clientHeight - MARGIN;

		position = {
			x: Math.max(MARGIN, Math.min(x, clientWidth - width - MARGIN)),
			y: Math.max(MARGIN, fits ? above : below)
		};

		return () => element?.hidePopover();
	});

	function handlePointerDown(event: PointerEvent) {
		if (current && !current.anchor.contains(event.target as Node)) tooltipState.close();
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') tooltipState.close();
	}
</script>

<svelte:window
	onpointerdown={handlePointerDown}
	onkeydown={handleKeydown}
	onscrollcapture={() => tooltipState.close()}
	onresize={() => tooltipState.close()}
/>

<div
	bind:this={element}
	id={TOOLTIP_ID}
	role="tooltip"
	popover="manual"
	class="tooltip-card bg-base-300 text-base-content border-base-content/10 rounded-box shadow-popover pointer-events-none fixed inset-auto m-0 w-max max-w-[min(18rem,calc(100vw-1rem))] border p-3"
	style="left: {position.x}px; top: {position.y}px"
>
	{#if content}
		<div class="flex items-center gap-3">
			{#if content.image}
				<MediaImage
					src={content.image}
					color={content.color}
					fallback={content.fallback ?? 'image'}
					cdn={content.cdn}
					width={56}
					height={56}
					loading="eager"
					class="size-14 rounded-sm"
				/>
			{/if}
			<div class="min-w-0 space-y-0.5">
				<p class="text-sm leading-snug font-semibold wrap-break-word">{content.title}</p>
				{#if content.subtitleParts?.length}
					<p class="text-xs leading-snug font-medium wrap-break-word">
						{#each content.subtitleParts as part, i (`${part.text}-${i}`)}
							{#if i > 0}
								<span class="text-muted mx-1" aria-hidden="true">·</span>
							{/if}
							<span class={part.tone ? toneClasses[part.tone] : undefined}>
								{part.text}
							</span>
						{/each}
					</p>
				{:else if content.subtitle}
					<p class="text-xs leading-snug font-medium wrap-break-word">
						{content.subtitle}
					</p>
				{/if}
				{#if content.description}
					<p class="text-muted text-xs leading-snug wrap-break-word">
						{content.description}
					</p>
				{/if}
				{#if content.counts?.length}
					<div class="flex flex-wrap gap-1 pt-0.5">
						{#each content.counts as { kind, count } (kind)}
							<UsageCount {count} {kind} />
						{/each}
					</div>
				{/if}
				{#if content.noteParts?.length}
					<p class="text-muted text-xs font-medium wrap-break-word">
						{#each content.noteParts as part, i (`${part.text}-${i}`)}
							{#if i > 0}
								<span class="mx-1" aria-hidden="true">·</span>
							{/if}
							<span class={part.tone ? toneClasses[part.tone] : undefined}>
								{part.text}
							</span>
						{/each}
					</p>
				{:else if content.note}
					<p class="text-muted text-xs font-medium">{content.note}</p>
				{/if}
				{#if content.provider}
					<p class="text-muted text-xs font-medium wrap-break-word">{content.provider}</p>
				{/if}
			</div>
		</div>
	{/if}
</div>
