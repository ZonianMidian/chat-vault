<script lang="ts">
	import { polyfillCountryFlagEmojis } from 'country-flag-emoji-polyfill';
	import { createPreferences } from '#lib/tools/preferences.svelte.ts';
	import { migrateLegacyStorage } from '#lib/tools/preferences.ts';
	import { trackComebacks } from '#lib/tools/comeback.ts';
	import { onMount, untrack } from 'svelte';
	import { locale, _ } from 'svelte-i18n';
	import '@fontsource-variable/inter';
	import '../app.css';

	import Tooltip from '#lib/components/Tooltip.svelte';
	import NavBar from '#lib/components/NavBar.svelte';

	let { data, children } = $props();

	createPreferences(untrack(() => data.preferences));
	trackComebacks();

	// svelte-ignore state_referenced_locally
	locale.set(data.locale);

	$effect.pre(() => {
		locale.set(data.locale);
	});

	onMount(() => {
		polyfillCountryFlagEmojis();
		if (!data.forcedLocale) migrateLegacyStorage(data.locale);
	});
</script>

<a
	href="#main"
	class="bg-base-100 text-base-content border-base-content/20 sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-60 focus:rounded-md focus:border focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:shadow-lg"
>
	{$_('common.skip_to_content')}
</a>
<NavBar />
<!-- Any click on the page focuses it, not only the link above -->
<main id="main" tabindex="-1" class="outline-none">
	{@render children()}
</main>
<Tooltip />
