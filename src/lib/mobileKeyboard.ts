import { useEffect, useRef, useState, type RefObject } from 'react';

const NON_KEYBOARD_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'date',
  'datetime-local',
  'file',
  'hidden',
  'image',
  'month',
  'radio',
  'range',
  'reset',
  'submit',
  'time',
  'week',
]);

export interface MobileKeyboardSnapshot {
  isKeyboardOpen: boolean;
  /** Extra height (px) where the layout viewport extends behind the visual keyboard (non-zero on resizes-visual). */
  keyboardOverlapPx: number;
  /** Detected keyboard height (px) across both resizes-content and resizes-visual browsers. */
  keyboardHeightPx: number;
  /** Current visual viewport height (px) available above the software keyboard. */
  viewportHeightPx: number;
  /** Current visual viewport top offset (px) when mobile browsers pan the viewport. */
  viewportOffsetTopPx: number;
}

export interface UseMobileKeyboardOptions {
  /** Optional ref to a specific textarea/input (or container holding one) to auto-scroll into view when the keyboard opens/resizes. */
  activeElementRef?: RefObject<HTMLElement | null>;
  /** Enable automatic scrolling of the active textarea/input when the keyboard opens or viewport resizes (default: true). */
  autoScrollActiveField?: boolean;
  /** Optional callback fired whenever keyboard open state or dimensions change. */
  onKeyboardOpenChange?: (snapshot: MobileKeyboardSnapshot) => void;
}

export interface KeyboardMetricsInput {
  innerWidth: number;
  innerHeight: number;
  visualViewportHeight?: number | null;
  visualViewportOffsetTop?: number | null;
  baselineHeight: number;
  textFocused: boolean;
}

export function computeKeyboardMetrics(input: KeyboardMetricsInput): MobileKeyboardSnapshot {
  const vvHeight =
    typeof input.visualViewportHeight === 'number' && Number.isFinite(input.visualViewportHeight)
      ? input.visualViewportHeight
      : input.innerHeight;
  const vvOffsetTop =
    typeof input.visualViewportOffsetTop === 'number' && Number.isFinite(input.visualViewportOffsetTop)
      ? input.visualViewportOffsetTop
      : 0;

  const rawShrink = Math.max(0, Math.round(input.baselineHeight - vvHeight));
  const unadjustedOverlap = Math.max(0, Math.round(input.innerHeight - vvHeight - vvOffsetTop));
  const keyboardHeightPx = Math.max(rawShrink, unadjustedOverlap);
  const isCompactViewport = input.innerWidth < 1024;
  const viewportKeyboardOpen = rawShrink > 135 || unadjustedOverlap > 120;
  const isKeyboardOpen = viewportKeyboardOpen || (isCompactViewport && input.textFocused);

  return {
    isKeyboardOpen,
    keyboardOverlapPx: unadjustedOverlap,
    keyboardHeightPx,
    viewportHeightPx: Math.max(180, Math.round(vvHeight)),
    viewportOffsetTopPx: Math.max(0, Math.round(vvOffsetTop)),
  };
}

export function isTextEntryElement(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') {
    return !(el as HTMLTextAreaElement).disabled && !(el as HTMLTextAreaElement).readOnly;
  }
  if (el.tagName === 'INPUT') {
    const input = el as HTMLInputElement;
    if (input.disabled || input.readOnly) return false;
    const type = (input.type || 'text').toLowerCase();
    return !NON_KEYBOARD_INPUT_TYPES.has(type);
  }
  return false;
}

function findScrollableAncestors(el: HTMLElement): HTMLElement[] {
  const ancestors: HTMLElement[] = [];
  let parent = el.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const style = window.getComputedStyle(parent);
    const overflowY = style.overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      parent.scrollHeight > parent.clientHeight + 2
    ) {
      ancestors.push(parent);
    }
    parent = parent.parentElement;
  }
  return ancestors;
}

/**
 * Computes the vertical target band [top, bottom] within the element that must remain visible
 * above the software keyboard. For tall or multiline textareas, keeps the active caret region visible.
 */
function getElementFocusBand(
  el: HTMLElement,
  rect: DOMRect,
  availableHeight: number
): { top: number; bottom: number } {
  if (el.tagName !== 'TEXTAREA') {
    return { top: rect.top, bottom: rect.bottom };
  }

  const textarea = el as HTMLTextAreaElement;
  if (rect.height <= availableHeight) {
    return { top: rect.top, bottom: rect.bottom };
  }

  const value = textarea.value || '';
  const selectionEnd =
    typeof textarea.selectionEnd === 'number' ? textarea.selectionEnd : value.length;
  const style = window.getComputedStyle(textarea);
  const fontSize = parseFloat(style.fontSize) || 14;
  const lineHeight = parseFloat(style.lineHeight) || fontSize * 1.45;
  const paddingTop = parseFloat(style.paddingTop) || 0;
  const beforeCaret = value.slice(0, selectionEnd);
  const explicitLinesBefore = beforeCaret.split('\n').length - 1;
  const charRatio = value.length > 0 ? selectionEnd / value.length : 1;

  const estimatedContentY =
    textarea.scrollHeight > textarea.clientHeight + 4
      ? charRatio * textarea.scrollHeight
      : Math.max(
          paddingTop + explicitLinesBefore * lineHeight,
          paddingTop + charRatio * Math.max(textarea.clientHeight - paddingTop, lineHeight)
        );

  const caretOffsetInBox = Math.min(
    Math.max(paddingTop, estimatedContentY - textarea.scrollTop),
    Math.max(paddingTop + lineHeight, rect.height - 12)
  );

  return {
    top: rect.top + Math.max(0, caretOffsetInBox - lineHeight * 1.5),
    bottom: rect.top + Math.min(rect.height, caretOffsetInBox + lineHeight * 1.5),
  };
}

export function scrollFocusedFieldIntoView(
  el: HTMLElement,
  options?: { behavior?: ScrollBehavior }
): void {
  if (typeof window === 'undefined' || !el.isConnected) return;
  const behavior: ScrollBehavior = options?.behavior ?? 'smooth';
  const vv = window.visualViewport;
  const vvTop = vv?.offsetTop ?? 0;
  const vvHeight = vv?.height ?? window.innerHeight;

  const insideFixedOverlay = Boolean(el.closest('.fixed.inset-0'));
  const headerEl = insideFixedOverlay ? null : document.querySelector('header[data-echo-header]');
  const headerRect = headerEl ? headerEl.getBoundingClientRect() : null;
  const headerBottom =
    headerRect && headerRect.height > 0 && headerRect.bottom > 0 && headerRect.bottom < 140
      ? headerRect.bottom
      : 0;

  const safeTop = Math.max(vvTop, headerBottom) + 12;
  const safeBottom = vvTop + vvHeight - 20;
  const availableHeight = safeBottom - safeTop;
  if (availableHeight <= 24) return;

  const rect = el.getBoundingClientRect();
  let { top: bandTop, bottom: bandBottom } = getElementFocusBand(el, rect, availableHeight);
  if (bandTop >= safeTop && bandBottom <= safeBottom) {
    return;
  }

  const computeDelta = (top: number, bottom: number, minTop: number, maxBottom: number): number => {
    if (bottom - top > maxBottom - minTop) {
      return top - minTop;
    }
    if (bottom > maxBottom) {
      return bottom - maxBottom + 12;
    }
    if (top < minTop) {
      return top - minTop - 8;
    }
    return 0;
  };

  const scrollAncestors = findScrollableAncestors(el);
  for (const container of scrollAncestors) {
    const parentRect = container.getBoundingClientRect();
    const containerTop = Math.max(safeTop, parentRect.top + 8);
    const containerBottom = Math.min(safeBottom, parentRect.bottom - 8);
    if (containerBottom <= containerTop + 20) continue;

    const needed = computeDelta(bandTop, bandBottom, containerTop, containerBottom);
    if (Math.abs(needed) <= 2) continue;

    let applied = 0;
    if (needed > 0) {
      const maxDown = Math.max(0, container.scrollHeight - container.clientHeight - container.scrollTop);
      applied = Math.min(needed, maxDown);
    } else {
      const maxUp = Math.max(0, container.scrollTop);
      applied = -Math.min(Math.abs(needed), maxUp);
    }

    if (Math.abs(applied) > 1) {
      container.scrollBy({ top: applied, behavior });
      bandTop -= applied;
      bandBottom -= applied;
    }

    if (bandTop >= safeTop && bandBottom <= safeBottom) {
      return;
    }
  }

  if (insideFixedOverlay) {
    return;
  }

  const windowDelta = computeDelta(bandTop, bandBottom, safeTop, safeBottom);
  if (Math.abs(windowDelta) > 2) {
    window.scrollBy({ top: windowDelta, behavior });
  }
}

const INITIAL_HEIGHT = typeof window !== 'undefined' ? window.innerHeight : 800;

let currentSnapshot: MobileKeyboardSnapshot = {
  isKeyboardOpen: false,
  keyboardOverlapPx: 0,
  keyboardHeightPx: 0,
  viewportHeightPx: INITIAL_HEIGHT,
  viewportOffsetTopPx: 0,
};
const listeners = new Set<(snap: MobileKeyboardSnapshot) => void>();
let activeSubscribers = 0;
let teardownManager: (() => void) | null = null;

function notifyListeners(next: MobileKeyboardSnapshot): void {
  if (
    next.isKeyboardOpen === currentSnapshot.isKeyboardOpen &&
    next.keyboardOverlapPx === currentSnapshot.keyboardOverlapPx &&
    next.keyboardHeightPx === currentSnapshot.keyboardHeightPx &&
    next.viewportHeightPx === currentSnapshot.viewportHeightPx &&
    next.viewportOffsetTopPx === currentSnapshot.viewportOffsetTopPx
  ) {
    return;
  }
  currentSnapshot = next;
  for (const listener of listeners) {
    listener(next);
  }
}

function applyKeyboardCssVars(snapshot: MobileKeyboardSnapshot): void {
  const root = document.documentElement;
  root.style.setProperty('--echo-keyboard-inset', `${snapshot.keyboardOverlapPx}px`);
  root.style.setProperty('--echo-keyboard-height', `${snapshot.keyboardHeightPx}px`);
  root.style.setProperty('--echo-viewport-height', `${snapshot.viewportHeightPx}px`);
  root.style.setProperty('--echo-viewport-offset-top', `${snapshot.viewportOffsetTopPx}px`);
  if (snapshot.isKeyboardOpen) {
    root.setAttribute('data-echo-keyboard-open', 'true');
  } else {
    root.removeAttribute('data-echo-keyboard-open');
  }
}

function attachGlobalKeyboardManager(): () => void {
  let baselineHeight = window.visualViewport?.height || window.innerHeight;
  let lastWidth = window.innerWidth;
  let textFocused = isTextEntryElement(document.activeElement);
  let blurTimer: number | null = null;
  let inputRaf: number | null = null;
  let scrollTimers: number[] = [];

  const clearScrollTimers = () => {
    for (const t of scrollTimers) window.clearTimeout(t);
    scrollTimers = [];
  };

  const scheduleEnsureVisible = (delays: number[] = [80, 220, 420]) => {
    clearScrollTimers();
    window.requestAnimationFrame(() => {
      const active = document.activeElement;
      if (isTextEntryElement(active)) {
        scrollFocusedFieldIntoView(active, { behavior: 'auto' });
      }
    });
    for (const delay of delays) {
      const t = window.setTimeout(() => {
        const active = document.activeElement;
        if (isTextEntryElement(active)) {
          scrollFocusedFieldIntoView(active, {
            behavior: delay >= 360 ? 'smooth' : 'auto',
          });
        }
      }, delay);
      scrollTimers.push(t);
    }
  };

  const syncState = () => {
    const vv = window.visualViewport;
    const currentWidth = window.innerWidth;
    const innerHeight = window.innerHeight;
    const vvHeight = vv?.height ?? innerHeight;
    const vvOffsetTop = vv?.offsetTop ?? 0;
    const isCompactViewport = currentWidth < 1024;

    if (Math.abs(currentWidth - lastWidth) > 60) {
      lastWidth = currentWidth;
      baselineHeight = Math.max(vvHeight, innerHeight);
    } else if (!textFocused) {
      if (!isCompactViewport) {
        baselineHeight = vvHeight;
      } else if (vvHeight > baselineHeight) {
        baselineHeight = vvHeight;
      }
    }

    const next = computeKeyboardMetrics({
      innerWidth: currentWidth,
      innerHeight,
      visualViewportHeight: vvHeight,
      visualViewportOffsetTop: vvOffsetTop,
      baselineHeight,
      textFocused,
    });

    applyKeyboardCssVars(next);
    notifyListeners(next);
  };

  const onFocusIn = (e: FocusEvent) => {
    if (blurTimer) {
      window.clearTimeout(blurTimer);
      blurTimer = null;
    }
    const target = e.target instanceof Element ? e.target : document.activeElement;
    if (isTextEntryElement(target)) {
      textFocused = true;
      syncState();
      scheduleEnsureVisible([90, 240, 420]);
    }
  };

  const onFocusOut = () => {
    if (blurTimer) window.clearTimeout(blurTimer);
    blurTimer = window.setTimeout(() => {
      textFocused = isTextEntryElement(document.activeElement);
      syncState();
    }, 90);
  };

  const onInput = (e: Event) => {
    const target = e.target instanceof Element ? e.target : document.activeElement;
    if (!isTextEntryElement(target)) return;
    if (target.tagName !== 'TEXTAREA' && !target.isContentEditable) return;
    if (inputRaf !== null) window.cancelAnimationFrame(inputRaf);
    inputRaf = window.requestAnimationFrame(() => {
      inputRaf = null;
      if (isTextEntryElement(document.activeElement)) {
        scrollFocusedFieldIntoView(document.activeElement, { behavior: 'auto' });
      }
    });
  };

  const onViewportChange = () => {
    syncState();
    if (isTextEntryElement(document.activeElement)) {
      scheduleEnsureVisible([90, 260]);
    }
  };

  document.addEventListener('focusin', onFocusIn, true);
  document.addEventListener('focusout', onFocusOut, true);
  document.addEventListener('input', onInput, true);
  window.addEventListener('resize', onViewportChange);
  window.visualViewport?.addEventListener('resize', onViewportChange);
  window.visualViewport?.addEventListener('scroll', onViewportChange);
  syncState();

  return () => {
    if (blurTimer) window.clearTimeout(blurTimer);
    if (inputRaf !== null) window.cancelAnimationFrame(inputRaf);
    clearScrollTimers();
    document.removeEventListener('focusin', onFocusIn, true);
    document.removeEventListener('focusout', onFocusOut, true);
    document.removeEventListener('input', onInput, true);
    window.removeEventListener('resize', onViewportChange);
    window.visualViewport?.removeEventListener('resize', onViewportChange);
    window.visualViewport?.removeEventListener('scroll', onViewportChange);
    const root = document.documentElement;
    root.style.removeProperty('--echo-keyboard-inset');
    root.style.removeProperty('--echo-keyboard-height');
    root.style.removeProperty('--echo-viewport-height');
    root.style.removeProperty('--echo-viewport-offset-top');
    root.removeAttribute('data-echo-keyboard-open');
  };
}

export function useMobileKeyboardState(
  options?: UseMobileKeyboardOptions
): MobileKeyboardSnapshot {
  const [snapshot, setSnapshot] = useState<MobileKeyboardSnapshot>(currentSnapshot);
  const callbackRef = useRef(options?.onKeyboardOpenChange);
  callbackRef.current = options?.onKeyboardOpenChange;

  const autoScrollActiveField = options?.autoScrollActiveField ?? true;
  const activeElementRef = options?.activeElementRef;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (activeSubscribers === 0 && !teardownManager) {
      teardownManager = attachGlobalKeyboardManager();
    }
    activeSubscribers += 1;
    listeners.add(setSnapshot);
    setSnapshot(currentSnapshot);

    return () => {
      listeners.delete(setSnapshot);
      activeSubscribers = Math.max(0, activeSubscribers - 1);
      if (activeSubscribers === 0 && teardownManager) {
        teardownManager();
        teardownManager = null;
      }
    };
  }, []);

  useEffect(() => {
    callbackRef.current?.(snapshot);
  }, [snapshot]);

  useEffect(() => {
    if (!autoScrollActiveField || !snapshot.isKeyboardOpen) return;
    const target = activeElementRef?.current;
    if (!target || !target.isConnected) return;

    const focusedEl =
      isTextEntryElement(target) && document.activeElement === target
        ? target
        : target.contains(document.activeElement) && isTextEntryElement(document.activeElement)
          ? document.activeElement
          : null;

    if (!focusedEl) return;

    const raf = window.requestAnimationFrame(() => {
      scrollFocusedFieldIntoView(focusedEl, { behavior: 'smooth' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [
    activeElementRef,
    autoScrollActiveField,
    snapshot.isKeyboardOpen,
    snapshot.viewportHeightPx,
    snapshot.keyboardOverlapPx,
  ]);

  return snapshot;
}
