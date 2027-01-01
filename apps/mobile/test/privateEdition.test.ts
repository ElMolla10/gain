import { describe, expect, it, vi } from "vitest";
import { arabicFirstName } from "@gain/sync";
import { localEditionForName } from "../src/edition/localEdition";
import { claimEdition, InvalidEditionPin, markEditionWelcomed, readEditionState, selectedPrivateEdition, setEditionAppearance, shouldShowEditionGate, skipEdition } from "../src/edition/state";
import { memorySecretStore } from "../src/sync/secretStore";
import { editionPalette, logEditionPalette, darkPalette, lightPalette } from "../src/palettes";
import { editionSportTheme, editionInspiredTheme } from "../src/edition/subthemes";
import { SPORT_THEMES } from "../src/logic/sportThemes";
import { inspiredTheme } from "../src/logic/inspiredThemes";

const editionPin = String.fromCharCode(57, 53, 49, 51);
const approved = "\u0633\u0644\u0645\u0649";
const wrongSpelling = approved.slice(0, -1) + "\u064a";
const edition = { displayName: String.fromCharCode(83, 97, 108, 109, 97), welcome: "\u0623\u064e\u0647\u0652\u0644\u064b\u0627 \u0628\u0650\u064a\u0643\u0650 \u064a\u064e\u0627 \u0633\u064e\u0644\u0652\u0645\u064e\u0649 (\u0645\u0650\u0634\u0652 \u0633\u064e\u0644\u0652\u0645\u0650\u064a)\n\n\u062d\u064e\u0635\u0652\u0631\u0650\u064a\u0651\u064b\u0627 \u0644\u064e\u0643\u0650" };
describe("device edition", () => {
  it("shows the optional prompt for existing installs and allows retry from Settings", async () => {
    const store = memorySecretStore();
    expect(shouldShowEditionGate(await readEditionState(store))).toBe(true);
    await skipEdition(store);
    expect(shouldShowEditionGate(await readEditionState(store))).toBe(false);
    expect(shouldShowEditionGate(await readEditionState(store), true)).toBe(true);
    const claimed = await claimEdition(store, approved);
    expect(shouldShowEditionGate(claimed)).toBe(true);
    if (claimed.kind !== "active") throw Error("not active");
    await markEditionWelcomed(store, claimed);
    expect(shouldShowEditionGate(await readEditionState(store))).toBe(false);
  });
  it("accepts Arabic first names, retains final letter and strips only diacritics", () => {
    expect(arabicFirstName(" هُدَى ")).toBe("هدى");
    expect(arabicFirstName("هدي")).toBe("هدي");
    expect(arabicFirstName("Huda")).toBeNull();
    expect(arabicFirstName("هدى أحمد")).toBeNull();
    expect(arabicFirstName("123")).toBeNull();
    expect(localEditionForName(wrongSpelling)).toBeNull();
    expect(localEditionForName("هدى")).toBeNull();
    expect(localEditionForName(" " + approved[0] + "\u064e" + approved.slice(1) + " ")).toEqual(edition);
  });
  it("skip or mismatch persists standard with no network", async () => {
    const store = memorySecretStore();
    expect(await readEditionState(store)).toEqual({ kind: "unanswered" });
    await skipEdition(store);
    expect(await readEditionState(store)).toEqual({ kind: "standard" });
    expect(await claimEdition(store, wrongSpelling)).toEqual({kind: "standard"});
  });
  it("persists exact welcome, then does not repeat it after acknowledgement", async () => {
    const store = memorySecretStore();
    const s = await claimEdition(store, approved);
    expect(s).toEqual({ kind: "active", edition, welcomed: false });
    if (s.kind !== "active") throw Error("not active");
    await markEditionWelcomed(store, s);
    expect(await readEditionState(store)).toEqual({ kind: "active", edition, welcomed: true });
  });
  it("switches a previously activated phone to standard and back without repeating the name or greeting", async () => {
    const store = memorySecretStore();
    const claimed = await claimEdition(store, approved);
    if (claimed.kind !== "active") throw Error("not active");
    const legacy = await markEditionWelcomed(store, claimed);
    if (legacy.kind !== "active") throw Error("not active");
    expect(selectedPrivateEdition(legacy)).toEqual(edition);
    const standard = await setEditionAppearance(store, legacy, false, editionPin);
    expect(selectedPrivateEdition(standard)).toBeNull();
    expect(shouldShowEditionGate(standard, true)).toBe(false);
    const restored = await readEditionState(store);
    expect(restored).toEqual({ kind: "active", edition, welcomed: true, enabled: false });
    expect(selectedPrivateEdition(restored)).toBeNull();
    if (restored.kind !== "active") throw Error("lost unlock");
    await setEditionAppearance(store, restored, true, editionPin);
    const enabled = await readEditionState(store);
    expect(selectedPrivateEdition(enabled)).toEqual(edition);
    expect(shouldShowEditionGate(enabled)).toBe(false);
  });

  it("requires the correct PIN in both directions and rejects missing or incorrect input without writing", async () => {
    const store = memorySecretStore();
    const claimed = await claimEdition(store, approved);
    if (claimed.kind !== "active") throw Error("not active");
    const active = await markEditionWelcomed(store, claimed);
    if (active.kind !== "active") throw Error("not active");
    for (const pin of [undefined, "", "0000", "1234", editionPin + "0"]) {
      await expect(setEditionAppearance(store, active, false, pin)).rejects.toBeInstanceOf(InvalidEditionPin);
      expect(await readEditionState(store)).toEqual(active);
    }
    const standard = await setEditionAppearance(store, active, false, editionPin);
    if (standard.kind !== "active") throw Error("lost unlock");
    for (const pin of [undefined, "", "0000"]) {
      await expect(setEditionAppearance(store, standard, true, pin)).rejects.toBeInstanceOf(InvalidEditionPin);
      expect(await readEditionState(store)).toEqual(standard);
    }
    const arabicPin = [...editionPin].map(d => String.fromCharCode(0x660 + Number(d))).join("");
    expect(selectedPrivateEdition(await setEditionAppearance(store, standard, true, arabicPin))).toEqual(edition);
  });

  it("does not change persisted appearance if the storage write fails", async () => {
    const store = memorySecretStore();
    const claimed = await claimEdition(store, approved);
    if (claimed.kind !== "active") throw Error("not active");
    const failingStore = { ...store, set: async () => { throw Error("storage failure"); } };
    await expect(setEditionAppearance(failingStore, claimed, false, editionPin)).rejects.toThrow("storage failure");
    expect(selectedPrivateEdition(await readEditionState(store))).toEqual(edition);
  });

  it("activates on two independent phones even with all network calls failing", async () => {
    const fetch = vi.fn(async () => { throw Error("offline"); });
    vi.stubGlobal("fetch", fetch);
    try {
      for (const store of [memorySecretStore(), memorySecretStore()]) {
        expect(await claimEdition(store, approved)).toEqual({kind: "active", edition, welcomed: false});
      }
      expect(fetch).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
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
