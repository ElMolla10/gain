import { translate } from "../src/i18n/format";
import { describe, expect, it } from "vitest";
import { COLLECTION_IDS, COLLECTION_CATALOG, type ImportParse } from "@gain/engine";
import { freshDb } from "./helpers";
import { copyAtVersion } from "./realData";
import { LATEST_VERSION, migrate } from "../src/db/migrations";
const DAY=86400000;
async function setup(){
 const c=await freshDb();await c.repos.seedIfNeeded();const gymId=(await c.repos.getActiveGymId())!;const gym=await c.repos.loadGymFingerprint(gymId);const day=(await c.repos.getNextDay())!.day;const ex=(await c.repos.listDayExercises(day.id))[0]!;
 const train=async(load=60,reps=8)=>{const {id}=await c.workout.startOrResumeSession(day.id,gymId);await c.workout.logSet({sessionId:id,exerciseId:ex.exerciseId,load,reps},{gym,equipment:ex.equipment,setup:ex.setup});c.deps.tick();await c.workout.finishSession(id);c.deps.tick();return id;};
 return {...c,gymId,gym,day,ex,train};
}
describe("collection persistence and migration",()=>{
 it("awards one-set first workouts and never duplicates rows or celebrations after restart/retry",async()=>{
  const c=await setup();await c.achievements.ensureBackfill();const id=await c.train();await c.achievements.sync();
  expect((await c.achievements.listForSession(id)).map(r=>r.badgeId)).toEqual(["first_workout"]);
  const before=await c.db.all("SELECT id, badge_id, earned_local_date, evidence_payload_json FROM user_achievements ORDER BY id");
  await c.achievements.markCelebrated(["collection:v2:first_workout"]);await c.achievements.sync();await c.achievements.ensureBackfill();
  expect(await c.achievements.listForSession(id)).toEqual([]);expect(await c.db.all("SELECT id, badge_id, earned_local_date, evidence_payload_json FROM user_achievements ORDER BY id")).toEqual(before);
 });
 it("keeps legacy awards, dates, evidence and workout records while silently replaying the new collection",async()=>{
  const c=await setup();const id=await c.train();const t=c.deps.now();const payload=JSON.stringify({kind:"workhorse",identity:{exerciseId:c.ex.exerciseId,equipment:c.ex.equipment,setup:c.ex.setup},saved:"legacy-proof"});
  await c.db.run("INSERT INTO user_achievements (id,badge_id,rule_version,status,earned_at_utc,earned_local_date,primary_session_id,evidence_payload_json,created_at,updated_at) VALUES ('old','workhorse',1,'earned',?,'2020-01-01',?,?,?,?)",[t,id,payload,t,t]);
  const before=await c.db.get("SELECT badge_id,earned_at_utc,earned_local_date,primary_session_id,evidence_payload_json FROM user_achievements WHERE id='old'");
  await c.achievements.ensureBackfill();await c.achievements.ensureBackfill();
  expect(await c.db.get("SELECT badge_id,earned_at_utc,earned_local_date,primary_session_id,evidence_payload_json FROM user_achievements WHERE id='old'")).toEqual(before);
  expect((await c.achievements.getHome()).bannerCount).toBeNull();expect(await c.achievements.listForSession(id)).toEqual([]);
  expect(await c.db.get("SELECT id FROM session WHERE id=?",[id])).toEqual({id});
  expect((await c.achievements.listCabinet()).filter(r=>!COLLECTION_IDS.has(r.badgeId) && r.status!=="earned")).toEqual([]);
 });
 it("migrates v20 repeatably without inferring old explicit targets",async()=>{
  const c=await setup();await c.train();await c.achievements.setPin({exerciseId:c.ex.exerciseId,equipment:c.ex.equipment,setup:c.ex.setup,load:65,reps:8});
  const old=await copyAtVersion(c.db,20);const sessions=await old.all("SELECT * FROM session");const pins=await old.all("SELECT id,created_at,load,reps FROM lift_pin");
  expect(await migrate(old)).toMatchObject({from:20,to:LATEST_VERSION});expect((await old.all<Record<string,unknown>>("SELECT * FROM session")).map(({tired:_t,...rest})=>rest)).toEqual(sessions); // migration 24 adds session.tired = 0expect(await old.all("SELECT id,created_at,load,reps FROM lift_pin")).toEqual(pins);
  expect(await old.get("SELECT explicit_target FROM lift_pin")).toEqual({explicit_target:0});expect(await migrate(old)).toMatchObject({from:LATEST_VERSION,to:LATEST_VERSION});
 });
 it("uses the target version active at workout start even after a mid-workout edit",async()=>{
  const c=await setup();await c.train();c.deps.tick(DAY);await c.achievements.setPin({exerciseId:c.ex.exerciseId,equipment:c.ex.equipment,setup:c.ex.setup,load:65,reps:8});
  const oldTarget=await c.db.get<{id:string}>("SELECT id FROM lift_pin WHERE deleted_at IS NULL");c.deps.tick();
  const {id}=await c.workout.startOrResumeSession(c.day.id,c.gymId);c.deps.tick();await c.achievements.setPin({exerciseId:c.ex.exerciseId,equipment:c.ex.equipment,setup:c.ex.setup,load:80,reps:8});
  await c.workout.logSet({sessionId:id,exerciseId:c.ex.exerciseId,load:65,reps:8},{gym:c.gym,equipment:c.ex.equipment,setup:c.ex.setup});c.deps.tick();await c.workout.finishSession(id);await c.achievements.sync();
  const award=(await c.achievements.listEarned()).find(r=>r.badgeId==="called_it");expect(award?.evidence).toMatchObject({targetVersionId:oldTarget!.id,target:{load:65,reps:8}});
 });
 it("credits ambiguous imported dates but not fabricated identities, silently and once",async()=>{
  const c=await setup();const parse:ImportParse={source:"hevy",unit:"kg",warnings:[],rowCount:10,workouts:Array.from({length:10},(_,i)=>{
   const date=`2026-01-${String(i+1).padStart(2,"0")}T12:00:00`;
   return {source:"hevy",title:"History",startTime:date,endTime:null,key:`hevy|${date}|History`,exercises:[{title:"Press",skippedRows:0,sets:[{load:70,reps:8}]}]};
  })};
  const input={parse,gymId:c.gymId,mappings:{Press:{kind:"new" as const,nameEn:"Press",pattern:"horizontal_push",equipment:"barbell" as const,setup:"free" as const}}};
  await c.imports.importHistory(input);const earned=await c.achievements.listEarned();expect(earned.some(r=>r.badgeId==="lifetime_plate_10")).toBe(true);expect(earned.some(r=>r.badgeId==="dedicated_days_10" || r.badgeId==="strength_pr_v2")).toBe(false);expect(earned.every(r=>r.isBackfilled)).toBe(true);
  await c.imports.importHistory(input);expect((await c.achievements.getHome()).stats.qualifyingDays).toBe(10);expect(await c.achievements.listEarned()).toHaveLength(earned.length);
  const old=await copyAtVersion(c.db,20);await migrate(old);expect((await old.all<{identity_reliable:number}>("SELECT identity_reliable FROM workout_set")).every(r=>r.identity_reliable===0)).toBe(true);
 });
 it("has localized names and exact requirements for all 21 IDs",()=>{
  for(const d of COLLECTION_CATALOG)for(const lang of ["en","ar"] as const){
   const name=translate(lang,d.i18nKey as Parameters<typeof translate>[1]);const rule=translate(lang,d.requirementKey as Parameters<typeof translate>[1],{n:d.tier});
   expect(name).not.toBe(d.i18nKey);expect(rule).not.toBe(d.requirementKey);
   if(lang==="ar"){expect(name).toMatch(/[\u0600-\u06ff]/);expect(rule).toMatch(/[\u0600-\u06ff]/);}
  }
 });
 it("preserves undated history without inventing a training date",async()=>{
  const c=await setup();const id=await c.train();await c.db.run("UPDATE session SET local_calendar_date=NULL,updated_at=? WHERE id=?",[c.deps.now(),id]);await c.achievements.ensureBackfill();
  expect((await c.achievements.getHome()).stats.qualifyingDays).toBe(0);expect(await c.db.get("SELECT local_calendar_date FROM session WHERE id=?",[id])).toEqual({local_calendar_date:null});
 });
 it("matches incremental SQLite awards with silent full replay, IDs, dates and evidence included",async()=>{
  const c=await setup();await c.achievements.ensureBackfill();
  for(let i=0;i<12;i++){await c.train(60,8+Math.floor(i/3));await c.achievements.sync();c.deps.tick(DAY);}
  const query="SELECT id,badge_id,earned_local_date,evidence_payload_json FROM user_achievements WHERE status='earned' ORDER BY id";
  const incremental=await c.db.all(query);await c.db.exec("DELETE FROM user_achievements");await c.achievements.sync({backfill:true});expect(await c.db.all(query)).toEqual(incremental);
 });
});
