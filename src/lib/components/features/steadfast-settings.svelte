<!--
    Per-user SteadFast brand settings form (contact name/phone, invoice source +
    merchant ID). Writes directly to the brandSettings store, which debounces a
    PATCH with per-field save state (the indicator/errorMessage snippets read
    fieldState/fieldError). The beforeunload guard blocks navigation while a save
    is in flight so an in-progress PATCH is not lost.
-->
<script lang="ts">
    import { brandSettings } from "#lib/stores/index.js";
    import { Input } from "#lib/components/ui/input/index.js";
    import { cn } from "#lib/utils/index.js";
    import { Eyebrow } from "#lib/ds/signature/index.js";
    import { DEFAULT_INVOICE_SOURCE, INVOICE_SOURCES } from "#lib/types/index.js";
    import type { InvoiceSource } from "#lib/types/index.js";
    import { Loader2, AlertCircle } from "@lucide/svelte";

    interface Props {
        visible: boolean;
    }

    let { visible }: Props = $props();

    type BrandField = "contactName" | "contactPhone" | "merchantId" | "invoiceSource";

    const contactName = $derived(brandSettings.value.contactName ?? "");
    const contactPhone = $derived(brandSettings.value.contactPhone ?? "");
    const merchantId = $derived(brandSettings.value.merchantId ?? "");
    const source = $derived(brandSettings.value.invoiceSource ?? DEFAULT_INVOICE_SOURCE);
    const merchantIdRequired = $derived(source === "merchant_id");

    // Invalid only when the user has actually cleared it while it is required:
    // null = not yet hydrated/never touched (no error shown), "" = explicitly emptied.
    const merchantIdInvalid = $derived(
        merchantIdRequired &&
            brandSettings.value.merchantId !== null &&
            brandSettings.value.merchantId.trim().length === 0
    );

    $effect(() => {
        const handler = (e: BeforeUnloadEvent) => {
            if (brandSettings.saveState === "saving") {
                e.preventDefault();
                e.returnValue = "";
            }
        };
        window.addEventListener("beforeunload", handler);
        return () => window.removeEventListener("beforeunload", handler);
    });

    const onContactName = (e: Event) => {
        brandSettings.updateField("contactName", (e.currentTarget as HTMLInputElement).value);
    };
    const onContactPhone = (e: Event) => {
        brandSettings.updateField("contactPhone", (e.currentTarget as HTMLInputElement).value);
    };
    const onMerchantId = (e: Event) => {
        brandSettings.updateField("merchantId", (e.currentTarget as HTMLInputElement).value);
    };
    const onInvoiceSource = (next: InvoiceSource) => {
        brandSettings.updateField("invoiceSource", next);
    };

    const sourceLabel = (option: InvoiceSource): string =>
        option === "merchant_id" ? "Merchant ID" : "Shopify Order ID";
</script>

{#snippet indicator(field: BrandField, position = "pointer-events-none absolute inset-y-0 right-3")}
    {@const state = brandSettings.fieldState(field)}
    <div class="{position} flex items-center" aria-live="polite" aria-atomic="true">
        {#if state === "saving" || state === "saved"}
            <Loader2
                class="text-signal h-3.5 w-3.5 animate-spin"
                aria-label={state === "saving" ? "Saving" : "Saved"}
            />
        {:else if state === "error"}
            <AlertCircle class="text-destructive h-3.5 w-3.5" aria-label="Save failed" />
        {/if}
    </div>
{/snippet}

{#snippet errorMessage(field: BrandField)}
    {@const err = brandSettings.fieldError(field)}
    {#if err}
        <p class="text-destructive mt-1 flex items-center gap-2 text-xs">
            <span class="text-pretty">{err}</span>
            <button
                type="button"
                onclick={() => brandSettings.dismissError(field)}
                class="text-ink-muted hover:text-foreground focus-visible:outline-signal cursor-pointer touch-manipulation rounded underline transition-colors ease-[var(--ease)] focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2"
            >
                Dismiss
            </button>
        </p>
    {/if}
{/snippet}

{#if visible}
    <div class="animate-in fade-in slide-in-from-top-2 w-full max-w-sm duration-300">
        <div class="mb-4 flex items-center gap-3">
            <div class="bg-hair h-px flex-1"></div>
            <Eyebrow as="h2" class="text-micro whitespace-nowrap">SteadFast Settings</Eyebrow>
            <div class="bg-hair h-px flex-1"></div>
        </div>

        <div class="sleek border-hair surface-1 rounded-xl border border-solid p-4 shadow-sm">
            <div class="space-y-4">
                <div>
                    <label for="contact-name" class="text-micro text-muted-foreground mb-2.5 block uppercase">
                        Contact Name <span class="text-ink-muted/70 normal-case">(optional)</span>
                    </label>
                    <div class="relative">
                        <Input
                            id="contact-name"
                            value={contactName}
                            placeholder="e.g., Lord Voldemort"
                            class="pr-9"
                            oninput={onContactName}
                        />
                        {@render indicator("contactName")}
                    </div>
                    {@render errorMessage("contactName")}
                </div>

                <div>
                    <label for="contact-phone" class="text-micro text-muted-foreground mb-2.5 block uppercase">
                        Contact Phone <span class="text-ink-muted/70 normal-case">(optional)</span>
                    </label>
                    <div class="relative">
                        <Input
                            id="contact-phone"
                            type="tel"
                            value={contactPhone}
                            placeholder="e.g., 1XXXXXXXXX"
                            class="pr-9 tabular-nums"
                            oninput={onContactPhone}
                        />
                        {@render indicator("contactPhone")}
                    </div>
                    {@render errorMessage("contactPhone")}
                </div>

                <fieldset class="m-0 min-w-0 border-0 p-0" aria-describedby="invoice-source-help">
                    <legend
                        class="text-micro text-muted-foreground mb-0 flex w-full items-center justify-between gap-2 uppercase"
                    >
                        <span class="min-w-0 wrap-anywhere">Invoice Source</span>
                        {@render indicator("invoiceSource", "pointer-events-none shrink-0")}
                    </legend>

                    <div class="surface-control rounded-control mt-2.5 grid min-w-0 grid-cols-2 gap-1 p-1">
                        {#each INVOICE_SOURCES as option (option)}
                            <label class="relative flex min-w-0 cursor-pointer touch-manipulation">
                                <input
                                    type="radio"
                                    name="invoice-source"
                                    value={option}
                                    checked={source === option}
                                    onchange={() => onInvoiceSource(option)}
                                    class="peer sr-only"
                                />
                                <span
                                    class={cn(
                                        "rounded-choice text-label flex min-h-11 w-full min-w-0 items-center justify-center px-2 py-1.5 text-center wrap-anywhere motion-safe:transition-[background-color,color] motion-reduce:transition-none sm:min-h-9 pointer-coarse:min-h-11",
                                        source === option
                                            ? "bg-signal text-background font-medium"
                                            : "text-muted-foreground hover:surface-control-hover hover:text-foreground",
                                        "peer-focus-visible:bg-focus-button-surface! peer-focus-visible:text-focus-button-foreground! active:opacity-90"
                                    )}
                                >
                                    {sourceLabel(option)}
                                </span>
                            </label>
                        {/each}
                    </div>

                    <p
                        id="invoice-source-help"
                        class="text-caption text-muted-foreground mt-1.5 leading-relaxed text-pretty"
                    >
                        {source === "merchant_id"
                            ? "Every order uses your SteadFast Merchant ID."
                            : "Uses each order’s Shopify number (e.g. 16440 from #16440)."}
                    </p>
                    {@render errorMessage("invoiceSource")}
                </fieldset>

                <div>
                    <label for="merchant-id" class="text-micro text-muted-foreground mb-2.5 block uppercase">
                        Merchant ID
                        {#if merchantIdRequired}
                            <span class="text-destructive" aria-label="required">*</span>
                        {:else}
                            <span class="text-ink-muted/70 normal-case">(optional)</span>
                        {/if}
                    </label>
                    <div class="relative">
                        <Input
                            id="merchant-id"
                            value={merchantId}
                            placeholder="e.g., 123456"
                            error={merchantIdInvalid}
                            required={merchantIdRequired}
                            class="pr-9 tabular-nums"
                            oninput={onMerchantId}
                        />
                        {@render indicator("merchantId")}
                    </div>
                    {#if merchantIdInvalid}
                        <p class="text-destructive mt-1 text-xs">Merchant ID is required</p>
                    {/if}
                    {@render errorMessage("merchantId")}
                </div>
            </div>
        </div>

        <p class="text-ink-muted mt-3 text-center text-xs text-pretty">Your personal SteadFast delivery settings</p>
    </div>
{/if}
