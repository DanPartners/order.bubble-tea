import { useId, type ReactNode } from "react";
import { mixHex, type DrinkVisualState, type ToppingKind } from "@/lib/drink-visuals";
import { CUP_SIZES, FLOOR, seeded, STRAW_ABOVE } from "./dims";

/**
 * The cup, drawn flat (DAN-120): the same drink, size, ice and toppings as
 * the 3D cup, from the same look, in the same place in its frame. It is what
 * shows where a browser cannot draw in 3D, and what holds the cup's place
 * for the moment before a 3D picture is ready. The straw and the lid take
 * the shop's colour from the page.
 */
const W = 180;
const H = 234;

const BITS: Record<ToppingKind, { r: number; rows: number; square?: boolean }> = {
  pearl: { r: 0.05, rows: 2 },
  bean: { r: 0.03, rows: 2 },
  cube: { r: 0.04, rows: 2, square: true },
  pudding: { r: 0.056, rows: 1.2, square: true },
  popping: { r: 0.04, rows: 2 },
  generic: { r: 0.04, rows: 2 },
  jelly: { r: 0.03, rows: 0, square: true },
  sago: { r: 0.017, rows: 0 },
  slice: { r: 0.12, rows: 0 },
};

function darker(hex: string): string {
  const part = (at: number, by: number) =>
    Math.round(parseInt(hex.slice(at, at + 2), 16) * by)
      .toString(16)
      .padStart(2, "0");
  return `#${part(1, 0.6)}${part(3, 0.46)}${part(5, 0.36)}`;
}

export function CupStill({ look, className }: { look: DrinkVisualState; className?: string }) {
  const id = useId().replace(/:/g, "");
  const dims = CUP_SIZES[look.size];
  const tall = dims.h + STRAW_ABOVE + 0.1;
  const px = Math.min(H / tall, W / ((dims.rt + 0.08) * 2)) / 1.07;
  const base = H / 2 + (tall / 2 - 0.06) * px;
  const cx = W / 2;
  const y = (v: number) => base - v * px;
  const wall = (v: number) => (dims.rb + (dims.rt - dims.rb) * Math.min(1, Math.max(0, v / dims.h))) * px;
  const surface = FLOOR + look.fill * (dims.h - FLOOR);
  const tallDrink = surface - FLOOR;
  const { liquid } = look;
  const opaque = liquid.opacity >= 0.93;

  // The drink's own outline: just inside the cup, round at the bottom corners.
  const side = (v: number) => wall(v) - 1.6;
  const drink = `M${cx - side(surface)} ${y(surface)} L${cx - side(FLOOR) + 0.6} ${y(FLOOR) - 6} Q${cx - side(FLOOR) + 1} ${y(FLOOR)} ${cx - side(FLOOR) + 8} ${y(FLOOR) + 0.4} L${cx + side(FLOOR) - 8} ${y(FLOOR) + 0.4} Q${cx + side(FLOOR) - 1} ${y(FLOOR)} ${cx + side(FLOOR) - 0.6} ${y(FLOOR) - 6} L${cx + side(surface)} ${y(surface)} Z`;
  const cup = `M${cx - wall(dims.h)} ${y(dims.h)} L${cx - wall(0) - 0.4} ${y(0) - 7} Q${cx - wall(0)} ${y(0)} ${cx - wall(0) + 8} ${y(0) + 0.6} L${cx + wall(0) - 8} ${y(0) + 0.6} Q${cx + wall(0)} ${y(0)} ${cx + wall(0) + 0.4} ${y(0) - 7} L${cx + wall(dims.h)} ${y(dims.h)} Z`;

  // The colours down the drink, from its top: foam, the upper colour, the lower, and the syrup settled at the bottom.
  const half = Math.max(0.012, liquid.soft * 0.5);
  const cap = look.foam * Math.min(0.24, 0.26 / Math.max(0.6, tallDrink));
  const stops: [number, string][] = [];
  if (cap > 0) stops.push([0, look.foamColor], [cap - 0.012, look.foamColor], [cap + 0.012, liquid.top]);
  else stops.push([0, liquid.top]);
  stops.push([Math.max(cap + 0.02, 1 - liquid.split - half), liquid.top], [Math.min(1, 1 - liquid.split + half), liquid.bottom]);
  if (look.sugar > 0) stops.push([1 - (0.16 + 0.2 * look.sugar), liquid.bottom], [1, mixHex(liquid.bottom, darker(liquid.bottom), 0.6 * look.sugar)]);
  else stops.push([1, liquid.bottom]);

  const bits: ReactNode[] = [];
  let stack = FLOOR;
  for (const topping of look.toppings) {
    const shape = BITS[topping.kind];
    const random = seeded(`${topping.key}:${topping.kind}:${topping.color}`);
    const r = shape.r * px;
    const edge = mixHex(topping.color, "#000000", 0.22);
    const one = (x: number, at: number, key: string, turn = 0) =>
      shape.square ? (
        <rect key={key} x={x - r * 0.86} y={at - r * 0.86} width={r * 1.72} height={r * (topping.kind === "jelly" ? 2.6 : 1.72)} rx={r * 0.3} fill={topping.color} stroke={edge} strokeWidth="0.4" opacity={topping.kind === "jelly" ? 0.8 : 1} transform={`rotate(${turn} ${x} ${at})`} />
      ) : (
        <g key={key}>
          <circle cx={x} cy={at} r={r} fill={topping.color} stroke={edge} strokeWidth="0.4" />
          {r > 3 ? <circle cx={x - r * 0.3} cy={at - r * 0.34} r={r * 0.22} fill="#ffffff" opacity="0.5" /> : null}
        </g>
      );
    if (shape.rows > 0) {
      const rows = Math.max(1, Math.round(shape.rows * topping.amount));
      for (let row = 0; row < rows; row++) {
        const v = stack + shape.r + row * shape.r * 1.72;
        if (v > surface - shape.r) break;
        const reach = side(v) - r * 0.9;
        const n = Math.max(1, Math.floor((reach * 2) / (r * 2.02)) + 1);
        for (let i = 0; i < n; i++) {
          const x = cx - reach + (n === 1 ? reach : (i / (n - 1)) * reach * 2) + (row % 2 ? r * 0.5 : 0) * (i === n - 1 ? 0 : 1);
          bits.push(one(Math.min(cx + reach, x), y(v), `${topping.key}-${row}-${i}`, (random() - 0.5) * 50));
        }
      }
      stack += rows * shape.r * 1.72 + shape.r * 0.3;
    } else if (topping.kind === "slice") {
      const n = Math.max(1, Math.round(2 * topping.amount));
      for (let i = 0; i < n; i++) {
        const v = FLOOR + tallDrink * (0.36 + i * 0.28);
        const x = cx + (i % 2 ? 0.34 : -0.3) * side(v);
        bits.push(
          <g key={`${topping.key}-${i}`}>
            <circle cx={x} cy={y(v)} r={r} fill={topping.color} />
            <circle cx={x} cy={y(v)} r={r * 0.82} fill="#fff6d8" opacity="0.75" />
            <circle cx={x} cy={y(v)} r={r * 0.72} fill={mixHex(topping.color, "#ffffff", 0.45)} />
          </g>,
        );
      }
    } else {
      const sago = topping.kind === "sago";
      const n = Math.round((sago ? 26 : 9) * topping.amount);
      const [low, high] = [stack + 0.04, sago ? stack + 0.04 + (surface - stack) * 0.6 : surface - 0.22];
      for (let i = 0; i < n; i++) {
        const v = low + (high - low) * random();
        bits.push(one(cx + (random() * 2 - 1) * (side(v) - r * 1.4), y(v), `${topping.key}-${i}`, random() * 90));
      }
    }
  }

  const cubes: ReactNode[] = [];
  const random = seeded("ice");
  const count = Math.round(look.ice * 5);
  for (let i = 0; i < count; i++) {
    const v = surface - 0.05 - (i % 2) * 0.13;
    const x = cx + ((i + 0.5) / count - 0.5) * 2 * (side(v) - 0.09 * px);
    const size = 0.15 * px;
    cubes.push(<rect key={i} x={x - size / 2} y={y(v) - size / 2} width={size} height={size} rx={size * 0.2} fill="#ffffff" opacity="0.46" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="0.6" transform={`rotate(${(random() - 0.5) * 40} ${x} ${y(v)})`} />);
  }

  const lidWide = wall(dims.h) + 0.027 * px;
  const straw = { x1: cx - dims.rb * 0.42 * px, y1: y(FLOOR + 0.02), x2: cx + dims.rt * 0.3 * px, y2: y(dims.h + STRAW_ABOVE) };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} aria-hidden focusable="false">
      <defs>
        <linearGradient id={`${id}d`} gradientUnits="userSpaceOnUse" x1="0" y1={y(surface)} x2="0" y2={y(FLOOR)}>
          {stops.map(([at, color], i) => (
            <stop key={i} offset={Math.min(1, Math.max(0, at))} stopColor={color} />
          ))}
        </linearGradient>
        <radialGradient id={`${id}s`}>
          <stop offset="0" stopColor="#1b1206" stopOpacity="0.3" />
          <stop offset="0.5" stopColor="#1b1206" stopOpacity="0.14" />
          <stop offset="1" stopColor="#1b1206" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.3" />
          <stop offset="0.2" stopColor="#ffffff" stopOpacity="0.02" />
          <stop offset="0.8" stopColor="#ffffff" stopOpacity="0.02" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.24" />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <path d={drink} />
        </clipPath>
      </defs>
      <ellipse cx={cx} cy={y(0) + 1} rx={dims.rb * px * 2.3} ry={dims.rb * px * 0.5} fill={`url(#${id}s)`} />
      <line {...straw} style={{ stroke: "var(--color-accent)" }} strokeWidth={0.112 * px} />
      <line {...straw} stroke="#ffffff" strokeOpacity="0.3" strokeWidth={0.03 * px} transform={`translate(${-0.026 * px} 0)`} />
      {tallDrink > 0.05 ? (
        <g clipPath={`url(#${id}c)`}>
          {opaque ? null : <g opacity="0.5">{bits}</g>}
          <path d={drink} fill={`url(#${id}d)`} opacity={opaque ? 1 : Math.min(0.9, liquid.opacity + 0.14)} />
          {liquid.streaks
            ? [0.12, 0.3, 0.46, 0.62, 0.8, 0.93].map((at, i) => {
                const x = cx + (at * 2 - 1) * side(FLOOR + tallDrink * 0.5);
                const top = y(FLOOR + tallDrink * (0.5 + ((i * 37) % 40) / 100));
                return <path key={i} d={`M${x - 5} ${y(FLOOR)} Q${x - 2} ${(top + y(FLOOR)) / 2} ${x} ${top} Q${x + 2} ${(top + y(FLOOR)) / 2} ${x + 5} ${y(FLOOR)} Z`} fill={liquid.streaks} opacity="0.7" />;
              })
            : null}
          {liquid.streaks ? <rect x="0" y={y(FLOOR + tallDrink * 0.12)} width={W} height={tallDrink * 0.14 * px} fill={liquid.streaks} opacity="0.6" /> : null}
          {opaque ? bits : <g opacity="0.75">{bits}</g>}
          {cubes}
        </g>
      ) : null}
      <path d={cup} fill={`url(#${id}g)`} stroke="#ffffff" strokeOpacity="0.85" strokeWidth="1.3" strokeLinejoin="round" />
      <path d={`M${cx - wall(dims.h * 0.88) + 5} ${y(dims.h * 0.88)} L${cx - wall(dims.h * 0.2) + 4.4} ${y(dims.h * 0.2)}`} stroke="#ffffff" strokeOpacity="0.55" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d={`M${cx - lidWide} ${y(dims.h - 0.06)} L${cx - lidWide} ${y(dims.h + 0.01)} Q${cx - lidWide} ${y(dims.h + 0.04)} ${cx - lidWide + 5} ${y(dims.h + 0.04)} L${cx + lidWide - 5} ${y(dims.h + 0.04)} Q${cx + lidWide} ${y(dims.h + 0.04)} ${cx + lidWide} ${y(dims.h + 0.01)} L${cx + lidWide} ${y(dims.h - 0.06)} Z`}
        style={{ fill: "color-mix(in srgb, var(--color-accent) 16%, #ffffff)" }}
        fillOpacity="0.62"
        stroke="#ffffff"
        strokeOpacity="0.9"
        strokeWidth="1"
      />
    </svg>
  );
}
