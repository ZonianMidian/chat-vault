<script lang="ts">
	let { children } = $props();
</script>

<div class="container-general">
	<div
		class="bg-neutral border-base-content/10 mx-auto w-full max-w-7xl rounded-xl border p-4 shadow-xs sm:p-6"
	>
		{@render children()}
	</div>
</div>
