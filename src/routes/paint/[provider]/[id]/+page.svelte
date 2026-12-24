<script lang="ts">
	import { _ } from 'svelte-i18n';

	import PaintView from '#lib/components/paint/PaintView.svelte';
	import LoadError from '#lib/components/LoadError.svelte';
	import Streamed from '#lib/components/Streamed.svelte';
	import Details from '#lib/components/Details.svelte';
	import Seo from '#lib/components/Seo.svelte';

	let { data } = $props();
</script>

{#key `${data.provider}/${data.id}`}
	<Streamed value={data.paint}>
		{#snippet pending()}
			<Seo title={$_('paint.label')} pageType="ItemPage" />
			<Details type="paint" provider={data.provider} />
		{/snippet}
		{#snippet ready(paint)}
			<PaintView
				{paint}
				canListUsers={data.canListUsers}
				usage={data.usage}
				globals={data.globals}
			/>
		{/snippet}
		{#snippet failed(error)}
			<LoadError {error} />
		{/snippet}
	</Streamed>
{/key}
