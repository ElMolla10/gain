import { describe, expect, it, vi } from "vitest";
import { arabicFirstName } from "@gain/sync";
import { claimEdition, markEditionWelcomed, readEditionState, shouldShowEditionGate, skipEdition } from "../src/edition/state";
import { memorySecretStore } from "../src/sync/secretStore";
import { editionPalette, logEditionPalette, darkPalette, lightPalette } from "../src/palettes";
import { editionSportTheme, editionInspiredTheme } from "../src/edition/subthemes";
import { SPORT_THEMES } from "../src/logic/sportThemes";
import { inspiredTheme } from "../src/logic/inspiredThemes";

const key = "a".repeat(64);
const edition = { displayName: "Huda", welcome: "أهلاً بكِ\n\nحصريًا لكِ" };
describe("device edition", () => {
  it("shows the optional prompt on the first feature launch even for an existing install, and allows retry from Settings", async () => {
    const store = memorySecretStore();
    expect(shouldShowEditionGate(await readEditionState(store))).toBe(true);
    await skipEdition(store);
    expect(shouldShowEditionGate(await readEditionState(store))).toBe(false);
    expect(shouldShowEditionGate(await readEditionState(store), true)).toBe(true);
    const claimed = await claimEdition(store, { request: vi.fn(async () => ({ status: 200, json: { edition } })) }, () => key, "هدى");
    expect(shouldShowEditionGate(claimed)).toBe(true);
    if (claimed.kind !== "active") throw Error("not active");
    await markEditionWelcomed(store, claimed);
    expect(shouldShowEditionGate(await readEditionState(store))).toBe(false);
  });
  it("a temporarily unavailable Worker leaves the prompt retryable", async () => {
    const store = memorySecretStore();
    await expect(claimEdition(store, { request: vi.fn(async () => ({ status: 404, json: { error: "not_found" } })) }, () => key, "هدى")).rejects.toThrow("claim_unavailable");
    expect(shouldShowEditionGate(await readEditionState(store))).toBe(true);
  });
  it("accepts Arabic first names, retains final letter and strips only diacritics", () => {
    expect(arabicFirstName(" هُدَى ")).toBe("هدى");
    expect(arabicFirstName("هدي")).toBe("هدي");
    expect(arabicFirstName("Huda")).toBeNull();
    expect(arabicFirstName("هدى أحمد")).toBeNull();
    expect(arabicFirstName("123")).toBeNull();
  });
  it("does not touch network on skip; persists standard", async () => {
    const store = memorySecretStore();
    expect(await readEditionState(store)).toEqual({ kind: "unanswered" });
    await skipEdition(store);
    expect(await readEditionState(store)).toEqual({ kind: "standard" });
  });
  it("persists the exact welcome, then never repeats the welcome after acknowledgement", async () => {
    const store = memorySecretStore();
    const request = vi.fn(async () => ({ status: 200, json: { edition } }));
    const s = await claimEdition(store, { request }, () => key, "هدى");
    expect(request).toHaveBeenCalledWith("POST", "/v1/private-edition/claim", { body: { name: "هدى", deviceKey: key } });
    expect(s).toEqual({ kind: "active", edition, welcomed: false });
    if (s.kind !== "active") throw Error("not active");
    await markEditionWelcomed(store, s);
    expect(await readEditionState(store)).toEqual({ kind: "active", edition, welcomed: true });
  });
  it("uses the same device key after a transport error and does not falsely activate", async () => {
    const store = memorySecretStore();
    const request = vi.fn().mockRejectedValueOnce(Error("offline")).mockResolvedValueOnce({ status: 200, json: { edition } });
    await expect(claimEdition(store, { request }, () => key, "هدى")).rejects.toThrow();
    expect(await readEditionState(store)).toEqual({ kind: "unanswered" });
    await claimEdition(store, { request }, () => "b".repeat(64), "هدى");
    expect(request.mock.calls[1]?.[2].body.deviceKey).toBe(key);
  });
  it("uses warm theme across the logger and bespoke pages, keeping standard themes unchanged", () => {
    expect(logEditionPalette.bg).toBe(editionPalette.bg);
    expect(logEditionPalette.fill).toBe(editionPalette.fill);
    expect(editionSportTheme("boxing", false)).toBe(SPORT_THEMES.boxing);
    expect(editionSportTheme("boxing", true).bg).toBe(editionPalette.bg);
    expect(editionInspiredTheme("inspired_dorian_yates", false)).toBe(inspiredTheme("inspired_dorian_yates"));
    expect(editionInspiredTheme("inspired_dorian_yates", true).bg).toBe(editionPalette.bg);
    expect(editionPalette.bg).not.toBe(darkPalette.bg);
    expect(editionPalette.bg).not.toBe(lightPalette.bg);
  });
});
