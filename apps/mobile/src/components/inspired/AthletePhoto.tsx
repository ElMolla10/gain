import React, { useState } from "react";
import { Image, StyleSheet, View, type ImageStyle, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { inspiredPhoto } from "../../inspired/photos";
import type { InspiredTheme } from "../../logic/inspiredThemes";
import { Motif } from "./Motif";

/**
 * Cover-cropped athlete photo with the theme motif on top.
 * object-position is applied in physical coordinates so Arabic never mirrors the photo.
 */
export function AthletePhoto(props: {
  theme: InspiredTheme;
  crop?: "hero" | "tile";
  motif?: boolean;
  style?: StyleProp<ViewStyle>;
  radius?: number;
}) {
  const crop = props.crop ?? "hero";
  const pos = crop === "tile" ? props.theme.tilePos : props.theme.heroPos;
  const source = inspiredPhoto(props.theme.photo);
  const meta = Image.resolveAssetSource(source);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== box.w || height !== box.h) setBox({ w: width, h: height });
  };
  let imageStyle: StyleProp<ImageStyle> = StyleSheet.absoluteFill;
  if (box.w > 0 && box.h > 0 && meta?.width && meta?.height) {
    const scale = Math.max(box.w / meta.width, box.h / meta.height);
    const drawnW = meta.width * scale;
    const drawnH = meta.height * scale;
    imageStyle = {
      position: "absolute",
      width: drawnW,
      height: drawnH,
      transform: [{ translateX: (box.w - drawnW) * pos.x }, { translateY: (box.h - drawnH) * pos.y }],
    };
  }
  return (
    <View
      onLayout={onLayout}
      style={[{ overflow: "hidden", backgroundColor: props.theme.bg, borderRadius: props.radius, direction: "ltr" }, props.style]}
    >
      <Image source={source} resizeMode="cover" style={imageStyle} accessibilityIgnoresInvertColors />
      {props.motif === false ? null : <Motif kind={props.theme.layoutKind} accent={props.theme.accent} secondary={props.theme.secondary} crop={crop} />}
    </View>
  );
}
