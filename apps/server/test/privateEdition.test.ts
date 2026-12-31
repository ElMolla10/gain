import { describe, expect, it } from "vitest";
import { makeWorld } from "./harness";
import { sha256Hex } from "../src/util";

const config = JSON.stringify({ acceptedName: "هدى", displayName: "Huda", welcome: "أهلاً بكِ\n\nحصريًا لكِ" });
const a = "a".repeat(64);
const b = "b".repeat(64);
const path = "/v1/private-edition/claim";
describe("private edition claim", () => {
  it("is disabled without secret config and does not claim", async () => {
    const w = makeWorld();
    expect((await w.call("POST", path, { body: { name: "هدى", deviceKey: a } })).status).toBe(503);
    expect(w.db.raw.prepare("SELECT * FROM private_edition_claim").all()).toEqual([]);
  });
  it("does not fold the final Arabic spelling or disclose recipient on mismatch", async () => {
    const w = makeWorld({ PRIVATE_EDITION_CONFIG: config });
    expect((await w.call("POST", path, { body: { name: "هدي", deviceKey: a } })).body).toEqual({ edition: null });
    expect(w.db.raw.prepare("SELECT * FROM private_edition_claim").all()).toEqual([]);
  });
  it("redeems on one phone, retries idempotently, refuses all others, preserves exact greeting", async () => {
    const w = makeWorld({ PRIVATE_EDITION_CONFIG: config });
    const result = await w.call("POST", path, { body: { name: " هُدَى ", deviceKey: a } });
    expect(result.body).toEqual({ edition: { displayName: "Huda", welcome: "أهلاً بكِ\n\nحصريًا لكِ" } });
    expect((await w.call("POST", path, { body: { name: "هدى", deviceKey: a } })).body).toEqual(result.body);
    expect((await w.call("POST", path, { body: { name: "هدى", deviceKey: b } })).body).toEqual({ edition: null });
    const rows = w.db.raw.prepare("SELECT * FROM private_edition_claim").all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ device_hash: await sha256Hex(a) });
    expect(JSON.stringify(rows)).not.toContain("Huda");
  });
  it("only grants either of two concurrent eligible phones", async () => {
    const w = makeWorld({ PRIVATE_EDITION_CONFIG: config });
    const replies = await Promise.all([a,b].map(deviceKey => w.call("POST", path, { body: { name: "هدى", deviceKey } })));
    expect(replies.filter(r => r.body.edition !== null)).toHaveLength(1);
  });
  it("rate limits attempts and does not write a claim on malformed input", async () => {
    const w = makeWorld({ PRIVATE_EDITION_CONFIG: config });
    expect((await w.call("POST", path, { body: { name: "هدى", deviceKey: "bad" } })).status).toBe(400);
    for (let i=0;i<11;i++) expect((await w.call("POST", path, { body: { name: "هدي", deviceKey: b } })).status).toBe(200);
    expect((await w.call("POST", path, { body: { name: "هدى", deviceKey: a } })).status).toBe(429);
    expect(w.db.raw.prepare("SELECT * FROM private_edition_claim").all()).toEqual([]);
  });
});
