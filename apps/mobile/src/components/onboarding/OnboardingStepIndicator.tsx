import React from "react";
import { View } from "react-native";
import { useI18n } from "../../i18n";
import { space, usePalette } from "../../theme";
import { AppText } from "../../ui";
import type { progressColors } from "../../logic/stateColors";

/** One truthful, accessible step indicator. The screen's actual heading names the step. */
export function OnboardingStepIndicator({ currentStep, totalSteps, colors }: {
  currentStep: number;
  totalSteps: number;
  colors: ReturnType<typeof progressColors>;
}) {
  const { t } = useI18n();
  const p = usePalette();
  if (totalSteps <= 0) return null;
  const current = Math.max(1, Math.min(totalSteps, currentStep));
  const label = t("ob.progress", { i: current, n: totalSteps });
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 1, max: totalSteps, now: current }} style={{ gap: space.xs }}>
      <AppText style={{ color: p.muted, fontSize: 14, fontWeight: "600" }}>{label}</AppText>
      <View style={{ flexDirection: "row", gap: space.xs }}>
        {Array.from({ length: totalSteps }, (_, i) => (
          <View key={i} style={{ flex: 1, height: colors.height, borderRadius: colors.height / 2, backgroundColor: i < current ? colors.active : colors.inactive, opacity: i < current ? 1 : colors.inactiveOpacity }} />
        ))}
      </View>
    </View>
  );
}
