import { useEffect, useRef } from "react";
import {
  advanceRing,
  createRingSim,
  errorFlicker,
  fibreDepth,
  fibreHeat,
  fibreWidth,
  RIPPLE_LIFE,
  rippleAt,
  ringRadius,
  SILENT,
  smoothLevels,
  STATE_MOTION,
  type Interaction,
  type Levels,
  type RingState,
} from "@core/voice";

/** Loops in the bundle and points per loop. */
const LOOPS = 90;
const POINTS = 110;
const DEPTH_STOPS = 8;

type Rgb = [number, number, number];
const ORANGE: Rgb = [234, 88, 12];
const AMBER: Rgb = [245, 158, 11];
const WHITE: Rgb = [255, 241, 214];

const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const css = (c: Rgb, a: number) => `rgb(${c[0] | 0} ${c[1] | 0} ${c[2] | 0} / ${Math.max(0, Math.min(1, a)).toFixed(3)})`;
/** Heat 0-1: deep orange, amber, then warm white at the hottest crossings. */
const heat = (h: number): Rgb => (h < 0.75 ? mix(ORANGE, AMBER, h / 0.75) : mix(AMBER, WHITE, (h - 0.75) / 0.25));

/**
 * The glowing ring of the voice home, drawn on a canvas with the real ring maths from
 * packages/core (voice.ts): thin loops bent by shared waves, added together so crossings
 * burn toward amber, a comet while thinking, ripples while speaking, a flicker on error.
 * Decorative: the status line carries the meaning.
 */
export function Ring({ state, getLevels, interaction = "none", className }: { state: RingState; getLevels: () => Levels; interaction?: Interaction; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef({ state, getLevels, interaction });
  useEffect(() => {
    live.current = { state, getLevels, interaction };
  }, [state, getLevels, interaction]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

    let w = 1;
    let h = 1;
    let dpr = 1;
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = canvas.width = Math.max(1, Math.round(r.width * dpr));
      h = canvas.height = Math.max(1, Math.round(r.height * dpr));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const cos = new Float32Array(POINTS + 1);
    const sin = new Float32Array(POINTS + 1);
    for (let i = 0; i <= POINTS; i++) {
      cos[i] = Math.cos((i / POINTS) * Math.PI * 2);
      sin[i] = Math.sin((i / POINTS) * Math.PI * 2);
    }

    const sim = createRingSim(live.current.state);
    let levels: Levels = SILENT;
    let lastRaw = 0;
    let lastState = live.current.state;
    let errorAt = -1e9;
    let lastRipple = 0;
    const ripples: number[] = [];
    let last = performance.now();
    let frame = 0;

    const path = (loop: number, shape: Levels, cx: number, cy: number, radius: number) => {
      ctx.beginPath();
      for (let i = 0; i <= POINTS; i++) {
        const r = radius * ringRadius((i / POINTS) * Math.PI * 2 + sim.spin, loop, LOOPS, shape, sim);
        const x = cx + r * cos[i]!;
        const y = cy + r * sin[i]!;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };

    const draw = (now: number) => {
      const dt = Math.min(100, now - last);
      last = now;
      const { state: s, getLevels: read, interaction: touch } = live.current;
      const still = reduce.matches;
      if (s !== lastState) {
        if (s === "error") errorAt = now;
        lastState = s;
      }
      const target = s === "listening" || s === "speaking" ? read() : SILENT;
      levels = smoothLevels(levels, target, dt);
      const step = target.level - lastRaw;
      lastRaw = target.level;
      if (still) Object.assign(sim.motion, STATE_MOTION[s]);
      else advanceRing(sim, dt, s, touch);

      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.min(w, h) * 0.32;
      const dim = sim.motion.dim * (still ? 1 : errorFlicker(now - errorAt));
      const shape = still ? SILENT : levels;

      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, w, h);

      // A soft haze around the ring, dark in the middle.
      const glow = mix(ORANGE, AMBER, 0.2);
      const haze = ctx.createRadialGradient(cx, cy, radius * 0.55, cx, cy, radius * 1.6);
      haze.addColorStop(0, css(glow, 0));
      haze.addColorStop(0.36, css(glow, (0.03 + 0.1 * levels.low) * dim));
      haze.addColorStop(0.44, css(glow, (0.09 + 0.16 * levels.level) * dim));
      haze.addColorStop(1, css(glow, 0));
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, w, h);

      ctx.globalCompositeOperation = "lighter";
      ctx.lineJoin = "round";

      // Wide faint strokes under the fibres: the glow.
      const glowCol = mix(ORANGE, AMBER, 0.25 + 0.3 * levels.level);
      for (let g = 0; g < 4; g++) {
        path(Math.round((g / 3) * (LOOPS - 1)), shape, cx, cy, radius);
        ctx.strokeStyle = css(glowCol, (0.035 + 0.05 * levels.level) * dim * 0.5);
        ctx.lineWidth = 16 * dpr;
        ctx.stroke();
      }

      // The fibres: colour by heat, brighter at the front of each twist.
      const alpha = (still ? 0.15 + 0.22 * levels.level : 0.12 + 0.1 * levels.level) * dim;
      for (let j = 0; j < LOOPS; j++) {
        const col = heat(fibreHeat(j, LOOPS, levels.level));
        const grad = ctx.createConicGradient(0, cx, cy);
        for (let k = 0; k <= DEPTH_STOPS; k++) {
          const depth = still ? 0.7 : fibreDepth((k / DEPTH_STOPS) * Math.PI * 2 + sim.spin, j, LOOPS, sim);
          grad.addColorStop(k / DEPTH_STOPS, css(col, alpha * (0.35 + 0.9 * depth)));
        }
        ctx.strokeStyle = grad;
        ctx.lineWidth = Math.max(0.75, fibreWidth(j) * dpr);
        path(j, shape, cx, cy, radius);
        ctx.stroke();
      }

      if (!still) {
        // Thinking: a bright comet runs around the middle of the bundle.
        const comet = sim.motion.comet;
        if (comet > 0.02) {
          const tail = 1.7;
          const head = tail / (Math.PI * 2);
          const hot = heat(0.9);
          const g = ctx.createConicGradient(sim.cometAngle - tail, cx, cy);
          g.addColorStop(0, css(hot, 0));
          g.addColorStop(head * 0.6, css(hot, 0.25 * comet));
          g.addColorStop(head * 0.92, css(hot, 0.7 * comet));
          g.addColorStop(head, css(WHITE, comet));
          g.addColorStop(Math.min(1, head + 0.006), css(hot, 0));
          g.addColorStop(1, css(hot, 0));
          ctx.strokeStyle = g;
          ctx.lineWidth = 3 * dpr;
          path(Math.round(LOOPS / 2), shape, cx, cy, radius);
          ctx.stroke();
        }

        // Speaking: a faint ring spreads out on each word.
        if (s === "speaking" && step > 0.15 && now - lastRipple > 220 && ripples.length < 6) {
          ripples.push(0);
          lastRipple = now;
        }
        for (let i = ripples.length - 1; i >= 0; i--) {
          ripples[i]! += dt / 1000;
          if (ripples[i]! >= RIPPLE_LIFE) {
            ripples.splice(i, 1);
            continue;
          }
          const r = rippleAt(ripples[i]!);
          ctx.beginPath();
          ctx.arc(cx, cy, radius * r.radius, 0, Math.PI * 2);
          ctx.strokeStyle = css(heat(0.85), 0.6 * r.alpha * dim);
          ctx.lineWidth = 1.6 * dpr;
          ctx.stroke();
        }
      }

      frame = requestAnimationFrame(draw);
    };

    const start = () => {
      cancelAnimationFrame(frame);
      last = performance.now();
      frame = requestAnimationFrame(draw);
    };
    const onVisibility = () => (document.hidden ? cancelAnimationFrame(frame) : start());
    document.addEventListener("visibilitychange", onVisibility);
    start();
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden className={className} />;
}
