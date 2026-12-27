import React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, G, Line, Mask, Path, Pattern, Polygon, RadialGradient, Rect, Stop } from "react-native-svg";
import type { InspiredLayoutKind } from "../../logic/inspiredThemes";

/** Geometric motif drawn over each athlete photo, matching the round-2 mockups. */
export function Motif({ kind, accent, secondary, crop = "hero" }: { kind: InspiredLayoutKind; accent: string; secondary: string; crop?: "hero" | "tile" }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox={viewBox(kind)} preserveAspectRatio="none">
        {draw(kind, accent, secondary, crop)}
      </Svg>
    </View>
  );
}

function viewBox(kind: InspiredLayoutKind): string {
  switch (kind) {
    case "chemist-split":
    case "brutalist-manifesto":
      return "0 0 220 260";
    case "vegas-blocks":
      return "0 0 412 240";
    case "royal-timeline":
      return "0 0 380 240";
    case "varsity-grid":
      return "0 0 380 220";
    case "minimal-lookbook":
      return "0 0 320 320";
    case "crimson-monolith":
      return "0 0 412 280";
    case "artdeco-arch":
      return "0 0 380 280";
    case "scholar-book":
      return "0 0 360 220";
    case "camcorder-tape":
      return "0 0 380 214";
    case "athletic-scoreboard":
      return "0 0 380 220";
    case "tactical-pillars":
      return "0 0 380 230";
    case "sovereign-crest":
      return "0 0 412 290";
    default:
      return "0 0 412 260";
  }
}

function draw(kind: InspiredLayoutKind, a: string, s: string, crop: "hero" | "tile") {
  switch (kind) {
    case "industrial-ledger":
      return (
        <>
          <Defs>
            <Pattern id="dy-p" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">
              <Line x1="0" y1="0" x2="0" y2="16" stroke={s} strokeOpacity={0.26} strokeWidth={2.5} />
            </Pattern>
          </Defs>
          <Rect width="412" height="260" fill="url(#dy-p)" />
          <Rect x="0" y="0" width="10" height="260" fill={a} />
          <Polygon points="330,0 412,0 412,110" fill={a} fillOpacity={0.22} />
        </>
      );
    case "magazine-poster": {
      // Fade the gold arcs where they cross Arnold's face. Hero and tile use the approved radial masks.
      const maskId = crop === "tile" ? "arn-tile-mask" : "arn-hero-mask";
      const cx = crop === "tile" ? "56%" : "50%";
      const cy = crop === "tile" ? "42%" : "48%";
      const rx = crop === "tile" ? "26%" : "17%";
      const ry = crop === "tile" ? "34%" : "33%";
      return (
        <>
          <Defs>
            <RadialGradient id={`${maskId}-g`} cx={cx} cy={cy} rx={rx} ry={ry}>
              <Stop offset="0%" stopColor="#000" />
              <Stop offset="72%" stopColor="#000" />
              <Stop offset="94%" stopColor="#fff" />
            </RadialGradient>
            <Mask id={maskId}>
              <Rect width="412" height="260" fill={`url(#${maskId}-g)`} />
            </Mask>
          </Defs>
          <G mask={`url(#${maskId})`}>
            <Circle cx="206" cy="250" r="195" fill="none" stroke={a} strokeOpacity={0.32} strokeWidth={2} />
            <Circle cx="206" cy="250" r="145" fill="none" stroke={a} strokeOpacity={0.42} strokeWidth={1.5} />
            <Circle cx="206" cy="250" r="95" fill="none" stroke={a} strokeOpacity={0.28} strokeWidth={1.2} />
            <Line x1="206" y1="250" x2="20" y2="30" stroke={a} strokeOpacity={0.18} strokeWidth={1.5} />
            <Line x1="206" y1="250" x2="110" y2="10" stroke={a} strokeOpacity={0.18} strokeWidth={1.5} />
            <Line x1="206" y1="250" x2="302" y2="10" stroke={a} strokeOpacity={0.18} strokeWidth={1.5} />
            <Line x1="206" y1="250" x2="392" y2="30" stroke={a} strokeOpacity={0.18} strokeWidth={1.5} />
          </G>
        </>
      );
    }
    case "chemist-split":
      return (
        <>
          <Polygon points="155,22 194,45 194,90 155,113 116,90 116,45" fill="none" stroke={a} strokeOpacity={0.45} strokeWidth={1.6} />
          <Polygon points="116,90 155,113 155,158 116,181 77,158 77,113" fill="none" stroke={a} strokeOpacity={0.32} strokeWidth={1.4} />
          <Path d="M 14 244 A 185 185 0 0 1 199 59" fill="none" stroke={a} strokeOpacity={0.38} strokeWidth={1.3} />
          <Circle cx="155" cy="68" r="3.5" fill={a} fillOpacity={0.7} />
        </>
      );
    case "vegas-blocks":
      return (
        <>
          <Polygon points="245,0 310,0 230,240 165,240" fill={a} fillOpacity={0.22} />
          <Polygon points="325,0 362,0 282,240 245,240" fill={a} fillOpacity={0.14} />
          <Path d="M 14 42 L 14 14 L 42 14 M 370 14 L 398 14 L 398 42 M 14 198 L 14 226 L 42 226 M 370 226 L 398 226 L 398 198" fill="none" stroke={a} strokeOpacity={0.8} strokeWidth={3} />
        </>
      );
    case "royal-timeline":
      return (
        <>
          <Path d="M 40 28 L 190 66 L 340 28" fill="none" stroke={s} strokeOpacity={0.58} strokeWidth={2} />
          <Path d="M 80 14 L 190 44 L 300 14" fill="none" stroke={a} strokeOpacity={0.5} strokeWidth={1.4} />
        </>
      );
    case "varsity-grid":
      return (
        <>
          <Rect x="10" y="10" width="360" height="200" rx="10" fill="none" stroke={a} strokeOpacity={0.48} strokeWidth={2} />
          <Rect x="18" y="18" width="344" height="184" rx="6" fill="none" stroke={a} strokeOpacity={0.28} strokeWidth={1} />
          <Path d="M 85 190 Q 190 155 295 190" fill="none" stroke={a} strokeOpacity={0.52} strokeWidth={2} />
        </>
      );
    case "brutalist-manifesto":
      return (
        <>
          <Line x1="0" y1="28" x2="220" y2="28" stroke={a} strokeOpacity={0.35} strokeWidth={1.2} />
          <Line x1="0" y1="192" x2="220" y2="192" stroke={a} strokeOpacity={0.35} strokeWidth={1.2} />
          <Line x1="28" y1="0" x2="28" y2="220" stroke={a} strokeOpacity={0.25} strokeWidth={1} />
          <Rect x="188" y="198" width="14" height="14" fill={s} />
        </>
      );
    case "minimal-lookbook":
      return (
        <>
          <Rect x="0" y="0" width="14" height="320" fill={a} fillOpacity={0.65} />
          <Line x1="26" y1="0" x2="26" y2="320" stroke={s} strokeOpacity={0.45} strokeWidth={1.5} />
          <Rect x="26" y="18" width="276" height="284" fill="none" stroke={a} strokeOpacity={0.28} strokeWidth={1.2} />
        </>
      );
    case "crimson-monolith":
      return (
        <>
          <Polygon points="206,36 376,274 36,274" fill={a} fillOpacity={0.14} stroke={a} strokeOpacity={0.58} strokeWidth={2.2} />
          <Polygon points="206,82 328,274 84,274" fill="none" stroke={s} strokeOpacity={0.46} strokeWidth={1.5} />
          <Path d="M 156 26 L 206 6 L 256 26" fill="none" stroke={s} strokeOpacity={0.88} strokeWidth={2.8} />
        </>
      );
    case "artdeco-arch":
      return (
        <>
          <Path d="M 190 270 L 30 50 M 190 270 L 95 20 M 190 270 L 190 8 M 190 270 L 285 20 M 190 270 L 350 50" stroke={a} strokeOpacity={0.32} strokeWidth={1.4} />
          <Path d="M 38 270 A 152 152 0 0 1 342 270" fill="none" stroke={a} strokeOpacity={0.56} strokeWidth={2} />
          <Path d="M 76 270 A 114 114 0 0 1 304 270" fill="none" stroke={s} strokeOpacity={0.48} strokeWidth={1.5} />
        </>
      );
    case "scholar-book":
      return <Line x1="18" y1="196" x2="342" y2="196" stroke={a} strokeOpacity={0.42} strokeWidth={1.2} />;
    case "camcorder-tape":
      return (
        <>
          <Path d="M 16 48 L 16 16 L 48 16 M 332 16 L 364 16 L 364 48 M 16 166 L 16 198 L 48 198 M 332 198 L 364 198 L 364 166" fill="none" stroke={a} strokeOpacity={0.82} strokeWidth={2.6} />
          <Line x1="180" y1="107" x2="200" y2="107" stroke={a} strokeOpacity={0.45} strokeWidth={1.4} />
          <Line x1="190" y1="97" x2="190" y2="117" stroke={a} strokeOpacity={0.45} strokeWidth={1.4} />
          <Circle cx="342" cy="180" r="5.5" fill={s} />
        </>
      );
    case "athletic-scoreboard":
      return (
        <>
          <Polygon points="0,192 380,126 380,144 0,210" fill={a} fillOpacity={0.62} />
          <Polygon points="0,212 380,146 380,154 0,220" fill={s} fillOpacity={0.42} />
        </>
      );
    case "tactical-pillars":
      return (
        <>
          <Rect x="12" y="12" width="356" height="206" rx="4" fill="none" stroke={s} strokeOpacity={0.48} strokeWidth={1.6} strokeDasharray="8 6" />
          <Path d="M 12 42 L 12 12 L 42 12 M 338 12 L 368 12 L 368 42 M 12 188 L 12 218 L 42 218 M 338 218 L 368 218 L 368 188" fill="none" stroke={a} strokeOpacity={0.92} strokeWidth={3.2} />
        </>
      );
    case "sovereign-crest":
      return (
        <>
          <Circle cx="206" cy="148" r="98" fill="none" stroke={s} strokeOpacity={0.52} strokeWidth={2} strokeDasharray="4 7" />
          <Circle cx="206" cy="148" r="134" fill="none" stroke={a} strokeOpacity={0.38} strokeWidth={1.6} />
          <Path d="M 136 32 L 170 10 L 206 32 L 242 10 L 276 32" fill="none" stroke={s} strokeOpacity={0.92} strokeWidth={3} />
        </>
      );
  }
}
