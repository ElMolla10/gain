/**
 * Layout helpers for wrapping name fields. Kept free of React Native so tests can check the growth rule.
 * A long day / program / gym / exercise name wraps; the box grows so every line stays inside the border.
 */

/** Grow a wrapping name box to the wrapped text, never below the kit input height. */
export function wrappingFieldHeight(contentHeight: number, minHeight: number): number {
  if (!Number.isFinite(contentHeight) || contentHeight <= 0) return minHeight;
  return Math.max(minHeight, Math.ceil(contentHeight));
}

/**
 * Height of a wrapping name box from the laid-out text, plus the field's vertical padding and border.
 * `verticalPadding` is padV + border width: on iOS the text view is inset by the border as well as
 * the padding, so leaving the border out makes a two-line box 3 to 4 pt short.
 * `measuredTextHeight` must come from a text measure, never from the TextInput's current box:
 * on iOS, UITextView.contentSize tracks that box, so feeding it back grows the field without bound.
 */
export function wrappingNameBoxHeight(measuredTextHeight: number, verticalPadding: number, minHeight: number): number {
  if (!Number.isFinite(measuredTextHeight) || measuredTextHeight <= 0) return minHeight;
  const pad = Number.isFinite(verticalPadding) && verticalPadding > 0 ? verticalPadding : 0;
  return wrappingFieldHeight(measuredTextHeight + pad * 2, minHeight);
}

/**
 * Next wrap-field height after a layout pass.
 * `reportedContentHeight` is accepted so tests can replay iOS content-size events, then ignored:
 * those reports echo the current box and must not drive the height.
 */
export function wrappingNameBoxHeightAfterLayout(opts: {
  measuredTextHeight: number;
  reportedContentHeight: number;
  currentBoxHeight: number;
  verticalPadding: number;
  minHeight: number;
}): number {
  void opts.reportedContentHeight;
  void opts.currentBoxHeight;
  return wrappingNameBoxHeight(opts.measuredTextHeight, opts.verticalPadding, opts.minHeight);
}

/** Names stay one logical line: a pasted or typed break becomes a space. */
export function singleLineName(value: string): string {
  return value.replace(/[\r\n]+/g, " ");
}
