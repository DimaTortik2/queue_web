export type ActionSpriteKind =
  | "pin"
  | "swapSent"
  | "swapAccepted";

export interface ActionSpriteEvent {
  kind: ActionSpriteKind;
  x: number;
  y: number;
}

type Listener = (event: ActionSpriteEvent) => void;

const listeners = new Set<Listener>();
let lastTap: { x: number; y: number; time: number } | null = null;
let trackingInitialized = false;

export function initActionSpritePointerTracking() {
  if (typeof window === "undefined" || trackingInitialized) return;
  trackingInitialized = true;

  const recordTap = (e: PointerEvent) => {
    if (e.clientX === 0 && e.clientY === 0) return;
    lastTap = { x: e.clientX, y: e.clientY, time: performance.now() };
  };

  window.addEventListener("pointerdown", recordTap, { capture: true, passive: true });
}

if (typeof window !== "undefined") {
  initActionSpritePointerTracking();
}

export function subscribeActionSprites(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function triggerActionSprite(
  kind: ActionSpriteKind,
  target?: HTMLElement | { x: number; y: number } | null
) {
  if (typeof window === "undefined" || document.hidden) return;
  if (listeners.size === 0) return;

  let x = window.innerWidth * 0.5;
  let y = window.innerHeight * 0.42;

  if (target instanceof HTMLElement) {
    const rect = target.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      x = rect.left + rect.width * 0.5;
      y = rect.top + rect.height * 0.5;
    }
  } else if (target && typeof target.x === "number" && typeof target.y === "number") {
    x = target.x;
    y = target.y;
  } else if (lastTap && performance.now() - lastTap.time < 3000) {
    x = lastTap.x;
    y = lastTap.y;
  }

  const event: ActionSpriteEvent = { kind, x, y };
  listeners.forEach((listener) => listener(event));
}
