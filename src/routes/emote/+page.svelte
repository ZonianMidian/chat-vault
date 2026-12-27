<script lang="ts">
	import { movingCard, cardImage } from '#lib/seo.ts';
	import { _ } from 'svelte-i18n';

	import SelectOption from '#lib/components/SelectOption.svelte';
	import Seo from '#lib/components/Seo.svelte';
</script>

<Seo
	title={$_('navbar.emotes')}
	path="/emote"
	description={$_('seo.emotes.description')}
	primaryImage={cardImage('emote-global')}
	movingImage={movingCard('emote-global')}
	breadcrumbs={[{ name: $_('navbar.emotes') }]}
/>

<div class="container-general container-h">
	<h1 class="sr-only">{$_('navbar.emotes')}</h1>
	<SelectOption type="emote" />
</div>
