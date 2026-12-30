import React from "react";
import { describe, expect, it, vi } from "vitest";
import { GoalHeroIronCard } from "../src/components/goals/GoalHeroIronCard";
import { byType, expand, nodes, texts } from "./achievementRender";

vi.mock("react", async (orig) => (await import("./achievementRender")).mockReactHooks(await orig()));
vi.mock("react-native", () => ({
  View: "View",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
}));
vi.mock("react-native-svg", () => ({ SvgXml: "SvgXml",
  default: "Svg",
  Svg: "Svg",
  Defs: "Defs",
  Ellipse: "Ellipse",
  G: "G",
  LinearGradient: "LinearGradient",
  Rect: "Rect",
  Stop: "Stop",
  Line: "Line",
  Circle: "Circle",
  Text: "Text",
  Path: "Path",
}));
vi.mock("../src/i18n", () => ({
  useI18n: () => ({
    lang: "en",
    unit: "kg",
    unitText: "kg",
    direction: "ltr",
    t: (k: string, p?: Record<string, string | number>) => {
      if (k === "goals.northStar.title") return "THE NORTH STAR";
      if (k === "goals.targetGoal") return `Target Milestone: ${p?.target}`;
      if (k === "goals.bar.goal") return "TARGET BAR";
      if (k === "goals.bar.current") return "CURRENT RECORD";
      if (k === "plates.each") return `Each side: ${p?.plates}`;
      if (k === "plates.bar") return "Empty bar";
      if (k === "goals.deltaEarn") return `${p?.delta} needed to unlock`;
      if (k === "goals.milestoneReached") return "Milestone Reached! Outstanding work.";
      if (k === "goals.progressPercent") return `${p?.percent}% of milestone`;
      if (k === "goals.projectedDate") return `Target: ${p?.date}`;
      if (k === "goals.milestones.title") return "CHECKPOINT MILESTONES";
      if (k === "goals.pace.ahead") return "Ahead of Schedule";
      if (k === "goals.pace.onPace") return "On Pace";
      if (k === "goals.pace.behind") return "Needs Focus";
      if (k === "goals.pace.maintaining") return "Maintaining";
      if (k === "goals.bar.currentE1rm") return `${p?.load} e1RM`;
      return k;
    },
  }),
}));
vi.mock("../src/theme", () => ({
  radius: { button: 8, card: 12, pill: 24 },
  space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 },
  type: { display: 48, load: 36, title: 28, section: 20, body: 16, label: 14, caption: 13 },
  useIsDark: () => false,
  usePalette: () => ({
    accent: "#3C5700",
    tint: "#EBF5D0",
    border: "#E0E0E0",
    card: "#FFFFFF",
    text: "#111111",
    muted: "#666666",
    raised: "#F5F5F5",
  }),
}));
vi.mock("../src/ui", () => ({
  AppText: "AppText",
}));

const strip = (s: string) => s.replace(/[\u2066-\u2069]/g, "").replace(/\u00A0/g, " ");

describe("Page 6: Goals & Lift Trend 10x Components", () => {
  describe("GoalHeroIronCard", () => {
    it("renders actual estimated strengths and pace without pretending all lifts use a barbell", () => {
      const tree = expand(
        React.createElement(GoalHeroIronCard, {
          exerciseName: "Barbell Back Squat",
          currentE1rm: 120,
          targetE1rm: 140,
          unit: "kg",
          projectedDate: "2026-12-01",
          paceStatus: "ahead",
        })
      );

      const allTexts = strip(texts(tree).join(" "));
      expect(allTexts).toContain("pace.status.ahead");
      expect(allTexts).toContain("Barbell Back Squat");
      expect(allTexts).toContain("goals.hero.target 140 kg");
      expect(allTexts).toContain("goals.hero.current 120 kg");
      expect(allTexts).toContain("20 kg needed to unlock");
      expect(allTexts).toContain("86% of milestone");
      expect(allTexts).not.toContain("TARGET BAR");
      expect(allTexts).not.toContain("CHECKPOINT MILESTONES");
      expect(nodes(tree).find(n => n.props.accessibilityRole === "progressbar")?.props.accessibilityValue.now).toBe(86);
    });

    it("shows insufficient history without current strength or a fake progress bar", () => {
      const tree = expand(React.createElement(GoalHeroIronCard, {
        exerciseName: "Machine Press", currentE1rm: null, targetE1rm: 60,
        unit: "kg", paceStatus: "too_thin",
      }));
      expect(strip(texts(tree).join(" "))).toContain("pace.status.too_thin");
      expect(strip(texts(tree).join(" "))).not.toContain("goals.hero.current");
      expect(nodes(tree).some(n => n.props.accessibilityRole === "progressbar")).toBe(false);
    });

    it("displays milestone reached message when target load is met or exceeded", () => {
      const tree = expand(
        React.createElement(GoalHeroIronCard, {
          exerciseName: "Deadlift",
          currentE1rm: 200,
          targetE1rm: 200,
          unit: "kg",
          paceStatus: "on_pace",
        })
      );

      const allTexts = strip(texts(tree).join(" "));
      expect(allTexts).toContain("Milestone Reached! Outstanding work.");
      expect(allTexts).toContain("100% of milestone");
    });
  });
});

describe("strength tier removed (item 23)", () => {
  it("Goals no longer renders a one-size strength tier, and its strings are gone", async () => {
    const { readFileSync, existsSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { en, ar } = await import("../src/i18n/strings");
    expect(existsSync(join(__dirname, "../src/components/goals/StrengthTierRadar.tsx"))).toBe(false);
    expect(readFileSync(join(__dirname, "../src/screens/GoalsScreen.tsx"), "utf8")).not.toContain("StrengthTier");
    for (const k of Object.keys(en)) expect(k).not.toMatch(/^goals\.(tier\.|strengthTier|bodyweightRatio$|bw$)/);
    for (const k of Object.keys(ar)) expect(k).not.toMatch(/^goals\.(tier\.|strengthTier|bodyweightRatio$|bw$)/);
  });
});
