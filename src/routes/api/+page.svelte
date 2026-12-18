<script lang="ts">
	import 'swagger-ui-dist/swagger-ui.css';
	import './swagger.css';
	import { RotateCcw, FileCode } from '@lucide/svelte';
	import { isDarkMode } from '#lib/tools/theme.ts';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';

	import Seo from '#lib/components/Seo.svelte';

	let container: HTMLElement;
	let status = $state<'loading' | 'ready' | 'failed'>('loading');

	async function loadDocs() {
		status = 'loading';
		try {
			const { default: SwaggerUI } = await import('swagger-ui-dist/swagger-ui-es-bundle.js');
			if (!container?.isConnected) return;
			SwaggerUI({
				domNode: container,
				url: resolve('/api/openapi.yml'),
				validatorUrl: null,
				deepLinking: true,
				tryItOutEnabled: true,
				defaultModelsExpandDepth: 0,
				syntaxHighlight: false
			});
			status = 'ready';
		} catch {
			status = 'failed';
		}
	}

	onMount(() => {
		void loadDocs();
		const { classList } = document.documentElement;
		const unsubscribe = isDarkMode.subscribe((dark) => classList.toggle('dark-mode', dark));
		return () => {
			unsubscribe();
			classList.remove('dark-mode');
		};
	});
</script>

<Seo title="API" />
<div lang="en">
	<div class="flex items-center justify-between gap-4">
		<h1 class="text-2xl font-semibold">API</h1>
		<a href={resolve('/api/openapi.yml')} class="btn btn-sm gap-2">
			<FileCode class="h-4 w-4" aria-hidden="true" />openapi.yml
		</a>
	</div>
	{#if status === 'loading'}
		<div role="status" aria-label="Loading API documentation" class="mt-6 space-y-3">
			{#each Array(8).keys() as row (row)}
				<div class="skeleton h-12 w-full" aria-hidden="true"></div>
			{/each}
		</div>
	{:else if status === 'failed'}
		<div class="mt-6 flex flex-col items-center gap-4">
			<p role="alert">Could not load the API documentation</p>
			<button type="button" class="btn btn-primary btn-sm gap-1.5" onclick={loadDocs}>
				<RotateCcw class="h-4 w-4" aria-hidden="true" />Retry
			</button>
		</div>
	{/if}
	<div bind:this={container} class="mt-2"></div>
</div>
