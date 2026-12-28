import type { OnNavigate } from '$app/navigation';

import { onNavigate } from '$app/navigation';
import { currentUrl } from './address';
import { untrack } from 'svelte';

interface Spot {
	href: string;
	/** Which one, when several visible tiles share the link */
	nth: number;
	/** Distance to the top of the window */
	top: number;
}

interface Left {
	state: Record<string, unknown>;
	spot?: Spot;
}

const NAVBAR = 64;
const FOLLOW_MS = 10_000;

/** Pages left behind, by address, to find them the same when going back */
const pages = new Map<string, Left>();
let returning = false;

const addressOf = ({ pathname, search }: Pick<URL, 'pathname' | 'search'>): string =>
	pathname + search;

/** Going back to a page that changed its own address is also marked as shallow */
const staysHere = ({ shallow, type }: OnNavigate): boolean => shallow && type !== 'popstate';

function pageAt(address: string): Left {
	const left = pages.get(address) ?? { state: {} };
	pages.set(address, left);
	return left;
}

/** Saves what `read` returns when leaving the page */
export function keep(read: () => Record<string, unknown>): void {
	onNavigate((navigation) => {
		const { from } = navigation;
		if (from && !staysHere(navigation))
			Object.assign(pageAt(addressOf(currentUrl())).state, read());
	});
}

/** What was kept with that name, only when the visitor came through the browser history */
export function recall<T>(name: string): T | undefined {
	if (!returning) return undefined;
	return untrack(() => pages.get(addressOf(currentUrl()))?.state[name]) as T | undefined;
}

/** Ignores transforms, so tiles that are still sliding count as already in place */
function pageTop(tile: HTMLElement): number {
	let top = 0;
	for (let node: Element | null = tile; node instanceof HTMLElement; node = node.offsetParent)
		top += node.offsetTop;
	return top;
}

const tilesOf = (href: string): HTMLElement[] =>
	[...document.querySelectorAll<HTMLElement>(`.grid-tile:has(> a[href="${CSS.escape(href)}"])`)]
		// Those of a hidden tab have no place
		.filter((tile) => tile.offsetParent);

function currentSpot(): Spot | undefined {
	if (scrollY === 0) return undefined;

	for (const tile of document.querySelectorAll<HTMLElement>('.grid-tile')) {
		const href = tile.querySelector(':scope > a')?.getAttribute('href');
		if (!href || !tile.offsetParent) continue;

		const top = pageTop(tile) - scrollY;
		if (top >= innerHeight) return undefined;
		if (top >= NAVBAR) return { href, nth: tilesOf(href).indexOf(tile), top };
	}
	return undefined;
}

/** Keeps the tile where it was while the lists load, until the visitor moves */
function follow({ href, nth, top }: Spot): () => void {
	const align = () => {
		const tile = tilesOf(href)[nth];
		const distance = tile ? pageTop(tile) - scrollY - top : 0;
		if (Math.abs(distance) > 1) scrollBy({ top: distance, behavior: 'instant' });
	};

	const controller = new AbortController();
	const resize = new ResizeObserver(align);
	const mutation = new MutationObserver(align);
	const stop = () => {
		controller.abort();
		resize.disconnect();
		mutation.disconnect();
		clearTimeout(timer);
	};
	const timer = setTimeout(stop, FOLLOW_MS);

	for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown'])
		addEventListener(type, stop, { signal: controller.signal, passive: true });
	resize.observe(document.body);
	mutation.observe(document.body, { childList: true, subtree: true });
	align();

	return stop;
}

/** Called once, from the root layout */
export function trackComebacks(): void {
	let stop = () => {};
	let latest: unknown;

	onNavigate((navigation) => {
		if (staysHere(navigation)) return;
		const { from, to, type, complete } = navigation;

		stop();
		latest = navigation;

		if (from) pageAt(addressOf(currentUrl())).spot = currentSpot();

		returning = type === 'popstate';
		if (!returning && to) pages.delete(addressOf(to.url));
		const spot = returning && to ? pages.get(addressOf(to.url))?.spot : undefined;
		if (!spot) return;

		// It also ends when a shallow navigation of the new page interrupts it
		const start = () => {
			if (latest === navigation) stop = follow(spot);
		};
		complete.then(start, start);
	});
}
