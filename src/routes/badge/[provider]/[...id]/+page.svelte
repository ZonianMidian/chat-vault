<script lang="ts">
	import { _ } from 'svelte-i18n';

	import BadgeView from '#lib/components/badge/BadgeView.svelte';
	import LoadError from '#lib/components/LoadError.svelte';
	import Streamed from '#lib/components/Streamed.svelte';
	import Details from '#lib/components/Details.svelte';
	import Seo from '#lib/components/Seo.svelte';

	let { data } = $props();
</script>

{#key `${data.provider}/${data.id}`}
	<Streamed value={data.badge}>
		{#snippet pending()}
			<Seo title={$_('badge.label')} pageType="ItemPage" />
			<Details type="badge" provider={data.provider} />
		{/snippet}
		{#snippet ready(badge)}
			<BadgeView
				{badge}
				canListUsers={data.canListUsers}
				extras={data.extras}
				fileSizes={data.fileSizes}
				usage={data.usage}
				globals={data.globals}
			/>
		{/snippet}
		{#snippet failed(error)}
			<LoadError {error} />
		{/snippet}
	</Streamed>
{/key}
