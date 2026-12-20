<script lang="ts">
	import {
		type PaintStyle,
		MAX_PAINT_TEXT,
		cleanPaintText,
		paintCss
	} from '#lib/utils/paints.ts';
	import { tooltip } from '#lib/tools/tooltip.svelte.ts';
	import { noAutofill } from '#lib/utils/autofill.ts';
	import { _ } from 'svelte-i18n';
	import { tick } from 'svelte';

	import PaintFilters from '#lib/components/paint/PaintFilters.svelte';

	let {
		paint,
		text,
		color,
		onchange
	}: {
		paint: PaintStyle;
		text: string;
		color?: string;
		onchange: (text: string) => void;
	} = $props();

	const textClass = 'text-center text-4xl font-extrabold';

	let editing = $state(false);
	let draft = $state('');
	let inputEl = $state<HTMLInputElement>();

	async function edit() {
		draft = text;
		editing = true;
		await tick();
		inputEl?.select();
	}

	function commit() {
		if (!editing) return;
		editing = false;
		const next = cleanPaintText(draft);
		if (next && next !== text) onchange(next);
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter') commit();
		if (event.key === 'Escape') editing = false;
	}
</script>

<PaintFilters styles={[paint]} />

{#if editing}
	<input
		bind:this={inputEl}
		bind:value={() => draft, (value) => (draft = cleanPaintText(value))}
		type="text"
		maxlength={MAX_PAINT_TEXT}
		spellcheck="false"
		{...noAutofill}
		aria-label={$_('paint.text')}
		class="border-base-content/20 rounded-field w-full max-w-md border bg-transparent px-2 {textClass}"
		style:color
		onblur={commit}
		onkeydown={handleKeydown}
	/>
{:else}
	<button
		type="button"
		class="focus-visible:outline-accent rounded-field max-w-full cursor-text px-2 wrap-break-word focus-visible:outline-2 focus-visible:outline-offset-2"
		aria-label={`${$_('paint.text')}: ${text}`}
		{@attach tooltip(() => ({ title: $_('paint.edit_text') }))}
		onclick={edit}
	>
		<span class="paint-text {textClass}" style={paintCss(paint, color)}>{text}</span>
	</button>
{/if}
