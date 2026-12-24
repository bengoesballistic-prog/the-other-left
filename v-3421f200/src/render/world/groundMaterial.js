// One recipe for everything underfoot. The road, its verge, the forest floor and the mud are the same shader with
// parts switched on, so where two meshes meet they agree about every pixel.
//
//   core    : between the edges of the road, nothing but gravel, wheel tracks and what grows on the crown
//   verge   : the crumbling edge of the road and the first metres of forest
//   terrain : forest floor only
//   mud     : everything, plus churned mud and standing water
import * as THREE from '../../../vendor/three.module.js';
import { LAYERS } from './paint.js';
import { BUMP_SLOPE } from './textures.js';
import { CORE_EDGE, MUD_RELIEF } from './road.js';
import { SUN_DIR } from '../look.js';

/** @typedef {'core' | 'verge' | 'terrain' | 'mud'} GroundPart */

const num = (x) => { const s = String(x); return s.includes('.') ? s : s + '.0'; };
const LAYER_GLSL = Object.entries(LAYERS).map(([k, l]) => `#define L_${k.toUpperCase()} ${num(l.i)}\n#define M_${k.toUpperCase()} ${num(1 / l.metres)}`).join('\n');

const LIGHT_PARS = /* glsl */ `
  uniform sampler2D tCanopy; uniform vec4 uCanopy;
  vec2 gLight;                 // from the canopy map: sun, open sky
  float gBounce;               // sunlight lying about nearby
  float gShade = 1.0;          // small-scale occlusion, 1 = open
  void readLight(vec3 world) {
    vec2 uv = world.xz * uCanopy.xy + uCanopy.zw;
    gLight = texture(tCanopy, uv).rg;
    gBounce = textureLod(tCanopy, uv, 4.0).r;
  }`;

const PARS = /* glsl */ `
  ${LAYER_GLSL}
  uniform mediump sampler2DArray tColour; uniform mediump sampler2DArray tSlopes;
  uniform sampler2D tNoise; uniform sampler2D tBumps;
  ${LIGHT_PARS}
  varying vec3 vWorld; varying vec3 vUp; varying vec4 vMixA; varying vec4 vMixB;
  varying vec4 vRoad;               // metres along, metres right of centre, heading, metres outside the edge

  struct Soil { vec3 c; float h; vec2 slope; float shade; float rough; };

  Soil soil(vec2 p, float layer) {
    vec4 a = texture(tColour, vec3(p, layer)), b = texture(tSlopes, vec3(p, layer));
    vec2 n = b.xy * 2.0 - 1.0;
    return Soil(a.rgb, a.a, n / max(0.35, sqrt(max(0.0, 1.0 - dot(n, n)))), b.z, b.w);
  }
  // the same without relief, for things lying on top when every texture read counts
  Soil flatSoil(vec2 p, float layer) {
    #ifdef LITE
      vec4 a = texture(tColour, vec3(p, layer)); return Soil(a.rgb, a.a, vec2(0.0), 0.85, 0.95);
    #else
      return soil(p, layer);
    #endif
  }
  Soil blend(Soil a, Soil b, float t) {
    return Soil(mix(a.c, b.c, t), mix(a.h, b.h, t), mix(a.slope, b.slope, t), mix(a.shade, b.shade, t), mix(a.rough, b.rough, t));
  }
  // how much of the thing on top shows, when it sticks up through what lies below
  float over(float amount, float top, float below, float soft) { return smoothstep(-soft, soft, amount * 2.0 - 1.0 + (top - below) * 0.7); }
  // smooth random hills: height 0..1 and its slope per metre
  vec3 hills(vec2 p, vec2 scale) { vec3 t = texture(tBumps, p * scale).rgb; return vec3(t.x, (t.yz * 2.0 - 1.0) * ${num(BUMP_SLOPE)} * scale); }

  Soil gGround;
`;

const ROAD_GLSL = /* glsl */ `
  Soil roadSoil(vec2 p, vec4 fine, vec4 streak, out float track) {
    float s = vRoad.x, lat = vRoad.y, a = abs(lat), tint = vMixB.x, damp = vMixB.y;
    #ifdef MUD
      float loose = 0.5;            // in mud chunks this slot carries the height of the mud instead
    #else
      float loose = vMixB.w;
    #endif
    vec2 across = vec2(cos(vRoad.z), -sin(vRoad.z)), along = vec2(across.y, -across.x);
    track = smoothstep(0.46, 0.16, abs(a - 0.72) + (streak.x - 0.5) * 0.34 + (fine.z - 0.5) * 0.18);
    float shoulder = smoothstep(-0.75, -0.05, vRoad.w);            // loose stuff swept to the sides
    // combed lengthwise by tyres, and pitted here and there
    #ifdef LITE
      vec3 groove = vec3(0.5, 0.0, 0.0), pit = vec3(0.0);
    #else
      vec3 groove = hills(vec2(lat + 0.4, s), vec2(0.55, 0.031)), pit = hills(p, vec2(0.15));
    #endif
    float pt = clamp((pit.x - 0.60) / 0.30, 0.0, 1.0), hole = pt * pt * (3.0 - 2.0 * pt) * (1.0 - shoulder);
    Soil g = soil(p * M_GRAVEL, L_GRAVEL), d = soil(p * M_DIRT, L_DIRT);
    // The gravel texture knows how high each stone stands. Fill it with packed fines up to a level and only the
    // taller stones still show: full tracks are smooth, the crown and the shoulders are loose.
    float level = 0.11 + 0.38 * track * (0.7 + 0.6 * streak.y) - 0.10 * shoulder + (0.5 - loose) * 0.18 + (fine.x - 0.5) * 0.26 + (0.5 - groove.x) * 0.16 + 0.22 * hole;
    Soil o = blend(d, g, smoothstep(level - 0.04, level + 0.05, g.h));
    #ifndef LITE
      float clump = texture(tColour, vec3(p * M_GRAVEL * 0.19 + 0.3, L_GRAVEL)).g / 0.27;
      o.c *= mix(1.0, clump, 0.42 - 0.2 * track);
    #endif
    // colour drifts along the stage: greyer, sandier, browner
    o.c *= mix(0.68, 0.99, tint) * mix(vec3(1.0, 0.99, 0.97), vec3(1.08, 0.99, 0.85), fine.w);
    o.c *= mix(vec3(1.05, 1.05, 1.06), vec3(0.80, 0.765, 0.72), track * (0.65 + 0.5 * streak.w)) * (1.0 + 0.10 * shoulder);
    // darker scuffs that run along the road
    o.c *= 1.0 - 0.22 * smoothstep(0.53, 0.70, streak.w) * smoothstep(1.8, 0.6, a);
    o.slope += across * (groove.y * 0.040 * (1.0 - 0.5 * track)) + along * (groove.z * 0.040);
    o.slope -= pit.yz * (0.045 * 6.0 * pt * (1.0 - pt) / 0.30 * (1.0 - shoulder)) * (0.5 + fine.y);
    o.c *= 1.0 - 0.30 * hole;
    float wet = clamp(damp * smoothstep(0.38, 0.62, fine.y * 0.6 + streak.y * 0.4 + damp * 0.2) + hole * 0.35, 0.0, 1.0);
    wet *= 1.0 - 0.9 * smoothstep(0.08, 0.40, gBounce);            // where the sun gets in, gravel dries
    // mud carried along on tyres, mostly in the tracks
    float drag = vMixA.w, smear = drag * smoothstep(0.42, 0.66, drag * (0.38 + 0.42 * track) + streak.y * 0.36 + fine.y * 0.30);
    smear *= 1.0 - 0.8 * smoothstep(level + 0.10, level + 0.32, g.h);            // the tallest stones stay clean
    o.c *= 1.0 - 0.38 * drag;
    o.c = mix(o.c, mix(vec3(0.102, 0.068, 0.042), vec3(0.049, 0.031, 0.019), drag * drag) * (0.6 + 0.8 * fine.x), smear * 0.92);
    o.c *= 1.0 - 0.38 * wet; o.rough = mix(mix(o.rough, 0.5, wet), 0.66, smear); o.slope *= (1.0 - 0.35 * wet) * (1.0 - 0.7 * smear);
    return o;
  }
`;

const FLOOR_GLSL = /* glsl */ `
  Soil floorSoil(vec2 p, vec4 fine, vec4 wide) {
    // hummocks: moss likes the tops, leaves and damp collect in the hollows
    vec3 lump = hills(p, vec2(0.37));
    float high = lump.x - 0.5;
    Soil o = soil(p * M_NEEDLES, L_NEEDLES);
    // one of four other things may lie on top. Take the likeliest: two layers cost the same everywhere.
    vec4 want = vMixA + ((fine - 0.5) * 0.7 + high * vec4(0.9, -0.8, 0.2, -0.3)) * step(0.02, vMixA);
    float best = max(max(want.x, want.y), max(want.z, want.w));
    float layer = want.x >= best ? L_MOSS : want.y >= best ? L_LEAVES : want.z >= best ? L_GRASS : L_DIRT;
    Soil t = flatSoil(p * M_NEEDLES, layer);
    if (layer == L_DIRT) t.c *= vec3(0.70, 0.60, 0.48);            // forest earth is darker than road dust
    o = blend(o, t, over(best, t.h, o.h, 0.22));
    float tint = vMixB.x, damp = vMixB.y;
    o.c *= mix(0.72, 1.26, tint) * mix(0.84, 1.16, wide.x) * mix(0.78, 1.16, smoothstep(0.25, 0.75, lump.x));
    o.slope += lump.yz * 0.13;
    o.shade *= mix(0.62, 1.0, smoothstep(0.22, 0.52, lump.x));
    o.c *= 1.0 - 0.25 * damp; o.rough = mix(o.rough, 0.7, damp * 0.6);
    return o;
  }
`;

const MUD_GLSL = /* glsl */ `
  uniform float uTime;
  uniform samplerCube tMirror; uniform vec3 uMirrorAt; uniform float uMirrorOn; uniform float uWallAt;
  float gWater = 0.0, gMud = 0.0, gDull = 0.0;

  // Stand-in until the photograph below exists, and for good on low quality: dark trunks against a pale sky.
  vec3 guess(vec3 r) {
    float az = atan(r.x, r.z), gap = texture(tNoise, vec2(az * 1.9, 0.31)).x * 0.55 + texture(tNoise, vec2(az * 7.3, 0.72)).y * 0.45;
    return mix(vec3(0.055, 0.060, 0.042), vec3(0.62, 0.60, 0.54), smoothstep(0.42, 0.60, gap + r.y * 0.9));
  }

  // What the puddle sees: the real trees and sky, photographed once from its middle. The two rows of trees stand
  // about uWallAt metres either side, so the picture is shifted as if painted on those walls.
  vec3 mirror(vec3 view, vec3 normal) {
    vec3 r = reflect(-view, normal); r.y = max(r.y, 0.004);
    vec2 right = vec2(cos(vRoad.z), -sin(vRoad.z));
    float across = dot(r.xz, right), at = dot(vWorld.xz - uMirrorAt.xz, right);
    float t = clamp((uWallAt * sign(across) - at) / (abs(across) < 1e-3 ? 1e-3 : across), 0.0, 45.0);
    vec3 look = vec3(vWorld.x - uMirrorAt.x, 0.0, vWorld.z - uMirrorAt.z) + r * t;
    float blur = clamp(length(vViewPosition) * 0.05, 0.0, 2.5);
    return textureLod(tMirror, look, blur).rgb;
  }
`;

/** Fills gGround. Runs where three.js would read the colour map. */
const compose = (part) => /* glsl */ `
  {
    vec2 p = vWorld.xz;
    vec4 wide = texture(tNoise, p * 0.037), fine = texture(tNoise, p * 0.29 + wide.yz * 0.13);
    readLight(vWorld);
    ${part === 'terrain' ? 'gGround = floorSoil(p, fine, wide);' : ''}
    ${part === 'core' ? /* glsl */ `
    vec4 streak = texture(tNoise, vec2(vRoad.y * 0.9, vRoad.x * 0.043));
    float track; Soil road = roadSoil(p, fine, streak, track);
    // What lives on the crown: scattered tufts in places, fallen leaves and needles elsewhere. Only the tall parts
    // of those textures are used, so gravel keeps showing between the blades.
    float crown = smoothstep(0.58, 0.10, abs(vRoad.y) + (fine.y - 0.5) * 0.7), grown = vMixB.z * crown * smoothstep(0.42, 0.62, fine.x * 0.6 + wide.w * 0.4 + (vMixB.z - 0.5) * 0.2);
    bool green = grown > 0.03;
    Soil top = flatSoil(p * M_NEEDLES, green ? L_GRASS : (vMixA.y > 0.45 ? L_LEAVES : L_NEEDLES));
    // nothing at the rim of this mesh: the verge mesh starts there with bare gravel too, so the join cannot show
    float inner = smoothstep(${num(CORE_EDGE)}, ${num(CORE_EDGE - 0.35)}, abs(vRoad.y));
    float bar = green ? mix(0.98, 0.34, grown) : mix(1.06, 0.60, (1.0 - track) * (0.25 + 0.75 * fine.z) * inner);
    gGround = blend(road, top, smoothstep(bar - 0.05, bar + 0.05, top.h));` : ''}
    ${part === 'verge' || part === 'mud' ? /* glsl */ `
    float edge = vRoad.w + (wide.z - 0.5) * 1.0 + (fine.x - 0.5) * 1.5;
    ${part === 'verge' ? `edge = mix(min(edge, -1.41), edge, smoothstep(${num(CORE_EDGE)}, ${num(CORE_EDGE + 0.45)}, abs(vRoad.y)));` : ''}
    // Read only the textures that can show here. Both limits lie where the other side already counts for nothing.
    bool seesFloor = edge > -1.4, seesRoad = edge < 1.55;
    Soil earth = Soil(vec3(0.0), 0.0, vec2(0.0), 1.0, 1.0), road = earth;
    if (seesFloor) earth = floorSoil(p, fine, wide);
    if (seesRoad) { float track; road = roadSoil(p, fine, texture(tNoise, vec2(vRoad.y * 0.9, vRoad.x * 0.043)), track); }
    if (!seesRoad) gGround = earth; else if (!seesFloor) gGround = road; else {
      float onRoad = smoothstep(0.16, -0.16, edge + (earth.h - road.h) * 0.55);
      gGround = blend(earth, road, onRoad);
      // stones kicked out onto the grass, grass and litter reaching in over the gravel
      float spill = smoothstep(0.0, 0.05, road.h - mix(0.30, 0.66, smoothstep(0.1, 1.1, edge))) * smoothstep(1.5, 0.5, edge);
      road.c *= 0.8; gGround = blend(gGround, road, spill * (1.0 - onRoad) * 0.85);
      float reach = mix(1.06, 0.30, smoothstep(-1.35, 0.1, edge));
      gGround = blend(gGround, earth, smoothstep(reach - 0.05, reach + 0.05, earth.h) * onRoad);
    }
    // the crease where the road drops into the ditch collects shade
    gGround.shade *= 1.0 - 0.2 * smoothstep(0.0, 0.5, vRoad.w) * smoothstep(1.7, 0.7, vRoad.w);` : ''}
    ${part === 'mud' ? MUD_COMPOSE : ''}
    diffuseColor.rgb = gGround.c; gShade = gGround.shade;
  }
`;

const MUD_COMPOSE = /* glsl */ `
    float amount = vMixB.z, relief = (vMixB.w - 0.5) / ${num(MUD_RELIEF)};
    Soil m = soil(vRoad.yx * M_MUD, L_MUD);
    // texture space is (right, forward): turn its slopes to face the world
    float cy = cos(vRoad.z), sy = sin(vRoad.z);
    m.slope = vec2(m.slope.x * cy - m.slope.y * sy, -m.slope.x * sy - m.slope.y * cy);
    float isMud = smoothstep(0.10, 0.30, amount + (fine.x - 0.5) * 0.40 + (m.h - 0.5) * 0.25);
    // spatter thrown out over the gravel and the grass, thicker close to the patch
    float dots = fine.y * 0.5 + fine.w * 0.5;
    float spat = smoothstep(0.0, 0.04, dots - mix(0.60, 0.34, clamp(amount * 3.0, 0.0, 1.0)));
    m.c *= mix(0.75, 1.15, wide.x) * vec3(0.94, 1.0, 1.08);
    gGround.c = mix(gGround.c, m.c * 0.95, spat * 0.9); gGround.rough = mix(gGround.rough, 0.5, spat);
    gGround = blend(gGround, m, isMud);
    float away = smoothstep(14.0, 42.0, length(vViewPosition));
    gGround.c *= 1.0 - 0.30 * isMud * away; gDull = isMud * smoothstep(8.0, 30.0, length(vViewPosition));
    float level = 0.003 - 0.004 * away + (wide.y - 0.5) * 0.028 + (fine.z - 0.5) * 0.014;
    float rise = relief + (m.h - 0.5) * 0.030 - level;
    gWater = isMud * smoothstep(0.005, -0.005, rise) * smoothstep(0.45, 0.75, amount + 0.2);
    gMud = isMud;
    // the wet line round each pool
    float shore = isMud * smoothstep(0.024, 0.0, rise) * (1.0 - gWater);
    gGround.c *= 1.0 - 0.45 * shore; gGround.rough = mix(gGround.rough, 0.22, shore);
    gGround.c = mix(gGround.c, vec3(0.034, 0.023, 0.014), gWater);
    gGround.rough = mix(gGround.rough, 0.05, gWater);
    vec2 ripple = (texture(tNoise, p * 1.9 + uTime * vec2(0.011, 0.017)).xy - 0.5) * 0.035;
    gGround.slope = mix(gGround.slope, ripple, gWater); gGround.shade = mix(gGround.shade, 1.0, gWater);
`;

/** Lights: swap the sharp shadow map for the baked one where the map runs out, and keep crevices dark. */
function sunAndShade() {
  const src = THREE.ShaderChunk.lights_fragment_begin;
  const cut = src.indexOf('getDirectionalLightInfo');
  let tail = src.slice(cut);
  tail = tail.replace(/directLight\.color \*= (\( directLight\.visible && receiveShadow \) \? getShadow\([^;]*);/, 'gRealSun = gFar < 1.0 ? $1 : 1.0;');
  tail = tail.replace('RE_Direct( directLight', 'directLight.color *= mix( gRealSun, gLight.r, gFar ) * gMicro;\n\t\tRE_Direct( directLight');
  return /* glsl */ `
    float gRealSun = 1.0, gFar = 1.0;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    { vec3 sc = vDirectionalShadowCoord[ 0 ].xyz; vec2 b = abs( sc.xy - 0.5 ) * 2.0; gFar = max( smoothstep( 0.80, 0.97, max( b.x, b.y ) ), step( 1.0, sc.z ) );
      // From the seat one pixel covers half a metre of road at 22 m. The sharp map would flicker out there; the baked
      // one is filtered, so hand over long before the edge of the shadow box.
      gFar = max( gFar, smoothstep( 15.0, 31.0, length( vViewPosition ) ) ); }
    #endif
    // stones shade their own feet when the sun is low
    float gMicro = clamp( gShade * 1.25 - 0.12, 0.0, 1.0 );
  ` + src.slice(0, cut) + tail;
}
/**
 * Rough ground is not a flat matte sheet: look toward the sun and you see the shaded side of every stone, look away
 * from it and you see the lit side. Without this the road ahead glares white whenever it runs into the light.
 */
const roughLight = (part) => /* glsl */ `
    {
      vec3 toEye = normalize( cameraPosition - vWorld );
      float graze = 1.0 - clamp( toEye.y, 0.0, 1.0 ), facing = dot( normalize( toEye.xz + 1e-4 ), vec2( ${num((SUN_DIR.x / Math.hypot(SUN_DIR.x, SUN_DIR.z)).toFixed(4))}, ${num((SUN_DIR.z / Math.hypot(SUN_DIR.x, SUN_DIR.z)).toFixed(4))} ) );
      reflectedLight.directDiffuse *= 1.0 + graze * graze * ( facing < 0.0 ? 0.40 * facing : 0.10 * facing );
      reflectedLight.directSpecular *= mix( 1.0, 0.2, smoothstep( 0.45, 0.85, gGround.rough ) );
      // only mud and water may flash in the sun; damp grass, leaves and gravel just get a little sheen
      reflectedLight.directSpecular = min( reflectedLight.directSpecular, ${part === 'mud' ? 'mix( vec3( 0.10, 0.075, 0.045 ), vec3( 1.1, 0.80, 0.50 ), gMud )' : 'vec3( 0.10, 0.075, 0.045 )'} );
    }`;
const SOFT_LIGHT = /* glsl */ `
    reflectedLight.indirectDiffuse *= gShade * mix( 0.42, 1.15, gLight.g );
    reflectedLight.indirectSpecular *= mix( 0.35, 1.0, gLight.g );
    // sunlight bouncing off lit ground close by
    reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3( 1.0, 0.72, 0.42 ) * ( ( 0.03 + 0.22 * gBounce ) * gShade );`;

/**
 * The same light for other things that lie on the ground. Put `pars` in the fragment shader's head, call
 * readLight(worldPosition) and set gShade early in main, and use `begin` / `end` in place of
 * lights_fragment_begin / aomap_fragment.
 */
export const bakedLight = (canopy) => ({
  uniforms: { tCanopy: { value: canopy.texture }, uCanopy: { value: canopy.transform } },
  pars: LIGHT_PARS, begin: sunAndShade(), end: SOFT_LIGHT,
});

/** What the surroundings add. Needles and moss mirror nothing, so only the road and the mud pay for a reflection. */
function reflections(part, lite) {
  if (part === 'terrain' || part === 'verge' || (lite && part === 'core')) return /* glsl */ `
    #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
      iblIrradiance += getIBLIrradiance( geometryNormal );
    #endif`;
  if (part === 'core') return '#include <lights_fragment_maps>';
  return /* glsl */ `#include <lights_fragment_maps>
    if ( gWater > 0.01 ) {
      vec3 toEye = normalize( cameraPosition - vWorld );
      radiance = mix( radiance, uMirrorOn > 0.5 ? mirror( toEye, worldNormal ) : guess( reflect( - toEye, worldNormal ) ), gWater );
    }`;
}

/**
 * @param {GroundPart} part
 * @param {{ colour: THREE.Texture, slopes: THREE.Texture, noise: THREE.Texture, bumps: THREE.Texture }} maps
 * @param {import('./canopy.js').Canopy} canopy
 * @param {{ extra?: Record<string, {value: any}>, lite?: boolean }} [options] more uniforms (mud); lite = fewer texture reads
 */
export function createGroundMaterial(part, maps, canopy, { extra = {}, lite = false } = {}) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const uniforms = {
    tColour: { value: maps.colour }, tSlopes: { value: maps.slopes }, tNoise: { value: maps.noise }, tBumps: { value: maps.bumps },
    ...bakedLight(canopy).uniforms, ...extra,
  };
  mat.userData.uniforms = uniforms;
  if (part === 'mud') mat.defines.MUD = 1;
  if (lite) mat.defines.LITE = 1;
  const road = part !== 'terrain', floor = part !== 'core';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        ${road ? 'attribute vec4 aRoad;' : 'attribute float aEdge;'} attribute vec4 aMixA; attribute vec4 aMixB;
        varying vec3 vWorld; varying vec3 vUp; varying vec4 vRoad; varying vec4 vMixA; varying vec4 vMixB;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWorld = position; vUp = normal; vRoad = ${road ? 'aRoad' : 'vec4(0.0, 0.0, 0.0, aEdge)'}; vMixA = aMixA; vMixB = aMixB;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}${road ? ROAD_GLSL : ''}${floor ? FLOOR_GLSL : ''}${part === 'mud' ? MUD_GLSL : ''}`)
      .replace('#include <map_fragment>', compose(part))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gGround.rough;')
      .replace('#include <normal_fragment_begin>', /* glsl */ `
        vec3 worldNormal = normalize( normalize( vUp ) + vec3( gGround.slope.x, 0.0, gGround.slope.y ) );
        ${part === 'mud' ? 'worldNormal = normalize( mix( worldNormal, vec3( gGround.slope.x, 1.0, gGround.slope.y ), gWater ) );' : ''}
        vec3 normal = normalize( ( viewMatrix * vec4( worldNormal, 0.0 ) ).xyz );
        vec3 nonPerturbedNormal = normalize( ( viewMatrix * vec4( normalize( vUp ), 0.0 ) ).xyz );`)
      .replace('#include <normal_fragment_maps>', '')
      .replace('#include <lights_fragment_begin>', sunAndShade())
      .replace('#include <lights_fragment_maps>', reflections(part, lite))
      .replace('#include <aomap_fragment>', SOFT_LIGHT + roughLight(part) + (part === 'mud' ? `
    reflectedLight.indirectSpecular /= mix( 1.0, mix( 0.35, 1.0, gLight.g ), gWater );
    // seen from far off, lumps of mud hide each other's shine and only the pools stay bright
    float shine = 1.0 - 0.9 * gDull * ( 1.0 - gWater );
    reflectedLight.indirectSpecular *= shine; reflectedLight.directSpecular *= shine;` : '\n    reflectedLight.indirectSpecular *= 0.6;'));
  };
  mat.customProgramCacheKey = () => 'ground-' + part + lite;
  return mat;
}
