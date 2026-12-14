<script lang="ts">
    import { Heading } from "#lib/ds/signature/index.js";
    import { cn } from "#lib/ds/utils.js";
</script>

<div class="flex flex-col items-center gap-4 text-center sm:gap-6 lg:gap-8">
    <p class="text-4xl sm:text-5xl">🚀</p>

    <div class="flex flex-col gap-1.5 sm:gap-2">
        <Heading as="h1" size="title-lg" weight={600} class="text-center text-balance">Shopify Order Processor</Heading>
        <p class={cn("text-caption text-muted-foreground leading-relaxed text-pretty", "text-center")}>
            Turn Chaos into Orders
        </p>
    </div>
</div>
