<script lang="ts">
    import { onMount } from "svelte";
    import { authClient } from "#lib/auth-client.js";
    import { ArrowLeft, Fingerprint, Trash2 } from "@lucide/svelte";
    import { Heading, Eyebrow, Cta } from "#lib/ds/signature/index.js";
    import { SettingsSection, SettingsActions } from "#lib/components/settings/index.js";
    import { isPlatformAuthenticatorAvailable, detectPlatform, biometricLabel } from "#lib/utils/biometric.js";
    import type { PageData } from "./$types";

    let { data }: { data: PageData } = $props();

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
        <p class="text-body leading-body text-foreground max-w-prose">Manage how you sign in on this device.</p>
    </header>

    <SettingsSection
        title={biometricName}
        subtitle={bioSupported
            ? "Sign in with " + biometricName + " instead of Google."
            : `${biometricName} isn't available on this device.`}
        icon={Fingerprint}
    >
        {#if passkeysLoading}
            <p class="text-caption text-muted-foreground leading-relaxed text-pretty">Loading…</p>
        {:else if !bioSupported}
            <p class="text-caption text-muted-foreground max-w-prose leading-relaxed text-pretty">
                This browser doesn't support platform biometric authenticators. Continue with Google instead.
            </p>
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

        {#if bioSupported}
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
        {/if}
    </SettingsSection>
</main>
