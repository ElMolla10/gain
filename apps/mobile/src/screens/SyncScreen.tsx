import { useFocusEffect } from "@react-navigation/native";
import React, { useCallback, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { Icon, type IconName } from "../components/Icon";
import { useServices } from "../AppContext";
import { buildFlags } from "../buildConfig";
import { useI18n } from "../i18n";
import { isolateLtr } from "../i18n/format";
import type { StringKey } from "../i18n/strings";
import { groupCode, normalizeCode } from "../logic/recoveryCodeText";
import type { SyncInfo } from "../sync/engine";
import { radius, space, type as ty, usePalette } from "../theme";
import { AppText, BigButton, ErrorState, Field, InlineStatus, LoadingState, Notice, Screen } from "../ui";
import { CloudSyncCard } from "../components/vault/CloudSyncCard";
import { onceAtATime } from "../logic/onceAtATime";

type Step = "idle" | "code" | "choice";

/**
 * Settings > Back up and sync. OFF by default. Nothing is sent until "Turn on". The screen explains what is sent, shows the recovery code
 * once (and again on request), and says plainly when something could not be merged or reached.
 */
export function SyncScreen() {
  const { sync, restart } = useServices();
  const { t } = useI18n();
  const p = usePalette();
  const [info, setInfo] = useState<SyncInfo | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const request = useRef(0);
  const [busy, setBusy] = useState<StringKey | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("idle");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [email, setEmail] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [askDelete, setAskDelete] = useState(false);

  const reload = useCallback(async () => {
    const id = ++request.current;
    setReadFailed(false);
    try {
      const next = await sync.getInfo();
      if (id === request.current) setInfo(next);
    } catch {
      if (id === request.current) { setInfo(null); setReadFailed(true); }
    }
  }, [sync]);
  useFocusEffect(useCallback(() => {
    void reload();
    return () => { request.current++; };
  }, [reload, attempt]));

  const fail = (e: string) => setErr(t(`sync.err.${e}` as StringKey));
  const clear = () => {
    setErr(null);
    setMsg(null);
  };

  // Turn on / Sync now / verify email: one at a time (a double tap on Turn on must not create two accounts).
  const gate = useRef(onceAtATime()).current;
  const turnOn = (recoveryCode?: string) => gate(() => turnOnNow(recoveryCode));
  async function turnOnNow(recoveryCode?: string) {
    clear();
    setBusy("sync.connecting");
    try {
      const r = await sync.connect({ recoveryCode: (recoveryCode && normalizeCode(recoveryCode)) || undefined });
      if (!r.ok) return fail(r.error);
      if (r.needsChoice) {
        setStep("choice");
        return;
      }
      setBusy("sync.syncing");
      const s = await sync.syncNow();
      if (!s.ok) fail(s.error);
      else setMsg(t("sync.synced"));
      if (recoveryCode) restart(); // a restored backup replaced this phone's data: reload everything
      else if (r.recoveryCode) {
        setCode(r.recoveryCode);
        setStep("code");
      }
    } catch { fail("server"); } finally {
      await reload();
      setBusy(null);
    }
  }

  const useBackup = () => gate(useBackupNow);
  async function useBackupNow() {
    clear();
    setBusy("sync.connecting");
    try {
      const r = await sync.useBackup();
      if (!r.ok) return fail(r.error);
      setStep("idle");
      restart();
    } catch { fail("server"); } finally {
      await reload(); setBusy(null);
    }
  }

  const cancelChoice = () => gate(async () => {
    clear(); setBusy("sync.connecting");
    try {
      const result = await sync.disconnect({ deleteServerData: false });
      if (!result.ok) return fail(result.error);
      setStep("idle"); setCode(null);
    } catch { fail("server"); }
    finally { await reload(); setBusy(null); }
  });

  const syncNow = () => gate(syncNowNow);
  async function syncNowNow() {
    clear();
    setBusy("sync.syncing");
    try {
      const s = await sync.syncNow();
      if (!s.ok) fail(s.error);
      else setMsg(t("sync.synced"));
    } catch { fail("server"); } finally {
      await reload();
      setBusy(null);
    }
  }

  const turnOff = (del: boolean) => gate(() => turnOffNow(del));
  async function turnOffNow(del: boolean) {
    clear();
    setBusy("sync.connecting");
    try {
      if (del) {
        const current = await sync.getInfo();
        if (!askDelete || current.status !== "on" || current.accountId !== info?.accountId) { setAskDelete(false); return fail("server"); }
      }
      const r = await sync.disconnect({ deleteServerData: del });
      if (!r.ok) return fail(r.error);
      setAskDelete(false);
      setCode(null);
      setStep("idle");
      setMsg(t(del ? "sync.deleted" : "sync.turnedOff"));
    } catch { fail("server"); } finally {
      await reload();
      setBusy(null);
    }
  }

  /** Leaving the code step forgets the code: after "I've saved it" it shows nowhere on the screen. */
  function leaveCode() {
    setCode(null);
    setStep("idle");
  }

  const showCode = () => gate(async () => {
    clear(); setBusy("sync.connecting");
    try {
      const value = await sync.getRecoveryCode();
      if (!value) return fail("bad_recovery_code");
      setCode(value); setStep("code");
    } catch { fail("server"); }
    finally { setBusy(null); }
  });

  const sendEmailCode = () => gate(sendEmailCodeNow);
  async function sendEmailCodeNow() {
    clear();
    setBusy("sync.connecting");
    try {
      const r = await sync.startEmail(email);
      if (!r.ok) return fail(r.error);
      setMsg(t("sync.email.sent"));
    } catch { fail("server"); } finally {
      setBusy(null);
    }
  }

  const verifyEmail = () => gate(verifyEmailNow);
  async function verifyEmailNow() {
    clear();
    setBusy("sync.connecting");
    try {
      const r = await sync.verifyEmail({ email, code: emailCode.trim() });
      if (!r.ok) return fail(r.error);
      if (r.needsChoice) {
        setStep("choice");
        return;
      }
      setBusy("sync.syncing");
      const s = await sync.syncNow();
      if (!s.ok) fail(s.error);
      else setMsg(t("sync.synced"));
      if (r.recoveryCode) {
        setCode(r.recoveryCode);
        setStep("code");
      }
    } catch { fail("server"); } finally {
      await reload();
      setBusy(null);
    }
  }

  if (readFailed) return <Screen>{msg ? <Notice kind="info">{msg}</Notice> : null}{err ? <Notice kind="error">{err}</Notice> : null}<ErrorState title={t("common.error")} retryLabel={t("history.error.retry")} onRetry={() => setAttempt(n => n + 1)} /></Screen>;
  if (!info) return <LoadingState />;
  const status = info.status;
  const idle = status === "off" && step === "idle";
  return (
    <Screen>
      <CloudSyncCard
        info={info}
        busy={!!busy}
        summaryOnly
        onTurnOn={() => void turnOn()}
        onSyncNow={() => void syncNow()}
        onShowDetails={() => setDetailsOpen(true)}
      />
      {status === "on" && step === "idle" ? <BigButton hero icon="cloud" label={t("sync.syncNow")} disabled={!!busy} onPress={syncNow} /> : null}
      {idle ? (
        // ST-3, idle step only: a 3-line summary, then the decision, then the full text on request, then the draft notice.
        <>
          <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
            <AppText style={{ fontWeight: "600" }} accessibilityRole="header">{t("sync.privacy.title")}</AppText>
            {([["cloud", "sync.sum.what"], ["export", "sync.sum.where"], ["alert", "sync.sum.e2e"]] as const).map(([icon, key]) => (
              <Bullet key={key} icon={icon} color={icon === "alert" ? p.warn : p.muted} text={t(key)} />
            ))}
          </View>
          <BigButton hero label={t("sync.on")} disabled={!!busy} onPress={() => turnOn()} />
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: detailsOpen }}
            onPress={() => setDetailsOpen((o) => !o)}
            style={({ pressed }) => ({ minHeight: 56, flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.xs, backgroundColor: pressed ? p.raised : "transparent", borderRadius: radius.input })}
          >
            <AppText style={{ flex: 1, fontWeight: "600" }}>{t("sync.fullDetails")}</AppText>
            <View style={{ transform: [{ rotate: detailsOpen ? "90deg" : "0deg" }] }}>
              <Icon name="chevron" color={p.muted} size={20} mirror />
            </View>
          </Pressable>
          {detailsOpen ? (
            <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
              <AppText>{t("sync.privacy.body")}</AppText>
              <AppText>{t(buildFlags.emailSignIn ? "sync.privacy.body2" : "sync.privacy.body2NoEmail")}</AppText>
            </View>
          ) : null}
          <Notice kind="warn">{t("sync.draft")}</Notice>
        </>
      ) : (
        <>
          <Notice kind="warn">{t("sync.draft")}</Notice>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: detailsOpen }} onPress={() => setDetailsOpen(o => !o)} style={{ flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56 }}>
            <AppText style={{ flex: 1, fontWeight: "600" }}>{t("sync.fullDetails")}</AppText>
            <View style={{ transform: [{ rotate: detailsOpen ? "90deg" : "0deg" }] }}><Icon name="chevron" color={p.muted} size={20} mirror /></View>
          </Pressable>
          {detailsOpen ? <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
            <AppText accessibilityRole="header" style={{ fontWeight: "600" }}>{t("sync.privacy.title")}</AppText>
            <AppText>{t("sync.privacy.body")}</AppText>
            <AppText>{t(buildFlags.emailSignIn ? "sync.privacy.body2" : "sync.privacy.body2NoEmail")}</AppText>
          </View> : null}
        </>
      )}

      {busy ? <InlineStatus kind="info" text={t(busy)} /> : null}
      {msg ? <InlineStatus kind="success" text={msg} /> : null}
      {err ? <Notice kind="error">{err}</Notice> : null}

      {step === "code" && code ? (
        <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
          <AppText style={{ fontWeight: "600" }} accessibilityRole="header">{t("sync.code.title")}</AppText>
          <View style={{ backgroundColor: p.raised, borderRadius: radius.input, padding: space.lg }}>
            <AppText ltr selectable style={{ fontSize: 28, lineHeight: 34, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{isolateLtr(groupCode(code))}</AppText>
          </View>
          <AppText style={{ color: p.muted, fontSize: 14, lineHeight: 20 }}>{t("sync.code.copyHint")}</AppText>
          <AppText>{t("sync.code.body")}</AppText>
          <BigButton label={t("sync.code.saved")} onPress={leaveCode} />
        </View>
      ) : null}

      {step === "choice" ? (
        <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
          <AppText style={{ fontWeight: "600" }} accessibilityRole="header">{t("sync.choice.title")}</AppText>
          <AppText>{t("sync.choice.body")}</AppText>
          <BigButton label={t("sync.choice.use")} disabled={!!busy} onPress={useBackup} />
          <BigButton label={t("sync.choice.cancel")} variant="secondary" disabled={!!busy} onPress={cancelChoice} />
          <AppText style={{ color: p.muted, fontSize: 13 }}>{t("sync.choice.replaceNote")}</AppText>
        </View>
      ) : null}

      {idle ? (
        <>
          <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
            <AppText style={{ fontWeight: "600" }} accessibilityRole="header">{t("sync.restoreTitle")}</AppText>
            <AppText style={{ color: p.muted }}>{t("sync.restoreNote")}</AppText>
            <Field label={t("sync.codeField")} hint={t("sync.codeHint")} value={typed} onChangeText={v => { if (!busy) setTyped(v); }} />
            <BigButton label={t("sync.restore")} variant="secondary" disabled={!!busy || normalizeCode(typed).length < 10} onPress={() => turnOn(typed)} />
          </View>
          {buildFlags.emailSignIn ? (
            <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
              <AppText style={{ fontWeight: "600" }} accessibilityRole="header">{t("sync.email.title")}</AppText>
              <AppText style={{ color: p.muted }}>{t("sync.email.body")}</AppText>
              <Field label={t("sync.email.field")} hint={t("sync.email.hint")} value={email} onChangeText={v => { if (!busy) setEmail(v); }} keyboardType="email-address" />
              <BigButton label={t("sync.email.send")} variant="secondary" disabled={!!busy || !email.includes("@")} onPress={sendEmailCode} />
              <Field label={t("sync.email.code")} hint={t("sync.email.codeHint")} value={emailCode} onChangeText={v => { if (!busy) setEmailCode(v); }} keyboardType="number-pad" />
              <BigButton label={t("sync.email.verify")} disabled={!!busy || emailCode.trim().length !== 8} onPress={verifyEmail} />
            </View>
          ) : null}
        </>
      ) : null}

      {status === "pending" && step === "idle" ? (
        <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
          <BigButton label={t("sync.finish")} disabled={!!busy} onPress={() => turnOn()} />
          <BigButton label={t("sync.choice.cancel")} variant="secondary" disabled={!!busy} onPress={cancelChoice} />
        </View>
      ) : null}

      {status === "on" && step === "idle" ? (
        <>
          <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
            {info.pendingOut === 0 ? <AppText>{t("sync.nothingPending")}</AppText> : null}
            {info && info.parked.conflict > 0 ? <InlineStatus kind="error" text={t("sync.parked.conflict", { n: info.parked.conflict })} /> : null}
            {info && info.parked.waiting_parent > 0 ? <AppText>{t("sync.parked.waiting", { n: info.parked.waiting_parent })}</AppText> : null}
            {info && info.parked.newer_app > 0 ? <InlineStatus kind="error" text={t("sync.parked.newer", { n: info.parked.newer_app })} /> : null}
            {info && info.rejectedTotal > 0 ? <AppText>{t("sync.rejected", { n: info.rejectedTotal })}</AppText> : null}
            {info?.lastError ? <Notice kind="error">{t(`sync.err.${info.lastError.split(":")[0]}` as StringKey)}</Notice> : null}
          </View>
          {buildFlags.emailSignIn || info?.email ? (
          <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
            {info?.email ? <AppText>{t("sync.email.linked", { email: info.email })}</AppText> : <AppText>{t("sync.email.none")}</AppText>}
            {!info?.email ? (
              <>
                <Field label={t("sync.email.field")} hint={t("sync.email.hint")} value={email} onChangeText={v => { if (!busy) setEmail(v); }} keyboardType="email-address" />
                <BigButton label={t("sync.email.send")} variant="secondary" disabled={!!busy || !email.includes("@")} onPress={sendEmailCode} />
                <Field label={t("sync.email.code")} hint={t("sync.email.codeHint")} value={emailCode} onChangeText={v => { if (!busy) setEmailCode(v); }} keyboardType="number-pad" />
                <BigButton label={t("sync.email.link")} disabled={!!busy || emailCode.trim().length !== 8} onPress={verifyEmail} />
              </>
            ) : null}
          </View>
          ) : null}
          <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
            <BigButton label={t("sync.code.show")} variant="secondary" disabled={!!busy} onPress={showCode} />
          </View>
          <View style={{ borderTopWidth: 1, borderColor: p.border, paddingTop: space.md, gap: space.sm }}>
            <BigButton label={t("sync.off")} variant="secondary" disabled={!!busy} onPress={() => turnOff(false)} />
            {askDelete ? (
              <>
                <AppText>{t("sync.offDelete.warn")}</AppText>
                <View style={{ gap: space.lg }}>
                  <BigButton label={t("sync.offDelete.cancel")} variant="secondary" onPress={() => setAskDelete(false)} />
                  <BigButton variant="dangerSolid" label={t("sync.offDelete.confirm")} disabled={!!busy} onPress={() => { if (askDelete) void turnOff(true); }} />
                </View>
              </>
            ) : (
              <BigButton label={t("sync.offDelete")} variant="danger" disabled={!!busy} onPress={() => setAskDelete(true)} />
            )}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

/** One summary line with a 20 dp icon at the start (16/24 text). */
function Bullet({ icon, color, text }: { icon: IconName; color: string; text: string }) {
  return (
    <View style={{ flexDirection: "row", gap: space.md, alignItems: "flex-start" }}>
      <View style={{ paddingTop: 2 }}><Icon name={icon} color={color} size={20} /></View>
      <AppText style={{ flex: 1, fontSize: ty.body }}>{text}</AppText>
    </View>
  );
}
