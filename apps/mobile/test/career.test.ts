import { describe, expect, it } from "vitest";
import { isSyncedSetting } from "@gain/sync";
import { BODY_GROUPS, CAREER_SETTING, TEST_IDS, athleteRatings, bodybuilderRatings, changeProfile, clearAssessment, parseCareer, recordTest, validProfile, type CareerProfile, type CareerSet, type CareerState } from "../src/logic/career";
import { femaleReferenceAnchor } from "../src/logic/careerFemale";
import { readCareerSets } from "../src/db/careerRepo";
import { freshDb } from "./helpers";
const now = 1_700_000_000_000;
const profile: CareerProfile = {heightCm:170,weightKg:70,reference:"male"};
const vals = [60,8,190,5,330,0] as const;
function completed(p=profile):CareerState {
  let s=changeProfile(null,p);
  TEST_IDS.forEach((id,i)=>{s=recordTest(s,id,vals[i]!,now+i);});
  return s;
}
const set=(over:Partial<CareerSet>={}):CareerSet=>({
  lineId:"bench",sessionId:"one",name:"Bench",seedKey:"bench_press",muscle:"chest",gear:"barbell",setup:"free",load:70,reps:8,at:now-1000,weightKg:70,durationS:null,...over,
});
describe("career cards pilot",()=>{
  it("does not unlock with missing tests or invalid input; zero-rep and zero-reach results are real",()=>{
    const s=changeProfile(null,profile);
    expect(athleteRatings(s)).toBeNull();
    expect(()=>recordTest(s,"speed",0,now)).toThrow();
    expect(()=>recordTest(s,"calisthenics",1.5,now)).toThrow();
    let partial=s;
    TEST_IDS.slice(0,5).forEach((id,i)=>{partial=recordTest(partial,id,vals[i]!,now);});
    expect(athleteRatings(partial)).toBeNull();
    const full=recordTest(recordTest(partial,"calisthenics",0,now),"mobility",0,now);
    expect(athleteRatings(full)?.ratings.calisthenics).toBe(0);
    expect(athleteRatings(full)?.ratings.mobility).toBe(60);
    expect(athleteRatings(clearAssessment(full))).toBeNull();
  });
  it("uses different reference anchors for male/female and appropriate size adjustments",()=>{
    const m=athleteRatings(completed())!;
    const f=athleteRatings(completed({...profile,reference:"female"}))!;
    expect(f.ratings.strength).toBeGreaterThan(m.ratings.strength);
    expect(f.ratings.mobility).toBeLessThan(m.ratings.mobility);
    const bigger=athleteRatings(completed({...profile,heightCm:190,weightKg:95}))!;
    expect(bigger.ratings.strength).toBeLessThan(m.ratings.strength);
    expect(bigger.ratings.power).not.toBe(m.ratings.power);
    const faster=recordTest(completed(),"speed",4,now);
    expect(athleteRatings(faster)!.ratings.speed).toBeGreaterThan(m.ratings.speed);
    expect(Object.values(m.ratings).every(v=>Number.isInteger(v)&&v>=0&&v<=99)).toBe(true);
  });
  it("freezes assessment reference and measurements through profile changes and round trips",()=>{
    const old=completed();
    const next=changeProfile(old,{heightCm:180,weightKg:90,reference:"female"});
    expect(next.assessmentProfile).toEqual(profile);
    expect(athleteRatings(next)).toEqual(athleteRatings(old));
    expect(parseCareer(JSON.stringify(next))).toEqual(next);
    expect(clearAssessment(next).assessmentProfile).toEqual(next.profile);
    expect(parseCareer("{")).toBeNull();
    expect(parseCareer(JSON.stringify({...next,profile:{heightCm:0}}))).toBeNull();
    expect(validProfile({...profile,weightKg:Infinity})).toBe(false);
    expect(isSyncedSetting(CAREER_SETTING)).toBe(false);
  });
  it("scores supported sets, leaves absent groups unknown and doesn't create a body rating from volume",()=>{
    const s=set();
    const male=bodybuilderRatings([s],profile,now);
    expect(male.groups.chest.score).not.toBeNull();
    expect(male.groups.back.score).toBeNull();
    expect(male.overall).toBeNull();
    expect(male.coverage).toBe(1);
    expect(bodybuilderRatings(Array(100).fill(s),profile,now)).toEqual(male);
    expect(bodybuilderRatings([s],{...profile,reference:"female"},now).groups.chest.score).toBeGreaterThan(male.groups.chest.score!);
    expect(bodybuilderRatings([s],{...profile,heightCm:200},now).groups.chest.score).toBeLessThan(male.groups.chest.score!);
    expect(bodybuilderRatings([set({at:now-100*86400000})],profile,now).coverage).toBe(0);
    expect(bodybuilderRatings([set({reps:40})],profile,now).coverage).toBe(0);
  });
  it("offers a clearly provisional bodybuilder overall at four groups but never partial athlete",()=>{
    const rows=[set(),set({lineId:"back",seedKey:"db_row",muscle:"upper_back",gear:"dumbbell",load:25}),
      set({lineId:"delts",seedKey:"shoulder_press_db",muscle:"front_delts",gear:"dumbbell",load:20}),
      set({lineId:"arms",seedKey:"db_curl",muscle:"biceps",gear:"dumbbell",load:15})];
    expect(bodybuilderRatings(rows.slice(0,3),profile,now).overall).toBeNull();
    expect(bodybuilderRatings(rows,profile,now)).toMatchObject({coverage:4,provisional:true});
    expect(bodybuilderRatings(rows,profile,now).overall).not.toBeNull();
    expect(athleteRatings(changeProfile(null,profile))).toBeNull();
  });
  it("needs distinct same-line exposures for machine personal progress; never compares machine raw loads",()=>{
    const a=set({seedKey:"leg_press",name:"Leg Press",muscle:"quads",gear:"machine",lineId:"machine1",load:50,at:now-10000});
    const b=set({...a,sessionId:"two",load:60,at:now-2000});
    const separated={...b,lineId:"machine2",load:500};
    expect(bodybuilderRatings([a,separated],profile,now).groups.legs.score).toBeNull();
    const r=bodybuilderRatings([a,b,separated],profile,now);
    expect(r.groups.legs.evidence).toHaveLength(1);
    expect(r.groups.legs.evidence[0]?.basis).toBe("personal");
    expect(r.groups.legs.score).toBeGreaterThan(50);
    expect(bodybuilderRatings([a,a,a],profile,now).groups.legs.score).toBeNull();
    expect(BODY_GROUPS).toHaveLength(6);
  });
  it("uses movement-specific adult female reference curves and interpolates only within their support",()=>{
    expect(femaleReferenceAnchor("bench_press",40)).toBe(33);
    expect(femaleReferenceAnchor("bench_press",70)).toBe(53);
    expect(femaleReferenceAnchor("hip_thrust",60)).toBe(100);
    expect(femaleReferenceAnchor("db_lunge",120)).toBe(24);
    for(const w of [39,121,NaN,Infinity]) expect(femaleReferenceAnchor("bench_press",w)).toBeNull();
    expect(femaleReferenceAnchor("leg_press",60)).toBeNull();
    expect(femaleReferenceAnchor("constructor",60)).toBeNull();
    const f:CareerProfile={...profile,reference:"female",weightKg:60};
    const hip=set({seedKey:"hip_thrust",lineId:"hip",muscle:"glutes",load:75,reps:10,weightKg:60});
    expect(bodybuilderRatings([hip],f,now).groups.legs.evidence[0]).toMatchObject({score:60,basis:"reference"});
    expect(bodybuilderRatings([hip],profile,now).groups.legs.score).toBeNull();
    expect(bodybuilderRatings([set()],profile,now).groups.chest.score).toBe(55);
    expect(athleteRatings(completed())?.ratings).toEqual({strength:51,calisthenics:48,power:60,speed:60,endurance:60,mobility:60});
  });
  it("uses historical bodyweight and selects the best female calibrated set, not the heaviest lift",()=>{
    const f:CareerProfile={...profile,reference:"female",weightKg:80};
    const low=set({weightKg:40,reps:6,load:30,at:now-2000});
    const high=set({weightKg:100,reps:6,load:50,sessionId:"two"});
    const score=bodybuilderRatings([low],f,now).groups.chest.score;
    expect(score).toBe(65);
    expect(bodybuilderRatings([low,high],f,now).groups.chest.score).toBe(score);
    expect(bodybuilderRatings([low],{...f,weightKg:60},now).groups.chest.score).toBe(score);
    expect(bodybuilderRatings([low],{...f,heightCm:190},now).groups.chest.score).toBeLessThan(score!);
    expect(bodybuilderRatings([set({load:30,reps:6,weightKg:null})],f,now).groups.chest.score).toBe(37);
  });
  it("falls back to personal progress outside female curve support and never assigns machine reference scores",()=>{
    const f:CareerProfile={...profile,reference:"female"};
    const a=set({weightKg:125,load:50,at:now-2000});
    const b=set({...a,sessionId:"two",load:55,at:now-1000});
    expect(bodybuilderRatings([a],f,now).groups.chest.score).toBeNull();
    expect(bodybuilderRatings([a,b],f,now).groups.chest.evidence[0]).toMatchObject({basis:"personal",sessions:2});
    expect(bodybuilderRatings([set({gear:"machine"})],f,now).groups.chest.score).toBeNull();
    expect(bodybuilderRatings([set({reps:16})],f,now).groups.chest.score).toBeNull();
  });
  it("reads only trusted finished workout sets and preserves history and local profile",async()=>{
    const c=await freshDb();await c.repos.seedIfNeeded();
    const gymId=(await c.repos.getActiveGymId())!,gym=await c.repos.loadGymFingerprint(gymId);
    const day=(await c.repos.getNextDay())!.day,ex=(await c.repos.listDayExercises(day.id))[0]!;
    const {id}=await c.workout.startOrResumeSession(day.id,gymId);
    const log=async(warmup=false)=>c.workout.logSet({sessionId:id,exerciseId:ex.exerciseId,load:60,reps:8,warmup},{gym,equipment:ex.equipment,setup:ex.setup});
    await c.goals.addWeighIn(68);
    const good=await log(),warm=await log(true),bad=await log(),unreliable=await log(),drop=await log(),deleted=await log();
    await c.db.run("UPDATE workout_set SET outlier_status='rejected' WHERE id=?",[bad.id]);
    await c.db.run("UPDATE workout_set SET identity_reliable=0 WHERE id=?",[unreliable.id]);
    await c.db.run("UPDATE workout_set SET tags_json='[\"drop\"]' WHERE id=?",[drop.id]);
    await c.db.run("UPDATE workout_set SET deleted_at=? WHERE id=?",[now,deleted.id]);
    expect(await readCareerSets(c.db,"en")).toEqual([]);
    c.deps.tick();await c.workout.finishSession(id);
    const rows=await readCareerSets(c.db,"en");
    expect(rows).toHaveLength(1);expect(rows[0]).toMatchObject({seedKey:"bench_press",muscle:"chest",weightKg:68});
    await c.repos.setSetting(CAREER_SETTING,JSON.stringify(completed()));
    expect(parseCareer(await c.repos.getSetting(CAREER_SETTING))).toEqual(completed());
    expect(await c.db.get("SELECT id FROM workout_set WHERE id=?",[good.id])).toBeTruthy();
    expect(await c.db.get("SELECT id FROM workout_set WHERE id=?",[warm.id])).toBeTruthy();
  });
});
