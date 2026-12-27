import React from "react";
import { View } from "react-native";
import Svg, { Circle, Defs, Ellipse, G, Line, Path, Pattern, Polygon, Rect } from "react-native-svg";
import type { SportId } from "../../logic/sportCatalog";
import type { SportTheme } from "../../logic/sportThemes";

/** Abstract court / field / equipment motifs. No people, faces, or logos. */
export function SportMotif({ sportId, theme, compact }: { sportId: SportId; theme: SportTheme; compact?: boolean }) {
  const t = theme;
  const op = compact ? 0.85 : 0.9;
  const box = { width: "100%" as const, height: "100%" as const };
  switch (sportId) {
    case "football":
      return (
        <View style={box}>
          <Svg viewBox="0 0 360 190" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" opacity={op}>
            <Defs>
              <Pattern id="pitch" width={36} height={190} patternUnits="userSpaceOnUse">
                <Rect width={18} height={190} fill={t.accent} fillOpacity={0.045} />
              </Pattern>
            </Defs>
            <Rect width={360} height={190} fill="url(#pitch)" />
            <Rect x={14} y={14} width={332} height={162} fill="none" stroke={t.accent} strokeOpacity={0.34} strokeWidth={1.5} />
            <Line x1={180} y1={14} x2={180} y2={176} stroke={t.accent} strokeOpacity={0.3} strokeWidth={1.5} />
            <Circle cx={180} cy={95} r={34} fill="none" stroke={t.accent} strokeOpacity={0.36} strokeWidth={1.5} />
            <Circle cx={180} cy={95} r={3} fill={t.accent} fillOpacity={0.6} />
            <Rect x={278} y={42} width={68} height={106} fill="none" stroke={t.accent} strokeOpacity={0.34} strokeWidth={1.5} />
            <Rect x={318} y={68} width={28} height={54} fill="none" stroke={t.accent} strokeOpacity={0.34} strokeWidth={1.5} />
            <Path d="M278 72 A30 30 0 0 0 278 118" fill="none" stroke={t.accent} strokeOpacity={0.34} strokeWidth={1.5} />
            <Path d="M62 130 Q140 50 245 78" fill="none" stroke={t.secondary} strokeOpacity={0.45} strokeWidth={1.5} strokeDasharray="5 5" />
          </Svg>
        </View>
      );
    case "cricket":
      return (
        <View style={box}>
          <Svg viewBox="0 0 360 190" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" opacity={op}>
            <Ellipse cx={180} cy={95} rx={146} ry={74} fill="none" stroke={t.accent} strokeOpacity={0.28} strokeWidth={1.4} />
            <Ellipse cx={180} cy={95} rx={92} ry={46} fill="none" stroke={t.accent} strokeOpacity={0.22} strokeWidth={1.2} strokeDasharray="4 4" />
            <Rect x={136} y={79} width={88} height={32} rx={2} fill={t.accent} fillOpacity={0.08} stroke={t.accent} strokeOpacity={0.4} strokeWidth={1.2} />
            <G stroke={t.accent} strokeWidth={2.2} strokeLinecap="round" strokeOpacity={0.72}>
              <Line x1={170} y1={64} x2={170} y2={124} /><Line x1={180} y1={64} x2={180} y2={124} /><Line x1={190} y1={64} x2={190} y2={124} />
              <Line x1={168} y1={63} x2={179} y2={63} /><Line x1={181} y1={63} x2={192} y2={63} />
            </G>
            <Circle cx={272} cy={56} r={18} fill={t.secondary} fillOpacity={0.18} stroke={t.secondary} strokeOpacity={0.65} strokeWidth={1.5} />
            <Path d="M259 44 Q272 56 285 68" fill="none" stroke={t.text} strokeOpacity={0.55} strokeWidth={1.2} strokeDasharray="2.5 2.5" />
          </Svg>
        </View>
      );
    case "basketball":
      return (
        <View style={box}>
          <Svg viewBox="0 0 220 220" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" opacity={op}>
            <Rect x={12} y={12} width={196} height={196} fill="none" stroke={t.accent} strokeOpacity={0.28} strokeWidth={1.5} />
            <Path d="M28 12 L28 96 A82 82 0 0 0 192 96 L192 12" fill="none" stroke={t.accent} strokeOpacity={0.5} strokeWidth={1.8} />
            <Rect x={68} y={12} width={84} height={114} fill={t.accent} fillOpacity={0.09} stroke={t.secondary} strokeOpacity={0.45} strokeWidth={1.5} />
            <Circle cx={110} cy={126} r={34} fill="none" stroke={t.secondary} strokeOpacity={0.45} strokeWidth={1.4} />
            <Line x1={86} y1={30} x2={134} y2={30} stroke={t.text} strokeOpacity={0.7} strokeWidth={2.5} />
            <Circle cx={110} cy={44} r={11} fill="none" stroke={t.accent} strokeWidth={2.2} />
          </Svg>
        </View>
      );
    case "tennis":
      return (
        <View style={box}>
          <Svg viewBox="0 0 360 190" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" opacity={op}>
            <Rect x={24} y={20} width={312} height={150} fill="none" stroke={t.text} strokeOpacity={0.34} strokeWidth={1.6} />
            <Line x1={24} y1={42} x2={336} y2={42} stroke={t.text} strokeOpacity={0.24} strokeWidth={1.2} />
            <Line x1={24} y1={148} x2={336} y2={148} stroke={t.text} strokeOpacity={0.24} strokeWidth={1.2} />
            <Line x1={180} y1={14} x2={180} y2={176} stroke={t.text} strokeOpacity={0.55} strokeWidth={2} strokeDasharray="4 3" />
            <Line x1={92} y1={42} x2={92} y2={148} stroke={t.text} strokeOpacity={0.3} strokeWidth={1.3} />
            <Line x1={268} y1={42} x2={268} y2={148} stroke={t.text} strokeOpacity={0.3} strokeWidth={1.3} />
            <Line x1={92} y1={95} x2={268} y2={95} stroke={t.text} strokeOpacity={0.3} strokeWidth={1.3} />
            <Path d="M52 138 Q180 28 308 66" fill="none" stroke={t.secondary} strokeOpacity={0.7} strokeWidth={1.8} strokeDasharray="6 4" />
            <Circle cx={308} cy={66} r={10} fill={t.secondary} fillOpacity={0.9} />
            <Path d="M302 58 Q308 66 302 74" fill="none" stroke={t.bg} strokeWidth={1.3} />
          </Svg>
        </View>
      );
    case "volleyball":
      return (
        <View style={box}>
          <Svg viewBox="0 0 360 180" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" opacity={op}>
            <Defs>
              <Pattern id="vnet" width={18} height={18} patternUnits="userSpaceOnUse">
                <Path d="M18 0 L0 0 0 18" fill="none" stroke={t.accent} strokeOpacity={0.28} strokeWidth={1} />
              </Pattern>
            </Defs>
            <Polygon points="0,48 360,26 360,116 0,138" fill="url(#vnet)" />
            <Line x1={0} y1={48} x2={360} y2={26} stroke={t.secondary} strokeWidth={4.5} />
            <Line x1={0} y1={138} x2={360} y2={116} stroke={t.accent} strokeOpacity={0.55} strokeWidth={1.5} />
            <Path d="M34 156 Q165 -6 296 86" fill="none" stroke={t.secondary} strokeOpacity={0.65} strokeWidth={1.8} strokeDasharray="5 5" />
            <Circle cx={296} cy={86} r={16} fill={t.accent} fillOpacity={0.22} stroke={t.secondary} strokeWidth={2} />
            <Path d="M284 78 Q296 86 308 94 M296 70 Q292 86 298 102" fill="none" stroke={t.secondary} strokeOpacity={0.7} strokeWidth={1.3} />
          </Svg>
        </View>
      );
    case "table_tennis":
      return (
        <View style={box}>
          <Svg viewBox="0 0 360 180" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" opacity={op}>
            <Rect x={26} y={22} width={308} height={136} fill={t.secondary} fillOpacity={0.06} stroke={t.secondary} strokeOpacity={0.45} strokeWidth={1.6} />
            <Line x1={26} y1={90} x2={334} y2={90} stroke={t.text} strokeOpacity={0.32} strokeWidth={1.2} />
            <Line x1={180} y1={12} x2={180} y2={168} stroke={t.accent} strokeWidth={2.4} />
            <Path d="M74 128 C128 34, 212 34, 286 72" fill="none" stroke={t.accent} strokeWidth={1.8} strokeDasharray="4 4" />
            <Circle cx={286} cy={72} r={8} fill={t.accent} />
            <Circle cx={286} cy={72} r={16} fill="none" stroke={t.accent} strokeOpacity={0.45} strokeWidth={1.2} />
            <Circle cx={88} cy={126} r={18} fill={t.accent} fillOpacity={0.16} stroke={t.accent} strokeOpacity={0.6} strokeWidth={1.5} />
            <Rect x={70} y={138} width={8} height={18} rx={2} transform="rotate(35 74 147)" fill={t.secondary} fillOpacity={0.5} />
          </Svg>
        </View>
      );
    case "badminton":
      return (
        <View style={box}>
          <Svg viewBox="0 0 360 190" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" opacity={op}>
            <Rect x={18} y={18} width={324} height={154} fill="none" stroke={t.accent} strokeOpacity={0.22} strokeWidth={1.2} />
            <Line x1={180} y1={18} x2={180} y2={172} stroke={t.accent} strokeOpacity={0.24} strokeWidth={1.2} />
            <Line x1={18} y1={95} x2={342} y2={95} stroke={t.secondary} strokeOpacity={0.24} strokeWidth={1.2} />
            <G transform="translate(268,95) rotate(-28)">
              <Path d="M0,0 L-58,-44 L-58,44 Z" fill={t.secondary} fillOpacity={0.12} stroke={t.accent} strokeOpacity={0.6} strokeWidth={1.4} />
              <Line x1={0} y1={0} x2={-58} y2={-28} stroke={t.accent} strokeOpacity={0.5} strokeWidth={1.2} />
              <Line x1={0} y1={0} x2={-58} y2={-10} stroke={t.accent} strokeOpacity={0.5} strokeWidth={1.2} />
              <Line x1={0} y1={0} x2={-58} y2={10} stroke={t.accent} strokeOpacity={0.5} strokeWidth={1.2} />
              <Line x1={0} y1={0} x2={-58} y2={28} stroke={t.accent} strokeOpacity={0.5} strokeWidth={1.2} />
              <Path d="M-40,-31 L-40,31 M-22,-17 L-22,17" stroke={t.secondary} strokeOpacity={0.55} strokeWidth={1.2} />
              <Circle cx={8} cy={0} r={11} fill={t.accent} fillOpacity={0.85} />
            </G>
          </Svg>
        </View>
      );
    case "running":
      return (
        <View style={box}>
          <Svg viewBox="0 0 360 180" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" opacity={op}>
            <Path d="M-20 165 Q120 15 380 45" fill="none" stroke={t.accent} strokeOpacity={0.7} strokeWidth={2.2} />
            <Path d="M-20 190 Q132 40 380 70" fill="none" stroke={t.accent} strokeOpacity={0.52} strokeWidth={2} />
            <Path d="M-20 215 Q144 65 380 95" fill="none" stroke={t.accent} strokeOpacity={0.38} strokeWidth={1.8} />
            <Path d="M-20 240 Q156 90 380 120" fill="none" stroke={t.accent} strokeOpacity={0.26} strokeWidth={1.6} />
            <Line x1={168} y1={42} x2={176} y2={56} stroke={t.secondary} strokeWidth={2.4} />
            <Line x1={208} y1={54} x2={216} y2={68} stroke={t.secondary} strokeWidth={2.4} />
            <Line x1={248} y1={68} x2={256} y2={82} stroke={t.secondary} strokeWidth={2.4} />
            <Line x1={288} y1={84} x2={296} y2={98} stroke={t.secondary} strokeWidth={2.4} />
          </Svg>
        </View>
      );
    case "swimming":
      return (
        <View style={box}>
          <Svg viewBox="0 0 360 180" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" opacity={op}>
            <G stroke={t.accent} strokeOpacity={0.35} strokeWidth={1.6} strokeDasharray="10 6">
              <Line x1={90} y1={0} x2={90} y2={180} /><Line x1={180} y1={0} x2={180} y2={180} /><Line x1={270} y1={0} x2={270} y2={180} />
            </G>
            <G stroke={t.secondary} strokeOpacity={0.55} strokeWidth={2.5}>
              <Line x1={45} y1={24} x2={45} y2={148} /><Line x1={33} y1={148} x2={57} y2={148} />
              <Line x1={135} y1={24} x2={135} y2={148} /><Line x1={123} y1={148} x2={147} y2={148} />
              <Line x1={225} y1={24} x2={225} y2={148} /><Line x1={213} y1={148} x2={237} y2={148} />
              <Line x1={315} y1={24} x2={315} y2={148} /><Line x1={303} y1={148} x2={327} y2={148} />
            </G>
            <Path d="M0 92 Q45 78 90 92 T180 92 T270 92 T360 92" fill="none" stroke={t.accent} strokeOpacity={0.4} strokeWidth={1.5} />
          </Svg>
        </View>
      );
    case "cycling":
      return (
        <View style={box}>
          <Svg viewBox="0 0 360 180" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" opacity={op}>
            <Circle cx={268} cy={96} r={76} fill="none" stroke={t.accent} strokeOpacity={0.55} strokeWidth={2.4} />
            <Circle cx={268} cy={96} r={64} fill="none" stroke={t.secondary} strokeOpacity={0.3} strokeWidth={1.2} strokeDasharray="6 4" />
            <Circle cx={268} cy={96} r={14} fill={t.accent} fillOpacity={0.2} stroke={t.accent} strokeWidth={1.8} />
            <G stroke={t.secondary} strokeOpacity={0.36} strokeWidth={1.1}>
              <Line x1={268} y1={20} x2={268} y2={172} /><Line x1={192} y1={96} x2={344} y2={96} />
              <Line x1={214} y1={42} x2={322} y2={150} /><Line x1={322} y1={42} x2={214} y2={150} />
            </G>
            <Path d="M24 140 A110 110 0 0 1 170 42" fill="none" stroke={t.accent} strokeOpacity={0.4} strokeWidth={2} strokeDasharray="12 6" />
          </Svg>
        </View>
      );
    case "boxing":
      return (
        <View style={box}>
          <Svg viewBox="0 0 360 180" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" opacity={op}>
            <Rect x={26} y={18} width={12} height={144} rx={2} fill={t.accent} fillOpacity={0.42} />
            <Rect x={322} y={18} width={12} height={144} rx={2} fill={t.text} fillOpacity={0.24} />
            <Line x1={0} y1={44} x2={360} y2={44} stroke={t.accent} strokeOpacity={0.7} strokeWidth={3} />
            <Line x1={0} y1={84} x2={360} y2={84} stroke={t.text} strokeOpacity={0.45} strokeWidth={2.5} />
            <Line x1={0} y1={124} x2={360} y2={124} stroke={t.accent} strokeOpacity={0.55} strokeWidth={2.5} />
            <Line x1={0} y1={158} x2={360} y2={158} stroke={t.text} strokeOpacity={0.25} strokeWidth={1.5} />
          </Svg>
        </View>
      );
    case "mma":
      return (
        <View style={box}>
          <Svg viewBox="0 0 360 190" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" opacity={op}>
            <Defs>
              <Pattern id="cage" width={16} height={16} patternUnits="userSpaceOnUse">
                <Path d="M0 8 L8 0 L16 8 L8 16 Z" fill="none" stroke={t.accent} strokeOpacity={0.16} strokeWidth={1} />
              </Pattern>
            </Defs>
            <Polygon points="124,14 236,14 294,64 294,126 236,176 124,176 66,126 66,64" fill="url(#cage)" stroke={t.accent} strokeOpacity={0.65} strokeWidth={2.2} />
            <Polygon points="134,26 226,26 278,70 278,120 226,164 134,164 82,120 82,70" fill="none" stroke={t.secondary} strokeOpacity={0.45} strokeWidth={1.3} />
          </Svg>
        </View>
      );
    case "handball":
      return (
        <View style={box}>
          <Svg viewBox="0 0 360 185" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" opacity={op}>
            <Rect x={136} y={10} width={88} height={18} fill="none" stroke={t.text} strokeOpacity={0.65} strokeWidth={2.4} />
            <Path d="M74 28 A106 106 0 0 0 286 28" fill={t.accent} fillOpacity={0.1} stroke={t.accent} strokeOpacity={0.65} strokeWidth={2} />
            <Path d="M32 28 A148 148 0 0 0 328 28" fill="none" stroke={t.secondary} strokeOpacity={0.55} strokeWidth={1.8} strokeDasharray="8 6" />
            <Line x1={168} y1={126} x2={192} y2={126} stroke={t.accent} strokeWidth={2.2} />
          </Svg>
        </View>
      );
    case "padel":
      return (
        <View style={box}>
          <Svg viewBox="0 0 360 185" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" opacity={op}>
            <Rect x={20} y={16} width={320} height={152} fill="none" stroke={t.secondary} strokeOpacity={0.45} strokeWidth={1.8} />
            <Line x1={112} y1={16} x2={112} y2={168} stroke={t.secondary} strokeOpacity={0.28} strokeWidth={1.2} />
            <Line x1={248} y1={16} x2={248} y2={168} stroke={t.secondary} strokeOpacity={0.28} strokeWidth={1.2} />
            <Line x1={20} y1={92} x2={340} y2={92} stroke={t.accent} strokeOpacity={0.5} strokeWidth={1.5} />
            <G fill={t.accent} fillOpacity={0.55}>
              <Circle cx={272} cy={54} r={3} /><Circle cx={288} cy={54} r={3} /><Circle cx={304} cy={54} r={3} />
              <Circle cx={264} cy={68} r={3} /><Circle cx={280} cy={68} r={3} /><Circle cx={296} cy={68} r={3} /><Circle cx={312} cy={68} r={3} />
              <Circle cx={272} cy={82} r={3} /><Circle cx={288} cy={82} r={3} /><Circle cx={304} cy={82} r={3} />
            </G>
          </Svg>
        </View>
      );
    case "squash":
      return (
        <View style={box}>
          <Svg viewBox="0 0 360 185" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" opacity={op}>
            <Rect x={20} y={18} width={320} height={150} fill="none" stroke={t.secondary} strokeOpacity={0.65} strokeWidth={2} />
            <Line x1={20} y1={84} x2={340} y2={84} stroke={t.secondary} strokeOpacity={0.5} strokeWidth={1.6} />
            <Rect x={20} y={138} width={320} height={30} fill={t.text} fillOpacity={0.08} stroke={t.secondary} strokeOpacity={0.5} strokeWidth={1.5} />
            <Line x1={180} y1={84} x2={180} y2={138} stroke={t.text} strokeOpacity={0.22} strokeWidth={1.2} />
            <Circle cx={278} cy={50} r={14} fill="#0B0C0F" stroke={t.text} strokeOpacity={0.35} strokeWidth={1.2} />
            <Circle cx={273} cy={50} r={2.8} fill={t.accent} />
            <Circle cx={283} cy={50} r={2.8} fill={t.accent} />
          </Svg>
        </View>
      );
  }
}
