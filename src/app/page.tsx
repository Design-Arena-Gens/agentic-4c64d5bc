"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type RecorderState =
  | { status: "idle" }
  | { status: "recording"; startedAtMs: number }
  | { status: "rendering" }
  | { status: "done"; url: string; size: number };

const VIDEO_WIDTH = 1280;
const VIDEO_HEIGHT = 720;
const DURATION_MS = 8000; // 8 seconds
const FPS = 30;

function drawBackground(ctx: CanvasRenderingContext2D, t: number) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;

  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  const phase = (t / 4000) % 1; // 4s loop
  const topHue = 300 + 40 * Math.sin(phase * Math.PI * 2);
  const bottomHue = 200 + 40 * Math.cos(phase * Math.PI * 2);
  gradient.addColorStop(0, `hsl(${topHue}, 90%, 60%)`);
  gradient.addColorStop(1, `hsl(${bottomHue}, 90%, 20%)`);

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
}

function drawCity(ctx: CanvasRenderingContext2D, t: number) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const baseY = h * 0.6;

  // Parallax layers
  const layers = [
    { speed: 0.02, color: "#1b0036", height: 0.28, seed: 1 },
    { speed: 0.04, color: "#25004f", height: 0.35, seed: 2 },
    { speed: 0.06, color: "#2f0070", height: 0.42, seed: 3 },
  ];

  for (const layer of layers) {
    ctx.save();
    ctx.fillStyle = layer.color;
    const offset = (t * layer.speed) % w;
    for (let i = -2; i < 8; i++) {
      const x = i * (w / 6) - offset;
      const rnd = Math.sin(i * 97.3 + layer.seed * 12.7) * 0.5 + 0.5;
      const bw = (w / 6) * (0.6 + rnd * 0.4);
      const bh = h * (layer.height * (0.7 + rnd * 0.6));
      ctx.fillRect(x, baseY - bh, bw, bh);
      // windows
      const winCols = Math.max(3, Math.floor(bw / 40));
      const winRows = Math.max(2, Math.floor(bh / 30));
      const winW = (bw - 20) / winCols;
      const winH = (bh - 20) / winRows;
      for (let r = 0; r < winRows; r++) {
        for (let c = 0; c < winCols; c++) {
          const on = (Math.sin(r * 3.1 + c * 2.7 + layer.seed) * 0.5 + 0.5) > 0.7;
          if (!on) continue;
          ctx.fillStyle = `hsla(${50 + layer.seed * 15}, 90%, ${65 - r * 3}%, 0.6)`;
          ctx.fillRect(x + 10 + c * winW + 4, baseY - bh + 10 + r * winH + 4, winW - 8, winH - 8);
        }
      }
      ctx.fillStyle = layer.color;
    }
    ctx.restore();
  }
}

function drawRoad(ctx: CanvasRenderingContext2D, t: number) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const horizonY = h * 0.62;
  const roadBottom = h;
  const roadWidthTop = w * 0.06;
  const roadWidthBottom = w * 0.9;

  ctx.save();
  // road body
  ctx.beginPath();
  ctx.moveTo(w / 2 - roadWidthTop / 2, horizonY);
  ctx.lineTo(w / 2 + roadWidthTop / 2, horizonY);
  ctx.lineTo(w / 2 + roadWidthBottom / 2, roadBottom);
  ctx.lineTo(w / 2 - roadWidthBottom / 2, roadBottom);
  ctx.closePath();
  const roadGrad = ctx.createLinearGradient(0, horizonY, 0, roadBottom);
  roadGrad.addColorStop(0, "#0d001a");
  roadGrad.addColorStop(1, "#15002b");
  ctx.fillStyle = roadGrad;
  ctx.fill();

  // lane lines
  ctx.strokeStyle = "#ffd6ff";
  ctx.lineWidth = 4;
  const dashCount = 20;
  for (let i = 0; i < dashCount; i++) {
    const p = (i / dashCount + ((t / 1000) % 1)) % 1;
    const y1 = horizonY + (roadBottom - horizonY) * p;
    const y2 = y1 + 30 + p * 10;
    const cx = w / 2;
    ctx.beginPath();
    ctx.moveTo(cx - 2, y1);
    ctx.lineTo(cx - 2, y2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCar(ctx: CanvasRenderingContext2D, t: number, index: number) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const horizonY = h * 0.62;
  const baseY = h * 0.86;
  const period = 6000 + index * 500;
  const progress = ((t + index * 777) % period) / period;
  const xStart = w * -0.1;
  const xEnd = w * 1.1;
  const x = xStart + (xEnd - xStart) * progress;
  const scale = 1 + 0.6 * (x / w);
  const y = baseY - (baseY - horizonY) * (x / w) * 0.2;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // glow
  ctx.shadowColor = index % 2 === 0 ? "#ff2ddf" : "#31d7ff";
  ctx.shadowBlur = 30;

  // body
  ctx.fillStyle = index % 2 === 0 ? "#ff37e4" : "#38e0ff";
  ctx.fillRect(-40, -20, 120, 25);
  ctx.fillRect(-20, -35, 70, 20);

  // wheels
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#0a0a0a";
  ctx.beginPath();
  ctx.arc(-10, 10, 10, 0, Math.PI * 2);
  ctx.arc(60, 10, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawTitle(ctx: CanvasRenderingContext2D, t: number) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const appear = Math.min(1, Math.max(0, (t - 1000) / 1000)); // fade in between 1s - 2s

  ctx.save();
  ctx.translate(w / 2, h * 0.28);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const glowPhase = (t / 500) % 1;
  const glow = 20 + 40 * Math.abs(Math.sin(glowPhase * Math.PI * 2));

  const grad = ctx.createLinearGradient(-200, -50, 200, 60);
  grad.addColorStop(0, "#ff38e3");
  grad.addColorStop(1, "#31d7ff");
  ctx.fillStyle = grad;
  ctx.shadowColor = "#ffffff";
  ctx.shadowBlur = glow;
  ctx.globalAlpha = 0.2 + 0.8 * appear;

  ctx.font = "900 140px Arial, Helvetica, sans-serif";
  ctx.fillText("GTA", 0, -20);

  ctx.font = "900 120px Arial, Helvetica, sans-serif";
  ctx.fillText("VI", 0, 120);

  ctx.restore();
}

function renderFrame(ctx: CanvasRenderingContext2D, t: number) {
  drawBackground(ctx, t);
  drawCity(ctx, t);
  drawRoad(ctx, t);
  drawCar(ctx, t, 0);
  drawCar(ctx, t, 1);
  drawCar(ctx, t, 2);
  drawTitle(ctx, t);
}

export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const [recorderState, setRecorderState] = useState<RecorderState>({ status: "idle" });
  const [error, setError] = useState<string | null>(null);

  const supportsRecording = useMemo(() => {
    return typeof window !== "undefined" && "MediaRecorder" in window;
  }, []);

  const startAnimation = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const start = performance.now();
    const step = () => {
      const now = performance.now();
      const elapsed = now - start;
      renderFrame(ctx, elapsed);
      if (elapsed < DURATION_MS || recorderState.status === "recording") {
        rafRef.current = requestAnimationFrame(step);
      }
    };
    step();
  }, [recorderState.status]);

  useEffect(() => {
    // Idle preview animation
    if (recorderState.status === "idle") {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      let start = performance.now();
      const loop = () => {
        const now = performance.now();
        const elapsed = now - start;
        renderFrame(ctx, elapsed);
        rafRef.current = requestAnimationFrame(loop);
      };
      loop();
      return () => {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
      };
    }
    return;
  }, [recorderState.status]);

  const startRecording = useCallback(async () => {
    setError(null);
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!supportsRecording) {
      setError("MediaRecorder not supported in this browser.");
      return;
    }
    try {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      const stream = canvas.captureStream(FPS);
      const chunks: BlobPart[] = [];
      const rec = new MediaRecorder(stream, {
        mimeType: "video/webm;codecs=vp9",
        videoBitsPerSecond: 6_000_000,
      });
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: "video/webm" });
        const url = URL.createObjectURL(blob);
        setRecorderState({ status: "done", url, size: blob.size });
      };
      setRecorderState({ status: "recording", startedAtMs: performance.now() });
      rec.start();
      startAnimation();
      // Stop after duration
      setTimeout(() => {
        setRecorderState({ status: "rendering" });
        rec.stop();
      }, DURATION_MS + 50);
    } catch (e: any) {
      setError(e?.message ?? "Failed to start recording.");
      setRecorderState({ status: "idle" });
    }
  }, [supportsRecording, startAnimation]);

  const reset = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setRecorderState({ status: "idle" });
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center bg-black">
      <main className="w-full max-w-6xl p-4 sm:p-8">
        <div className="mb-6 text-center">
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold bg-clip-text text-transparent bg-gradient-to-r from-fuchsia-400 via-pink-400 to-cyan-300 drop-shadow-[0_0_20px_rgba(255,255,255,0.4)]">
            GTA 6 Video Maker
          </h1>
          <p className="mt-2 text-zinc-300">
            Generates an 8s neon city teaser and lets you download the video.
          </p>
        </div>

        <div className="relative rounded-xl overflow-hidden ring-1 ring-white/10 shadow-2xl">
          <canvas
            ref={canvasRef}
            width={VIDEO_WIDTH}
            height={VIDEO_HEIGHT}
            className="w-full bg-black block"
          />
          <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.06),transparent_60%)]" />
        </div>

        <div className="mt-6 flex flex-col sm:flex-row gap-3 items-center justify-center">
          {recorderState.status !== "recording" && recorderState.status !== "rendering" && (
            <button
              onClick={startRecording}
              className="px-6 py-3 rounded-full bg-gradient-to-r from-fuchsia-500 to-cyan-400 text-black font-semibold shadow hover:opacity-90 transition"
            >
              Render 8s Video
            </button>
          )}
          {(recorderState.status === "recording" || recorderState.status === "rendering") && (
            <span className="px-4 py-2 rounded-full bg-white/10 text-zinc-200">
              {recorderState.status === "recording" ? "Recording..." : "Finalizing..."}
            </span>
          )}
          {recorderState.status === "done" && "url" in recorderState && (
            <div className="flex gap-3 items-center">
              <a
                href={recorderState.url}
                download="gta6-teaser.webm"
                className="px-6 py-3 rounded-full bg-emerald-400 text-black font-semibold shadow hover:opacity-90 transition"
              >
                Download Video
              </a>
              <button
                onClick={reset}
                className="px-5 py-3 rounded-full bg-white/10 text-zinc-200 hover:bg-white/20 transition"
              >
                Make Another
              </button>
            </div>
          )}
        </div>

        {error && <p className="mt-4 text-red-400 text-center">{error}</p>}

        <p className="mt-8 text-center text-zinc-500 text-sm">
          Tip: Use a Chromium browser for best video encoding support.
        </p>
      </main>
    </div>
  );
}
