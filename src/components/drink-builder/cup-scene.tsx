"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Color, DoubleSide, type Group, type Mesh, type MeshStandardMaterial } from "three";
import type { CupSize, DrinkToppingState, DrinkVisualState, ToppingKind } from "@/lib/drink-visuals";

const SIZE_SCALE: Record<CupSize, number> = {
  small: 0.88,
  regular: 1,
  large: 1.14,
};

function lerpColor(from: string, to: string, t: number): Color {
  const a = new Color(from);
  const b = new Color(to);
  return a.lerp(b, t);
}

/** Procedural plastic cup with liquid, ice, foam and toppings. */
export function CupScene({ visual, reducedMotion }: { visual: DrinkVisualState; reducedMotion: boolean }) {
  const root = useRef<Group>(null);
  const liquid = useRef<Mesh>(null);
  const liquidMat = useRef<MeshStandardMaterial>(null);
  const foam = useRef<Mesh>(null);
  const targetColor = useRef(new Color(visual.liquidColor));
  const currentColor = useRef(new Color(visual.liquidColor));
  const fill = useRef(visual.fill);
  const targetFill = useRef(visual.fill);
  const scale = useRef(SIZE_SCALE[visual.size]);
  const targetScale = useRef(SIZE_SCALE[visual.size]);

  useEffect(() => {
    targetColor.current.set(visual.liquidColor);
    targetFill.current = visual.fill;
    targetScale.current = SIZE_SCALE[visual.size];
    if (reducedMotion) {
      currentColor.current.copy(targetColor.current);
      fill.current = targetFill.current;
      scale.current = targetScale.current;
      if (liquidMat.current) {
        liquidMat.current.color.copy(currentColor.current);
        liquidMat.current.opacity = visual.liquidOpacity;
      }
      if (root.current) root.current.scale.setScalar(scale.current);
      if (liquid.current) {
        liquid.current.scale.y = Math.max(0.08, fill.current);
        liquid.current.position.y = -0.55 + (fill.current * 1.1) / 2;
      }
    }
  }, [visual.liquidColor, visual.fill, visual.size, visual.liquidOpacity, reducedMotion]);

  useFrame((_, dt) => {
    const step = reducedMotion ? 1 : Math.min(1, dt * 5);
    currentColor.current.lerp(targetColor.current, step);
    fill.current += (targetFill.current - fill.current) * step;
    scale.current += (targetScale.current - scale.current) * step;

    if (liquidMat.current) {
      liquidMat.current.color.copy(currentColor.current);
      liquidMat.current.opacity += (visual.liquidOpacity - liquidMat.current.opacity) * step;
      // Sugar: a touch more specular roughness drop reads as syrupy.
      liquidMat.current.roughness = 0.28 - visual.sugar * 0.12;
    }
    if (liquid.current) {
      const h = Math.max(0.08, fill.current);
      liquid.current.scale.y = h;
      liquid.current.position.y = -0.55 + (h * 1.1) / 2;
    }
    if (foam.current) {
      foam.current.visible = visual.foam;
      foam.current.position.y = -0.55 + fill.current * 1.1 + 0.04;
    }
    if (root.current) root.current.scale.setScalar(scale.current);
  });

  const iceCount = Math.round(visual.ice * 6);

  return (
    <group ref={root} position={[0, -0.15, 0]}>
      {/* Soft ground contact */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.72, 0]} receiveShadow>
        <circleGeometry args={[0.85, 32]} />
        <meshStandardMaterial color="#e8dfd0" roughness={1} metalness={0} transparent opacity={0.55} />
      </mesh>

      {/* Cup body: open tapered cylinder (standard material keeps mid-range phones smooth). */}
      <mesh castShadow position={[0, 0, 0]}>
        <cylinderGeometry args={[0.42, 0.32, 1.15, 32, 1, true]} />
        <meshStandardMaterial color="#f7f4ef" transparent opacity={0.22} roughness={0.18} metalness={0.05} side={DoubleSide} />
      </mesh>

      {/* Cup rim: a thin lip, not a thick ring that reads as a handle. */}
      <mesh position={[0, 0.575, 0]}>
        <torusGeometry args={[0.415, 0.012, 8, 40]} />
        <meshStandardMaterial color="#f5f1ea" roughness={0.3} metalness={0.02} />
      </mesh>

      {/* Cup base disk */}
      <mesh position={[0, -0.575, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.02, 0.32, 48]} />
        <meshStandardMaterial color="#efe8dc" roughness={0.4} side={DoubleSide} />
      </mesh>

      {/* Liquid column */}
      <mesh ref={liquid} castShadow position={[0, -0.2, 0]}>
        <cylinderGeometry args={[0.36, 0.28, 1.1, 24]} />
        <meshStandardMaterial ref={liquidMat} color={visual.liquidColor} transparent opacity={visual.liquidOpacity} roughness={0.25} metalness={0} />
      </mesh>

      {/* Cheese foam / milk cap */}
      <mesh ref={foam} position={[0, 0.3, 0]} visible={visual.foam}>
        <cylinderGeometry args={[0.34, 0.36, 0.1, 32]} />
        <meshStandardMaterial color="#f5efe0" roughness={0.85} />
      </mesh>

      <IceCubes count={iceCount} fill={visual.fill} reducedMotion={reducedMotion} />
      <ToppingsLayer toppings={visual.toppings} fill={visual.fill} reducedMotion={reducedMotion} />

      {/* Straw */}
      <mesh position={[0.14, 0.95, 0]} rotation={[0.12, 0, 0.08]} castShadow>
        <cylinderGeometry args={[0.035, 0.035, 1.35, 12]} />
        <meshStandardMaterial color="#f2a4b0" roughness={0.4} />
      </mesh>
    </group>
  );
}

function IceCubes({ count, fill, reducedMotion }: { count: number; fill: number; reducedMotion: boolean }) {
  const pieces = useMemo(() => {
    return Array.from({ length: 6 }, (_, i) => {
      const angle = (i / 6) * Math.PI * 2 + 0.3;
      const r = 0.14 + (i % 2) * 0.08;
      return {
        x: Math.cos(angle) * r,
        z: Math.sin(angle) * r,
        rot: [0.4 + i * 0.2, i * 0.7, 0.2] as [number, number, number],
        phase: i * 0.9,
      };
    });
  }, []);

  const yBase = -0.55 + fill * 1.1 - 0.08;

  return (
    <group>
      {pieces.slice(0, count).map((piece, i) => (
        <IceCube key={i} {...piece} y={yBase} reducedMotion={reducedMotion} />
      ))}
    </group>
  );
}

function IceCube({
  x,
  z,
  y,
  rot,
  phase,
  reducedMotion,
}: {
  x: number;
  z: number;
  y: number;
  rot: [number, number, number];
  phase: number;
  reducedMotion: boolean;
}) {
  const ref = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (!ref.current || reducedMotion) return;
    ref.current.position.y = y + Math.sin(clock.elapsedTime * 1.4 + phase) * 0.015;
  });
  return (
    <mesh ref={ref} position={[x, y, z]} rotation={rot} castShadow>
      <boxGeometry args={[0.11, 0.09, 0.1]} />
      <meshStandardMaterial color="#e8f4ff" transparent opacity={0.55} roughness={0.2} />
    </mesh>
  );
}

function ToppingsLayer({
  toppings,
  fill,
  reducedMotion,
}: {
  toppings: DrinkToppingState[];
  fill: number;
  reducedMotion: boolean;
}) {
  return (
    <group>
      {toppings.map((topping) => (
        <ToppingGroup key={topping.key} topping={topping} fill={fill} reducedMotion={reducedMotion} />
      ))}
    </group>
  );
}

function hashKey(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function ToppingGroup({
  topping,
  fill,
  reducedMotion,
}: {
  topping: DrinkToppingState;
  fill: number;
  reducedMotion: boolean;
}) {
  const seeds = useMemo(() => {
    const base = hashKey(topping.key) || 1;
    return Array.from({ length: topping.count }, (_, i) => {
      // Deterministic pseudo-random from key + index (no mutable PRNG state).
      const a = ((Math.imul(base ^ (i * 97 + 1), 2654435761) >>> 0) % 1000) / 1000;
      const b = ((Math.imul(base ^ (i * 193 + 2), 2246822519) >>> 0) % 1000) / 1000;
      const c = ((Math.imul(base ^ (i * 389 + 3), 3266489917) >>> 0) % 1000) / 1000;
      const angle = a * Math.PI * 2;
      const radius = 0.05 + b * 0.22;
      return {
        x: Math.cos(angle) * radius,
        z: Math.sin(angle) * radius,
        yOffset: c * 0.35,
        delay: i * 0.05,
        spin: [a * Math.PI, b * Math.PI, c * Math.PI] as [number, number, number],
      };
    });
  }, [topping.key, topping.count]);

  const floor = -0.52;

  return (
    <group>
      {seeds.map((seed, i) => (
        <ToppingBit
          key={`${topping.key}-${i}`}
          kind={topping.kind}
          color={topping.color}
          x={seed.x}
          z={seed.z}
          targetY={floor + seed.yOffset * Math.min(1, fill + 0.15)}
          delay={seed.delay}
          spin={seed.spin}
          reducedMotion={reducedMotion}
        />
      ))}
    </group>
  );
}

function ToppingBit({
  kind,
  color,
  x,
  z,
  targetY,
  delay,
  spin,
  reducedMotion,
}: {
  kind: ToppingKind;
  color: string;
  x: number;
  z: number;
  targetY: number;
  delay: number;
  spin: [number, number, number];
  reducedMotion: boolean;
}) {
  const ref = useRef<Mesh>(null);
  const born = useRef<number | null>(null);
  const mat = useRef<MeshStandardMaterial>(null);

  useFrame(({ clock }, dt) => {
    if (!ref.current) return;
    if (born.current == null) born.current = clock.elapsedTime;
    const age = clock.elapsedTime - born.current - delay;
    if (reducedMotion) {
      ref.current.position.set(x, targetY, z);
      ref.current.scale.setScalar(1);
      return;
    }
    if (age < 0) {
      ref.current.position.set(x, 1.2, z);
      ref.current.scale.setScalar(0.01);
      return;
    }
    // Ease down into the cup.
    const t = Math.min(1, age / 0.45);
    const eased = 1 - (1 - t) ** 3;
    const dropY = 1.15 + (targetY - 1.15) * eased;
    // Soft bounce.
    const bounce = t < 1 ? Math.sin(t * Math.PI) * 0.06 * (1 - t) : 0;
    ref.current.position.set(x, dropY + bounce, z);
    ref.current.rotation.x += dt * 1.2;
    ref.current.scale.setScalar(0.2 + 0.8 * eased);
    if (mat.current) mat.current.opacity = Math.min(1, t * 1.4);
  });

  const tint = useMemo(() => lerpColor(color, "#ffffff", kind === "jelly" ? 0.25 : 0), [color, kind]);

  if (kind === "jelly") {
    return (
      <mesh ref={ref} position={[x, 1.2, z]} rotation={spin} castShadow>
        <boxGeometry args={[0.09, 0.07, 0.09]} />
        <meshStandardMaterial ref={mat} color={tint} transparent opacity={0.75} roughness={0.3} />
      </mesh>
    );
  }

  if (kind === "pudding") {
    return (
      <mesh ref={ref} position={[x, 1.2, z]} rotation={spin} castShadow>
        <sphereGeometry args={[0.08, 12, 10]} />
        <meshStandardMaterial ref={mat} color={color} roughness={0.55} />
      </mesh>
    );
  }

  if (kind === "popping") {
    return (
      <mesh ref={ref} position={[x, 1.2, z]} castShadow>
        <sphereGeometry args={[0.045, 10, 8]} />
        <meshStandardMaterial ref={mat} color={color} transparent opacity={0.85} roughness={0.25} />
      </mesh>
    );
  }

  // Pearls and generic.
  return (
    <mesh ref={ref} position={[x, 1.2, z]} castShadow>
      <sphereGeometry args={[kind === "pearl" ? 0.055 : 0.05, 12, 10]} />
      <meshStandardMaterial ref={mat} color={color} roughness={0.45} />
    </mesh>
  );
}
