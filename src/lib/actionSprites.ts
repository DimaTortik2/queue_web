export type ActionSpriteKind = "pin" | "self-check" | "self-uncheck";

export interface ActionSpriteEvent {
  kind: ActionSpriteKind;
  x: number;
  y: number;
  color?: string;
}

type Listener = (event: ActionSpriteEvent) => void;

const listeners = new Set<Listener>();

export function subscribeActionSprites(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function triggerActionSprite(
  kind: ActionSpriteKind,
  target?: HTMLElement | { x: number; y: number } | null,
  options?: { color?: string }
) {
  if (typeof window === "undefined" || document.hidden) return;
  if (listeners.size === 0 || !target) return;

  let x = 0;
  let y = 0;

  if (target instanceof HTMLElement) {
    const rect = target.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    x = rect.left + rect.width * 0.5;
    y = rect.top + rect.height * 0.5;
  } else {
    x = target.x;
    y = target.y;
  }

  const event: ActionSpriteEvent = { kind, x, y, color: options?.color };
  listeners.forEach((listener) => listener(event));
}
