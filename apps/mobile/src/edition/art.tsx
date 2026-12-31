import React from "react";
import { Image } from "react-native";

import welcome from "../../assets/edition/welcome.webp";
import flower from "../../assets/edition/flower.webp";
import boxing from "../../assets/edition/boxing.webp";
import recap from "../../assets/edition/recap.webp";
import medal from "../../assets/edition/medal.webp";

export const editionArt = {
  welcome,
  flower,
  boxing,
  recap,
  medal,
};

export function EditionArt({ kind, size = 80 }: { kind: keyof typeof editionArt; size?: number }) {
  return <Image source={editionArt[kind]} accessible={false} accessibilityElementsHidden importantForAccessibility="no" resizeMode="contain" style={{ width: size, height: size, borderRadius: 16 }} />;
}
