<script lang="ts">
	import type { ChannelProvider, ChannelData } from '#lib/types/common.ts';

	import { channelShowcase, isMoving } from '#lib/showcase.ts';
	import { channelFacts, writeFacts } from '#lib/facts.ts';
	import { providerName } from '#lib/providers/index.ts';
	import { pending } from '#lib/tools/pending.svelte.ts';
	import { isChannelIndexable } from '#lib/indexing.ts';
	import { channelSchema, itemCard } from '#lib/seo.ts';
	import { channelSummary } from '#lib/summary.ts';
	import { appear } from '#lib/tools/motion.ts';
	import { page } from '$app/state';
	import { _ } from 'svelte-i18n';

	import Providers from '#lib/components/channel/Providers.svelte';
	import Profile from '#lib/components/channel/Profile.svelte';
	import Seo from '#lib/components/Seo.svelte';

	let {
		channel,
		providers: providersSource,
		hasUsage
	}: {
		channel: ChannelData;
		providers: Promise<ChannelProvider[]> | ChannelProvider[];
		/** The uses of its emotes can be counted */
		hasUsage: boolean;
	} = $props();

	const providers = pending<ChannelProvider[]>(() => providersSource, []);

	const user = $derived(channel.user);

	const description = $derived(writeFacts(channelFacts(channel), { after: [user.bio] }));

	const labels = $derived({ name: user.username, provider: providerName(channel.provider) });
	const summary = $derived(
		channelSummary(channel, providers.value, { t: $_, locale: page.data.locale })
	);
	const keywords = $derived([
		user.username,
		user.slug,
		labels.provider,
		$_('navbar.emotes'),
		$_('navbar.badges'),
		...providers.value.map(({ provider }) => providerName(provider))
	]);

	const schema = $derived(
		channelSchema(
			channel,
			page.data.origin,
			$_('channel.followers', { values: { count: user.followers } })
		)
	);
</script>

<Seo
	title={$_('seo.channel.title', { values: labels })}
	noindex={!isChannelIndexable(channel)}
	path={page.url.pathname}
	primaryImage={user.images.avatar ? { url: user.images.avatar, caption: user.username } : null}
	item={itemCard(page.url.pathname, {
		moving: isMoving(channelShowcase(channel.content))
	})}
	type="profile"
	pageType="ProfilePage"
	datePublished={user.createdAt}
	source={channel.source}
	breadcrumbs={[
		{ name: $_('navbar.channels'), path: '/channel/search' },
		{ name: user.username }
	]}
	{description}
	{summary}
	{keywords}
	{schema}
/>

<div in:appear class="container-general">
	<div
		class="bg-neutral border-base-content/10 mx-auto w-full max-w-7xl space-y-6 rounded-xl border p-4 shadow-xs sm:p-6"
	>
		<Profile {channel} />
		<Providers {channel} providers={providers.value} isLoading={providers.loading} {hasUsage} />
	</div>
</div>
