/**
 * Layout helpers for wrapping name fields. Kept free of React Native so tests can check the growth rule.
 * A long day / program / gym / exercise name wraps; the box grows so every line stays inside the border.
 */

/** Grow a wrapping name box to the wrapped text, never below the kit input height. */
export function wrappingFieldHeight(contentHeight: number, minHeight: number): number {
  if (!Number.isFinite(contentHeight) || contentHeight <= 0) return minHeight;
  return Math.max(minHeight, Math.ceil(contentHeight));
}

/** Names stay one logical line: a pasted or typed break becomes a space. */
export function singleLineName(value: string): string {
  return value.replace(/[\r\n]+/g, " ");
}
