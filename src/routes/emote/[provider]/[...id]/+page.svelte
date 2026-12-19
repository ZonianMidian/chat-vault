<script lang="ts">
	import { _ } from 'svelte-i18n';

	import EmoteView from '#lib/components/emote/EmoteView.svelte';
	import LoadError from '#lib/components/LoadError.svelte';
	import Streamed from '#lib/components/Streamed.svelte';
	import Details from '#lib/components/Details.svelte';
	import Seo from '#lib/components/Seo.svelte';

	let { data } = $props();
</script>

{#key `${data.provider}/${data.id}`}
	<Streamed value={data.emote}>
		{#snippet pending()}
			<Seo title={$_('emote.label')} pageType="ItemPage" />
			<Details type="emote" provider={data.provider} />
		{/snippet}
		{#snippet ready(emote)}
			<EmoteView
				{emote}
				extras={data.extras}
				variants={data.variants}
				fileSizes={data.fileSizes}
			/>
		{/snippet}
		{#snippet failed(error)}
			<LoadError {error} />
		{/snippet}
	</Streamed>
{/key}
