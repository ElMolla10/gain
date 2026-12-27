import React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

/** Dark-blue cloud field used only on the Inspired by athletes list (and its doorway). */
export function MidnightClouds() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 412 900" preserveAspectRatio="xMidYMin slice">
        <Defs>
          <RadialGradient id="c1" cx="20%" cy="4%" rx="55%" ry="28%">
            <Stop offset="0%" stopColor="#4284E0" stopOpacity={0.52} />
            <Stop offset="55%" stopColor="#1E468A" stopOpacity={0.24} />
            <Stop offset="100%" stopColor="#08101E" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="c2" cx="92%" cy="28%" rx="50%" ry="24%">
            <Stop offset="0%" stopColor="#5498F0" stopOpacity={0.38} />
            <Stop offset="55%" stopColor="#204C94" stopOpacity={0.18} />
            <Stop offset="100%" stopColor="#08101E" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="c3" cx="8%" cy="72%" rx="58%" ry="28%">
            <Stop offset="0%" stopColor="#3A76CE" stopOpacity={0.44} />
            <Stop offset="58%" stopColor="#183A76" stopOpacity={0.2} />
            <Stop offset="100%" stopColor="#08101E" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="412" height="900" fill="#08101E" />
        <Rect width="412" height="900" fill="url(#c1)" />
        <Rect width="412" height="900" fill="url(#c2)" />
        <Rect width="412" height="900" fill="url(#c3)" />
      </Svg>
    </View>
  );
}
