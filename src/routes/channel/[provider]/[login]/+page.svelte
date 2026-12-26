<script lang="ts">
	import { _ } from 'svelte-i18n';

	import ChannelSkeleton from '#lib/components/channel/ChannelSkeleton.svelte';
	import ChannelView from '#lib/components/channel/ChannelView.svelte';
	import LoadError from '#lib/components/LoadError.svelte';
	import Streamed from '#lib/components/Streamed.svelte';
	import Seo from '#lib/components/Seo.svelte';

	let { data } = $props();
</script>

{#key `${data.provider}/${data.login}`}
	<Streamed value={data.channel}>
		{#snippet pending()}
			<Seo title={$_('channel.label')} pageType="ProfilePage" />
			<ChannelSkeleton />
		{/snippet}
		{#snippet ready(channel)}
			<ChannelView {channel} providers={data.providers} hasUsage={data.hasUsage} />
		{/snippet}
		{#snippet failed(error)}
			<LoadError {error} />
		{/snippet}
	</Streamed>
{/key}
