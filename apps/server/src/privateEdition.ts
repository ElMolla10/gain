import { arabicFirstName, readPrivateEdition } from "@gain/sync";
import { rateLimit } from "./ratelimit";
import { HttpError, type Env } from "./types";
import { clientIp, json, readJson, sha256Hex } from "./util";

/** The name and greeting are operator-provided Worker secrets, not source code or app bundle data. */
export async function claimPrivateEdition(req: Request, env: Env, now: number): Promise<Response> {
  let config: unknown;
  try { config = JSON.parse(env.PRIVATE_EDITION_CONFIG ?? "null"); } catch { config = null; }
  const edition = readPrivateEdition(config);
  const accepted = config && typeof config === "object" ? arabicFirstName((config as Record<string, unknown>).acceptedName) : null;
  if (!edition || !accepted) throw new HttpError(503, "edition_unavailable");
  await rateLimit(env.DB, "private-edition:" + await sha256Hex(clientIp(req)), 12, 60 * 60 * 1000, now);
  const raw = await readJson(req, 1024);
  if (!raw || typeof raw !== "object") throw new HttpError(400, "bad_json");
  const { name, deviceKey } = raw as Record<string, unknown>;
  if (typeof deviceKey !== "string" || !/^[a-f0-9]{64}$/.test(deviceKey)) throw new HttpError(400, "bad_device");
  if (arabicFirstName(name) !== accepted) return json({ edition: null });
  const hash = await sha256Hex(deviceKey);
  // Atomic singleton insert: two devices cannot claim, even on concurrent requests. Retrying with
  // the same key is safe when the network response or the secure storage write was interrupted.
  await env.DB.prepare("INSERT OR IGNORE INTO private_edition_claim (slot, device_hash, claimed_at) VALUES (1, ?, ?)").bind(hash, now).run();
  const owner = await env.DB.prepare("SELECT device_hash FROM private_edition_claim WHERE slot = 1").first<{ device_hash: string }>();
  return json({ edition: owner?.device_hash === hash ? edition : null });
}
