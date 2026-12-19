<script lang="ts" generics="T">
	import type { Snippet } from 'svelte';

	import { untrack } from 'svelte';

	type Shown =
		| { status: 'pending' }
		| { status: 'ready'; value: T }
		| { status: 'failed'; error: unknown };

	let {
		value,
		key = '',
		pending,
		ready,
		failed
	}: {
		value: Promise<T> | T;
		/** While it stays the same, a new `value` replaces the shown one only once it resolves */
		key?: string;
		pending: Snippet;
		ready: Snippet<[T]>;
		failed: Snippet<[unknown]>;
	} = $props();

	const isPromise = (source: unknown): source is Promise<T> =>
		typeof (source as Promise<T> | null)?.then === 'function';

	let shown = $state.raw<Shown>(
		untrack(() => (isPromise(value) ? { status: 'pending' } : { status: 'ready', value }))
	);
	let shownKey = untrack(() => key);

	$effect.pre(() => {
		const source = value;
		const current = key;

		if (current !== shownKey) {
			shownKey = current;
			shown = { status: 'pending' };
		}
		if (!isPromise(source)) {
			shown = { status: 'ready', value: source };
			return;
		}

		let active = true;
		source.then(
			(result) => {
				if (active) shown = { status: 'ready', value: result };
			},
			(error) => {
				if (active && shown.status !== 'ready') shown = { status: 'failed', error };
			}
		);
		return () => {
			active = false;
		};
	});
</script>

{#if shown.status === 'ready'}
	{@render ready(shown.value)}
{:else if shown.status === 'failed'}
	{@render failed(shown.error)}
{:else}
	{@render pending()}
{/if}
