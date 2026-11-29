import { useEffect, useRef } from "react";
import {
  subscribeActionSprites,
  type ActionSpriteEvent,
  type ActionSpriteKind,
} from "@/lib/actionSprites";

type ParticleShape = "dot" | "sparkle";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  drag: number;
  gravity: number;
  size: number;
  angle: number;
  spin: number;
  life: number;
  maxLife: number;
  shape: ParticleShape;
  color: string;
}

interface Ring {
  x: number;
  y: number;
  startR: number;
  endR: number;
  life: number;
  maxLife: number;
  color: string;
}

const MAX_PARTICLES = 48;
const MAX_RINGS = 8;

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function getPrimaryHsl(): { h: number; s: number; l: number } {
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue("--primary")
    .trim();
  const match = /^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%/.exec(raw);
  if (!match) return { h: 262, s: 83, l: 58 };
  return {
    h: Number(match[1]),
    s: Number(match[2]),
    l: Number(match[3]),
  };
}

function getPalette(kind: ActionSpriteKind): { colors: string[]; ringColor: string } {
  const isDark = document.documentElement.classList.contains("dark");
  const { h, s, l } = getPrimaryHsl();
  const primary = `hsl(${h} ${s}% ${l}%)`;
  const primaryBright = `hsl(${h} ${Math.min(s + 6, 96)}% ${Math.min(l + 18, 86)}%)`;
  const primaryDeep = `hsl(${h} ${Math.min(s + 10, 96)}% ${Math.max(l - 12, 36)}%)`;

  switch (kind) {
    case "pin":
      return {
        colors: ["#f59e0b", "#fbbf24", "#fde68a"],
        ringColor: "#f59e0b",
      };
    case "swapAccepted":
      return {
        colors: isDark ? ["#10b981", "#34d399", "#a7f3d0"] : ["#059669", "#10b981", "#34d399"],
        ringColor: isDark ? "#34d399" : "#10b981",
      };
    case "swapSent":
    default:
      return {
        colors: isDark ? [primary, primaryBright, "#ffffff"] : [primary, primaryDeep, primaryBright],
        ringColor: primary,
      };
  }
}

function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, angle: number) {
  const inner = r * 0.25;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(inner * 0.4, -inner * 0.4, r, 0);
  ctx.quadraticCurveTo(inner * 0.4, inner * 0.4, 0, r);
  ctx.quadraticCurveTo(-inner * 0.4, inner * 0.4, -r, 0);
  ctx.quadraticCurveTo(-inner * 0.4, -inner * 0.4, 0, -r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function ActionSpritesOverlay() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const particles: Particle[] = [];
    const rings: Ring[] = [];
    let rafId: number | null = null;
    let lastTime = 0;

    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = reducedMotionQuery.matches;
    const handleMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
    };
    reducedMotionQuery.addEventListener("change", handleMotionChange);

    const syncSize = () => {
      const nextWidth = canvas.clientWidth || window.innerWidth;
      const nextHeight = canvas.clientHeight || window.innerHeight;
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      if (nextWidth <= 0 || nextHeight <= 0) return;

      width = nextWidth;
      height = nextHeight;
      dpr = nextDpr;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    syncSize();
    const resizeObserver = new ResizeObserver(syncSize);
    resizeObserver.observe(canvas);

    const pushParticle = (p: Particle) => {
      if (particles.length >= MAX_PARTICLES) {
        particles.shift();
      }
      particles.push(p);
    };

    const spawnBurst = ({ kind, x, y }: ActionSpriteEvent) => {
      const { colors, ringColor } = getPalette(kind);

      if (rings.length >= MAX_RINGS) {
        rings.shift();
      }
      rings.push({
        x,
        y,
        startR: kind === "pin" ? 6 : 10,
        endR: kind === "pin" ? 23 : 34,
        life: 0,
        maxLife: reducedMotion ? 0.22 : 0.34,
        color: ringColor,
      });

      if (reducedMotion) {
        startLoop();
        return;
      }

      const count = kind === "pin" ? 8 : kind === "swapAccepted" ? 10 : 7;
      const baseSpeed = kind === "pin" ? [46, 86] : [58, 108];
      const baseAngleOffset = kind === "swapSent" ? -Math.PI * 0.28 : 0;
      const spread = kind === "swapSent" ? Math.PI * 0.95 : Math.PI * 2;

      for (let i = 0; i < count; i++) {
        const stepAngle =
          kind === "swapSent"
            ? baseAngleOffset - spread * 0.5 + (spread * (i + 0.5)) / count
            : (Math.PI * 2 * i) / count;
        const angle = stepAngle + randomBetween(-0.18, 0.18);
        const speed = randomBetween(baseSpeed[0], baseSpeed[1]);
        const isSparkle = i % 2 === 0;

        pushParticle({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: 0.9,
          gravity: kind === "swapSent" ? -12 : 28,
          size: isSparkle ? randomBetween(3.6, 5.0) : randomBetween(1.8, 2.6),
          angle: 0,
          spin: isSparkle ? randomBetween(-2.4, 2.4) : 0,
          life: 0,
          maxLife: randomBetween(0.36, 0.48),
          shape: isSparkle ? "sparkle" : "dot",
          color: colors[i % colors.length],
        });
      }

      startLoop();
    };

    const tick = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt > 0 ? rawDt : 0.016, 0.05);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      for (let i = rings.length - 1; i >= 0; i--) {
        const ring = rings[i];
        ring.life += dt;
        if (ring.life >= ring.maxLife) {
          rings.splice(i, 1);
          continue;
        }
        const t = ring.life / ring.maxLife;
        const ease = 1 - Math.pow(1 - t, 3);
        const r = ring.startR + (ring.endR - ring.startR) * ease;
        ctx.globalAlpha = (1 - t) * 0.55;
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = Math.max(0.6, 2.0 * (1 - t));
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      const frameDragFactor = dt * 60;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
          continue;
        }

        const drag = Math.pow(p.drag, frameDragFactor);
        p.vx *= drag;
        p.vy = p.vy * drag + p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        if (p.shape === "sparkle") {
          p.angle += p.spin * dt;
        }

        const t = p.life / p.maxLife;
        const alpha = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
        const scale = t < 0.2 ? 0.78 + (t / 0.2) * 0.22 : 1 - (t - 0.2) * 0.4;

        ctx.globalAlpha = Math.max(0, alpha * 0.95);
        ctx.fillStyle = p.color;

        if (p.shape === "dot") {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * scale, 0, Math.PI * 2);
          ctx.fill();
        } else {
          drawSparkle(ctx, p.x, p.y, p.size * scale, p.angle);
        }
      }

      ctx.globalAlpha = 1;

      if (particles.length > 0 || rings.length > 0) {
        rafId = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, width, height);
        rafId = null;
      }
    };

    const startLoop = () => {
      if (rafId !== null || document.hidden) return;
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    };

    const unsubscribe = subscribeActionSprites(spawnBurst);

    return () => {
      unsubscribe();
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      reducedMotionQuery.removeEventListener("change", handleMotionChange);
      resizeObserver.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-[60] pointer-events-none block w-full h-full"
    />
  );
}
