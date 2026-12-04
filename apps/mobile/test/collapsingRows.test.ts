import { describe, expect, it } from "vitest";
import { mergeExiting } from "../src/logic/collapsingRows";

describe("mergeExiting", () => {
  it("keeps just-removed items at their old index until they finish collapsing", () => {
    const visible = mergeExiting(
      [{ key: "a" }, { key: "c" }],
      [{ key: "b", item: { key: "b" }, index: 1 }],
    );
    expect(visible.map((x) => [x.item.key, x.exiting])).toEqual([
      ["a", false],
      ["b", true],
      ["c", false],
    ]);
  });

  it("drops an exiting item that has come back (undo) and ignores out-of-range indexes safely", () => {
    const returned = mergeExiting(
      [{ key: "a" }, { key: "b" }, { key: "c" }],
      [{ key: "b", item: { key: "b" }, index: 1 }],
    );
    expect(returned.every((x) => !x.exiting)).toBe(true);
    expect(returned.map((x) => x.item.key)).toEqual(["a", "b", "c"]);
    const appended = mergeExiting([{ key: "a" }], [{ key: "z", item: { key: "z" }, index: 99 }]);
    expect(appended.map((x) => x.item.key)).toEqual(["a", "z"]);
    expect(appended[1]!.exiting).toBe(true);
  });
});
