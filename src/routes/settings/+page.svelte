<script lang="ts">
    import { onMount } from "svelte";
    import { enhance } from "$app/forms";
    import { refreshAll } from "$app/navigation";
    import { authClient } from "#lib/auth-client.js";
    import { ArrowLeft, Cloud, RefreshCw, Check, Trash2, Fingerprint } from "@lucide/svelte";
    import { Heading, Eyebrow, StatusBadge, Cta } from "#lib/ds/signature/index.js";
    import { cn } from "#lib/ds/utils.js";
    import { Input } from "#lib/components/ui/input/index.js";
    import * as Select from "#lib/components/ui/select/index.js";
    import { SettingsSection, SettingsRow, SettingsActions } from "#lib/components/settings/index.js";
    import { isPlatformAuthenticatorAvailable, detectPlatform, biometricLabel } from "#lib/utils/biometric.js";
    import type { PageData, ActionData } from "./$types";

    let { data, form }: { data: PageData; form: ActionData } = $props();

    const DEFAULT_MODEL = "@cf/moonshotai/kimi-k2.7-code";

    let token = $state("");
    let accountId = $state("");
    let model = $state(DEFAULT_MODEL);
    let saving = $state(false);
    let refreshing = $state(false);

    const connected = $derived(data.connected);

    // ── Platform biometrics (WebAuthn) ─────────────────────────────
    // Device-accurate label from the SSR platform hint (no flash of the wrong name).
    const biometricName = $derived(biometricLabel(detectPlatform(data.platformHint)));

    type PasskeyRow = { id: string; name?: string | null; createdAt?: string | Date | null };
    let passkeys = $state<PasskeyRow[]>([]);
    let passkeysLoading = $state(true);
    let passkeyBusy = $state(false);
    let bioSupported = $state(false);
    let passkeyError = $state<string | null>(null);

    const formatDate = (d: string | Date) => {
        const date = typeof d === "string" ? new Date(d) : d;
        return Number.isNaN(date.getTime())
            ? ""
            : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
    };

    const loadPasskeys = async () => {
        passkeysLoading = true;
        try {
            const res = await authClient.passkey.listUserPasskeys();
            passkeys = (res?.data ?? []) as PasskeyRow[];
        } catch {
            passkeys = [];
        } finally {
            passkeysLoading = false;
        }
    };

    onMount(async () => {
        bioSupported = await isPlatformAuthenticatorAvailable();
        if (bioSupported) loadPasskeys();
        else passkeysLoading = false;
    });

    // Always registers a platform biometric (Face ID / Touch ID; also Windows Hello /
    // Android fingerprint) — roaming security keys are not offered.
    const addPasskey = async () => {
        passkeyBusy = true;
        passkeyError = null;
        try {
            const res = await authClient.passkey.addPasskey({
                name: biometricName,
                authenticatorAttachment: "platform"
            });
            if (res?.error) passkeyError = res.error.message || `Couldn't set up ${biometricName}.`;
            else await loadPasskeys();
        } catch {
            passkeyError = "Setup was cancelled.";
        } finally {
            passkeyBusy = false;
        }
    };

    const removePasskey = async (id: string) => {
        if (!confirm(`Remove ${biometricName}? You won't be able to sign in with it anymore.`)) return;
        passkeyBusy = true;
        passkeyError = null;
        try {
            const res = await authClient.passkey.deletePasskey({ id });
            if (res?.error) passkeyError = res.error.message || `Couldn't remove ${biometricName}.`;
            else await loadPasskeys();
        } catch {
            passkeyError = `Couldn't remove ${biometricName}.`;
        } finally {
            passkeyBusy = false;
        }
    };

    // Seed the editable fields from the loaded server row, but ONLY when the
    // persisted values actually change — not on every `data` replacement. A
    // "Refresh models" refreshAll re-runs load without touching accountId/model,
    // so reseeding unconditionally would clobber the user's unsaved edits; a save
    // or disconnect genuinely changes them and still resyncs.
    let lastAccountId = $state<string | undefined>(undefined);
    let lastModel = $state<string | undefined>(undefined);
    $effect(() => {
        if (data.accountId !== lastAccountId || data.model !== lastModel) {
            lastAccountId = data.accountId;
            lastModel = data.model;
            accountId = data.accountId;
            model = data.model;
        }
    });

    // Picker options from the account's live chat models. Always surfaces the
    // recommended default first and the currently-selected id, even when the live
    // list omits it (offline / not yet refreshed).
    const modelOptions = $derived.by(() => {
        const list = data.models ?? [];
        const ids = new Set(list.map((m) => m.id));
        const opts = list.map((m) => ({
            id: m.id,
            label:
                m.id === DEFAULT_MODEL
                    ? `${m.label} · recommended`
                    : `${m.label} · experimental${m.deprecated ? " (deprecated)" : ""}`
        }));
        if (!ids.has(DEFAULT_MODEL)) {
            opts.unshift({ id: DEFAULT_MODEL, label: "moonshotai/kimi-k2.7-code · recommended" });
        }
        if (model && model !== DEFAULT_MODEL && !ids.has(model)) {
            opts.push({ id: model, label: `${model.replace(/^@cf\//, "")} · experimental` });
        }
        return opts;
    });

    // Map the picker options to the Select's {value,label} contract (also fed to
    // `Select.Root`'s `items` for typeahead). The id becomes the option value (and
    // the hidden input value), preserving the `cloudflareModel` form field exactly
    // as the previous select submitted it.
    const selectModelOptions = $derived(modelOptions.map((opt) => ({ value: opt.id, label: opt.label })));

    // Never render an empty trigger: the offline/empty `data.models` case still seeds
    // DEFAULT_MODEL and the current model into the options above.
    const selectedModelLabel = $derived(
        selectModelOptions.find((opt) => opt.value === model)?.label ?? "Select a model"
    );

    const refreshModels = async () => {
        refreshing = true;
        try {
            await fetch("/api/cf/models?refresh=1");
            await refreshAll();
        } finally {
            refreshing = false;
        }
    };
</script>

<svelte:head>
    <title>Settings · Order Processor</title>
</svelte:head>

<main
    class="mx-auto flex w-full max-w-[var(--settings-max)] grow flex-col gap-10 px-[var(--content-pad)] py-10 outline-none sm:py-14"
>
    <div class="flex justify-end">
        <Cta
            href="/"
            variant="secondary"
            size="sm"
            arrow={false}
            class="w-full justify-center whitespace-nowrap sm:w-auto"
        >
            <span class="inline-flex items-center gap-2">
                <ArrowLeft class="size-4" aria-hidden="true" />
                Back to app
            </span>
        </Cta>
    </div>

    <header class="flex flex-col gap-2.5">
        <Eyebrow>Settings</Eyebrow>
        <Heading as="h1" size="title-lg" weight={600} class="lg:text-title">Settings</Heading>
        <p class="text-body leading-body text-foreground max-w-prose">
            The Copilot runs on <span class="text-foreground">your own</span> Cloudflare account. Connecting an account
            is <span class="text-foreground">required</span> to use it.
        </p>
    </header>

    <SettingsSection
        title="Cloudflare account"
        subtitle="Bring your own Cloudflare account to power the AI features."
        icon={Cloud}
    >
        {#snippet header()}
            <StatusBadge
                label={connected ? "Connected" : "Not connected"}
                tone={connected ? "connected" : "disconnected"}
            />
        {/snippet}

        <form
            method="POST"
            action="?/save"
            use:enhance={() => {
                saving = true;
                return async ({ update }) => {
                    await update({ reset: false });
                    token = "";
                    saving = false;
                };
            }}
            class="flex flex-col gap-6"
        >
            <SettingsRow label="API token" htmlFor="cf-token" stacked>
                <Input
                    id="cf-token"
                    name="cloudflareToken"
                    type="password"
                    bind:value={token}
                    placeholder={data.maskedToken || "v1.0-…"}
                    autocomplete="off"
                    spellcheck="false"
                    class="h-9 w-full pointer-coarse:h-11"
                />
                <p class="text-caption text-muted-foreground mt-2 leading-relaxed text-pretty">
                    {#if connected}
                        Stored: <span class="text-foreground break-all">{data.maskedToken}</span> — leave blank to keep it.
                    {:else}
                        An API token with the <span class="text-foreground">Account · Workers AI · Read</span>
                        permission. Stored securely. You won't see it again after saving.
                    {/if}
                </p>
            </SettingsRow>

            <SettingsRow label="Account ID" htmlFor="cf-account" stacked>
                <Input
                    id="cf-account"
                    name="cloudflareAccountId"
                    bind:value={accountId}
                    placeholder="0123456789abcdef…"
                    autocomplete="off"
                    spellcheck="false"
                    class="h-9 w-full pointer-coarse:h-11"
                />
                <p class="text-caption text-muted-foreground mt-2 leading-relaxed text-pretty">
                    Found in the right sidebar of any account page in the Cloudflare dashboard.
                </p>
            </SettingsRow>

            <SettingsRow label="Model" htmlFor="cf-model" stacked>
                <div class="flex min-w-0 items-center gap-2">
                    <button
                        type="button"
                        onclick={refreshModels}
                        disabled={refreshing || !connected}
                        title="Refresh model list"
                        aria-label="Refresh models"
                        class="text-ink-muted hover:text-foreground grid size-9 shrink-0 touch-manipulation place-items-center rounded-[9px] transition-colors disabled:opacity-40 pointer-coarse:size-11"
                    >
                        <RefreshCw class={cn("size-4", refreshing && "animate-spin")} aria-hidden="true" />
                    </button>
                    <Select.Root type="single" name="cloudflareModel" bind:value={model} items={selectModelOptions}>
                        <Select.Trigger
                            id="cf-model"
                            class="min-w-0 flex-1 data-[size=default]:h-9 pointer-coarse:data-[size=default]:h-11"
                        >
                            <span class="min-w-0 truncate">{selectedModelLabel}</span>
                        </Select.Trigger>
                        <Select.Content
                            class="max-h-[min(18rem,var(--bits-select-content-available-height))] w-(--bits-select-anchor-width) max-w-(--bits-select-content-available-width)"
                        >
                            <Select.Group>
                                {#each selectModelOptions as option (option.value)}
                                    <Select.Item
                                        value={option.value}
                                        label={option.label}
                                        class="*:min-w-0 *:wrap-anywhere *:whitespace-normal pointer-coarse:min-h-11"
                                    >
                                        {option.label}
                                    </Select.Item>
                                {/each}
                            </Select.Group>
                        </Select.Content>
                    </Select.Root>
                </div>
                <p class="text-caption text-muted-foreground mt-2 leading-relaxed text-pretty">
                    Kimi K2.6 is recommended. Others are experimental and may be less reliable.
                </p>
            </SettingsRow>

            {#if form?.success && !form?.reset}
                <p class="text-status-connected text-caption inline-flex items-center gap-1.5" role="status">
                    <Check class="size-3.5" aria-hidden="true" /> Saved.
                </p>
            {:else if form?.error}
                <p class="text-destructive text-caption text-pretty" role="alert">{form.error}</p>
            {/if}

            <SettingsActions>
                {#snippet status()}
                    <p class="text-caption text-muted-foreground max-w-prose leading-relaxed text-pretty">
                        Create a token at
                        <a
                            href="https://dash.cloudflare.com/profile/api-tokens"
                            target="_blank"
                            rel="noreferrer"
                            class="text-foreground break-all underline underline-offset-2"
                        >
                            dash.cloudflare.com/profile/api-tokens
                        </a>
                        → Create Custom Token → permission
                        <span class="text-foreground">Account · Workers AI · Read</span>.
                    </p>
                {/snippet}
                <Cta
                    type="submit"
                    size="sm"
                    variant="primary"
                    arrow={false}
                    disabled={saving}
                    class="w-full justify-center whitespace-nowrap sm:w-auto"
                >
                    {saving ? "Saving…" : "Save"}
                </Cta>
            </SettingsActions>
        </form>

        {#if connected}
            <div class="border-hair flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
                <div class="min-w-0">
                    <p class="text-body leading-body text-foreground font-medium">Disconnect</p>
                    <p class="text-caption text-muted-foreground mt-1 max-w-prose leading-relaxed text-pretty">
                        Removes your saved token and account ID. The AI features stay off until you reconnect.
                    </p>
                </div>
                <form
                    method="POST"
                    action="?/reset"
                    class="shrink-0"
                    use:enhance={() => {
                        return async ({ update }) => {
                            await update({ reset: false });
                            token = "";
                            accountId = "";
                            model = DEFAULT_MODEL;
                        };
                    }}
                    onsubmit={(e) => {
                        if (
                            !confirm(
                                "Disconnect your Cloudflare account? The AI features will stop working until you reconnect."
                            )
                        ) {
                            e.preventDefault();
                        }
                    }}
                >
                    <Cta
                        type="submit"
                        size="sm"
                        variant="secondary"
                        arrow={false}
                        class="text-destructive w-full justify-center whitespace-nowrap sm:w-auto"
                    >
                        <span class="inline-flex items-center gap-2">
                            <Trash2 class="size-3.5" aria-hidden="true" />
                            Disconnect
                        </span>
                    </Cta>
                </form>
            </div>
        {/if}
    </SettingsSection>

    {#if bioSupported}
        <SettingsSection
            title={biometricName}
            subtitle={"Sign in with " + biometricName + " instead of Google."}
            icon={Fingerprint}
        >
            {#if passkeysLoading}
                <p class="text-caption text-muted-foreground leading-relaxed text-pretty">Loading…</p>
            {:else if passkeys.length === 0}
                <p class="text-caption text-muted-foreground max-w-prose leading-relaxed text-pretty">
                    Not set up yet. Add {biometricName} to sign in without Google.
                </p>
            {:else}
                <ul class="flex flex-col gap-2">
                    {#each passkeys as pk (pk.id)}
                        <li
                            class="border-hair bg-ink-2/40 flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5"
                        >
                            <div class="flex min-w-0 items-center gap-2.5">
                                <Fingerprint size={15} class="text-signal shrink-0" aria-hidden="true" />
                                <div class="min-w-0">
                                    <p class="text-foreground truncate text-sm font-medium">
                                        {pk.name || biometricName}
                                    </p>
                                    {#if pk.createdAt && formatDate(pk.createdAt)}
                                        <p class="text-caption text-muted-foreground tabular-nums">
                                            Added {formatDate(pk.createdAt)}
                                        </p>
                                    {/if}
                                </div>
                            </div>
                            <button
                                type="button"
                                onclick={() => removePasskey(pk.id)}
                                disabled={passkeyBusy}
                                aria-label={"Remove " + biometricName}
                                class="text-ink-muted hover:text-destructive grid size-9 shrink-0 touch-manipulation place-items-center rounded-[9px] transition-colors disabled:opacity-40 pointer-coarse:size-11"
                            >
                                <Trash2 size={14} aria-hidden="true" />
                            </button>
                        </li>
                    {/each}
                </ul>
            {/if}

            {#if passkeyError}
                <p class="text-destructive text-caption text-pretty" role="alert">{passkeyError}</p>
            {/if}

            <SettingsActions>
                <Cta
                    size="sm"
                    variant="primary"
                    arrow={false}
                    disabled={passkeyBusy}
                    onclick={() => addPasskey()}
                    class="w-full justify-center whitespace-nowrap sm:w-auto"
                >
                    <span class="inline-flex items-center gap-2">
                        <Fingerprint size={14} aria-hidden="true" />
                        Set up {biometricName}
                    </span>
                </Cta>
            </SettingsActions>
        </SettingsSection>
    {/if}
</main>
