import { usePrivateEdition } from "../../edition/edition";
import { editionInspiredTheme } from "../../edition/subthemes";
import React from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import { useI18n } from "../../i18n";
import type { InspiredSplit } from "../../logic/inspiredSplits";
import { displayFontFor, inspiredTheme, type InspiredTheme } from "../../logic/inspiredThemes";
import { AthletePhoto } from "./AthletePhoto";

/** Unique list tile that previews the athlete's page, including the photo. */
export function AthleteTile({ split, onPress }: { split: InspiredSplit; onPress: () => void }) {
  const { t, lang } = useI18n();
  const edition = usePrivateEdition();
  const theme = editionInspiredTheme(split.id, !!edition);
  const person = lang === "ar" ? split.personAr : split.personEn;
  const tag = lang === "ar" ? theme.tagAr : theme.tagEn;
  const sessions = t("insp.sessions", { n: split.schedule.length });
  const font = displayFontFor(theme, lang);
  const { width, fontScale } = useWindowDimensions();
  const stacked = !!edition || width < 350 || fontScale >= 1.3;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${person}, ${tag}, ${sessions}`} onPress={onPress} style={{ flex: 1, minHeight: 48 }}>
      {stacked ? (
        <View style={{ borderBottomWidth: 1, borderColor: theme.border, backgroundColor: theme.card, padding: 12, gap: 8 }}>
          <AthletePhoto theme={theme} crop="tile" motif={false} style={{ width: "100%", aspectRatio: 4 / 3 }} />
          <Text style={{ fontSize: 18, fontWeight: "700", color: theme.text }}>{person}</Text>
          <Text style={{ color: theme.accentText, fontSize: 13 }}>{tag}</Text>
          <Text style={{ color: theme.muted, fontSize: 13 }}>{sessions}</Text>
        </View>
      ) : tileBody(theme, { person, tag, sessions, font })}
    </Pressable>
  );
}

function tileBody(theme: InspiredTheme, copy: { person: string; tag: string; sessions: string; font: string }) {
  const { person, tag, sessions, font } = copy;
  switch (theme.layoutKind) {
    case "royal-timeline":
      return (
        <View style={{ backgroundColor: theme.card, borderWidth: 1.5, borderColor: theme.border, borderRadius: 18, padding: 12, alignItems: "center" }}>
          <AthletePhoto theme={theme} crop="tile" motif={false} radius={46} style={{ width: 92, height: 92, borderRadius: 46, borderWidth: 2, borderColor: theme.secondary, marginVertical: 6 }} />
          <Text style={{ color: theme.secondary, fontSize: 9.5, fontWeight: "700", letterSpacing: 0.6, textAlign: "center" }}>{tag}</Text>
          <Text style={{ fontFamily: font, color: theme.text, fontSize: 16, textAlign: "center", marginTop: 2 }}>{person}</Text>
          <Text style={{ color: theme.muted, fontSize: 12, marginTop: 2 }}>{sessions}</Text>
        </View>
      );
    case "artdeco-arch":
      return (
        <View style={{ backgroundColor: theme.card, borderWidth: 1.5, borderColor: theme.accent, borderTopLeftRadius: 86, borderTopRightRadius: 86, borderBottomLeftRadius: 14, borderBottomRightRadius: 14, overflow: "hidden" }}>
          <AthletePhoto theme={theme} crop="tile" style={{ width: "100%", aspectRatio: 4 / 3.4 }} />
          <View style={{ padding: 10, alignItems: "center", gap: 2 }}>
            <Text style={{ color: theme.secondary, fontSize: 9.5, fontWeight: "700", letterSpacing: 0.6 }}>{tag}</Text>
            <Text style={{ fontFamily: font, color: theme.accentText, fontSize: 15, textAlign: "center" }}>{person}</Text>
            <Text style={{ color: theme.muted, fontSize: 12 }}>{sessions}</Text>
          </View>
        </View>
      );
    case "brutalist-manifesto":
      return (
        <View style={{ backgroundColor: theme.card, borderWidth: 1.5, borderColor: theme.border, borderRadius: 0 }}>
          <View style={{ backgroundColor: theme.text, paddingVertical: 5, paddingHorizontal: 8 }}>
            <Text style={{ fontFamily: theme.fontMono, color: "#0A0A0A", fontSize: 10, fontWeight: "700" }}>[{theme.initials}] // {sessions}</Text>
          </View>
          <AthletePhoto theme={theme} crop="tile" style={{ width: "100%", aspectRatio: 4 / 3.1 }} />
          <View style={{ padding: 10, gap: 2 }}>
            <Text style={{ color: theme.secondary, fontSize: 9.5, fontWeight: "700" }}>{tag}</Text>
            <Text style={{ fontFamily: font, color: theme.text, fontSize: 15 }}>{person}</Text>
          </View>
        </View>
      );
    case "vegas-blocks":
      return (
        <View style={{ backgroundColor: theme.card, borderWidth: 2, borderColor: theme.accent, borderRadius: 4, overflow: "hidden" }}>
          <AthletePhoto theme={theme} crop="tile" style={{ width: "100%", aspectRatio: 4 / 3.4 }} />
          <View style={{ backgroundColor: theme.accent, paddingVertical: 8, paddingHorizontal: 10 }}>
            <Text style={{ color: theme.ctaInk, fontSize: 9.5, fontWeight: "800", letterSpacing: 0.6 }}>{tag}</Text>
            <Text style={{ fontFamily: font, color: theme.ctaInk, fontSize: 20, textTransform: "uppercase", lineHeight: 22 }}>{person}</Text>
            <Text style={{ color: theme.ctaInk, fontSize: 11, fontWeight: "700", marginTop: 2 }}>{sessions}</Text>
          </View>
        </View>
      );
    case "magazine-poster":
      return (
        <View style={{ backgroundColor: theme.card, borderWidth: 2, borderColor: theme.accent, borderRadius: 10, padding: 8, gap: 6 }}>
          <Text style={{ fontFamily: font, color: theme.accentText, fontSize: 15, textAlign: "center", lineHeight: 18 }}>{person}</Text>
          <AthletePhoto theme={theme} crop="tile" radius={4} style={{ width: "100%", aspectRatio: 4 / 3, borderWidth: 1.5, borderColor: theme.accent }} />
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ color: theme.muted, fontSize: 10 }}>{tag}</Text>
            <Text style={{ color: theme.muted, fontSize: 10 }}>{sessions}</Text>
          </View>
        </View>
      );
    case "scholar-book":
      return (
        <View style={{ backgroundColor: theme.card, borderWidth: 1.5, borderColor: theme.border, borderTopLeftRadius: 3, borderBottomLeftRadius: 3, borderTopRightRadius: 12, borderBottomRightRadius: 12, overflow: "hidden", flexDirection: "row" }}>
          <View style={{ width: 10, backgroundColor: "#3A1D26", borderEndWidth: 1, borderEndColor: theme.accent }} />
          <View style={{ flex: 1 }}>
            <AthletePhoto theme={theme} crop="tile" style={{ width: "100%", aspectRatio: 4 / 3.2 }} />
            <Meta theme={theme} tag={tag} person={person} sessions={sessions} font={font} tagColor={theme.secondary} />
          </View>
        </View>
      );
    case "minimal-lookbook":
      return (
        <View style={{ backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 6, overflow: "hidden", flexDirection: "row" }}>
          <View style={{ width: 10, backgroundColor: theme.accent }} />
          <View style={{ flex: 1 }}>
            <AthletePhoto theme={theme} crop="tile" motif={false} style={{ width: "100%", aspectRatio: 4 / 3.2 }} />
            <Meta theme={theme} tag={tag} person={person} sessions={sessions} font={font} tagColor={theme.secondary} />
          </View>
        </View>
      );
    case "tactical-pillars":
      return (
        <View style={{ backgroundColor: theme.card, borderWidth: 1.5, borderColor: theme.border, borderRadius: 6, overflow: "hidden", flexDirection: "row" }}>
          <View style={{ width: 22, backgroundColor: theme.accent, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: font, color: theme.bg, fontSize: 14, fontWeight: "700", transform: [{ rotate: "-90deg" }], width: 48, textAlign: "center" }}>212</Text>
          </View>
          <View style={{ flex: 1 }}>
            <AthletePhoto theme={theme} crop="tile" style={{ width: "100%", aspectRatio: 4 / 3.2 }} />
            <View style={{ padding: 10, gap: 2 }}>
              <Text style={{ color: theme.secondary, fontSize: 9.5, fontWeight: "700" }}>{tag}</Text>
              <Text style={{ fontFamily: font, color: theme.text, fontSize: 20, textTransform: "uppercase", lineHeight: 27 }}>{person}</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>{sessions}</Text>
            </View>
          </View>
        </View>
      );
    default: {
      const extra =
        theme.layoutKind === "industrial-ledger" ? { borderStartWidth: 5, borderStartColor: theme.accent, borderRadius: 4 } :
        theme.layoutKind === "varsity-grid" ? { borderWidth: 2, borderColor: theme.accent, borderRadius: 12 } :
        theme.layoutKind === "crimson-monolith" ? { borderTopWidth: 4, borderTopColor: theme.accent, borderBottomWidth: 2, borderBottomColor: theme.secondary, borderRadius: 10 } :
        theme.layoutKind === "sovereign-crest" ? { borderTopWidth: 3, borderTopColor: theme.secondary, borderRadius: 16 } :
        { borderRadius: 10 };
      return (
        <View style={{ backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, overflow: "hidden", ...extra }}>
          <AthletePhoto theme={theme} crop="tile" style={{ width: "100%", aspectRatio: 4 / 3.3 }} />
          <Meta theme={theme} tag={tag} person={person} sessions={sessions} font={font} tagColor={theme.accentText} />
        </View>
      );
    }
  }
}

function Meta({ theme, tag, person, sessions, font, tagColor }: { theme: InspiredTheme; tag: string; person: string; sessions: string; font: string; tagColor: string }) {
  return (
    <View style={{ paddingHorizontal: 10, paddingTop: 9, paddingBottom: 11, gap: 2 }}>
      <Text style={{ color: tagColor, fontSize: 9.5, fontWeight: "700", letterSpacing: 0.6 }}>{tag}</Text>
      <Text style={{ fontFamily: font, color: theme.text, fontSize: 16, lineHeight: 20 }}>{person}</Text>
      <Text style={{ color: theme.muted, fontSize: 12 }}>{sessions}</Text>
    </View>
  );
}
