<script lang="ts">
	import { type PaintStyle, motionKeyframes, outlineId } from '#lib/utils/paints.ts';

	let { styles }: { styles: PaintStyle[] } = $props();

	const outlines = $derived([...new Set(styles.flatMap((style) => style.outline ?? []))]);
	const keyframes = $derived(motionKeyframes(styles));
</script>

{#if keyframes}
	<svelte:element this={'style'}>{keyframes}</svelte:element>
{/if}

{#if outlines.length}
	<svg width="0" height="0" class="absolute" aria-hidden="true">
		{#each outlines as color (color)}
			<filter id={outlineId(color)} x="-20%" y="-20%" width="140%" height="150%">
				<feMorphology in="SourceAlpha" operator="dilate" radius="1" result="line" />
				<feOffset in="line" dy="2" result="shadow" />
				<feMerge result="shape">
					<feMergeNode in="line" />
					<feMergeNode in="shadow" />
				</feMerge>
				<feFlood flood-color={color} />
				<feComposite in2="shape" operator="in" result="outline" />
				<feMerge>
					<feMergeNode in="outline" />
					<feMergeNode in="SourceGraphic" />
				</feMerge>
			</filter>
		{/each}
	</svg>
{/if}
