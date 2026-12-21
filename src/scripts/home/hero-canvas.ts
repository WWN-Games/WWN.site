/* ============================================================================
   WWN — canvas-сцена hero: звёздное небо, дрейфующие частицы и сборка
   логотипа WWN в Aurora-палитре. Источник точек — public/img/brand/logo.svg.

   Возможности и ограничения:
   - Canvas 2D без зависимостей; DPR ≤ 2;
   - пауза, когда hero вне экрана или вкладка скрыта;
   - prefers-reduced-motion и Data Saver — статичный собранный кадр;
   - на узких экранах меньше частиц (каждая вторая точка);
   - полная очистка на astro:before-swap (RAF, наблюдатели, слушатели).
   ============================================================================ */

const CYCLE = 12;
const TAU = Math.PI * 2;
const STATIC_T = 0.55;

interface LogoPoint {
  /** Нормализованные координаты в системе 900×263. */
  x: number;
  y: number;
  color: string;
}

interface Particle {
  color: string;
  tx: number;
  ty: number;
  sx: number;
  sy: number;
  size: number;
  phase: number;
  amp: number;
  k: number;
  delay: number;
}

interface Star {
  x: number;
  y: number;
  r: number;
  big: boolean;
  color: string;
  phase: number;
  k: number;
}

const ease = (value: number): number => {
  const x = Math.max(0, Math.min(1, value));
  return x * x * x * (x * (x * 6 - 15) + 10);
};

/** Осветляет цвет частицы для тёмного фона (как в исходной анимации). */
const lift = (value: number, target: number): number => Math.round(value + (target - value) * 0.3);

const random = Math.random;

function loadLogoPoints(src: string): Promise<LogoPoint[]> {
  return new Promise((resolve) => {
    if (!src) {
      resolve([]);
      return;
    }
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      const offscreen = document.createElement("canvas");
      offscreen.width = 900;
      offscreen.height = 263;
      const offCtx = offscreen.getContext("2d", { willReadFrequently: true });
      if (!offCtx) {
        resolve([]);
        return;
      }
      offCtx.drawImage(image, 0, 0, 900, 263);
      const pixels = offCtx.getImageData(0, 0, 900, 263).data;
      const points: LogoPoint[] = [];
      for (let y = 1; y < 263; y += 5) {
        for (let x = 1; x < 900; x += 5) {
          const index = (y * 900 + x) * 4;
          const alpha = pixels[index + 3] ?? 0;
          if (alpha <= 110) continue;
          const r = lift(pixels[index] ?? 0, 190);
          const g = lift(pixels[index + 1] ?? 0, 220);
          const b = lift(pixels[index + 2] ?? 0, 255);
          points.push({ x, y, color: `rgb(${r},${g},${b})` });
        }
      }
      resolve(points);
    };
    image.onerror = () => resolve([]);
    image.src = src;
  });
}

function setupHeroCanvas(canvas: HTMLCanvasElement): (() => void) | null {
  const hero = canvas.closest<HTMLElement>(".hero");
  if (!hero) return null;
  const context = canvas.getContext("2d");
  if (!context) return null;

  const stage = hero.querySelector<HTMLElement>(".hero__stage");
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  ).connection;
  const saveData =
    connection?.saveData === true ||
    connection?.effectiveType === "slow-2g" ||
    connection?.effectiveType === "2g";

  let disposed = false;
  let raf = 0;
  let inView = true;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let logoPoints: LogoPoint[] = [];
  let particles: Particle[] = [];
  let stars: Star[] = [];
  let stageBounds: { left: number; top: number; right: number; bottom: number } | null = null;

  const reduced = (): boolean => motionQuery.matches || saveData;

  const targetOrigin = (): { left: number; top: number; scale: number } => {
    if (stageBounds) {
      const s = Math.min(
        ((stageBounds.right - stageBounds.left) * 0.96) / 900,
        ((stageBounds.bottom - stageBounds.top) * 0.9) / 263,
      );
      return {
        left: (stageBounds.left + stageBounds.right) / 2 - (900 * s) / 2,
        top: (stageBounds.top + stageBounds.bottom) / 2 - (263 * s) / 2,
        scale: s,
      };
    }
    // Запасной вариант для очень узких/нестандартных экранов: верхняя зона.
    const s = Math.min((width * 0.82) / 900, (height * 0.28) / 263);
    return { left: (width - 900 * s) / 2, top: height * 0.16, scale: s };
  };

  const buildScene = (): void => {
    const origin = targetOrigin();
    const stride = width < 700 ? 2 : 1;
    const selected = logoPoints.filter((_, index) => index % stride === 0);
    particles = selected.map((point) => ({
      color: point.color,
      tx: origin.left + point.x * origin.scale + (random() - 0.5) * 3,
      ty: origin.top + point.y * origin.scale + (random() - 0.5) * 3,
      sx: (point.x / 900 + (random() - 0.5) * 0.7) * width,
      sy: random() * height,
      size: Math.max(1.4, (2 + random() * 1.8) * Math.min(1, origin.scale + 0.3)),
      phase: random() * TAU,
      amp: 8 + random() * 26,
      k: random() < 0.5 ? 1 : 2,
      delay: random() * 0.08,
    }));

    const starCount = Math.min(520, Math.round((width * height) / 2600));
    const palette = ["#ffffff", "#cfe4ff", "#e0f2fe", "#f5d0fe"];
    stars = Array.from({ length: starCount }, () => {
      const big = random() < 0.04;
      return {
        x: random() * width,
        y: random() * height,
        r: big ? 1.3 + random() * 0.7 : 0.3 + random() * 0.8,
        big,
        color: palette[(random() * palette.length) | 0] ?? "#ffffff",
        phase: random() * TAU,
        k: 1 + ((random() * 4) | 0),
      };
    });
  };

  const resize = (): void => {
    width = hero.clientWidth;
    height = hero.clientHeight;
    if (!width || !height) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);

    const heroRect = hero.getBoundingClientRect();
    if (stage) {
      const rect = stage.getBoundingClientRect();
      if (rect.width >= 20 && rect.height >= 20) {
        stageBounds = {
          left: rect.left - heroRect.left,
          top: rect.top - heroRect.top,
          right: rect.right - heroRect.left,
          bottom: rect.bottom - heroRect.top,
        };
      } else {
        stageBounds = null;
      }
    }
    buildScene();
    drawFrame(reduced() ? STATIC_T : clock());
  };

  const drawSky = (t: number): void => {
    for (const star of stars) {
      const glow = 0.55 + 0.4 * Math.sin(TAU * star.k * t + star.phase);
      context.globalAlpha = glow;
      context.fillStyle = star.color;
      context.beginPath();
      context.arc(star.x, star.y, star.r, 0, TAU);
      context.fill();
      if (star.big) {
        context.globalAlpha = glow * 0.32;
        context.fillRect(star.x - star.r * 4, star.y - 0.5, star.r * 8, 1);
        context.fillRect(star.x - 0.5, star.y - star.r * 4, 1, star.r * 8);
      }
    }
    for (const [start, startX, startY] of [
      [0.08, 0.72, 0.1],
      [0.56, 0.38, 0.06],
    ] as const) {
      const q = (t - start) / 0.09;
      if (q <= 0 || q >= 1) continue;
      const headX = startX * width - q * width * 0.25;
      const headY = startY * height + q * height * 0.22;
      const tail = context.createLinearGradient(
        headX,
        headY,
        headX + 110,
        headY - (110 * (height * 0.22)) / (width * 0.25),
      );
      tail.addColorStop(0, "rgba(255,255,255,0.95)");
      tail.addColorStop(1, "rgba(255,255,255,0)");
      context.globalAlpha = Math.sin(Math.PI * q);
      context.strokeStyle = tail;
      context.lineWidth = 1.6;
      context.beginPath();
      context.moveTo(headX, headY);
      context.lineTo(headX + 110, headY - (110 * (height * 0.22)) / (width * 0.25));
      context.stroke();
    }
  };

  const drawParticles = (t: number): void => {
    for (const particle of particles) {
      const assemble =
        ease((t - 0.14 - particle.delay) / 0.24) * (1 - ease((t - 0.68 - particle.delay) / 0.24));
      const angle = TAU * particle.k * t + particle.phase;
      const x0 = particle.sx + Math.cos(angle) * particle.amp;
      const y0 = particle.sy + Math.sin(angle) * particle.amp;
      const x = x0 + (particle.tx - x0) * assemble + Math.sin(TAU * 6 * t + particle.phase) * 0.8;
      const y = y0 + (particle.ty - y0) * assemble + Math.cos(TAU * 5 * t + particle.phase) * 0.8;

      let alpha = assemble + (1 - assemble) * 0.78;
      // Плавно приглушаем дрейфующие частицы в нижней зоне с текстом —
      // без прямоугольной подложки и резких границ.
      if (assemble < 0.5) {
        const textZone = Math.min(1, Math.max(0, (y - height * 0.42) / (height * 0.34)));
        alpha *= 1 - textZone * 0.45 * (1 - assemble * 2);
      }
      context.globalAlpha = Math.min(1, Math.max(0, alpha));
      context.fillStyle = particle.color;
      context.fillRect(x, y, particle.size, particle.size);
    }
  };

  const clock = (): number => ((performance.now() / 1000) % CYCLE) / CYCLE;

  const drawFrame = (t: number): void => {
    if (!width || !height) return;
    context.clearRect(0, 0, width, height);
    context.globalAlpha = 1;
    drawSky(t);
    if (particles.length) drawParticles(t);
    context.globalAlpha = 1;
  };

  const loop = (): void => {
    raf = 0;
    if (disposed || reduced() || !inView || document.hidden) return;
    drawFrame(clock());
    raf = requestAnimationFrame(loop);
  };

  const startLoop = (): void => {
    if (raf || disposed) return;
    raf = requestAnimationFrame(loop);
  };

  const stopLoop = (): void => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };

  const syncMotion = (): void => {
    if (reduced()) {
      stopLoop();
      drawFrame(STATIC_T);
      return;
    }
    if (inView && !document.hidden) startLoop();
    else stopLoop();
  };

  const onVisibility = (): void => {
    if (document.hidden) stopLoop();
    else syncMotion();
  };

  const onMotionChange = (): void => {
    syncMotion();
  };

  const resizeObserver =
    typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => resize()) : null;
  resizeObserver?.observe(hero);

  const intersectionObserver =
    typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver((entries) => {
          const entry = entries[0];
          inView = entry ? entry.isIntersecting : true;
          if (inView) syncMotion();
          else stopLoop();
        })
      : null;
  intersectionObserver?.observe(hero);

  document.addEventListener("visibilitychange", onVisibility);
  motionQuery.addEventListener("change", onMotionChange);
  window.addEventListener("resize", resize, { passive: true });

  resize();

  const logoSrc = canvas.dataset.logoSrc ?? "";
  void loadLogoPoints(logoSrc).then((points) => {
    if (disposed) return;
    logoPoints = points;
    buildScene();
    if (reduced()) drawFrame(STATIC_T);
    else if (inView && !document.hidden) startLoop();
  });

  if (!reduced()) syncMotion();
  else drawFrame(STATIC_T);

  return () => {
    disposed = true;
    stopLoop();
    resizeObserver?.disconnect();
    intersectionObserver?.disconnect();
    document.removeEventListener("visibilitychange", onVisibility);
    motionQuery.removeEventListener("change", onMotionChange);
    window.removeEventListener("resize", resize);
  };
}

let cleanup: (() => void) | null = null;

function initHeroCanvas(): void {
  const canvas = document.querySelector<HTMLCanvasElement>(".hero__canvas");
  if (!canvas || canvas.dataset.heroCanvasBound === "true") return;
  canvas.dataset.heroCanvasBound = "true";
  cleanup?.();
  cleanup = setupHeroCanvas(canvas);
}

document.addEventListener("astro:before-swap", () => {
  cleanup?.();
  cleanup = null;
});

document.addEventListener("astro:page-load", initHeroCanvas);

initHeroCanvas();
