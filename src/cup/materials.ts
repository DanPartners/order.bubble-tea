import {
  CanvasTexture,
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
  Vector3,
  Vector4,
  type Side,
  type Texture,
} from "three";
import { seeded } from "./dims";

/**
 * What the cup is made of, to the eye (DAN-126): clear plastic with water
 * on it, a drink that hides what is deep in it and shows what is pressed to
 * the side, ice with a cloud at its heart, and the things in the drink.
 *
 * The library's materials do the lighting. Each one here adds what a drink
 * in a cup needs and the library does not have: every surface knows where
 * it is in the cup, and how much drink lies between it and the eye.
 */

const TAU = Math.PI * 2;

/**
 * What every surface is told about the cup and the drink in it. Places are
 * in the cup's own space: the middle of its foot at the origin, its axis up.
 */
export type CupFacts = {
  /** From the world to the cup's own space. */
  uToCup: { value: Matrix4 };
  /** Where the cup is seen from. */
  uEye: { value: Vector3 };
  /** The drink's side: how wide it is at the cup's foot and at the rim's height, that height, and the floor. */
  uCone: { value: Vector4 };
  /** The drink's top, as a plane: a place is under it when the plane's first three numbers, times the place, come to less than the fourth. */
  uTop: { value: Vector4 };
  /** How quickly the drink hides what is in it: the higher, the nearer the side a thing must be to be seen. */
  uThick: { value: number };
  /** How deep the foam on the drink is, down from its top. Nothing in foam is seen through it. */
  uCap: { value: number };
  /** How much water has gathered on the outside of the cup, from 0 to 1. */
  uWet: { value: number };
  uBeads: { value: Texture | null };
  uFroth: { value: Texture | null };
};

export function cupFacts(): CupFacts {
  return {
    uToCup: { value: new Matrix4() },
    uEye: { value: new Vector3(0, 1, 5) },
    uCone: { value: new Vector4(0.3, 0.44, 1.32, 0.03) },
    uTop: { value: new Vector4(0, 1, 0, 0.03) },
    uThick: { value: 55 },
    uCap: { value: 0 },
    uWet: { value: 0 },
    uBeads: { value: null },
    uFroth: { value: null },
  };
}

/** How thick a drink is to the eye, from how far it can be seen through: 1 not at all (milk). */
export function thickness(opacity: number): number {
  if (opacity >= 0.93) return 55;
  // Through the middle of the cup, a drink of this opacity lets this much of what is behind it show.
  return -Math.log(1 - Math.min(0.9, Math.max(0.05, opacity))) / 0.42;
}

const VERTEX_PARS = /* glsl */ `
uniform mat4 uToCup;
varying vec3 vCup;
#ifdef CUP_TURNED
  attribute float around;
  varying float vAround;
#endif
#ifdef CUP_PARTS
  attribute vec2 part;
  varying vec2 vPart;
#endif
#ifdef CUP_BLOCK
  varying vec3 vBlock;
  varying float vWhich;
#endif
`;

const VERTEX_BODY = /* glsl */ `
{
  vec4 inCup = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    inCup = instanceMatrix * inCup;
  #endif
  vCup = ( uToCup * modelMatrix * inCup ).xyz;
}
#ifdef CUP_TURNED
  vAround = around;
#endif
#ifdef CUP_PARTS
  vPart = part;
#endif
#ifdef CUP_BLOCK
  vBlock = position;
  vWhich = float( gl_InstanceID );
#endif
`;

const FRAGMENT_PARS = /* glsl */ `
uniform vec3 uEye;
uniform vec4 uCone;
uniform vec4 uTop;
uniform float uThick;
uniform float uCap;
uniform float uWet;
uniform sampler2D uBeads;
uniform sampler2D uFroth;
varying vec3 vCup;
#ifdef CUP_TURNED
  varying float vAround;
#endif
#ifdef CUP_PARTS
  varying vec2 vPart;
#endif
#ifdef CUP_BLOCK
  varying vec3 vBlock;
  varying float vWhich;
#endif

// How far the drink goes on from a place in it, toward v: to its side, its top or the floor, whichever comes first.
float drinkAhead( vec3 p, vec3 v ) {
  float lean = ( uCone.y - uCone.x ) / uCone.z;
  float r = uCone.x + lean * p.y;
  float c = dot( p.xz, p.xz ) - r * r;
  // Past the cup's side or over its rim there is no drink, whatever its top would cover.
  if ( c >= 0.0 || p.y > uCone.z ) return 0.0;
  float t = 1000.0;
  float rise = dot( uTop.xyz, v );
  if ( rise > 0.0001 ) t = max( 0.0, uTop.w - dot( uTop.xyz, p ) ) / rise;
  float a = dot( v.xz, v.xz ) - lean * lean * v.y * v.y;
  float b = dot( p.xz, v.xz ) - r * lean * v.y;
  if ( abs( a ) > 0.00001 ) {
    float d = b * b - a * c;
    if ( d > 0.0 ) {
      float side = ( sqrt( d ) - b ) / a;
      if ( side > 0.0 ) t = min( t, side );
    }
  } else if ( b > 0.00001 ) {
    t = min( t, - c / ( 2.0 * b ) );
  }
  if ( v.y < - 0.0001 ) t = min( t, max( 0.0, ( uCone.w - p.y ) / v.y ) );
  return t;
}

// How much of that way is through the foam on the drink.
float frothAhead( vec3 p, vec3 v, float ahead ) {
  if ( uCap <= 0.0 ) return 0.0;
  float under = uTop.w - dot( uTop.xyz, p );
  float rise = dot( uTop.xyz, v );
  if ( abs( rise ) < 0.0001 ) return under < uCap ? ahead : 0.0;
  float foot = ( under - uCap ) / rise;
  float top = under / rise;
  return max( 0.0, min( ahead, max( foot, top ) ) - max( 0.0, min( foot, top ) ) );
}

// Whether a place is under the drink: under its top, and in the cup. What has fallen out of a tipped cup is not.
float underDrink( vec3 p ) {
  float lean = ( uCone.y - uCone.x ) / uCone.z;
  float r = uCone.x + lean * p.y + 0.03;
  return step( 0.0, uTop.w - dot( uTop.xyz, p ) ) * step( dot( p.xz, p.xz ), r * r ) * step( p.y, uCone.z + 0.03 );
}

// How much of a thing in the cup shows: all of it out of the drink, less the more drink lies between it and the eye.
float showsThrough( vec3 p ) {
  if ( uTop.w - dot( uTop.xyz, p ) <= 0.0 ) return 1.0;
  vec3 v = normalize( uEye - p );
  float ahead = drinkAhead( p, v );
  return exp( - uThick * ahead - 70.0 * frothAhead( p, v, ahead ) );
}

float brightest( vec3 light ) {
  return max( max( light.r, light.g ), light.b );
}

// A surface's facing, turned by the slopes of a pattern laid on it.
vec3 bumped( vec3 n, vec2 at, vec2 slope ) {
  vec3 q0 = dFdx( - vViewPosition );
  vec3 q1 = dFdy( - vViewPosition );
  vec2 s0 = dFdx( at );
  vec2 s1 = dFdy( at );
  vec3 q1perp = cross( q1, n );
  vec3 q0perp = cross( n, q0 );
  vec3 along = q1perp * s0.x + q0perp * s1.x;
  vec3 across = q1perp * s0.y + q0perp * s1.y;
  float most = max( dot( along, along ), dot( across, across ) );
  float scale = most == 0.0 ? 0.0 : inversesqrt( most );
  return normalize( n - ( along * slope.x + across * slope.y ) * scale );
}

float speck( vec3 p ) {
  return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 );
}

// Soft, lumpy numbers through space, from 0 to 1.
float lumps( vec3 p ) {
  vec3 i = floor( p );
  vec3 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( mix( speck( i ), speck( i + vec3( 1, 0, 0 ) ), f.x ), mix( speck( i + vec3( 0, 1, 0 ) ), speck( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
    mix( mix( speck( i + vec3( 0, 0, 1 ) ), speck( i + vec3( 1, 0, 1 ) ), f.x ), mix( speck( i + vec3( 0, 1, 1 ) ), speck( i + vec3( 1, 1, 1 ) ), f.x ), f.y ),
    f.z
  );
}
`;

type Hooks = {
  /** A name for the program: two materials with the same hooks share one. */
  key: string;
  defines?: string[];
  pars?: string;
  /** After the surface's own colour is known. */
  colour?: string;
  /** After its roughness is known. */
  rough?: string;
  /** After its facing is known. */
  facing?: string;
  /** After the light on it is added up: `outgoingLight` and `diffuseColor.a` are what is drawn. */
  out: string;
};

function extend<M extends MeshStandardMaterial>(material: M, facts: CupFacts, hooks: Hooks): M {
  const defines = (hooks.defines ?? []).map((name) => `#define ${name}`).join("\n");
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, facts);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${defines}\n${VERTEX_PARS}`).replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${defines}\n${FRAGMENT_PARS}\n${hooks.pars ?? ""}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${hooks.colour ?? ""}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${hooks.rough ?? ""}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${hooks.facing ?? ""}`)
      .replace("#include <opaque_fragment>", `${hooks.out}\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `dan-cup-${hooks.key}`;
  return material;
}

/**
 * Clear plastic: the cup's side, the lid. It is seen by what it reflects.
 * Where it faces the eye it reflects little and is seen through; toward its
 * edges it reflects more and more, the dark of the room as well as its
 * lamps, and that is what draws a clear cup's outline. `beads` puts water
 * on it, below the drink's top: each bead catches the light.
 */
export function glass(facts: CupFacts, options: { color?: number; opacity: number; roughness: number; side: Side; shine?: number; edge?: number; beads?: boolean }): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    color: options.color ?? 0xffffff,
    roughness: options.roughness,
    metalness: 0,
    transparent: true,
    opacity: options.opacity,
    side: options.side,
    depthWrite: false,
    envMapIntensity: options.shine ?? 1,
  });
  const edge = (options.edge ?? 0.5).toFixed(3);
  return extend(material, facts, {
    key: `glass-${options.beads ? "beads" : "bare"}-${edge}`,
    defines: options.beads ? ["CUP_TURNED", "CUP_BEADS"] : [],
    pars: /* glsl */ `
      float cupWet = 0.0;
      float cupBead = 0.0;
      float cupRing = 0.0;
    `,
    facing: /* glsl */ `
      #ifdef CUP_BEADS
      {
        // Water gathers where the cold drink is behind the plastic, and thins out above it.
        float under = uTop.w - dot( uTop.xyz, vCup );
        cupWet = uWet * smoothstep( - 0.05, 0.03, under ) * smoothstep( 0.01, 0.06, vCup.y );
        vec2 at = vec2( vAround * 3.2, vCup.y * 1.3 );
        // It gathers in patches, not evenly. A cup drawn too small to show a bead shows none: no speckle.
        cupWet *= 0.35 + 0.65 * smoothstep( 0.35, 0.7, lumps( vec3( at * 2.6, 3.0 ) ) );
        cupWet *= 1.0 - smoothstep( 1.4, 3.2, fwidth( at.y ) * 512.0 );
        vec4 bead = texture2D( uBeads, at );
        // A bead is a lens: dark round its edge, light in its middle.
        cupRing = cupWet * smoothstep( 0.0, 0.2, bead.b ) * ( 1.0 - smoothstep( 0.2, 0.8, bead.b ) );
        cupBead = cupWet * smoothstep( 0.3, 1.0, bead.b );
        normal = bumped( normal, at, ( bead.xy - 0.5 ) * 1.7 * cupWet );
      }
      #endif
    `,
    out: /* glsl */ `
    {
      float facing = saturate( dot( normal, normalize( vViewPosition ) ) );
      float mirror = ( 0.04 + 0.96 * pow( 1.0 - facing, 3.0 ) ) * ${edge};
      float body = diffuseColor.a + cupBead * 0.07;
      float alpha = clamp( body + cupRing * 0.08 + max( brightest( totalSpecular ), mirror ), 0.0, 1.0 );
      outgoingLight = ( totalDiffuse * body + totalSpecular ) / max( alpha, 0.0001 );
      diffuseColor.a = alpha;
    }
    `,
  });
}

/**
 * The drink. Its side takes the light softly and does not shine: the cup in
 * front of it does that. Its top is wet and shines, unless foam covers it.
 * How solid it looks comes from how much of it the eye looks through: a
 * clear tea is deep in the middle of the cup and thin at its edges. The
 * colours are given point by point (`color`), with how much is settled or
 * foam in their fourth number; `part` says which points are the top, and
 * how much foam is at each.
 */
export function drink(facts: CupFacts): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 1 });
  return extend(material, facts, {
    key: "drink",
    defines: ["CUP_TURNED", "CUP_PARTS"],
    pars: /* glsl */ `
      vec2 cupFrothAt = vec2( 0.0 );
      float cupFroth = 0.0;
    `,
    colour: /* glsl */ `
    {
      // Foam is bubbles: each a little darker round its edge.
      cupFrothAt = mix( vec2( vAround * 7.0, vCup.y * 2.8 ), vCup.xz * 2.4, step( 0.5, vPart.x ) );
      vec4 froth = texture2D( uFroth, cupFrothAt );
      // Drawn too small to show a bubble, foam is smooth.
      cupFroth = vPart.y * ( 1.0 - smoothstep( 1.4, 3.2, length( dFdx( cupFrothAt ) ) * 256.0 ) );
      diffuseColor.rgb *= 1.0 - ( 1.0 - froth.b ) * 0.09 * cupFroth;
    }
    `,
    rough: /* glsl */ `
      roughnessFactor = mix( 1.0, mix( 0.07, 0.85, vPart.y ), vPart.x );
    `,
    facing: /* glsl */ `
    {
      vec4 froth = texture2D( uFroth, cupFrothAt );
      normal = bumped( normal, cupFrothAt, ( froth.xy - 0.5 ) * 1.6 * cupFroth );
    }
    `,
    out: /* glsl */ `
    {
      vec3 toEye = normalize( uEye - vCup );
      float deep = drinkAhead( vCup - toEye * 0.004, - toEye );
      float body = 1.0 - exp( - uThick * deep );
      // A clear drink is richer where it is deep, and bright where the light comes through it.
      float clear = 1.0 - smoothstep( 6.0, 30.0, uThick );
      vec3 lit = totalDiffuse * mix( 1.0, 0.72 + 0.42 * exp( - 3.0 * deep ), clear );
      lit = pow( lit, vec3( 1.0 + 0.25 * clear * ( 1.0 - exp( - 2.0 * deep ) ) ) );
      float gloss = vPart.x * ( 1.0 - 0.9 * vPart.y );
      float wet = gloss * brightest( totalSpecular );
      float alpha = clamp( max( diffuseColor.a, body ) + wet, 0.0, 1.0 );
      outgoingLight = ( lit * ( alpha - wet ) + totalSpecular * gloss ) / max( alpha, 0.0001 ) + totalEmissiveRadiance;
      diffuseColor.a = alpha;
    }
    `,
  });
}

/** How a thing in the drink takes the light. */
export type Stuff = {
  color: string;
  roughness: number;
  /** A wet coat over it, from 0 to 1: a pearl in syrup. */
  coat?: number;
  /** Seen through, this much of it showing. */
  opacity?: number;
  /** Light coming through its edges, in its own colour: a pearl is not quite black. */
  glow?: number;
  map?: Texture;
};

/**
 * A thing in the drink: a pearl, a bean, a cube of jelly. Out of the drink
 * it is all there. In it, it shows less the more drink is between it and
 * the eye, so in milk a pearl is a dark patch where it presses on the side
 * of the cup and fades away round its edge.
 */
export function inDrink(facts: CupFacts, stuff: Stuff): MeshPhysicalMaterial {
  const material = new MeshPhysicalMaterial({
    color: new Color(stuff.color),
    roughness: stuff.roughness,
    metalness: 0,
    clearcoat: stuff.coat ?? 0,
    clearcoatRoughness: 0.12,
    transparent: true,
    opacity: stuff.opacity ?? 1,
    envMapIntensity: 1.1,
    map: stuff.map ?? null,
  });
  const glow = (stuff.glow ?? 0).toFixed(3);
  return extend(material, facts, {
    key: `stuff-${glow}`,
    out: /* glsl */ `
    {
      float shows = showsThrough( vCup );
      float under = underDrink( vCup );
      float facing = saturate( dot( normal, normalize( vViewPosition ) ) );
      vec3 through = diffuseColor.rgb * ${glow} * pow( 1.0 - facing, 2.0 );
      // Under the drink its own shine is mostly the cup's to show.
      vec3 matt = totalDiffuse + totalEmissiveRadiance + through;
      outgoingLight = mix( outgoingLight + through, matt, under * 0.85 );
      diffuseColor.a *= shows;
      if ( diffuseColor.a < 0.004 ) discard;
    }
    `,
  });
}

/**
 * Ice: clear at its faces, cloudy at its heart, bright along its edges.
 * In the drink it shows as the things in the drink do: only where it is
 * near the side, or pokes out of the top.
 */
export function ice(facts: CupFacts): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ color: 0xf2f8fc, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.16, depthWrite: true, envMapIntensity: 1.5 });
  return extend(material, facts, {
    key: "ice",
    defines: ["CUP_BLOCK"],
    out: /* glsl */ `
    {
      float shows = showsThrough( vCup );
      float under = underDrink( vCup );
      float facing = saturate( dot( normal, normalize( vViewPosition ) ) );
      // The cloud: thickest in the middle of the block, in drifts, with a few cracks through it.
      vec3 at = vBlock * 9.0 + vWhich * 7.3;
      float drift = lumps( at ) * 0.65 + lumps( at * 2.3 ) * 0.35;
      float heart = 1.0 - smoothstep( 0.02, 0.09, length( vBlock ) );
      float cloud = ( 0.25 + 0.75 * heart ) * smoothstep( 0.3, 0.75, drift );
      float crack = 1.0 - smoothstep( 0.0, 0.035, abs( lumps( at * 0.7 + 11.0 ) - 0.5 ) );
      float edge = pow( 1.0 - facing, 2.5 );
      float body = diffuseColor.a + cloud * 0.42 + crack * 0.16 + edge * 0.34;
      float shine = brightest( totalSpecular ) * mix( 1.0, 0.45, under );
      float alpha = clamp( body + shine, 0.0, 1.0 );
      outgoingLight = ( totalDiffuse * body + totalSpecular * mix( 1.0, 0.45, under ) ) / max( alpha, 0.0001 );
      diffuseColor.a = alpha * shows;
      if ( diffuseColor.a < 0.004 ) discard;
    }
    `,
  });
}

/**
 * Round beads on a flat field, as a picture that repeats without a seam:
 * water on the outside of the cup, bubbles in foam. Red and green are a
 * bead's slopes across and up, blue how far into a bead a point is.
 */
function beads(word: string, size: number, sorts: { count: number; from: number; to: number }[], steep: number): DataTexture {
  const height = new Float32Array(size * size);
  const random = seeded(word);
  for (const sort of sorts) {
    for (let n = 0; n < sort.count; n++) {
      const r = sort.from + (sort.to - sort.from) * random() ** 2;
      const [cx, cy] = [Math.floor(random() * size), Math.floor(random() * size)];
      const reach = Math.ceil(r);
      for (let dy = -reach; dy <= reach; dy++) {
        for (let dx = -reach; dx <= reach; dx++) {
          const d = (dx * dx + dy * dy) / (r * r);
          if (d >= 1) continue;
          const at = ((cy + dy + size) % size) * size + ((cx + dx + size) % size);
          // A bead sits low and round on the plastic.
          height[at] = Math.max(height[at], r * (1 - d));
        }
      }
    }
  }
  const data = new Uint8Array(size * size * 4);
  const read = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  const byte = (slope: number) => Math.round(128 + Math.max(-1, Math.min(1, slope * steep)) * 127);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const at = (y * size + x) * 4;
      data[at] = byte((read(x + 1, y) - read(x - 1, y)) / 2);
      data[at + 1] = byte((read(x, y + 1) - read(x, y - 1)) / 2);
      data[at + 2] = Math.round(255 * Math.min(1, read(x, y) / 1.5));
      data[at + 3] = 255;
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Water on a cold cup: a mist of small beads, some larger, a few that have run together. */
export function waterBeads(): DataTexture {
  return beads("water", 512, [{ count: 26, from: 9, to: 15 }, { count: 190, from: 3.5, to: 8 }, { count: 1500, from: 1.2, to: 3.2 }], 0.75);
}

/** Foam: bubbles packed against each other. */
export function frothBubbles(): DataTexture {
  return beads("froth", 256, [{ count: 40, from: 7, to: 12 }, { count: 420, from: 3, to: 7 }, { count: 2600, from: 1.4, to: 3 }], 0.55);
}

/** A soft round patch, dark in the middle and gone at the edge: the cup's shadow, and the light the drink throws. */
export function softDisc(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.35, "rgba(255,255,255,0.62)");
  gradient.addColorStop(0.7, "rgba(255,255,255,0.16)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

/** A slice of citrus of this colour, seen flat: its rind, the pale pith inside that, and segments with their threads. */
export function sliceFace(hex: string): CanvasTexture {
  const size = 256;
  const half = size / 2;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d")!;
  const random = seeded("slice");
  const fruit = new Color(hex);
  const shade = (toward: number, amount: number) => `#${fruit.clone().lerp(new Color(toward), amount).getHexString()}`;
  context.fillStyle = shade(0x8a5a00, 0.12);
  context.beginPath();
  context.arc(half, half, half, 0, TAU);
  context.fill();
  context.fillStyle = shade(0xfffbe8, 0.82);
  context.beginPath();
  context.arc(half, half, half * 0.9, 0, TAU);
  context.fill();
  const segments = 9;
  for (let i = 0; i < segments; i++) {
    const [a, b] = [(i / segments) * TAU + 0.07, ((i + 1) / segments) * TAU - 0.07];
    const middle = (a + b) / 2;
    context.save();
    context.beginPath();
    context.moveTo(half + Math.cos(middle) * 11, half + Math.sin(middle) * 11);
    context.arc(half, half, half * 0.8, a, b);
    context.closePath();
    // The flesh is deepest at the rind and paler toward the middle.
    const flesh = context.createRadialGradient(half, half, half * 0.1, half, half, half * 0.8);
    flesh.addColorStop(0, shade(0xfffbe8, 0.45));
    flesh.addColorStop(1, shade(0xfffbe8, 0.12));
    context.fillStyle = flesh;
    context.fill();
    context.clip();
    // The threads of the fruit, from the middle out.
    for (let n = 0; n < 60; n++) {
      const at = a + (b - a) * random();
      const [from, to] = [0.1 + random() * 0.35, 0.45 + random() * 0.35];
      context.strokeStyle = random() < 0.55 ? "rgba(255,253,240,0.42)" : shade(0x8a5a00, 0.22) + "66";
      context.lineWidth = 0.8 + random() * 1.8;
      context.beginPath();
      context.moveTo(half + Math.cos(at) * half * from, half + Math.sin(at) * half * from);
      context.lineTo(half + Math.cos(at) * half * to, half + Math.sin(at) * half * to);
      context.stroke();
    }
    context.restore();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
