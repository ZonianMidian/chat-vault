<script lang="ts">
	import { _ } from 'svelte-i18n';

	import BadgeView from '#lib/components/badge/BadgeView.svelte';
	import LoadError from '#lib/components/LoadError.svelte';
	import Details from '#lib/components/Details.svelte';
	import Seo from '#lib/components/Seo.svelte';

	let { data } = $props();
</script>

{#key `${data.provider}/${data.id}`}
	{#await data.badge}
		<Seo title={$_('badge.label')} pageType="ItemPage" />
		<Details type="badge" provider={data.provider} />
	{:then badge}
		<BadgeView
			{badge}
			canListUsers={data.canListUsers}
			extras={data.extras}
			fileSizes={data.fileSizes}
			usage={data.usage}
		/>
	{:catch error}
		<LoadError {error} />
	{/await}
{/key}
