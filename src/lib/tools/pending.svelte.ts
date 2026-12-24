import { untrack } from 'svelte';

export const isPromise = <T>(source: Promise<T> | T): source is Promise<T> =>
	typeof (source as Promise<T> | null)?.then === 'function';

/** A value that may still be streaming. One that already arrived is there on the first render */
export function pending<T>(source: () => Promise<T> | T, initial: T) {
	const first = untrack(source);

	let value = $state.raw(isPromise(first) ? initial : first);
	let loading = $state(isPromise(first));

	$effect(() => {
		const current = source();
		if (!isPromise(current)) {
			value = current;
			loading = false;
			return;
		}

		let active = true;
		loading = true;

		current.then(
			(result) => {
				if (!active) return;
				value = result;
				loading = false;
			},
			() => {
				if (active) loading = false;
			}
		);

		return () => {
			active = false;
		};
	});

	return {
		get value() {
			return value;
		},
		get loading() {
			return loading;
		}
	};
}
