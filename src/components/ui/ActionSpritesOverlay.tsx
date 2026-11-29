import { useEffect, useRef } from "react";
import {
  subscribeActionSprites,
  type ActionSpriteEvent,
} from "@/lib/actionSprites";
import { DEFAULT_ACCENT_HEX, normalizeAccentHex } from "@/store/preferencesStore";

type ParticleShape = "dot" | "sparkle" | "orb";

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
  delay: number;
  life: number;
  maxLife: number;
  shape: ParticleShape;
  color: string;
  twinkle?: boolean;
}

interface Ring {
  x: number;
  y: number;
  startR: number;
  endR: number;
  delay: number;
  life: number;
  maxLife: number;
  color: string;
  mode: "circle" | "halo";
}

const MAX_PARTICLES = 40;
const MAX_RINGS = 8;
const PIN_COLORS = ["#f59e0b", "#fbbf24", "#fde68a"] as const;
const PIN_RING_COLOR = "#f59e0b";

function mixHexWithWhite(hex: string, amount: number): string {
  const normalized = normalizeAccentHex(hex) ?? DEFAULT_ACCENT_HEX;
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  const mix = (channel: number) =>
    Math.round(channel + (255 - channel) * amount)
      .toString(16)
      .padStart(2, "0");
  return `#${mix(r)}${mix(g)}${mix(b)}`;
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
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

function drawOrb(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, color);
  grad.addColorStop(0.55, color);
  grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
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

    const pushRing = (ring: Ring) => {
      if (rings.length >= MAX_RINGS) {
        rings.shift();
      }
      rings.push(ring);
    };

    const spawnBurst = ({ kind, x, y, color }: ActionSpriteEvent) => {
      if (kind === "self-uncheck") {
        const baseColor = normalizeAccentHex(color ?? "") ?? DEFAULT_ACCENT_HEX;
        const softTint = mixHexWithWhite(baseColor, 0.72);

        pushRing({
          x,
          y,
          startR: 15,
          endR: 3,
          delay: 0,
          life: 0,
          maxLife: reducedMotion ? 0.18 : 0.28,
          color: "rgba(255, 255, 255, 0.85)",
          mode: "circle",
        });

        if (reducedMotion) {
          startLoop();
          return;
        }

        for (let i = 0; i < 5; i++) {
          const angle = (Math.PI * 2 * i) / 5 + randomBetween(-0.25, 0.25);
          const speed = randomBetween(14, 28);
          pushParticle({
            x: x + Math.cos(angle) * 4,
            y: y + Math.sin(angle) * 4,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            drag: 0.9,
            gravity: 22,
            size: randomBetween(1.4, 2.2),
            angle: 0,
            spin: 0,
            delay: 0,
            life: 0,
            maxLife: randomBetween(0.24, 0.36),
            shape: "dot",
            color: i % 2 === 0 ? "#ffffff" : softTint,
          });
        }

        startLoop();
        return;
      }

      if (kind === "self-check") {
        const baseColor = normalizeAccentHex(color ?? "") ?? DEFAULT_ACCENT_HEX;
        const lightAccent = mixHexWithWhite(baseColor, 0.62);
        const softWhite = "#ffffff";

        // Two staggered crisp ripples around the checkmark
        pushRing({
          x,
          y,
          startR: 5,
          endR: 19,
          delay: 0,
          life: 0,
          maxLife: reducedMotion ? 0.24 : 0.38,
          color: softWhite,
          mode: "circle",
        });
        pushRing({
          x,
          y,
          startR: 4,
          endR: 14,
          delay: reducedMotion ? 0 : 0.08,
          life: 0,
          maxLife: reducedMotion ? 0.2 : 0.34,
          color: lightAccent,
          mode: "circle",
        });

        if (reducedMotion) {
          startLoop();
          return;
        }

        // 6 jewel-like twinkling stars blooming in place around the badge
        const twinkleCount = 6;
        for (let i = 0; i < twinkleCount; i++) {
          const angle = (Math.PI * 2 * i) / twinkleCount + randomBetween(-0.22, 0.22);
          const dist = randomBetween(8, 13);
          const speed = randomBetween(8, 16);

          pushParticle({
            x: x + Math.cos(angle) * dist,
            y: y + Math.sin(angle) * dist,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            drag: 0.92,
            gravity: 0,
            size: randomBetween(3.0, 4.4),
            angle: randomBetween(0, Math.PI * 0.25),
            spin: randomBetween(-1.2, 1.2),
            delay: (i % 3) * 0.045,
            life: 0,
            maxLife: randomBetween(0.38, 0.52),
            shape: "sparkle",
            color: i % 2 === 0 ? softWhite : lightAccent,
            twinkle: true,
          });
        }

        startLoop();
        return;
      }

      pushRing({
        x,
        y,
        startR: 6,
        endR: 23,
        delay: 0,
        life: 0,
        maxLife: reducedMotion ? 0.22 : 0.34,
        color: PIN_RING_COLOR,
        mode: "circle",
      });

      if (reducedMotion) {
        startLoop();
        return;
      }

      const count = 8;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + randomBetween(-0.18, 0.18);
        const speed = randomBetween(46, 86);
        const isSparkle = i % 2 === 0;

        pushParticle({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: 0.9,
          gravity: 28,
          size: isSparkle ? randomBetween(3.6, 5.0) : randomBetween(1.8, 2.6),
          angle: 0,
          spin: isSparkle ? randomBetween(-2.4, 2.4) : 0,
          delay: 0,
          life: 0,
          maxLife: randomBetween(0.36, 0.48),
          shape: isSparkle ? "sparkle" : "dot",
          color: PIN_COLORS[i % PIN_COLORS.length],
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
        if (ring.delay > 0) {
          ring.delay -= dt;
          continue;
        }
        ring.life += dt;
        if (ring.life >= ring.maxLife) {
          rings.splice(i, 1);
          continue;
        }
        const t = ring.life / ring.maxLife;
        const ease = 1 - Math.pow(1 - t, 3);
        const r = ring.startR + (ring.endR - ring.startR) * ease;
        if (ring.mode === "halo") {
          ctx.globalAlpha = (1 - t) * 0.36;
          drawOrb(ctx, ring.x, ring.y, r, ring.color);
        } else {
          ctx.globalAlpha = (1 - t) * 0.55;
          ctx.strokeStyle = ring.color;
          ctx.lineWidth = Math.max(0.6, 2.0 * (1 - t));
          ctx.beginPath();
          ctx.arc(ring.x, ring.y, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      const frameDragFactor = dt * 60;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        if (p.delay > 0) {
          p.delay -= dt;
          continue;
        }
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
        const alpha = p.twinkle
          ? Math.sin(t * Math.PI)
          : t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
        const scale = p.twinkle
          ? 0.35 + Math.sin(t * Math.PI) * 0.75
          : t < 0.2 ? 0.78 + (t / 0.2) * 0.22 : 1 - (t - 0.2) * 0.4;

        ctx.globalAlpha = Math.max(0, alpha * 0.92);
        ctx.fillStyle = p.color;

        if (p.shape === "dot") {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * scale, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === "orb") {
          drawOrb(ctx, p.x, p.y, p.size * scale, p.color);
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
