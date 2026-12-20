<script lang="ts">
	import { tooltip } from '#lib/tools/tooltip.svelte.ts';
	import { popover } from '#lib/tools/motion.ts';
	import { RotateCcw } from '@lucide/svelte';
	import { _ } from 'svelte-i18n';

	import ColorPanel from '#lib/components/paint/ColorPanel.svelte';

	let {
		color,
		isDefault,
		onchange
	}: {
		color: string;
		isDefault: boolean;
		/** `null` goes back to the default color */
		onchange: (color: string | null) => void;
	} = $props();

	const panelId = $props.id();

	let open = $state(false);
	let containerEl = $state<HTMLElement>();
	let triggerEl = $state<HTMLElement>();

	function handlePointerDown(event: PointerEvent) {
		if (open && containerEl && !containerEl.contains(event.target as Node)) open = false;
	}

	function handleWindowKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && open) {
			open = false;
			triggerEl?.focus();
		}
	}
</script>

<svelte:window onpointerdown={handlePointerDown} onkeydown={handleWindowKeydown} />

<div bind:this={containerEl} class="relative">
	<button
		bind:this={triggerEl}
		type="button"
		class="hover:bg-base-content/10 flex size-11 cursor-pointer items-center justify-center rounded-full transition-[background-color,transform] duration-150 active:scale-[0.97] sm:size-9"
		aria-label={`${$_('paint.color.label')}: ${color}`}
		aria-haspopup="dialog"
		aria-expanded={open}
		aria-controls={open ? panelId : undefined}
		{@attach tooltip(() => ({ title: $_('paint.color.label'), subtitle: color }))}
		onclick={() => (open = !open)}
	>
		<span
			class="h-5 w-5 rounded-xs border border-[#7f849c]/60"
			style="background-color: {color}"
			aria-hidden="true"
		></span>
	</button>

	{#if open}
		<div
			id={panelId}
			transition:popover
			role="dialog"
			aria-label={$_('paint.color.label')}
			class="bg-base-200 border-base-content/10 shadow-popover rounded-box absolute right-0 z-20 mt-1 w-72 max-w-[calc(100vw-2rem)] space-y-3 border p-3"
		>
			<div class="flex flex-wrap items-center justify-between gap-2">
				<span class="text-muted text-sm font-semibold">{$_('paint.color.label')}</span>
				<button
					type="button"
					class="btn btn-ghost btn-xs gap-1"
					disabled={isDefault}
					onclick={() => onchange(null)}
				>
					<RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
					{$_('filters.reset')}
				</button>
			</div>

			<ColorPanel {color} onchange={(next) => onchange(next)} />
		</div>
	{/if}
</div>
