import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Modal, PanResponder, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useI18n } from "../i18n";
import { dragDestination, gapOffset, moveIndex } from "../logic/dragOrder";
import { MIN_TOUCH, radius, space, type as ty, usePalette } from "../theme";
import { AppText, BigButton, IconButton, InlineStatus, useReducedMotion } from "../ui";
import { Icon } from "./Icon";

export interface ReorderItem { id: string; name: string }
const ROW_HEIGHT = 72;

type DragState = { id: string; from: number; to: number } | null;

function DragHandle(props: {
  item: ReorderItem;
  index: number;
  count: number;
  disabled: boolean;
  begin: (id: string, index: number) => void;
  move: (dy: number) => void;
  end: () => void;
  cancel: () => void;
  step: (id: string, delta: number) => void;
}) {
  const p = usePalette();
  const { t } = useI18n();
  const latest = useRef(props);
  latest.current = props;
  // A drag begins ONLY on the large handle, not by swiping an exercise name or
  // scrolling the list. The responder stays with the finger until it is released.
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !latest.current.disabled,
    onMoveShouldSetPanResponder: () => !latest.current.disabled,
    onPanResponderGrant: () => latest.current.begin(latest.current.item.id, latest.current.index),
    onPanResponderMove: (_, gesture) => latest.current.move(gesture.dy),
    onPanResponderRelease: () => latest.current.end(),
    onPanResponderTerminate: () => latest.current.cancel(),
    onPanResponderTerminationRequest: () => false,
  }), []);
  return (
    <View
      {...pan.panHandlers}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={t("prog.reorder.accessibility", { exercise: props.item.name })}
      accessibilityHint={t("prog.reorder.adjustHint")}
      accessibilityState={{ disabled: props.disabled }}
      accessibilityValue={{ min: 1, max: props.count, now: props.index + 1 }}
      accessibilityActions={[{ name: "increment", label: t("prog.down") }, { name: "decrement", label: t("prog.up") }]}
      onAccessibilityAction={(event) => {
        if (latest.current.disabled) return;
        if (event.nativeEvent.actionName === "increment") latest.current.step(latest.current.item.id, 1);
        if (event.nativeEvent.actionName === "decrement") latest.current.step(latest.current.item.id, -1);
      }}
      style={{ width: 60, height: ROW_HEIGHT, alignItems: "center", justifyContent: "center" }}
    >
      <Icon name="drag" size={24} color={props.disabled ? p.onDisabled : p.muted} />
    </View>
  );
}

/**
 * Full-screen reorderer: names and drag handles, with wrapped rows and move buttons
 * when dragging would compromise readability or the user requests reduced motion.
 * A held row follows the finger and the surrounding rows make space. The caller's
 * program stays untouched until Done; Cancel discards the temporary arrangement.
 * No extra native dependencies: works in the existing iOS Release build.
 */
export function ExerciseReorderModal(props: {
  visible: boolean;
  title?: string;
  hint?: string;
  busy?: boolean;
  items: readonly ReorderItem[];
  onCancel: () => void;
  onDone: (ids: string[]) => void | Promise<void>;
}) {
  const { t } = useI18n();
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [order, setOrder] = useState<ReorderItem[]>(() => [...props.items]);
  const [drag, setDrag] = useState<DragState>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<"prog.reorder.failed" | "prog.reorder.changed" | null>(null);
  const request = useRef<object | null>(null);
  const dragRef = useRef<DragState>(null);
  const dragY = useRef(new Animated.Value(0)).current;
  const activeOrder = useRef<ReorderItem[]>(order);
  const busy = !!props.busy || submitting;
  // Wrapped rows cannot use the fixed-slot drag math. Keep the full name visible
  // and offer explicit movement controls instead, including for long supersets.
  const stepMode = reduced || fontScale > 1.3 || width < 360 || order.some(item => item.name.length > 48);
  const inlineFooter = fontScale > 1.3;

  const replaceOrder = (items: ReorderItem[]) => {
    activeOrder.current = items;
    setOrder(items);
  };
  const clearDrag = () => {
    dragRef.current = null;
    setDrag(null);
    dragY.setValue(0);
  };

  useEffect(() => {
    if (!props.visible) return;
    replaceOrder([...props.items]);
    clearDrag();
    setError(null);
    setSubmitting(false);
    return () => { request.current = null; };
    // A new opening always starts from the caller's current draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.visible]);

  useEffect(() => {
    if (stepMode || busy) clearDrag();
    // A font/width or accessibility change cancels a held drag rather than moving a stale row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepMode, busy]);

  const begin = (id: string, from: number) => {
    if (stepMode || busy || request.current || dragRef.current || activeOrder.current[from]?.id !== id) return;
    dragY.setValue(0);
    dragRef.current = { id, from, to: from };
    setDrag(dragRef.current);
  };
  const move = (dy: number) => {
    const current = dragRef.current;
    if (!current || !Number.isFinite(dy)) return;
    dragY.setValue(dy);
    const to = dragDestination(current.from, dy, ROW_HEIGHT, activeOrder.current.length);
    if (to !== current.to) {
      dragRef.current = { ...current, to };
      setDrag(dragRef.current);
    }
  };
  const end = () => {
    const current = dragRef.current;
    if (current && !busy && !stepMode) replaceOrder(moveIndex(activeOrder.current, current.from, current.to));
    clearDrag();
  };
  const step = (id: string, delta: number) => {
    if (busy || request.current || dragRef.current) return;
    const from = activeOrder.current.findIndex(item => item.id === id);
    if (from < 0) return;
    replaceOrder(moveIndex(activeOrder.current, from, from + delta));
  };
  const dismiss = () => {
    if (busy || request.current) return;
    clearDrag();
    props.onCancel();
  };
  const done = async () => {
    if (!props.visible || busy || request.current || dragRef.current) return;
    const ids = activeOrder.current.map(item => item.id);
    const available = new Set(props.items.map(item => item.id));
    if (ids.length !== props.items.length || available.size !== ids.length || new Set(ids).size !== ids.length || ids.some(id => !available.has(id))) {
      replaceOrder([...props.items]);
      setError("prog.reorder.changed");
      return;
    }
    const token = {};
    request.current = token;
    setSubmitting(true);
    setError(null);
    try {
      await props.onDone(ids);
    } catch {
      if (request.current === token) setError("prog.reorder.failed");
    } finally {
      if (request.current === token) {
        request.current = null;
        setSubmitting(false);
      }
    }
  };

  const footer = (
    <>
      {error ? <InlineStatus kind="error" text={t(error)} /> : null}
      <BigButton label={t("prog.reorder.done")} loading={busy} disabled={busy || !!drag} onPress={() => void done()} />
    </>
  );

  return (
    <Modal visible={props.visible} animationType={reduced ? "none" : "slide"} onRequestClose={dismiss}>
      <View style={{ flex: 1, backgroundColor: p.bg, paddingTop: insets.top }}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingStart: space.lg, paddingEnd: space.xs, gap: space.sm, borderBottomWidth: 1, borderColor: p.border }}>
          <AppText accessibilityRole="header" style={{ flex: 1, fontSize: ty.section, fontWeight: "600" }}>{props.title ?? t("prog.reorder.title")}</AppText>
          <IconButton icon="close" label={t("prog.reorder.cancel")} disabled={busy} onPress={dismiss} />
        </View>
        <ScrollView scrollEnabled={!drag} contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xl + (inlineFooter ? insets.bottom : 0) }} keyboardShouldPersistTaps="handled">
          <AppText style={{ color: p.muted, fontSize: ty.label, marginBottom: space.sm }}>{stepMode ? t("prog.reorder.stepHint") : props.hint ?? t("prog.reorder.hint")}</AppText>
          {order.map((item, i) => {
            const isDrag = drag?.id === item.id;
            const offset = drag && !isDrag ? gapOffset(i, drag.from, drag.to, ROW_HEIGHT) : 0;
            return (
              <Animated.View
                key={item.id}
                style={{
                  ...(stepMode ? { minHeight: ROW_HEIGHT, paddingVertical: space.sm } : { height: ROW_HEIGHT }),
                  flexDirection: "row",
                  alignItems: "center",
                  gap: space.sm,
                  borderBottomWidth: 1,
                  borderColor: isDrag ? p.accent : p.border,
                  backgroundColor: isDrag ? p.raised : p.bg,
                  borderRadius: isDrag ? radius.button : 0,
                  zIndex: isDrag ? 10 : 0,
                  elevation: isDrag ? 8 : 0,
                  transform: [{ translateY: isDrag ? dragY : offset }],
                }}
              >
                <AppText numberOfLines={stepMode ? undefined : 2} style={{ flex: 1, fontSize: ty.body, fontWeight: "600" }}>{item.name}</AppText>
                {stepMode ? <View style={{ flexDirection: "row", gap: space.sm }}>
                  <IconButton icon="arrowUp" label={t("prog.reorder.moveUp", { exercise: item.name })} disabled={busy || i === 0} onPress={() => step(item.id, -1)} />
                  <View style={{ width: MIN_TOUCH, transform: [{ rotate: "180deg" }] }}>
                    <IconButton icon="arrowUp" label={t("prog.reorder.moveDown", { exercise: item.name })} disabled={busy || i === order.length - 1} onPress={() => step(item.id, 1)} />
                  </View>
                </View> : <DragHandle item={item} index={i} count={order.length} disabled={busy} begin={begin} move={move} end={end} cancel={clearDrag} step={step} />}
              </Animated.View>
            );
          })}
          {inlineFooter ? <View style={{ marginTop: space.lg, gap: space.sm }}>{footer}</View> : null}
        </ScrollView>
        {!inlineFooter ? <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: insets.bottom + space.md, borderTopWidth: 1, borderColor: p.border, gap: space.sm }}>
          {footer}
        </View> : null}
      </View>
    </Modal>
  );
}
