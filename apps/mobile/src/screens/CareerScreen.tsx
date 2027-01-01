import React, { useCallback, useMemo, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useServices } from "../AppContext";
import { useI18n } from "../i18n";
import type { StringKey } from "../i18n/strings";
import { space, type as ty, usePalette } from "../theme";
import { AppText, BigButton, Card, Chip, ErrorState, Field, InlineStatus, LoadingState, Screen } from "../ui";
import { readCareerSets } from "../db/careerRepo";
import { athleteRatings, BODY_GROUPS, bodybuilderRatings, CAREER_SETTING, changeProfile, clearAssessment, parseCareer, recordTest, sameProfile, TEST_IDS, TESTS, validProfile, validResult, type BodyGroup, type CareerProfile, type CareerSet, type CareerState, type Reference, type TestId } from "../logic/career";
import { normalizeDigits, parseNumber } from "../logic/gymInput";
import { kgToUnit, unitLabel, unitToKgKnown } from "../logic/units";

function signedNumber(text: string): number | null {
  const s = normalizeDigits(text).trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
const ABBR: Record<string,string> = {chest:"CHE",back:"BCK",delts:"DLT",arms:"ARM",legs:"LEG",core:"COR",strength:"STR",calisthenics:"CAL",power:"PWR",speed:"SPD",endurance:"END",mobility:"MOB"};

function RatingCard({ athlete, overall, ratings, onChoose, provisional }: { athlete: boolean; overall: number | null; provisional?: boolean; ratings: { id: BodyGroup | TestId; value: number | null }[]; onChoose?: (id: BodyGroup) => void }) {
  const { t } = useI18n(); const p = usePalette();
  return <Card style={{ backgroundColor: p.card, borderWidth: 1, borderColor: p.accent, padding: space.lg, gap: space.lg }}>
    <View style={{ gap: space.xs }}>
      <AppText style={{ color: p.accent, fontWeight: "600" }}>GAIN / {t(athlete ? "career.athlete" : "career.body")}</AppText>
      <AppText ltr accessibilityRole="header" style={{ fontSize: 48, lineHeight: 56, fontWeight:"700", fontVariant:["tabular-nums"], color:p.text }}>{overall ?? "—"}</AppText>
      <AppText style={{ color:p.muted, fontSize:ty.label }}>{t("career.overall")} · {t(provisional ? "career.provisional" : "career.pilot")}</AppText>
    </View>
    {ratings.map(({id,value}) => <View key={id} style={{ gap:space.xs }}>
      <View style={{ flexDirection:"row", alignItems:"center", gap:space.sm }}>
        <AppText ltr style={{color:p.accent, fontWeight:"600", minWidth:40}}>{ABBR[id]}</AppText>
        <AppText style={{flex:1,fontWeight:"600"}}>{t(`career.${id}`)}</AppText>
        <AppText style={{fontSize:ty.section,fontVariant:["tabular-nums"],fontWeight:"600"}}>{value ?? "—"}</AppText>
      </View>
      <View style={{ backgroundColor:p.raised,height:5,borderRadius:3,overflow:"hidden" }}><View style={{ backgroundColor:p.accent,width:`${value??0}%`,height:5 }}/></View>
      {onChoose ? <View style={{alignItems:"flex-start"}}><Chip label={t("career.details")} onPress={()=>onChoose(id as BodyGroup)} /></View> : null}
    </View>)}
  </Card>;
}

export function CareerScreen() {
  const { db, repos, onboarding } = useServices();
  const { t, lang, unit } = useI18n();
  const p = usePalette();
  const [loaded,setLoaded] = useState(false), [failure,setFailure] = useState(false), [attempt,setAttempt] = useState(0);
  const [state,setState] = useState<CareerState|null>(null), [sets,setSets] = useState<CareerSet[]>([]);
  const [editing,setEditing] = useState(false), [height,setHeight] = useState(""), [weight,setWeight] = useState("");
  const [reference,setReference] = useState<Reference|null>(null), [adult,setAdult] = useState(false);
  const [tab,setTab] = useState<"body"|"athlete">("body"), [selected,setSelected] = useState<BodyGroup|null>(null);
  const [draft,setDraft] = useState<Partial<Record<TestId,string>>>({}), [error,setError] = useState<string|null>(null), [busy,setBusy] = useState(false);
  const [testError,setTestError] = useState<TestId|null>(null);
  const saving=useRef(false);
  const weightUnit=unitLabel(unit,lang);
  useFocusEffect(useCallback(()=>{
    let alive=true;
    setFailure(false);
    void Promise.all([repos.getSetting(CAREER_SETTING),onboarding.getProfile(),readCareerSets(db,lang)])
      .then(([raw,profile,rows])=>{
        if (!alive) return;
        const stored=parseCareer(raw);
        setState(stored);setSets(rows);setLoaded(true);setEditing(!stored);
        const h=stored?.profile.heightCm??profile.heightCm, w=stored?.profile.weightKg??profile.bodyweightKg;
        setHeight(h==null?"":String(h));setWeight(w==null?"":String(kgToUnit(w,unit)));
        setReference(stored?.profile.reference??null);setAdult(!!stored);
        setDraft(Object.fromEntries(TEST_IDS.flatMap(id=>{
          const result=stored?.assessment[id];return result?[[id,String(id==="strength"?kgToUnit(result.value,unit):result.value)]]:[];
        })));setError(null);
      }).catch(()=>{if(alive)setFailure(true);});
    return ()=>{alive=false;};
  },[db,repos,onboarding,lang,unit,attempt]));
  const save=async(next:CareerState, done?:()=>void)=>{
    if(saving.current)return;
    saving.current=true;setBusy(true);setError(null);
    try{await repos.setSetting(CAREER_SETTING,JSON.stringify(next));setState(next);done?.();}
    catch{setError(t("career.saveError"));}
    finally{saving.current=false;setBusy(false);}
  };
  const body=useMemo(()=>state?bodybuilderRatings(sets,state.profile,Date.now()):null,[sets,state]);
  const athlete=state?athleteRatings(state):null;
  const completed=state?TEST_IDS.filter(id=>state.assessment[id]!==undefined).length:0;
  const saveProfile=()=>{
    const h=parseNumber(height),w=parseNumber(weight);
    const profile={heightCm:h??0,weightKg:w===null?0:unitToKgKnown(w,unit,state?[state.profile.weightKg]:[]),reference} as CareerProfile;
    if(!adult||!validProfile(profile)){setError(t("career.profileError"));return;}
    void save(changeProfile(state,profile),()=>setEditing(false));
  };
  const saveTest=(id:TestId)=>{
    if(!state)return;
    const raw=draft[id]??"";
    const n=signedNumber(raw);
    const value=n===null?NaN:id==="strength"?unitToKgKnown(n,unit,state.assessment[id]?[state.assessment[id]!.value]:[]):n;
    if(!validResult(id,value)){setTestError(id);return;}
    setTestError(null);void save(recordTest(state,id,value,Date.now()));
  };
  const reset=()=>{
    if (!state) return;
    Alert.alert(t("career.resetTitle"),t("career.resetBody"),[
      {text:t("common.cancel"),style:"cancel"},
      {text:t("career.resetConfirm"),style:"destructive",onPress:()=>void save(clearAssessment(state),()=>setDraft({}))},
    ]);
  };
  if(failure)return <ErrorState title={t("career.error")} retryLabel={t("history.error.retry")} onRetry={()=>setAttempt(n=>n+1)}/>;
  if(!loaded)return <LoadingState/>;
  return <Screen>
    <InlineStatus kind="info" text={t("career.pilot")}/>
    <AppText style={{color:p.muted,fontSize:ty.label}}>{t("career.explain")}</AppText>
    {editing ? <Card>
      <AppText accessibilityRole="header" style={{fontSize:ty.section,fontWeight:"600"}}>{t("career.profile")}</AppText>
      <Field label={t("career.height")} value={height} onChangeText={setHeight} keyboardType="decimal-pad" numeric/>
      <Field label={t("career.weight",{unit:weightUnit})} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" numeric/>
      <AppText style={{fontWeight:"600"}}>{t("career.reference")}</AppText>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:space.sm}}>
        {(["male","female"] as const).map(r=><Chip key={r} label={t(`career.${r}`)} selected={reference===r} radio onPress={()=>setReference(r)}/>)}
      </View>
      <AppText style={{color:p.muted,fontSize:ty.label}}>{t("career.referenceNote")}</AppText>
      <Chip label={t("career.adult")} selected={adult} onPress={()=>setAdult(a=>!a)}/>
      <BigButton label={t("common.save")} onPress={saveProfile} loading={busy} disabled={busy}/>
      {state?<BigButton label={t("common.cancel")} variant="secondary" onPress={()=>{setEditing(false);setError(null);}} disabled={busy}/>:null}
    </Card>:null}
    {error?<InlineStatus kind="error" text={error}/>:null}
    {!editing && state && body ? <>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:space.sm,alignItems:"center"}}>
        <Chip label={t("career.body")} radio selected={tab==="body"} onPress={()=>setTab("body")}/>
        <Chip label={t("career.athlete")} radio selected={tab==="athlete"} onPress={()=>setTab("athlete")}/>
        <Chip label={t("career.edit")} onPress={()=>{setEditing(true);setHeight(String(state.profile.heightCm));setWeight(String(kgToUnit(state.profile.weightKg,unit)));setReference(state.profile.reference);setError(null);}}/>
      </View>
      {tab==="body"?<>
        <RatingCard athlete={false} provisional={body.provisional} overall={body.overall} ratings={BODY_GROUPS.map(id=>({id,value:body.groups[id].score}))} onChoose={id=>setSelected(id===selected?null:id)}/>
        <AppText style={{color:p.muted}}>{t("career.coverage",{n:body.coverage})} · {t("career.bodyNote")}</AppText>
        {state.profile.reference === "female" ? <AppText style={{color:p.muted,fontSize:ty.label}}>{t("career.femaleBodyNote")}</AppText> : null}
        {selected?<Card>
          <AppText accessibilityRole="header" style={{fontSize:ty.section,fontWeight:"600"}}>{t(`career.${selected}`)} · {t("career.details")}</AppText>
          {body.groups[selected].muscles.map(m=><AppText key={m.muscle}>{t(`career.muscle.${m.muscle}` as StringKey)} · {m.score}</AppText>)}
          {body.groups[selected].evidence.map(e=><AppText key={e.lineId} style={{color:p.muted}}>{e.name} · {e.score} · {t(`career.basis.${e.basis}`)}</AppText>)}
          {!body.groups[selected].evidence.length?<AppText>{t("career.none")}</AppText>:null}
        </Card>:null}
      </>:<>
        {athlete ? <RatingCard athlete overall={athlete.overall} ratings={TEST_IDS.map(id=>({id,value:athlete.ratings[id]}))}/>:
          <Card><AppText accessibilityRole="header" style={{fontSize:ty.section,fontWeight:"600"}}>{t("career.locked")}</AppText><AppText>{t("career.testCount",{n:completed})}</AppText></Card>}
        <Card>
          <AppText accessibilityRole="header" style={{fontSize:ty.section,fontWeight:"600"}}>{t("career.assessment")}</AppText>
          <AppText style={{color:p.muted}}>{t("career.assessmentNote")}</AppText>
          {completed>0?<><AppText>{t("career.snapshot",{height:state.assessmentProfile.heightCm,weight:kgToUnit(state.assessmentProfile.weightKg,unit),unit:weightUnit,reference:t(`career.${state.assessmentProfile.reference}`)})}</AppText>
            {!sameProfile(state.profile,state.assessmentProfile)?<AppText style={{color:p.muted}}>{t("career.snapshotNote")}</AppText>:null}</>:null}
        </Card>
        {TEST_IDS.map(id=><Card key={id}>
          <Field label={t(`career.test.${id}`,{unit:weightUnit})} hint={t(`career.test.${id}.help`)} value={draft[id]??""} onChangeText={x=>{setDraft(old=>({...old,[id]:x}));if(testError===id)setTestError(null);}} error={testError===id?t("career.test.error"):undefined} keyboardType={id==="mobility"?"default":"decimal-pad"} numeric={id!=="mobility"}/>
          {state.assessment[id] ? <AppText style={{color:p.success}}>{t("career.test.saved",{value:id==="strength"?kgToUnit(state.assessment[id]!.value,unit):state.assessment[id]!.value})}</AppText>:null}
          <BigButton label={t("career.test.save")} variant="secondary" onPress={()=>saveTest(id)} disabled={busy||!(draft[id]??"").trim()}/>
        </Card>)}
        {completed>0?<BigButton label={t("career.reset")} variant="secondary" onPress={reset} disabled={busy}/>:null}
      </>}
    </>:null}
  </Screen>;
}
