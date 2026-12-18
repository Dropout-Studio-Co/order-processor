<script lang="ts">
    import "../app.css";
    import { onNavigate } from "$app/navigation";
    import { Footer } from "#lib/components/index.js";
    import { handleViewTransition } from "#lib/motion/index.js";
    import uploadGif from "#lib/assets/upload.gif";
    import steadfastLogo from "#lib/assets/steadfast.png";

    let { children } = $props();

    onNavigate(handleViewTransition);
</script>

<svelte:head>
    <title>Shopify Order Processor</title>
    <meta name="description" content="Turn Chaos into Orders - Process Shopify exports for courier services" />
    <link rel="preload" href={uploadGif} as="image" />
    <link rel="preload" href={steadfastLogo} as="image" />
</svelte:head>

<div class="flex min-h-dvh flex-col">
    <a
        href="#main"
        class="focus:bg-card focus:text-foreground focus:outline-signal sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:inline-flex focus:items-center focus:rounded-xl focus:px-4 focus:py-2.5 focus:text-sm focus:font-medium focus:shadow-lg focus:outline-2 focus:outline-offset-2"
    >
        Skip to content
    </a>
    <main id="main" tabindex="-1" class="flex grow flex-col outline-none">
        {@render children()}
    </main>
    <Footer />
</div>
