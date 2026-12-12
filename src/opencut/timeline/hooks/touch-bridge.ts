/**
 * The timeline's drag controllers (move and trim clips, scrub the playhead, keyframes) listen to mouse events, and a finger
 * drag on a touchscreen produces none of them: it scrolls the page instead. This turns a one-finger touch that STARTS on a
 * marked drag target (`data-touch-drag`) into the matching mouse events, so the same controllers run unchanged.
 * Touches that start anywhere else are left alone and scroll as usual. Pure helpers are exported for tests.
 */

/** A finger that moves less than this many pixels is a tap, which becomes a click. */
export const TAP_SLOP_PX = 8;

export type PointLike = { clientX: number; clientY: number; screenX?: number; screenY?: number };

export function mouseInit(point: PointLike, type: 'mousedown' | 'mousemove' | 'mouseup' | 'click'): MouseEventInit {
  return {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX: point.clientX,
    clientY: point.clientY,
    screenX: point.screenX ?? point.clientX,
    screenY: point.screenY ?? point.clientY,
    button: 0,
    buttons: type === 'mouseup' || type === 'click' ? 0 : 1,
  };
}

export const isTap = (from: PointLike, to: PointLike): boolean => Math.hypot(to.clientX - from.clientX, to.clientY - from.clientY) < TAP_SLOP_PX;

/** Finds the drag target a touch started on, if it is inside `root`. */
export function dragTargetOf(target: EventTarget | null, root: HTMLElement): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest<HTMLElement>('[data-touch-drag]');
  return el && root.contains(el) ? el : null;
}

/** Starts listening on `root`. Returns a function that stops. Browser only. */
export function installTouchBridge(root: HTMLElement): () => void {
  let active: { id: number; target: HTMLElement; start: PointLike; last: PointLike } | null = null;

  const fire = (el: EventTarget, type: 'mousedown' | 'mousemove' | 'mouseup' | 'click', p: PointLike) => {
    el.dispatchEvent(new MouseEvent(type, { ...mouseInit(p, type), view: window }));
  };
  const point = (t: Touch): PointLike => ({ clientX: t.clientX, clientY: t.clientY, screenX: t.screenX, screenY: t.screenY });

  const onStart = (e: TouchEvent) => {
    if (active || e.touches.length !== 1) return;
    const target = dragTargetOf(e.target, root);
    if (!target) return;
    const t = e.changedTouches[0];
    active = { id: t.identifier, target, start: point(t), last: point(t) };
    e.preventDefault(); // no scrolling and no duplicate emulated mouse events for this touch
    fire(target, 'mousedown', active.start);
  };
  const find = (e: TouchEvent) => (active ? Array.from(e.changedTouches).find((t) => t.identifier === active!.id) : undefined);
  const onMove = (e: TouchEvent) => {
    const t = find(e);
    if (!active || !t) return;
    e.preventDefault();
    active.last = point(t);
    fire(document, 'mousemove', active.last);
  };
  const onEnd = (e: TouchEvent) => {
    const t = find(e);
    if (!active || !t) return;
    const cur = active;
    active = null;
    const end = e.type === 'touchcancel' ? cur.last : point(t);
    fire(document, 'mouseup', end);
    if (e.type === 'touchend' && isTap(cur.start, end)) fire(cur.target, 'click', end);
  };

  const opts = { passive: false } as const;
  root.addEventListener('touchstart', onStart, opts);
  root.addEventListener('touchmove', onMove, opts);
  root.addEventListener('touchend', onEnd, opts);
  root.addEventListener('touchcancel', onEnd, opts);
  return () => {
    root.removeEventListener('touchstart', onStart);
    root.removeEventListener('touchmove', onMove);
    root.removeEventListener('touchend', onEnd);
    root.removeEventListener('touchcancel', onEnd);
    if (active) fire(document, 'mouseup', active.last);
    active = null;
  };
}
