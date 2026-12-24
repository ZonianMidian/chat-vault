<script module lang="ts">
	import type { Component } from 'svelte';

	type Icon = Component<{ class?: string; 'aria-hidden'?: 'true' }>;

	export interface DropdownOption<V extends string> {
		value: V;
		label: string;
		icon: Icon;
		detail?: Icon;
	}
</script>

<script lang="ts" generics="T extends string">
	import { popover } from '#lib/tools/motion.ts';
	import { ChevronDown } from '@lucide/svelte';

	let {
		label,
		value,
		options,
		onselect,
		iconClass = 'opacity-75',
		class: className = ''
	}: {
		label: string;
		value: T;
		options: DropdownOption<T>[];
		onselect: (value: T) => void;
		iconClass?: string;
		class?: string;
	} = $props();

	const menuId = $props.id();

	let open = $state(false);
	let containerEl: HTMLElement | undefined;
	let triggerEl: HTMLButtonElement | undefined;

	const current = $derived(options.find((option) => option.value === value) ?? options[0]);

	function close(restoreFocus = false) {
		open = false;
		if (restoreFocus) triggerEl?.focus();
	}

	function choose(option: T) {
		onselect(option);
		close(true);
	}

	function handlePointerDown(event: PointerEvent) {
		if (open && containerEl && !containerEl.contains(event.target as Node)) {
			close();
		}
	}

	function handleWindowKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && open) close(true);
	}
</script>

<svelte:window onpointerdown={handlePointerDown} onkeydown={handleWindowKeydown} />

<div bind:this={containerEl} class="relative {className}">
	<button
		bind:this={triggerEl}
		type="button"
		class="btn press btn-surface min-h-11 w-full justify-between font-normal sm:min-h-10"
		aria-label={`${label}: ${current.label}`}
		aria-controls={menuId}
		aria-expanded={open}
		aria-haspopup="listbox"
		onclick={() => (open = !open)}
	>
		<span class="flex min-w-0 items-center gap-2">
			{#key current.value}
				<span class="animate-icon-pop inline-flex">
					{@render icons(current, iconClass)}
				</span>
			{/key}
			<span class="truncate">{current.label}</span>
		</span>
		<ChevronDown
			class="still:transition-none h-4 w-4 shrink-0 opacity-60 transition-transform duration-200 {open
				? 'rotate-180'
				: ''}"
			aria-hidden="true"
		/>
	</button>

	{#if open}
		<div
			id={menuId}
			role="listbox"
			aria-label={label}
			transition:popover
			class="bg-base-200 rounded-box border-base-content/10 shadow-popover absolute right-0 z-30 mt-1 w-56 max-w-[calc(100vw-2rem)] space-y-1 border p-2"
		>
			<p class="text-muted px-2 py-1 text-xs font-semibold">{label}</p>
			{#each options as option (option.value)}
				{const active = $derived(option.value === value)}
				<button
					type="button"
					role="option"
					aria-selected={active}
					class="btn press btn-sm btn-block justify-start gap-2 font-normal {active
						? 'btn-active bg-info text-info-content'
						: 'btn-ghost hover:bg-accent hover:text-accent-content'}"
					onclick={() => choose(option.value)}
				>
					{@render icons(option)}
					<span class="truncate">{option.label}</span>
				</button>
			{/each}
		</div>
	{/if}
</div>

{#snippet icons(option: DropdownOption<string>, color = '')}
	<span class="flex shrink-0 items-center gap-0.5 {color}">
		<option.icon class="h-4 w-4" aria-hidden="true" />
		{#if option.detail}
			<option.detail class="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
		{/if}
	</span>
{/snippet}
