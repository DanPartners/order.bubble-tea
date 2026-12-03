"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Color, DoubleSide, type Group, type Mesh, type MeshStandardMaterial } from "three";
import type { CupSize, DrinkToppingState, DrinkVisualState, ToppingKind } from "@/lib/drink-visuals";

const SIZE_SCALE: Record<CupSize, number> = {
  small: 0.88,
  regular: 1,
  large: 1.12,
};

function lerpColor(from: string, to: string, t: number): Color {
  const a = new Color(from);
  const b = new Color(to);
  return a.lerp(b, t);
}

/**
 * Procedural bubble-tea cup: clear plastic body, flat sealed lid with a short
 * dome, wide boba straw, liquid, ice and toppings. No bucket-style rim/handle.
 */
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
        const h = Math.max(0.08, fill.current);
        liquid.current.scale.y = h;
        liquid.current.position.y = -0.52 + (h * 1.05) / 2;
      }
    }
  }, [visual.liquidColor, visual.fill, visual.size, visual.liquidOpacity, reducedMotion]);

  useFrame((_, dt) => {
    const step = reducedMotion ? 1 : Math.min(1, dt * 5);
    currentColor.current.lerp(targetColor.current, step);
    fill.current += (targetFill.current - fill.current) * step;
    scale.current += (targetScale.current - scale.current) * step;

    // With toppings, ease liquid a little so dark pearls read through the side wall.
    const seeThrough = visual.toppings.length > 0 ? Math.min(visual.liquidOpacity, 0.78) : visual.liquidOpacity;

    if (liquidMat.current) {
      liquidMat.current.color.copy(currentColor.current);
      liquidMat.current.opacity += (seeThrough - liquidMat.current.opacity) * step;
      liquidMat.current.roughness = 0.28 - visual.sugar * 0.12;
    }
    if (liquid.current) {
      const h = Math.max(0.08, fill.current);
      liquid.current.scale.y = h;
      liquid.current.position.y = -0.52 + (h * 1.05) / 2;
    }
    if (foam.current) {
      foam.current.visible = visual.foam;
      foam.current.position.y = -0.52 + fill.current * 1.05 + 0.03;
    }
    if (root.current) root.current.scale.setScalar(scale.current);
  });

  const iceCount = Math.round(visual.ice * 5);

  return (
    <group ref={root} position={[0, -0.2, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.7, 0]} receiveShadow>
        <circleGeometry args={[0.75, 32]} />
        <meshStandardMaterial color="#e8dfd0" roughness={1} metalness={0} transparent opacity={0.5} />
      </mesh>

      {/* Clear plastic cup body */}
      <mesh castShadow position={[0, 0, 0]}>
        <cylinderGeometry args={[0.4, 0.3, 1.12, 36, 1, true]} />
        <meshStandardMaterial color="#f8f6f2" transparent opacity={0.2} roughness={0.12} metalness={0.04} side={DoubleSide} />
      </mesh>

      {/* Solid base (no open ring that can silhouette oddly) */}
      <mesh position={[0, -0.56, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.3, 36]} />
        <meshStandardMaterial color="#ebe4d8" roughness={0.45} side={DoubleSide} />
      </mesh>

      {/* Liquid */}
      <mesh ref={liquid} castShadow position={[0, -0.15, 0]}>
        <cylinderGeometry args={[0.345, 0.265, 1.05, 28]} />
        <meshStandardMaterial ref={liquidMat} color={visual.liquidColor} transparent opacity={visual.liquidOpacity} roughness={0.25} metalness={0} />
      </mesh>

      <mesh ref={foam} position={[0, 0.28, 0]} visible={visual.foam}>
        <cylinderGeometry args={[0.32, 0.34, 0.09, 28]} />
        <meshStandardMaterial color="#f5efe0" roughness={0.85} />
      </mesh>

      <IceCubes count={iceCount} fill={visual.fill} reducedMotion={reducedMotion} />
      <ToppingsLayer toppings={visual.toppings} fill={visual.fill} reducedMotion={reducedMotion} />

      {/* Flat sealed lid */}
      <mesh position={[0, 0.57, 0]}>
        <cylinderGeometry args={[0.42, 0.42, 0.045, 36]} />
        <meshStandardMaterial color="#f4f1ec" roughness={0.35} metalness={0.02} />
      </mesh>
      {/* Short dome over the lid (recognisable takeaway cup) */}
      <mesh position={[0, 0.64, 0]}>
        <sphereGeometry args={[0.28, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.45]} />
        <meshStandardMaterial color="#f7f4ef" transparent opacity={0.55} roughness={0.2} side={DoubleSide} />
      </mesh>
      {/* Lid lip that sits on the cup rim */}
      <mesh position={[0, 0.545, 0]}>
        <cylinderGeometry args={[0.435, 0.405, 0.035, 36]} />
        <meshStandardMaterial color="#efe9e0" roughness={0.4} />
      </mesh>

      {/* Wide boba straw through the lid */}
      <mesh position={[0.08, 0.95, 0.02]} rotation={[0.08, 0, 0.05]} castShadow>
        <cylinderGeometry args={[0.055, 0.055, 1.15, 16]} />
        <meshStandardMaterial color="#f0a0ae" roughness={0.35} />
      </mesh>
      {/* Straw opening ring on the dome */}
      <mesh position={[0.08, 0.78, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.05, 0.07, 16]} />
        <meshStandardMaterial color="#e8e0d6" roughness={0.4} side={DoubleSide} />
      </mesh>
    </group>
  );
}

function IceCubes({ count, fill, reducedMotion }: { count: number; fill: number; reducedMotion: boolean }) {
  const pieces = useMemo(() => {
    return Array.from({ length: 5 }, (_, i) => {
      const angle = (i / 5) * Math.PI * 2 + 0.25;
      const r = 0.12 + (i % 2) * 0.07;
      return {
        x: Math.cos(angle) * r,
        z: Math.sin(angle) * r,
        rot: [0.4 + i * 0.2, i * 0.7, 0.2] as [number, number, number],
        phase: i * 0.9,
      };
    });
  }, []);

  const yBase = -0.52 + fill * 1.05 - 0.1;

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
    ref.current.position.y = y + Math.sin(clock.elapsedTime * 1.4 + phase) * 0.012;
  });
  return (
    <mesh ref={ref} position={[x, y, z]} rotation={rot} castShadow>
      <boxGeometry args={[0.1, 0.08, 0.09]} />
      <meshStandardMaterial color="#e8f4ff" transparent opacity={0.5} roughness={0.2} />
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
    const count = topping.kind === "pearl" ? Math.max(topping.count, 16) : topping.count;
    return Array.from({ length: count }, (_, i) => {
      const a = ((Math.imul(base ^ (i * 97 + 1), 2654435761) >>> 0) % 1000) / 1000;
      const b = ((Math.imul(base ^ (i * 193 + 2), 2246822519) >>> 0) % 1000) / 1000;
      const c = ((Math.imul(base ^ (i * 389 + 3), 3266489917) >>> 0) % 1000) / 1000;
      const angle = a * Math.PI * 2;
      // Pearls sit in a low heap near the cup floor so they read clearly from the side.
      const radius = topping.kind === "pearl" ? 0.04 + b * 0.2 : 0.05 + b * 0.2;
      const yOffset = topping.kind === "pearl" ? 0.02 + c * 0.16 : c * 0.28;
      return {
        x: Math.cos(angle) * radius,
        z: Math.sin(angle) * radius,
        yOffset,
        delay: i * 0.04,
        spin: [a * Math.PI, b * Math.PI, c * Math.PI] as [number, number, number],
      };
    });
  }, [topping.key, topping.count, topping.kind]);

  const floor = -0.5;

  return (
    <group>
      {seeds.map((seed, i) => (
        <ToppingBit
          key={`${topping.key}-${i}`}
          kind={topping.kind}
          color={topping.color}
          x={seed.x}
          z={seed.z}
          targetY={floor + seed.yOffset * Math.min(1, fill + 0.2)}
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
      if (mat.current) mat.current.opacity = 1;
      return;
    }
    if (age < 0) {
      ref.current.position.set(x, 1.15, z);
      ref.current.scale.setScalar(0.01);
      return;
    }
    const t = Math.min(1, age / 0.4);
    const eased = 1 - (1 - t) ** 3;
    const dropY = 1.1 + (targetY - 1.1) * eased;
    const bounce = t < 1 ? Math.sin(t * Math.PI) * 0.05 * (1 - t) : 0;
    ref.current.position.set(x, dropY + bounce, z);
    ref.current.rotation.x += dt * 1.1;
    ref.current.scale.setScalar(0.25 + 0.75 * eased);
    if (mat.current) mat.current.opacity = Math.min(1, t * 1.5);
  });

  const tint = useMemo(() => lerpColor(color, "#ffffff", kind === "jelly" ? 0.25 : 0), [color, kind]);

  if (kind === "jelly") {
    return (
      <mesh ref={ref} position={[x, 1.15, z]} rotation={spin} castShadow>
        <boxGeometry args={[0.1, 0.075, 0.1]} />
        <meshStandardMaterial ref={mat} color={tint} transparent opacity={0.8} roughness={0.3} />
      </mesh>
    );
  }

  if (kind === "pudding") {
    return (
      <mesh ref={ref} position={[x, 1.15, z]} rotation={spin} castShadow>
        <sphereGeometry args={[0.09, 12, 10]} />
        <meshStandardMaterial ref={mat} color={color} roughness={0.5} />
      </mesh>
    );
  }

  if (kind === "popping") {
    return (
      <mesh ref={ref} position={[x, 1.15, z]} castShadow>
        <sphereGeometry args={[0.05, 10, 8]} />
        <meshStandardMaterial ref={mat} color={color} transparent opacity={0.9} roughness={0.25} />
      </mesh>
    );
  }

  // Pearls: larger and darker so they read clearly at the cup floor.
  return (
    <mesh ref={ref} position={[x, 1.15, z]} castShadow>
      <sphereGeometry args={[0.072, 14, 12]} />
      <meshStandardMaterial ref={mat} color={color} roughness={0.4} metalness={0.05} />
    </mesh>
  );
}
