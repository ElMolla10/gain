import React from "react";
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { inspiredPhoto } from "../../inspired/photos";
import type { InspiredTheme } from "../../logic/inspiredThemes";
import { Motif } from "./Motif";

/** Cover-cropped athlete photo with the theme motif on top. y=0 keeps the crop at the top of the portrait. */
export function AthletePhoto(props: {
  theme: InspiredTheme;
  crop?: "hero" | "tile";
  motif?: boolean;
  style?: StyleProp<ViewStyle>;
  radius?: number;
}) {
  const pos = props.crop === "tile" ? props.theme.tilePos : props.theme.heroPos;
  const shiftY = Math.round((0.5 - pos.y) * 40);
  const shiftX = Math.round((0.5 - pos.x) * 24);
  return (
    <View style={[{ overflow: "hidden", backgroundColor: props.theme.bg, borderRadius: props.radius }, props.style]}>
      <Image
        source={inspiredPhoto(props.theme.photo)}
        resizeMode="cover"
        style={[StyleSheet.absoluteFill, { transform: [{ translateX: shiftX }, { translateY: shiftY }, { scale: 1.12 }] }]}
        accessibilityIgnoresInvertColors
      />
      {props.motif === false ? null : <Motif kind={props.theme.layoutKind} accent={props.theme.accent} secondary={props.theme.secondary} />}
    </View>
  );
}
