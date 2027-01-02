import type { Db } from "./driver";
import { CATALOG_BY_KEY } from "./libraryDraft";
import type { CareerSet } from "../logic/career";
interface Row {
  line_id: string; session_id: string; name_en: string; name_ar: string; seed_key: string | null; setup: string; equipment: string;
  load: number; reps: number; finished_at: number; duration_s: number | null; weight_kg: number | null;
  tags_json: string; measure: string;
}
/** Read only finished, reliable, non-deleted working sets. No mutations to workout history. */
export async function readCareerSets(db: Db, lang: "en" | "ar"): Promise<CareerSet[]> {
  const rows = await db.all<Row>(`SELECT ws.line_id, ws.session_id, e.name_en, e.name_ar, e.seed_key, l.setup, e.equipment,
    ws.load, ws.reps, s.finished_at, ws.duration_s, ws.tags_json, e.measure,
    (SELECT bw.weight_kg FROM bodyweight_entry bw WHERE bw.deleted_at IS NULL AND bw.measured_at <= s.finished_at
       AND bw.measured_at >= s.finished_at - 2592000000 ORDER BY bw.measured_at DESC LIMIT 1) AS weight_kg
    FROM workout_set ws JOIN session s ON s.id = ws.session_id
    JOIN exercise e ON e.id = ws.exercise_id JOIN exercise_line l ON l.id = ws.line_id
    WHERE s.status = 'finished' AND s.finished_at IS NOT NULL AND s.deleted_at IS NULL AND ws.deleted_at IS NULL
    AND ws.is_warmup = 0 AND ws.identity_reliable = 1 AND ws.outlier_status IN ('none','confirmed')`);
  return rows.flatMap(r=>{
    const cat = r.seed_key ? CATALOG_BY_KEY.get(r.seed_key) : undefined;
    if (!cat || cat.equipment !== r.equipment || cat.setup !== r.setup || r.measure === "distance") return [];
    try { const tags = JSON.parse(r.tags_json); if (!Array.isArray(tags) || tags.includes("drop")) return []; } catch { return []; }
    return [{ lineId:r.line_id, sessionId:r.session_id, seedKey:cat.key, name:lang==="ar"?r.name_ar:r.name_en,
      muscle:cat.muscle, gear:cat.gear, setup:r.setup, load:r.load, reps:r.reps, at:r.finished_at,
      weightKg:r.weight_kg, durationS:r.measure==="time"?r.duration_s:null }];
  });
}
