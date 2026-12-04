import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent,
} from 'react';

function isKeyboardFocus(target: EventTarget): boolean {
  if (!(target instanceof Element)) return false;
  try {
    return target.matches(':focus-visible');
  } catch {
    return true; // no :focus-visible support: pause to be safe
  }
}

/**
 * Calls `onExpire` `ms` after `token` becomes non-null (or changes). The
 * countdown pauses while keyboard focus or a mouse pointer is inside the
 * element the returned handlers are spread on, and restarts when they leave (or the element unmounts),
 * so keyboard and screen-reader users aren't rushed (WCAG 2.2.1). Touch taps
 * don't pause it: on phones a tapped button keeps focus, which would
 * otherwise stop the reset from ever happening.
 */
export function useTimedReset(token: unknown, ms: number, onExpire: () => void) {
  const focusInside = useRef(false);
  const hoverInside = useRef(false);
  const [paused, setPaused] = useState(false);
  const expire = useRef(onExpire);

  useEffect(() => {
    expire.current = onExpire;
  });

  useEffect(() => {
    if (token === null || token === undefined || paused) return;
    const timer = setTimeout(() => expire.current(), ms);
    return () => clearTimeout(timer);
  }, [token, paused, ms]);

  const update = () => setPaused(focusInside.current || hoverInside.current);

  /**
   * React fires no blur or pointerleave when the element unmounts under the
   * pointer or focus (Undo removes the toast), so forget both when it goes.
   */
  const ref = useCallback((element: HTMLElement | null) => {
    if (element) return;
    focusInside.current = false;
    hoverInside.current = false;
    setPaused(false);
  }, []);

  return {
    ref,
    onFocus: (event: FocusEvent<HTMLElement>) => {
      focusInside.current = isKeyboardFocus(event.target);
      update();
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      const next = event.relatedTarget;
      if (next instanceof Node && event.currentTarget.contains(next)) return;
      focusInside.current = false;
      update();
    },
    onPointerEnter: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'mouse') return;
      hoverInside.current = true;
      update();
    },
    onPointerLeave: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'mouse') return;
      hoverInside.current = false;
      update();
    },
  };
}
