<script lang="ts">
	import {
		GitPullRequest,
		ExternalLink,
		ArrowRight,
		Paintbrush,
		RotateCcw,
		Languages,
		Target,
		Smile,
		Award,
		Users,
		Zap,
		Gem
	} from '@lucide/svelte';
	import {
		formatProviders,
		providerKinds,
		providerLogo,
		providers
	} from '#lib/providers/index.ts';
	import { channelPlatforms } from '#lib/channels/search.ts';
	import { tooltip } from '#lib/tools/tooltip.svelte.ts';
	import { animated } from '#lib/tools/motion.ts';
	import { SvelteSet } from 'svelte/reactivity';
	import { locale, _ } from 'svelte-i18n';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';

	import Seo from '#lib/components/Seo.svelte';

	const repository = 'https://github.com/ZonianMidian/chat-vault';

	const revealIds = ['platforms', 'features', 'why', 'providers', 'contribute'] as const;
	const hiddenSections = new SvelteSet<string>();
	const revealedSections = new SvelteSet<string>();

	const listOf = (kind: 'platform' | 'extension') =>
		providers
			.filter((meta) => meta.kind === kind)
			.map((meta) => ({ name: meta.name, logo: providerLogo(meta.id), url: meta.website }));

	const platforms = listOf('platform');
	const thirdParty = listOf('extension');
	const providerListClass =
		'grid grid-cols-6 gap-4 sm:gap-6 [&>a]:col-span-2 [&>a:nth-child(3n+1):last-child]:col-start-3 [&>a:nth-child(3n+1):nth-last-child(2)]:col-start-2';

	const dataProviders = [
		{
			name: 'StreamDatabase',
			logo: '/logos/streamdatabase.svg',
			url: 'https://streamdatabase.com'
		},
		{ name: 'Supibot', logo: '/logos/supibot.svg', url: 'https://supinic.com/data/origin/list' }
	];

	const additionalApis = [
		{ name: 'PotatBotat', url: 'https://potat.app/api/docs' },
		{ name: 'Lurkology', url: 'https://lurkology.com' },
		{ name: 'rvbies', url: 'https://ruby.lilb.dev/' },
		{ name: 'IVR', url: 'https://api.ivr.fi/v2/docs' }
	];

	const features = [
		{
			titleKey: 'landing.features.emotes.title',
			descKey: 'landing.features.emotes.description',
			href: resolve('/emote'),
			icon: Smile,
			badge: 'bg-info/15 text-ink-info',
			border: 'hover:border-info/35',
			cta: 'text-ink-info'
		},
		{
			titleKey: 'landing.features.badges.title',
			descKey: 'landing.features.badges.description',
			href: resolve('/badge/global'),
			icon: Award,
			badge: 'bg-primary/15 text-ink-primary',
			border: 'hover:border-primary/35',
			cta: 'text-ink-primary'
		},
		{
			titleKey: 'landing.features.paints.title',
			descKey: 'landing.features.paints.description',
			providers: page.data.paintProviders,
			href: resolve('/paint/global'),
			icon: Paintbrush,
			badge: 'bg-peach/15 text-ink-peach',
			border: 'hover:border-peach/35',
			cta: 'text-ink-peach'
		},
		{
			titleKey: 'landing.features.channels.title',
			descKey: 'landing.features.channels.description',
			providers: channelPlatforms,
			href: resolve('/channel/search'),
			icon: Users,
			badge: 'bg-accent/15 text-ink-accent',
			border: 'hover:border-accent/35',
			cta: 'text-ink-accent'
		}
	];

	const whyFeatures = [
		{
			titleKey: 'landing.why.fast.title',
			descKey: 'landing.why.fast.description',
			icon: Zap,
			badge: 'bg-peach/15 text-ink-peach',
			border: 'hover:border-peach/35'
		},
		{
			titleKey: 'landing.why.organized.title',
			descKey: 'landing.why.organized.description',
			icon: Target,
			badge: 'bg-accent/15 text-ink-accent',
			border: 'hover:border-accent/35'
		},
		{
			titleKey: 'landing.why.updated.title',
			descKey: 'landing.why.updated.description',
			icon: RotateCcw,
			badge: 'bg-success/15 text-ink-success',
			border: 'hover:border-success/35'
		},
		{
			titleKey: 'landing.why.free.title',
			descKey: 'landing.why.free.description',
			icon: Gem,
			badge: 'bg-pink/15 text-ink-pink',
			border: 'hover:border-pink/35'
		}
	];

	const contributeOptions = [
		{
			titleKey: 'landing.contribute.opensource.title',
			descKey: 'landing.contribute.opensource.description',
			icon: GitPullRequest,
			url: repository,
			ctaKey: 'landing.contribute.opensource.cta',
			badge: 'bg-accent/15 text-ink-accent',
			border: 'hover:border-accent/35',
			button: 'btn-accent'
		},
		{
			titleKey: 'landing.contribute.translate.title',
			descKey: 'landing.contribute.translate.description',
			icon: Languages,
			url: 'https://crowdin.com/project/chat-vault',
			ctaKey: 'landing.contribute.translate.cta',
			badge: 'bg-primary/15 text-ink-primary',
			border: 'hover:border-primary/35',
			button: 'btn-primary'
		}
	];

	const translators = $derived(
		$locale && !$locale.startsWith('en')
			? $_('landing.footer.translator_username').split(';')
			: []
	);

	onMount(() => {
		if (!animated() || typeof IntersectionObserver === 'undefined') return;

		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (!entry.isIntersecting) continue;
					const id = entry.target.id;
					hiddenSections.delete(id);
					revealedSections.add(id);
					observer.unobserve(entry.target);
				}
			},
			{ threshold: 0.1, rootMargin: '0px 0px -40px 0px' }
		);

		for (const id of revealIds) {
			const el = document.getElementById(id);
			if (!el) continue;

			if (el.getBoundingClientRect().top > window.innerHeight * 0.92) {
				hiddenSections.add(id);
				observer.observe(el);
			}
		}

		return () => observer.disconnect();
	});
</script>

<Seo
	path="/"
	title={$_('seo.home.title', {
		values: { platforms: providerKinds(page.data.locale).platforms }
	})}
	description={$_('landing.hero.subtitle')}
	summary={$_('landing.hero.description', { values: providerKinds(page.data.locale) })}
/>

<section
	id="hero"
	class="from-base-200 via-base-100 to-base-200 border-base-content/10 relative isolate flex min-h-[calc(100vh-4rem)] flex-col justify-center border-b bg-linear-to-br py-16"
>
	<div aria-hidden="true" class="pointer-events-none absolute inset-0 overflow-hidden">
		<div
			class="bg-info/20 animate-drift absolute top-[12%] left-[8%] size-72 rounded-full blur-3xl"
		></div>
		<div
			class="bg-primary/15 animate-drift absolute right-[6%] bottom-[10%] size-80 rounded-full blur-3xl [--drift-duration:22s] [--drift-x:-32px] [--drift-y:20px]"
		></div>
		<div
			class="bg-accent/10 animate-drift absolute top-[45%] left-[38%] size-56 rounded-full blur-3xl [--drift-duration:26s] [--drift-x:20px] [--drift-y:24px]"
		></div>
	</div>

	<div class="animate-hero-in relative z-10 container mx-auto px-6 text-center">
		<div class="mb-6 flex justify-center">
			<img
				src="/favicon.svg"
				alt=""
				width="112"
				height="112"
				draggable="false"
				class="size-28"
			/>
		</div>

		<h1
			class="animate-gradient-shift mb-4 bg-[linear-gradient(90deg,var(--ink-accent),var(--ink-info),var(--ink-pink),var(--ink-primary),var(--ink-accent))] bg-clip-text text-5xl font-bold tracking-tight text-transparent md:text-6xl"
		>
			Chat Vault
		</h1>

		<p class="text-base-content mx-auto mb-3 max-w-2xl text-xl leading-relaxed md:text-2xl">
			{$_('landing.hero.subtitle')}
		</p>

		<p class="text-muted mx-auto mb-8 max-w-xl text-base leading-relaxed md:text-lg">
			{$_('landing.hero.description', {
				values: providerKinds(page.data.locale)
			})}
		</p>

		<div class="flex flex-col items-center justify-center gap-3 sm:flex-row">
			<a
				href={resolve('/emote')}
				class="btn btn-primary btn-lg still:transition-none gap-2 px-6 text-base font-medium transition-[background-color,border-color,transform] duration-150 active:scale-[0.98]"
			>
				<span>{$_('landing.hero.cta.primary')}</span>
				<ArrowRight class="h-4 w-4" aria-hidden="true" />
			</a>
			<a
				href={resolve('/channel/search')}
				class="btn btn-surface btn-lg still:transition-none px-6 text-base font-medium transition-[background-color,border-color,transform] duration-150 active:scale-[0.98]"
			>
				{$_('channel.search')}
			</a>
		</div>
	</div>
</section>

<section id="platforms" class="bg-base-100 py-16">
	<div class="container mx-auto px-6">
		<div class="mb-12 text-center">
			<h2 class="mb-3 text-3xl font-semibold tracking-tight md:text-4xl">
				{$_('landing.platforms.title')}
			</h2>
			<p class="text-muted mx-auto max-w-2xl text-base md:text-lg">
				{$_('landing.platforms.subtitle')}
			</p>
		</div>

		<div class="grid grid-cols-1 items-start gap-12 md:grid-cols-2">
			<div class="space-y-4">
				<h3 class="text-base-content text-center text-lg font-medium">
					{$_('landing.platforms.main')}
				</h3>
				<div class={providerListClass}>
					{#each platforms as platform, i (platform.name)}
						<a
							target="_blank"
							href={platform.url}
							rel="external noopener noreferrer"
							style={revealedSections.has('platforms')
								? `transition-delay: ${i * 50}ms;`
								: undefined}
							class={[
								'group bg-base-200 hover:bg-base-300 border-base-content/10 hover:border-accent/35 still:transition-none flex flex-col items-center justify-center rounded-xl border px-4 py-5 transition-[background-color,border-color,transform] duration-150 active:scale-[0.98]',
								{
									'reveal-hidden': hiddenSections.has('platforms'),
									'reveal-visible': revealedSections.has('platforms')
								}
							]}
						>
							<img
								src={platform.logo}
								alt=""
								width="48"
								height="48"
								loading="lazy"
								decoding="async"
								draggable="false"
								class="still:transition-none mb-3 size-12 object-contain transition-transform duration-180 group-hover:-translate-y-0.5"
							/>
							<span class="text-center text-sm font-medium wrap-break-word">
								{platform.name}
							</span>
						</a>
					{/each}
				</div>
			</div>

			<div class="space-y-4">
				<h3 class="text-base-content text-center text-lg font-medium">
					{$_('landing.platforms.thirdparty')}
				</h3>
				<div class={providerListClass}>
					{#each thirdParty as tp, i (tp.name)}
						<a
							href={tp.url}
							target="_blank"
							rel="external noopener noreferrer"
							style={revealedSections.has('platforms')
								? `transition-delay: ${(i + 3) * 50}ms;`
								: undefined}
							class={[
								'group bg-base-200 hover:bg-base-300 border-base-content/10 hover:border-info/35 still:transition-none flex flex-col items-center justify-center rounded-xl border px-4 py-5 transition-[background-color,border-color,transform] duration-150 active:scale-[0.98]',
								{
									'reveal-hidden': hiddenSections.has('platforms'),
									'reveal-visible': revealedSections.has('platforms')
								}
							]}
						>
							<img
								src={tp.logo}
								alt=""
								width="48"
								height="48"
								loading="lazy"
								decoding="async"
								draggable="false"
								class="still:transition-none mb-3 size-12 object-contain transition-transform duration-180 group-hover:-translate-y-0.5"
							/>
							<span class="text-center text-sm font-medium wrap-break-word">
								{tp.name}
							</span>
						</a>
					{/each}
				</div>
			</div>
		</div>
	</div>
</section>

<section id="features" class="bg-base-200 border-base-content/10 border-t py-16">
	<div class="container mx-auto px-6">
		<div class="mb-12 text-center">
			<h2 class="mb-3 text-3xl font-semibold tracking-tight md:text-4xl">
				{$_('landing.features.title')}
			</h2>
			<p class="text-muted mx-auto max-w-2xl text-base md:text-lg">
				{$_('landing.features.subtitle')}
			</p>
		</div>

		<div class="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
			{#each features as feature, i (feature.href)}
				{const Icon = $derived(feature.icon)}
				<a
					href={feature.href}
					style={revealedSections.has('features')
						? `transition-delay: ${i * 60}ms;`
						: undefined}
					class={[
						'group bg-base-100 hover:bg-base-100/80 border-base-content/10 still:transition-none flex h-full flex-col rounded-xl border p-6 transition-[background-color,border-color,transform] duration-150 active:scale-[0.99]',
						feature.border,
						{
							'reveal-hidden': hiddenSections.has('features'),
							'reveal-visible': revealedSections.has('features')
						}
					]}
				>
					<div
						class="still:transition-none mb-4 flex size-12 items-center justify-center rounded-lg transition-transform duration-180 group-hover:-translate-y-0.5 {feature.badge}"
					>
						<Icon class="size-6" aria-hidden="true" />
					</div>

					<h3 class="text-base-content mb-2 text-xl font-semibold">
						{$_(feature.titleKey)}
					</h3>

					<p class="text-muted flex-1 text-sm leading-relaxed md:text-base">
						{$_(feature.descKey, {
							values: {
								providers:
									feature.providers &&
									formatProviders(page.data.locale, feature.providers)
							}
						})}
					</p>

					<span
						class="mt-5 inline-flex items-center gap-1.5 text-sm font-medium {feature.cta}"
					>
						<span>{$_('landing.features.explore')}</span>
						<ArrowRight
							class="still:transition-none h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
							aria-hidden="true"
						/>
					</span>
				</a>
			{/each}
		</div>
	</div>
</section>

<section id="why" class="bg-base-100 border-base-content/10 border-t py-16">
	<div class="container mx-auto px-6">
		<div class="mb-12 text-center">
			<h2 class="text-3xl font-semibold tracking-tight md:text-4xl">
				{$_('landing.why.title')}
			</h2>
		</div>

		<div class="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
			{#each whyFeatures as feature, i (feature.titleKey)}
				{const Icon = $derived(feature.icon)}
				<div
					style={revealedSections.has('why')
						? `transition-delay: ${i * 50}ms;`
						: undefined}
					class={[
						'group bg-base-200 border-base-content/10 still:transition-none rounded-xl border p-6 text-center transition-colors duration-180',
						feature.border,
						{
							'reveal-hidden': hiddenSections.has('why'),
							'reveal-visible': revealedSections.has('why')
						}
					]}
				>
					<div class="mb-4 flex justify-center">
						<div
							class="still:transition-none flex size-12 items-center justify-center rounded-lg transition-transform duration-180 group-hover:-translate-y-0.5 {feature.badge}"
						>
							<Icon class="size-6" aria-hidden="true" />
						</div>
					</div>
					<h3 class="text-base-content mb-2 text-lg font-semibold">
						{$_(feature.titleKey)}
					</h3>
					<p class="text-muted text-sm leading-relaxed">{$_(feature.descKey)}</p>
				</div>
			{/each}
		</div>
	</div>
</section>

<section id="providers" class="bg-base-200 border-base-content/10 border-t py-16">
	<div class="container mx-auto px-6">
		<div class="mb-12 text-center">
			<h2 class="mb-3 text-3xl font-semibold tracking-tight md:text-4xl">
				{$_('landing.providers.title')}
			</h2>
			<p class="text-muted mx-auto max-w-3xl text-base leading-relaxed md:text-lg">
				{$_('landing.providers.subtitle')}
			</p>
		</div>

		<div class="mx-auto max-w-6xl space-y-6">
			<div
				class={[
					'bg-base-100 border-base-content/10 rounded-xl border p-6 md:p-8',
					{
						'reveal-hidden': hiddenSections.has('providers'),
						'reveal-visible': revealedSections.has('providers')
					}
				]}
			>
				<div class="grid grid-cols-1 items-center gap-8 md:grid-cols-2">
					<div class="space-y-3">
						<h3 class="text-base-content text-xl font-semibold md:text-2xl">
							{$_('landing.providers.community_title')}
						</h3>
						<p class="text-muted leading-relaxed">
							{$_('landing.providers.community_description')}
						</p>
						<p class="text-muted text-sm leading-relaxed">
							{$_('landing.providers.contribute_message')}
						</p>
					</div>

					<div class="space-y-3">
						<h4 class="text-base-content text-center text-base font-medium">
							{$_('landing.providers.our_partners')}
						</h4>
						<div class="grid grid-cols-1 gap-3">
							{#each dataProviders as provider (provider.name)}
								<a
									target="_blank"
									href={provider.url}
									rel="external noopener noreferrer"
									class="group bg-base-200 hover:bg-base-300 border-base-content/10 hover:border-accent/35 still:transition-none flex items-center justify-between gap-4 rounded-lg border px-4 py-4 transition-[background-color,border-color,transform] duration-150 active:scale-[0.99]"
								>
									<div class="flex items-center gap-4">
										<img
											src={provider.logo}
											alt=""
											width="40"
											height="40"
											loading="lazy"
											decoding="async"
											draggable="false"
											class="size-10 shrink-0 rounded-sm object-contain"
										/>
										<div>
											<h5 class="text-base-content text-base font-medium">
												{provider.name}
											</h5>
											<p class="text-muted text-sm">
												{$_('landing.providers.visit_website')}
											</p>
										</div>
									</div>
									<ExternalLink
										class="text-muted group-hover:text-ink-accent still:transition-none h-4 w-4 shrink-0 transition-[transform,color] duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
										aria-hidden="true"
									/>
								</a>
							{/each}
						</div>
					</div>
				</div>
			</div>

			<div
				style={revealedSections.has('providers') ? 'transition-delay: 80ms;' : undefined}
				class={[
					'bg-base-100 border-base-content/10 space-y-3 rounded-xl border p-6 text-center md:p-8',
					{
						'reveal-hidden': hiddenSections.has('providers'),
						'reveal-visible': revealedSections.has('providers')
					}
				]}
			>
				<h3 class="text-base-content text-xl font-semibold md:text-2xl">
					{$_('landing.providers.apis.title')}
				</h3>
				<p class="text-muted mx-auto max-w-3xl leading-relaxed">
					{$_('landing.providers.apis.description')}
					{#each additionalApis as api, i (api.url)}
						<a
							href={api.url}
							target="_blank"
							rel="external noopener noreferrer"
							class="link text-ink-accent hover:text-ink-primary font-medium transition-colors"
						>
							{api.name}
						</a>{i < additionalApis.length - 2
							? ', '
							: i === additionalApis.length - 2
								? ' & '
								: ''}{/each}. {$_('landing.providers.apis.conclusion')}
				</p>
			</div>
		</div>
	</div>
</section>

<section id="contribute" class="bg-base-100 border-base-content/10 border-t py-16">
	<div class="container mx-auto px-6">
		<div class="mb-12 text-center">
			<h2 class="mb-3 text-3xl font-semibold tracking-tight md:text-4xl">
				{$_('landing.contribute.title')}
			</h2>
			<p class="text-muted mx-auto max-w-3xl text-base leading-relaxed md:text-lg">
				{$_('landing.contribute.subtitle')}
			</p>
		</div>

		<div class="grid grid-cols-1 gap-6 md:grid-cols-2">
			{#each contributeOptions as option, i (option.url)}
				{const Icon = $derived(option.icon)}
				<div
					style={revealedSections.has('contribute')
						? `transition-delay: ${i * 60}ms;`
						: undefined}
					class={[
						'group bg-base-200 border-base-content/10 still:transition-none flex flex-col items-center rounded-xl border p-6 text-center transition-colors duration-180',
						option.border,
						{
							'reveal-hidden': hiddenSections.has('contribute'),
							'reveal-visible': revealedSections.has('contribute')
						}
					]}
				>
					<div
						class="still:transition-none mb-4 flex size-12 items-center justify-center rounded-lg transition-transform duration-180 group-hover:-translate-y-0.5 {option.badge}"
					>
						<Icon class="size-6" aria-hidden="true" />
					</div>
					<h3 class="text-base-content mb-2 text-xl font-semibold">
						{$_(option.titleKey)}
					</h3>
					<p class="text-muted mb-6 max-w-md flex-1 text-sm leading-relaxed md:text-base">
						{$_(option.descKey)}
					</p>
					<a
						href={option.url}
						target="_blank"
						rel="external noopener noreferrer"
						class="btn still:transition-none px-6 font-medium transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] {option.button}"
					>
						{$_(option.ctaKey)}
					</a>
				</div>
			{/each}
		</div>
	</div>
</section>

<footer class="bg-base-200 border-base-content/10 border-t py-8">
	<div class="container mx-auto space-y-3 px-6 text-center">
		<p class="text-muted mx-auto max-w-2xl text-sm leading-relaxed">
			{$_('landing.footer.disclaimer')}
		</p>

		<div class="text-muted flex flex-col items-center justify-center gap-4 text-xs sm:flex-row">
			<a
				href={__COMMIT__ ? `${repository}/commit/${__COMMIT__}` : `${repository}/commits`}
				target="_blank"
				rel="external noopener noreferrer"
				class="link link-hover"
				{@attach tooltip(() => (__COMMIT__ ? { title: __COMMIT__.slice(0, 7) } : null))}
			>
				v{__VERSION__}
			</a>
			{#if translators.length > 0}
				<span class="hidden sm:block" aria-hidden="true">•</span>
				<span>
					{$_('landing.footer.translated_by')}:
					{#each translators as translator, i (translator)}
						<a
							href={`https://twitch.tv/${translator}`}
							target="_blank"
							rel="external noopener noreferrer"
							class="link text-ink-accent hover:text-ink-primary transition-colors"
						>
							{translator}
						</a>{i < translators.length - 2
							? ', '
							: i === translators.length - 2
								? ' & '
								: ''}
					{/each}
				</span>
			{/if}
		</div>
	</div>
</footer>
