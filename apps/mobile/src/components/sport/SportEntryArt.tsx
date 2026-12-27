import React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";

const CHALK = "#F6E7D2";
const COPPER = "#F08A3C";
const BALL = "#F2C14E";
const TRACK = [78, 92, 106, 120, 134] as const;
const TRACK_OPACITY = [0.55, 0.62, 0.7, 0.78, 0.55] as const;

/**
 * Line-marking artwork for the Plan "Train for your sport" card.
 * The card border is drawn by the card itself, never in this SVG, so a crop or RTL mirror cannot drop an edge.
 */
export function SportEntryArt({ mirrored }: { mirrored: boolean }) {
  const uid = React.useId().replace(/:/g, "");
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { direction: "ltr" }, mirrored ? { transform: [{ scaleX: -1 }] } : null]}
    >
      <Svg width="100%" height="100%" viewBox="0 0 380 150" preserveAspectRatio="xMaxYMid slice">
        <Defs>
          <LinearGradient id={`bg${uid}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#2A170E" />
            <Stop offset="0.55" stopColor="#1E110B" />
            <Stop offset="1" stopColor="#170D08" />
          </LinearGradient>
          <RadialGradient id={`fl${uid}`} cx="86%" cy="8%" r="70%">
            <Stop offset="0" stopColor="#F08A3C" stopOpacity={0.3} />
            <Stop offset="0.5" stopColor="#C25A22" stopOpacity={0.1} />
            <Stop offset="1" stopColor="#C25A22" stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id={`scrim${uid}`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#1C100A" stopOpacity={0.92} />
            <Stop offset="0.52" stopColor="#1C100A" stopOpacity={0.82} />
            <Stop offset="0.74" stopColor="#1C100A" stopOpacity={0} />
          </LinearGradient>
          <ClipPath id={`clip${uid}`}>
            <Rect width={380} height={150} rx={18} />
          </ClipPath>
        </Defs>
        <G clipPath={`url(#clip${uid})`}>
          <Rect width={380} height={150} fill={`url(#bg${uid})`} />
          <Rect width={380} height={150} fill={`url(#fl${uid})`} />
          <G fill="none" stroke={COPPER} strokeLinecap="round">
            {TRACK.map((r, i) => (
              <Circle key={r} cx={392} cy={168} r={r} strokeOpacity={TRACK_OPACITY[i]} strokeWidth={1.6} />
            ))}
          </G>
          <Path d="M392 62 A106 106 0 0 0 286 168 L272 168 A120 120 0 0 1 392 48 Z" fill={COPPER} fillOpacity={0.1} />
          <G stroke={CHALK} strokeOpacity={0.55} strokeWidth={1.4}>
            <Line x1={300} y1={62} x2={309} y2={70} />
            <Line x1={318} y1={50} x2={326} y2={59} />
          </G>
          <G fill="none" stroke={CHALK} strokeOpacity={0.42} strokeWidth={1.4}>
            <Line x1={318} y1={-4} x2={318} y2={60} />
            <Circle cx={318} cy={30} r={24} />
          </G>
          <Circle cx={318} cy={30} r={2.4} fill={CHALK} fillOpacity={0.7} />
          <G fill="none" stroke={CHALK} strokeWidth={1.4}>
            <Rect x={330} y={96} width={54} height={54} fill={COPPER} fillOpacity={0.1} strokeOpacity={0.45} />
            <Circle cx={330} cy={123} r={17} strokeOpacity={0.4} />
          </G>
          <Path d="M262 150 A70 70 0 0 1 262 92" fill="none" stroke={CHALK} strokeOpacity={0.34} strokeWidth={1.4} />
          <Circle cx={366} cy={123} r={6} fill="none" stroke={COPPER} strokeOpacity={0.9} strokeWidth={1.8} />
          <Line x1={376} y1={112} x2={376} y2={134} stroke={CHALK} strokeOpacity={0.6} strokeWidth={2} />
          <Line x1={196} y1={150} x2={262} y2={0} stroke={CHALK} strokeOpacity={0.22} strokeWidth={1.2} />
          <Path d="M236 140 Q262 96 296 104" fill="none" stroke={BALL} strokeOpacity={0.75} strokeWidth={1.6} strokeDasharray="5 4" />
          <Circle cx={296} cy={104} r={5.5} fill={BALL} />
          <Path d="M292.5 100 Q296 104 292.5 108" fill="none" stroke="#1C100A" strokeWidth={1} />
          <Rect width={380} height={150} fill={`url(#scrim${uid})`} />
        </G>
      </Svg>
    </View>
  );
}
