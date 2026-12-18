<script lang="ts">
	import type { ChannelProvider, ChannelData } from '#lib/types/common.ts';
	import type { LateCounts } from '#lib/utils/usage.ts';

	import { withProviderCounts, withContentCounts } from '#lib/utils/usage.ts';
	import { providerName } from '#lib/providers/index.ts';
	import { pending } from '#lib/tools/pending.svelte.ts';
	import { appear } from '#lib/tools/motion.ts';
	import { channelSchema } from '#lib/seo.ts';
	import { page } from '$app/state';
	import { _ } from 'svelte-i18n';

	import Providers from '#lib/components/channel/Providers.svelte';
	import Profile from '#lib/components/channel/Profile.svelte';
	import Seo from '#lib/components/Seo.svelte';

	let {
		channel: loaded,
		providers: providersSource,
		usage: usageSource = {}
	}: {
		channel: ChannelData;
		providers: Promise<ChannelProvider[]> | ChannelProvider[];
		/** Counts that missed the server's deadline */
		usage?: Promise<LateCounts> | LateCounts;
	} = $props();

	const providers = pending<ChannelProvider[]>(() => providersSource, []);
	const late = pending<LateCounts>(() => usageSource, {});

	const channel = $derived(withContentCounts(loaded, late.value[loaded.provider]));
	const providerList = $derived(
		providers.value.map((entry) => withProviderCounts(entry, late.value[entry.provider]))
	);

	const user = $derived(channel.user);

	const description = $derived.by(() => {
		const text = [
			`[${providerName(channel.provider)}]`,
			$_('channel.followers', { values: { count: user.followers } }),
			String(user.bio ?? '')
		].join(' · ');

		return text.length > 160 ? `${text.slice(0, 157)}...` : text;
	});

	const schema = $derived(
		channelSchema(
			channel,
			page.url.origin,
			$_('channel.followers', { values: { count: user.followers } })
		)
	);
</script>

<Seo
	title={`${$_('channel.label')}: ${user.username}`}
	path={page.url.pathname}
	image={user.images.avatar}
	primaryImage={{ url: user.images.avatar, caption: user.username }}
	type="profile"
	pageType="ProfilePage"
	datePublished={user.createdAt}
	source={channel.source}
	breadcrumbs={[
		{ name: $_('navbar.channels'), path: '/channel/search' },
		{ name: user.username }
	]}
	{description}
	{schema}
/>

<div in:appear class="container-general">
	<div
		class="bg-neutral border-base-content/10 mx-auto w-full max-w-7xl space-y-6 rounded-xl border p-4 shadow-xs sm:p-6"
	>
		<Profile {channel} />
		<Providers {channel} providers={providerList} isLoading={providers.loading} />
	</div>
</div>
