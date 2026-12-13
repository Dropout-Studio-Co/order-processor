import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
    biometricLabel,
    biometricLabelFor,
    detectPlatform,
    isPlatformAuthenticatorAvailable,
    type Platform
} from "./biometric";

const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");

function setUserAgent(userAgent: string) {
    Object.defineProperty(globalThis, "navigator", { value: { userAgent }, configurable: true, writable: true });
}

function setWindow(value: object) {
    Object.defineProperty(globalThis, "window", { value, configurable: true, writable: true });
}

beforeEach(() => {
    Reflect.deleteProperty(globalThis, "window");
    setUserAgent("");
});

afterEach(() => {
    if (originalWindow) {
        Object.defineProperty(globalThis, "window", originalWindow);
    } else {
        Reflect.deleteProperty(globalThis, "window");
    }
    if (originalNavigator) {
        Object.defineProperty(globalThis, "navigator", originalNavigator);
    } else {
        Reflect.deleteProperty(globalThis, "navigator");
    }
});

describe("detectPlatform", () => {
    it("classifies Sec-CH-UA-Platform tokens", () => {
        expect(detectPlatform("iOS")).toBe("ios");
        expect(detectPlatform("macOS")).toBe("macos");
        expect(detectPlatform("Windows")).toBe("windows");
        expect(detectPlatform("Android")).toBe("android");
        expect(detectPlatform("Linux")).toBe("linux");
    });

    it("treats a Chrome OS token as Linux", () => {
        expect(detectPlatform("Chrome OS")).toBe("linux");
    });

    it("prefers iPhone/iPod over the 'like Mac OS X' phrase in the same UA", () => {
        expect(detectPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15")).toBe(
            "ios"
        );
        expect(detectPlatform("Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15")).toBe(
            "ios"
        );
    });

    it("resolves iPad and Mac UAs to macOS, never iOS", () => {
        expect(detectPlatform("Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15")).toBe("macos");
        expect(detectPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15")).toBe("macos");
    });

    it("prefers Android over the Linux token inside the same UA", () => {
        expect(detectPlatform("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36")).toBe("android");
    });

    it("classifies Windows UAs", () => {
        expect(detectPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")).toBe("windows");
    });

    it("prefers a conclusive hint over navigator.userAgent", () => {
        setUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36");
        expect(detectPlatform("macOS")).toBe("macos");
    });

    it("falls back to navigator.userAgent when the hint is empty or inconclusive", () => {
        setUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15");
        expect(detectPlatform()).toBe("ios");
        expect(detectPlatform(null)).toBe("ios");
        expect(detectPlatform("")).toBe("ios");
        expect(detectPlatform("Nintendo Switch")).toBe("ios");
    });

    it("returns unknown when neither the hint nor the UA identifies a platform", () => {
        expect(detectPlatform()).toBe("unknown");
        expect(detectPlatform("PlayStation 5")).toBe("unknown");
    });

    it("returns unknown when navigator itself is unavailable", () => {
        Reflect.deleteProperty(globalThis, "navigator");
        expect(detectPlatform()).toBe("unknown");
        expect(detectPlatform(null)).toBe("unknown");
    });
});

describe("biometricLabel", () => {
    it("maps each OS family to its native biometric", () => {
        expect(biometricLabel("ios")).toBe("Face ID");
        expect(biometricLabel("macos")).toBe("Touch ID");
        expect(biometricLabel("windows")).toBe("Windows Hello");
        expect(biometricLabel("android")).toBe("Fingerprint");
        expect(biometricLabel("linux")).toBe("device biometrics");
        expect(biometricLabel("unknown")).toBe("device biometrics");
    });

    it("never says Face ID for a non-iOS platform", () => {
        const nonIos: Platform[] = ["macos", "windows", "android", "linux", "unknown"];
        for (const platform of nonIos) {
            expect(biometricLabel(platform)).not.toBe("Face ID");
        }
    });
});

describe("biometricLabelFor", () => {
    it("resolves the label straight from a server hint", () => {
        expect(biometricLabelFor("iOS")).toBe("Face ID");
        expect(biometricLabelFor("macOS")).toBe("Touch ID");
        expect(biometricLabelFor("Windows")).toBe("Windows Hello");
    });

    it("falls back to the client UA when no hint is supplied", () => {
        setUserAgent("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36");
        expect(biometricLabelFor(null)).toBe("Fingerprint");
        expect(biometricLabelFor()).toBe("Fingerprint");
    });

    it("never returns Face ID without an iOS hint or UA", () => {
        setUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15");
        expect(biometricLabelFor("macOS")).toBe("Touch ID");
        expect(biometricLabelFor(null)).toBe("Touch ID");
    });
});

describe("isPlatformAuthenticatorAvailable", () => {
    it("fails closed during SSR when window is undefined", async () => {
        expect(await isPlatformAuthenticatorAvailable()).toBe(false);
    });

    it("fails closed when PublicKeyCredential is missing", async () => {
        setWindow({});
        expect(await isPlatformAuthenticatorAvailable()).toBe(false);
    });

    it("propagates the resolved UVPAA result", async () => {
        setWindow({ PublicKeyCredential: { isUserVerifyingPlatformAuthenticatorAvailable: async () => true } });
        expect(await isPlatformAuthenticatorAvailable()).toBe(true);

        setWindow({ PublicKeyCredential: { isUserVerifyingPlatformAuthenticatorAvailable: async () => false } });
        expect(await isPlatformAuthenticatorAvailable()).toBe(false);
    });

    it("fails closed when UVPAA rejects", async () => {
        setWindow({
            PublicKeyCredential: {
                isUserVerifyingPlatformAuthenticatorAvailable: async () => {
                    throw new Error("not allowed");
                }
            }
        });
        expect(await isPlatformAuthenticatorAvailable()).toBe(false);
    });

    it("fails closed when UVPAA throws synchronously", async () => {
        setWindow({
            PublicKeyCredential: {
                isUserVerifyingPlatformAuthenticatorAvailable: () => {
                    throw new Error("boom");
                }
            }
        });
        expect(await isPlatformAuthenticatorAvailable()).toBe(false);
    });
});
