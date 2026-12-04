"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import { MathUtils, Vector3 } from "three";
import type { DrinkVisualState } from "@/lib/drink-visuals";
import { CupScene } from "./cup-scene";

const DEFAULT_POS = new Vector3(1.55, 1.05, 2.35);
const DEFAULT_TARGET = new Vector3(0, 0.05, 0);
const MIN_ZOOM = 0.72;
const MAX_ZOOM = 1.55;

type OrbitState = {
  yaw: number;
  pitch: number;
  zoom: number;
  dragging: boolean;
  moved: boolean;
  lastX: number;
  lastY: number;
  pinch: number | null;
};

/**
 * Drag to orbit, wheel / pinch to zoom. On release, ease back to the
 * default three-quarter view so every drink starts from the same pose.
 */
function SpringOrbit({ reducedMotion }: { reducedMotion: boolean }) {
  const { camera, gl } = useThree();
  const state = useRef<OrbitState>({
    yaw: 0.55,
    pitch: 0.38,
    zoom: 1,
    dragging: false,
    moved: false,
    lastX: 0,
    lastY: 0,
    pinch: null,
  });
  const returning = useRef(false);

  useEffect(() => {
    const el = gl.domElement;
    const onPointerDown = (event: PointerEvent) => {
      state.current.dragging = true;
      state.current.moved = false;
      returning.current = false;
      state.current.lastX = event.clientX;
      state.current.lastY = event.clientY;
      el.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!state.current.dragging) return;
      const dx = event.clientX - state.current.lastX;
      const dy = event.clientY - state.current.lastY;
      if (Math.abs(dx) + Math.abs(dy) > 2) state.current.moved = true;
      state.current.lastX = event.clientX;
      state.current.lastY = event.clientY;
      state.current.yaw -= dx * 0.008;
      state.current.pitch = MathUtils.clamp(state.current.pitch + dy * 0.005, 0.12, 1.15);
    };
    const onPointerUp = () => {
      state.current.dragging = false;
      if (state.current.moved && !reducedMotion) returning.current = true;
      else if (state.current.moved && reducedMotion) {
        state.current.yaw = 0.55;
        state.current.pitch = 0.38;
        state.current.zoom = 1;
      }
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      returning.current = false;
      const next = state.current.zoom * (event.deltaY > 0 ? 1.06 : 0.94);
      state.current.zoom = MathUtils.clamp(next, MIN_ZOOM, MAX_ZOOM);
      if (!reducedMotion) {
        window.clearTimeout((onWheel as unknown as { t?: number }).t);
        (onWheel as unknown as { t?: number }).t = window.setTimeout(() => {
          returning.current = true;
        }, 420);
      }
    };
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length === 2) {
        const [a, b] = [event.touches[0], event.touches[1]];
        state.current.pinch = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        returning.current = false;
      }
    };
    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || state.current.pinch == null) return;
      event.preventDefault();
      const [a, b] = [event.touches[0], event.touches[1]];
      const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const ratio = state.current.pinch / dist;
      state.current.zoom = MathUtils.clamp(state.current.zoom * ratio, MIN_ZOOM, MAX_ZOOM);
      state.current.pinch = dist;
      state.current.moved = true;
    };
    const onTouchEnd = () => {
      state.current.pinch = null;
      if (state.current.moved && !reducedMotion) returning.current = true;
    };

    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointermove", onPointerMove);
    el.addEventListener("pointerup", onPointerUp);
    el.addEventListener("pointercancel", onPointerUp);
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd);
    return () => {
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("pointermove", onPointerMove);
      el.removeEventListener("pointerup", onPointerUp);
      el.removeEventListener("pointercancel", onPointerUp);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
    };
  }, [gl, reducedMotion]);

  useFrame((_, dt) => {
    const s = state.current;
    if (returning.current) {
      const k = Math.min(1, dt * 3.2);
      s.yaw += (0.55 - s.yaw) * k;
      s.pitch += (0.38 - s.pitch) * k;
      s.zoom += (1 - s.zoom) * k;
      if (Math.abs(s.yaw - 0.55) < 0.002 && Math.abs(s.pitch - 0.38) < 0.002 && Math.abs(s.zoom - 1) < 0.002) {
        s.yaw = 0.55;
        s.pitch = 0.38;
        s.zoom = 1;
        returning.current = false;
      }
    }

    const distance = DEFAULT_POS.length() * s.zoom;
    const x = Math.sin(s.yaw) * Math.cos(s.pitch) * distance;
    const y = Math.sin(s.pitch) * distance;
    const z = Math.cos(s.yaw) * Math.cos(s.pitch) * distance;
    camera.position.set(x, y, z);
    camera.lookAt(DEFAULT_TARGET);
  });

  return null;
}

/** Signals first paint and redraws when the cup returns into view after a scroll. */
function CanvasHealth({ onReady, onLost }: { onReady: () => void; onLost: () => void }) {
  const { gl, invalidate } = useThree();
  const frames = useRef(0);
  const readyRef = useRef(onReady);
  const lostRef = useRef(onLost);

  useEffect(() => {
    readyRef.current = onReady;
    lostRef.current = onLost;
  }, [onReady, onLost]);

  useFrame(() => {
    frames.current += 1;
    if (frames.current === 2) readyRef.current();
  });

  useEffect(() => {
    const canvas = gl.domElement;

    const redraw = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      gl.setSize(rect.width, rect.height, false);
      invalidate();
      readyRef.current();
    };

    const onContextLost = (event: Event) => {
      event.preventDefault();
      window.setTimeout(() => lostRef.current(), 0);
    };

    // Mobile Chrome often clears a WebGL canvas after it leaves an overflow
    // scroller; redraw when it is visible again.
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting && entry.intersectionRatio > 0.05)) {
          redraw();
        }
      },
      { threshold: [0, 0.05, 0.25, 0.5] },
    );
    io.observe(canvas);

    const onVisibility = () => {
      if (document.visibilityState === "visible") redraw();
    };

    canvas.addEventListener("webglcontextlost", onContextLost, false);
    canvas.addEventListener("webglcontextrestored", redraw, false);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", redraw);
    const boot = window.requestAnimationFrame(() => redraw());

    return () => {
      window.cancelAnimationFrame(boot);
      io.disconnect();
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", redraw);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", redraw);
    };
  }, [gl, invalidate]);

  return null;
}

export default function DrinkCanvas({
  visual,
  reducedMotion,
  onReady,
}: {
  visual: DrinkVisualState;
  reducedMotion: boolean;
  onReady?: () => void;
}) {
  // Remount the whole Canvas if the GPU context is lost (blank stage after scroll).
  const [epoch, setEpoch] = useState(0);

  return (
    <Canvas
      key={epoch}
      className="touch-none"
      data-testid="drink-canvas"
      dpr={[1, 1.5]}
      camera={{ position: DEFAULT_POS.toArray(), fov: 36, near: 0.1, far: 40 }}
      gl={{
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
        stencil: false,
        // Keeps the last frame when the canvas is briefly off-screen or screenshotted.
        preserveDrawingBuffer: true,
      }}
      shadows={false}
      frameloop="always"
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
      }}
    >
      <ambientLight intensity={0.9} />
      <directionalLight position={[3, 5, 2]} intensity={1.2} />
      <directionalLight position={[-2, 1.5, -2]} intensity={0.4} />
      <CupScene visual={visual} reducedMotion={reducedMotion} />
      <SpringOrbit reducedMotion={reducedMotion} />
      <CanvasHealth onReady={() => onReady?.()} onLost={() => setEpoch((n) => n + 1)} />
    </Canvas>
  );
}
