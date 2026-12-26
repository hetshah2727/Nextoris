"use client";

import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { fragmentSource, vertexSource } from "./morphingShader";

type Hex = `#${string}`;
export type BackgroundPalette = Record<
  "primary" | "secondary" | "accent" | "highlight" | "base" | "ink",
  Hex
> & { pink?: Hex };
export const projectPalette: BackgroundPalette = {
  pink: "#d33db8",
  primary: "#7127bf",
  secondary: "#255ddb",
  accent: "#08becd",
  highlight: "#e8e444",
  base: "#faf9f6",
  ink: "#251738",
};
export const morphSpeed = 1 / 16,
  edgeSoftness = 0.045,
  grainAmount = 0.018,
  scrimOpacity = 0.09;
export interface BackgroundOptions {
  palette?: BackgroundPalette;
  morphSpeed?: number;
  edgeSoftness?: number;
  grainAmount?: number;
  scrimOpacity?: number;
  parallax?: boolean;
}

export function MorphingShaderBackground(options: BackgroundOptions) {
  const {
    palette = projectPalette,
    morphSpeed: speed = morphSpeed,
    edgeSoftness: edge = edgeSoftness,
    grainAmount: noise = grainAmount,
    scrimOpacity: scrim = scrimOpacity,
    parallax = true,
  } = options;
  const surface = useRef<HTMLCanvasElement>(null);
  const fallback = useRef<HTMLCanvasElement>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const canvas = surface.current!;
    const still = fallback.current!;
    const paintFallback = () => {
      const ctx = still.getContext("2d");
      if (!ctx) return;
      still.width = Math.max(1, Math.round(innerWidth / 2));
      still.height = Math.max(1, Math.round(innerHeight / 2));
      ctx.scale(still.width, still.height);
      ctx.fillStyle = palette.base;
      ctx.fillRect(0, 0, 1, 1);
      for (const [x, y, color] of [
        [0.18, 0.73, palette.primary],
        [0.47, 0.53, palette.secondary],
        [0.82, 0.88, palette.accent],
      ] as const) {
        const bloom = ctx.createRadialGradient(x, y, 0, x, y, 0.34);
        bloom.addColorStop(0, color);
        bloom.addColorStop(1, color + "00");
        ctx.fillStyle = bloom;
        ctx.fillRect(0, 0, 1, 1);
      }
    };
    paintFallback();
    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      powerPreference: "low-power",
    });
    let frame = 0,
      elapsed = 0,
      previous = 0,
      x = 0,
      y = 0,
      targetX = 0,
      targetY = 0;
    let release = () => {};
    let render = () => {};
    function start() {
      canvas.hidden = true;
      if (!gl || gl.isContextLost()) return;
      const program = gl.createProgram();
      if (!program) return;
      for (const [type, source] of [
        [gl.VERTEX_SHADER, vertexSource],
        [gl.FRAGMENT_SHADER, fragmentSource],
      ] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        return;
      }
      gl.useProgram(program);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 3, -1, -1, 3]),
        gl.STATIC_DRAW,
      );
      const pos = gl.getAttribLocation(program, "position");
      gl.enableVertexAttribArray(pos);
      gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
      const uniform = (key: string) => gl.getUniformLocation(program, key);
      for (const [key, hex] of Object.entries({
        pink: palette.primary,
        ...palette,
      })) {
        const rgb = parseInt(hex.slice(1), 16);
        gl.uniform3f(
          uniform(key),
          (rgb >> 16) / 255,
          ((rgb >> 8) & 255) / 255,
          (rgb & 255) / 255,
        );
      }
      gl.uniform1f(uniform("softness"), Math.max(0.006, Math.min(0.18, edge)));
      gl.uniform1f(uniform("grain"), Math.max(0, Math.min(0.1, noise)));
      const time = uniform("uTime"),
        progress = uniform("uProgress"),
        pointer = uniform("pointer"),
        size = uniform("resolution");
      function draw(now: number) {
        if (!gl || gl.isContextLost()) return;
        elapsed +=
          reduced || !previous ? 0 : Math.min((now - previous) / 1000, 0.1);
        previous = now;
        x += (targetX - x) * 0.055;
        y += (targetY - y) * 0.055;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(size, canvas.width, canvas.height);
        gl.uniform2f(pointer, x, y);
        gl.uniform1f(time, elapsed);
        gl.uniform1f(progress, elapsed * Math.max(0, speed));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        canvas.hidden = false;
        if (!reduced) frame = requestAnimationFrame(draw);
      }
      render = () => {
        cancelAnimationFrame(frame);
        draw(performance.now());
      };
      release = () => {
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
      };
      resize();
    }
    function resize() {
      const scale = Math.min(
        devicePixelRatio,
        1.25,
        1500 / Math.max(innerWidth, innerHeight),
      );
      canvas.width = Math.max(1, Math.round(innerWidth * scale));
      canvas.height = Math.max(1, Math.round(innerHeight * scale));
      paintFallback();
      render();
    }
    function move(e: PointerEvent) {
      if (!parallax || reduced || e.pointerType !== "mouse") return;
      const offset = (n: number) =>
        Math.max(-0.025, Math.min(0.025, (n - 0.5) * 0.05));
      targetX = offset(e.clientX / innerWidth);
      targetY = -offset(e.clientY / innerHeight);
    }
    function lost(e: Event) {
      e.preventDefault();
      cancelAnimationFrame(frame);
      canvas.hidden = true;
      render = () => {};
      release = () => {};
    }
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", start);
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", move, { passive: true });
    start();
    return () => {
      cancelAnimationFrame(frame);
      release();
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", start);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", move);
    };
  }, [palette, speed, edge, noise, parallax, reduced]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10"
      style={{ background: palette.base }}
    >
      <canvas ref={fallback} className="absolute inset-0 size-full" />
      <canvas ref={surface} hidden className="absolute inset-0 size-full" />
      <div
        className="absolute inset-0"
        style={{
          opacity: scrim,
          background: `radial-gradient(ellipse, transparent 45%, ${palette.ink}), linear-gradient(${palette.base}, ${palette.base})`,
        }}
      />
    </div>
  );
}
