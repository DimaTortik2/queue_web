import { useEffect, useRef, useState } from "react";

interface Flake {
  baseX: number;
  y: number;
  vy: number;
  drift: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  phase2: number;
  angle: number;
  spin: number;
  size: number;
  spriteIdx: number;
  rotates: boolean;
}

const SPRITE_SIZE = 48;
const DARK_ALPHAS = [0.34, 0.44, 0.52, 0.58] as const;
const LIGHT_ALPHAS = [0.4, 0.5, 0.58, 0.64] as const;

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function createFlake(width: number, height: number, randomY: boolean): Flake {
  const roll = Math.random();

  if (roll < 0.38) {
    // Distant crisp tiny snow grain
    const size = randomBetween(2.4, 3.6);
    return {
      baseX: Math.random() * width,
      y: randomY ? randomBetween(-size, height) : -size - Math.random() * 24,
      vy: randomBetween(15, 23),
      drift: randomBetween(-2.5, 2.5),
      swayAmp: randomBetween(5, 11),
      swayFreq: randomBetween(0.4, 0.75),
      phase: Math.random() * Math.PI * 2,
      phase2: Math.random() * Math.PI * 2,
      angle: 0,
      spin: 0,
      size,
      spriteIdx: 0,
      rotates: false,
    };
  }

  if (roll < 0.62) {
    // Small 6-ray starlet snowflake
    const size = randomBetween(7.5, 10.5);
    return {
      baseX: Math.random() * width,
      y: randomY ? randomBetween(-size, height) : -size - Math.random() * 24,
      vy: randomBetween(21, 31),
      drift: randomBetween(-3.2, 3.2),
      swayAmp: randomBetween(9, 17),
      swayFreq: randomBetween(0.5, 0.9),
      phase: Math.random() * Math.PI * 2,
      phase2: Math.random() * Math.PI * 2,
      angle: Math.random() * Math.PI * 2,
      spin: randomBetween(-0.45, 0.45),
      size,
      spriteIdx: 1,
      rotates: true,
    };
  }

  if (roll < 0.85) {
    // Midground classic 6-branch dendrite snowflake
    const size = randomBetween(9.5, 13);
    return {
      baseX: Math.random() * width,
      y: randomY ? randomBetween(-size, height) : -size - Math.random() * 24,
      vy: randomBetween(25, 36),
      drift: randomBetween(-3.8, 3.8),
      swayAmp: randomBetween(11, 20),
      swayFreq: randomBetween(0.55, 0.95),
      phase: Math.random() * Math.PI * 2,
      phase2: Math.random() * Math.PI * 2,
      angle: Math.random() * Math.PI * 2,
      spin: randomBetween(-0.4, 0.4),
      size,
      spriteIdx: 2,
      rotates: true,
    };
  }

  // Foreground detailed snowflake
  const size = randomBetween(11.5, 15);
  return {
    baseX: Math.random() * width,
    y: randomY ? randomBetween(-size, height) : -size - Math.random() * 24,
    vy: randomBetween(31, 42),
    drift: randomBetween(-4.5, 4.5),
    swayAmp: randomBetween(14, 24),
    swayFreq: randomBetween(0.5, 0.85),
    phase: Math.random() * Math.PI * 2,
    phase2: Math.random() * Math.PI * 2,
    angle: Math.random() * Math.PI * 2,
    spin: randomBetween(-0.32, 0.32),
    size,
    spriteIdx: 3,
    rotates: true,
  };
}

function drawCrispGrain(
  ctx: CanvasRenderingContext2D,
  rgb: string,
  alpha: number
) {
  const half = SPRITE_SIZE / 2;
  const radius = half * 0.72;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, radius);
  grad.addColorStop(0, `rgba(${rgb}, ${alpha})`);
  grad.addColorStop(0.72, `rgba(${rgb}, ${alpha})`);
  grad.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(half, half, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawCrystalSprite(
  ctx: CanvasRenderingContext2D,
  rgb: string,
  alpha: number,
  branches: 0 | 1 | 2
) {
  const half = SPRITE_SIZE / 2;
  const armLen = half * 0.82;

  ctx.save();
  ctx.translate(half, half);
  ctx.strokeStyle = `rgba(${rgb}, ${alpha})`;
  ctx.fillStyle = `rgba(${rgb}, ${alpha})`;
  ctx.lineCap = "round";
  ctx.lineWidth = branches === 0 ? 2.8 : branches === 1 ? 2.4 : 2.1;

  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -armLen);

    if (branches >= 1) {
      const b1 = -armLen * (branches === 1 ? 0.54 : 0.44);
      const b1Len = armLen * 0.3;
      ctx.moveTo(0, b1);
      ctx.lineTo(-b1Len * 0.78, b1 - b1Len * 0.64);
      ctx.moveTo(0, b1);
      ctx.lineTo(b1Len * 0.78, b1 - b1Len * 0.64);
    }

    if (branches === 2) {
      const b2 = -armLen * 0.74;
      const b2Len = armLen * 0.2;
      ctx.moveTo(0, b2);
      ctx.lineTo(-b2Len * 0.78, b2 - b2Len * 0.64);
      ctx.moveTo(0, b2);
      ctx.lineTo(b2Len * 0.78, b2 - b2Len * 0.64);
    }

    ctx.stroke();
    ctx.rotate(Math.PI / 3);
  }

  ctx.beginPath();
  ctx.arc(0, 0, branches === 0 ? 2.2 : 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function createSprites(isDark: boolean): HTMLCanvasElement[] {
  const alphas = isDark ? DARK_ALPHAS : LIGHT_ALPHAS;
  const rgb = isDark ? "245, 250, 255" : "78, 154, 240";

  return alphas.map((alpha, index) => {
    const offscreen = document.createElement("canvas");
    offscreen.width = SPRITE_SIZE;
    offscreen.height = SPRITE_SIZE;
    const octx = offscreen.getContext("2d");
    if (!octx) return offscreen;

    if (index === 0) {
      drawCrispGrain(octx, rgb, alpha);
    } else if (index === 1) {
      drawCrystalSprite(octx, rgb, alpha, 0);
    } else if (index === 2) {
      drawCrystalSprite(octx, rgb, alpha, 1);
    } else {
      drawCrystalSprite(octx, rgb, alpha, 2);
    }
    return offscreen;
  });
}

function getTargetFlakeCount(width: number, height: number): number {
  return Math.max(24, Math.min(50, Math.round((width * height) / 11800)));
}

export function SnowOverlay() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let flakes: Flake[] = [];
    let sprites = createSprites(document.documentElement.classList.contains("dark"));
    let rafId: number | null = null;
    let lastTime = performance.now();
    let elapsed = 0;

    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let motionScale = reducedMotionQuery.matches ? 0.45 : 1;

    const handleMotionChange = (e: MediaQueryListEvent) => {
      motionScale = e.matches ? 0.45 : 1;
    };
    reducedMotionQuery.addEventListener("change", handleMotionChange);

    const syncCanvasSize = () => {
      const nextWidth = canvas.clientWidth || window.innerWidth;
      const nextHeight = canvas.clientHeight || window.innerHeight;
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      if (nextWidth <= 0 || nextHeight <= 0) return;
      if (nextWidth === width && nextHeight === height && nextDpr === dpr) return;

      const prevWidth = width;
      const prevHeight = height;
      width = nextWidth;
      height = nextHeight;
      dpr = nextDpr;

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = getTargetFlakeCount(width, height);
      if (flakes.length === 0) {
        flakes = Array.from({ length: targetCount }, () => createFlake(width, height, true));
        flakes.sort((a, b) => Number(a.rotates) - Number(b.rotates));
        return;
      }

      if (prevWidth > 0 && prevHeight > 0 && (prevWidth !== width || prevHeight !== height)) {
        const scaleX = width / prevWidth;
        const scaleY = height / prevHeight;
        for (let i = 0; i < flakes.length; i++) {
          flakes[i].baseX *= scaleX;
          flakes[i].y *= scaleY;
        }
      }

      let countChanged = false;
      while (flakes.length < targetCount) {
        flakes.push(createFlake(width, height, true));
        countChanged = true;
      }
      if (flakes.length > targetCount) {
        flakes.length = targetCount;
        countChanged = true;
      }
      if (countChanged) {
        flakes.sort((a, b) => Number(a.rotates) - Number(b.rotates));
      }
    };

    syncCanvasSize();

    const themeObserver = new MutationObserver(() => {
      sprites = createSprites(document.documentElement.classList.contains("dark"));
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    const resizeObserver = new ResizeObserver(() => {
      syncCanvasSize();
    });
    resizeObserver.observe(canvas);

    const tick = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt > 0 ? rawDt : 0.016, 0.05) * motionScale;
      elapsed += dt;

      // Gentle slowly shifting global breeze so snow feels alive
      const windSpeed = Math.sin(elapsed * 0.16) * 5 + Math.sin(elapsed * 0.07) * 3;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      let identityActive = true;

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        const wave1 = Math.sin(elapsed * f.swayFreq + f.phase);
        const wave2 = Math.sin(elapsed * f.swayFreq * 1.85 + f.phase2);

        // Subtle lift modulation as flake flutters
        f.y += f.vy * (1 + 0.16 * wave1) * dt;
        f.baseX += (f.drift + windSpeed) * dt;

        const pad = f.size + f.swayAmp * 1.3;
        if (f.baseX > width + pad) {
          f.baseX = -pad;
        } else if (f.baseX < -pad) {
          f.baseX = width + pad;
        }

        if (f.y > height + f.size) {
          f.y = -f.size;
          f.baseX = Math.random() * width;
        }

        const x = f.baseX + wave1 * f.swayAmp + wave2 * (f.swayAmp * 0.28);
        const half = f.size * 0.5;

        if (f.rotates) {
          f.angle += (f.spin + wave1 * 0.15) * dt;
          const c = Math.cos(f.angle) * dpr;
          const s = Math.sin(f.angle) * dpr;
          ctx.setTransform(c, s, -s, c, x * dpr, f.y * dpr);
          ctx.drawImage(sprites[f.spriteIdx], -half, -half, f.size, f.size);
          identityActive = false;
        } else {
          if (!identityActive) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            identityActive = true;
          }
          ctx.drawImage(sprites[f.spriteIdx], x - half, f.y - half, f.size, f.size);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (rafId !== null || document.hidden) return;
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    startLoop();

    return () => {
      stopLoop();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      reducedMotionQuery.removeEventListener("change", handleMotionChange);
      themeObserver.disconnect();
      resizeObserver.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`fixed inset-0 z-30 pointer-events-none block w-full h-full transition-opacity duration-500 ${
        visible ? "opacity-100" : "opacity-0"
      }`}
    />
  );
}
