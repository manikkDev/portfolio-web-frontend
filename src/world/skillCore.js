/**
 * What is at the end of the Projects tunnel: a star captured by an advanced civilisation, and
 * round it a network of every skill. The star is the light seen down the tunnel all along;
 * Skills flies out of the tunnel's mouth to it.
 *
 * - the star: plasma with granulation and limb darkening, a corona with streamers
 * - a Dyson shell round it, part built: dark hull plates leaking light at the seams, the bare
 *   frame where it is still open (the star shows through), plates being printed at the front
 * - three great rings round the shell like an armillary sphere, turning at their own paces
 * - a spindle through the poles: crowns of focusing rings, plumes of harvested plasma
 * - a swarm of collectors on inclined orbits; deep space behind (a nebula baked into a small
 *   cubemap once, the galaxy's band, two far spiral galaxies)
 * - the skills: one holographic instrument per skill, in its brand colour, sized by how well I
 *   know it; each category is a cluster on its own side, and the camera orbits round to it
 * - links between neighbouring skills and from each to the shell, with pulses running along
 *   them; a looser web of sparks fills the space between
 * - the hovered skill flares; the selected one's link brightens; the cursor tilts the network
 *   and pushes the nodes near it aside; on every change of category an energy pulse: a line of
 *   light sweeps the shell, a shield of hex cells blooms out and burns away, lights run round
 *   the rings, the plumes flare
 */
import * as THREE from 'three'
import { GLSL, seededRandom } from './shared.js'
import { AXIS_Y, CORE_Z } from './tunnel.js'

export const CORE = new THREE.Vector3(0, AXIS_Y, CORE_Z)
export const CATEGORY_TURN = (Math.PI * 2) / 5 // camera orbit between two categories
const CLUSTER_R = 62
const STAR_R = 11
const SHELL_R = 30
export const SHELL_AXIS = new THREE.Vector3(0.12, 1, 0.06).normalize()
const LATTICE_OUT = SHELL_R + 1 // just outside the shell: where the skill links start

const HEAD = /* glsl */ `
  uniform float uTime, uOpen, uRepel;
  uniform vec3 uCore, uRayO, uRayD, uAccent, uAccent2;
  uniform mat3 uSpin;
  uniform float uCatW[6];
  uniform float uHover, uSel;
  uniform float uPulse; // a category change's energy pulse: 0 as it fires, 1 when spent
  uniform vec2 uRes;
  ${GLSL}
  // a node's place now: the network tilts toward the cursor, and what is near the
  // cursor's line of sight is pushed out of its way
  vec3 netPos(vec3 base) {
    vec3 p = uCore + uSpin * base;
    vec3 rel = p - uRayO;
    float along = dot(rel, uRayD);
    vec3 away = rel - uRayD * along;
    float d = length(away);
    p += away / max(d, 0.001) * uRepel * 13.0 * exp(-d * d / 260.0) * step(0.0, along);
    return p;
  }
  float catWeight(float c) { return uCatW[int(c + 0.5)]; }
  float isOn(float index, float target) { return target >= 0.0 && abs(index - target) < 0.5 ? 1.0 : 0.0; }
`

// hexagons, and where a point on a sphere is on a cube-sphere's faces
const HEX = /* glsl */ `
  const vec2 HS = vec2(1.0, 1.7320508);
  // the hex cell p is in: (offset from its centre, its id)
  vec4 hexCell(vec2 p) {
    vec4 c = floor(vec4(p, p - vec2(0.5, 1.0)) / HS.xyxy) + 0.5;
    vec4 h = vec4(p - c.xy * HS, p - (c.zw + 0.5) * HS);
    return dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, c.xy) : vec4(h.zw, c.zw + 0.5);
  }
  // xy: across the face (equal-angle, -1..1), z: which face
  vec3 cubeFace(vec3 o) {
    vec3 a = abs(o);
    if (a.x >= a.y && a.x >= a.z) return vec3(atan(vec2(o.z, o.y) / a.x) * 1.2732395, o.x > 0.0 ? 0.0 : 1.0);
    if (a.y >= a.z) return vec3(atan(vec2(o.x, o.z) / a.y) * 1.2732395, o.y > 0.0 ? 2.0 : 3.0);
    return vec3(atan(vec2(o.x, o.y) / a.z) * 1.2732395, o.z > 0.0 ? 4.0 : 5.0);
  }
`

// 3D value noise, for what is drawn on spheres
const NOISE3 = /* glsl */ `
  float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
  }
  float fbm3(vec3 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { s += a * noise3(p); p = p * 2.03 + 17.1; a *= 0.5; }
    return s / 0.9375;
  }
`

/** Instanced quads, one per item, with the given per-item attributes. */
function quads(count, attributes) {
  const quad = new THREE.PlaneGeometry(1, 1)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.index = quad.index
  geometry.setAttribute('position', quad.getAttribute('position'))
  for (const [name, [array, size]] of Object.entries(attributes)) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(array, size))
  geometry.instanceCount = count
  return geometry
}

const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }

/**
 * A skill: a holographic instrument in its brand colour. A faceted crystal at the centre (an
 * octahedron, its four visible faces lit differently), two gyroscope rings tumbling round it,
 * the near half of each brighter than the far, and a hexagonal frame with ticks at its corners.
 * The small nodes of the web are plain sparks.
 */
function nodeMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    ...additive,
    vertexShader: /* glsl */ `
      ${HEAD}
      attribute vec3 aBase, aColor;
      attribute vec4 aInfo; // size, category, skill index (-1: none), seed
      varying vec3 vColor;
      varying vec2 vUv;
      varying float vGlow, vHot, vFog, vSeed, vWeb;
      void main() {
        vec3 base = aBase * (1.0 + 0.03 * sin(uTime * 0.9 + aInfo.w * 6.28));
        vec3 p = netPos(base);
        float w = catWeight(aInfo.y);
        float hot = max(isOn(aInfo.z, uHover), isOn(aInfo.z, uSel));
        vec4 mv = viewMatrix * vec4(p, 1.0);
        mv.xy += position.xy * aInfo.x * (0.55 + 0.6 * w) * (1.0 + hot * 0.7);
        gl_Position = projectionMatrix * mv;
        vUv = position.xy * 2.0;
        vColor = aColor;
        vGlow = w;
        vHot = hot;
        vSeed = aInfo.w;
        vWeb = aInfo.z < -0.5 ? 1.0 : 0.0;
        vFog = exp(-length(p - cameraPosition) * 0.0035) * smoothstep(3.0, 18.0, -mv.z); // and gone before it fills the screen
      }`,
    fragmentShader: /* glsl */ `
      ${HEAD}
      varying vec3 vColor;
      varying vec2 vUv;
      varying float vGlow, vHot, vFog, vSeed, vWeb;
      mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
      // a ring tilted out of the screen: an ellipse of radius R, brighter on its near half
      float gyro(vec2 p, float spin, float tilt, float R) {
        vec2 q = rot(spin) * p;
        float k = max(abs(tilt), 0.1);
        float e = length(vec2(q.x, q.y / k));
        float line = 1.0 - smoothstep(0.0, 0.028, abs(e - R) * k);
        return line * (q.y * sign(tilt) < 0.0 ? 1.0 : 0.35);
      }
      void main() {
        vec2 p = vUv;
        float r = length(p);
        vec3 col;
        if (vWeb > 0.5) {
          float spark = exp(-r * r * 30.0) + (exp(-abs(p.x) * 24.0) * exp(-abs(p.y) * 5.0) + exp(-abs(p.y) * 24.0) * exp(-abs(p.x) * 5.0)) * 0.35;
          col = mix(vColor, vec3(1.0), 0.3) * spark * (0.35 + 0.4 * vGlow);
        } else {
          float t = uTime * (0.5 + vSeed * 0.5) + vSeed * 6.2831853;
          float w = 0.35 + 0.65 * vGlow;
          // the crystal
          vec2 q = rot(t * 0.4) * p;
          float dia = abs(q.x) + abs(q.y) * 0.72;
          float inside = 1.0 - smoothstep(0.27, 0.29, dia);
          float facet = q.x > 0.0 ? (q.y > 0.0 ? 1.0 : 0.5) : (q.y > 0.0 ? 0.72 : 0.3);
          float edge = 1.0 - smoothstep(0.0, 0.03, abs(dia - 0.28));
          float ridge = (1.0 - smoothstep(0.0, 0.018, min(abs(q.x), abs(q.y) * 0.72))) * inside;
          vec3 crystal = mix(vColor, vec3(1.0), 0.2) * facet * inside * 0.8 + mix(vColor, vec3(1.0), 0.65) * (edge + ridge * 0.7);
          // the gyroscope
          float rings = gyro(p, t * 0.7, sin(t * 0.9), 0.56) + gyro(p, -t * 0.5 + 1.7, sin(t * 0.63 + 2.0), 0.5);
          // the hexagonal frame, turning slowly the other way, with ticks at its corners
          vec2 hq = rot(-t * 0.15) * p;
          float ang = atan(hq.y, hq.x + 1e-4) + 3.14159265;
          float hexR = length(hq) * cos(mod(ang, 1.0471976) - 0.5235988) / 0.8660254;
          float corner = 1.0 - smoothstep(0.06, 0.12, abs(fract(ang / 1.0471976 + 0.5) - 0.5));
          float frame = (1.0 - smoothstep(0.0, 0.02, abs(hexR - 0.8))) * mix(0.35 + vHot * 0.65, 1.0, corner);
          float halo = exp(-r * 4.5) * 0.3;
          col = crystal * (0.5 + 0.8 * w + vHot) + vColor * rings * (0.6 * w + vHot * 0.8) + vColor * frame * (0.25 + 0.5 * w + vHot) + vColor * halo * w;
        }
        gl_FragColor = vec4(col * smoothstep(1.0, 0.9, r) * (0.3 + 0.7 * vFog) * uOpen, 1.0);
      }`,
  })
}

function linkMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    ...additive,
    vertexShader: /* glsl */ `
      ${HEAD}
      attribute vec3 aA, aB, aColor;
      attribute vec4 aInfo; // category, skill index, kind (0 web, 1 skill to skill, 2 core to skill), seed
      varying vec3 vColor;
      varying float vAlong, vAcross, vW, vHot, vKind, vSeed;
      void main() {
        vec4 va = viewMatrix * vec4(netPos(aA), 1.0);
        vec4 vb = viewMatrix * vec4(netPos(aB), 1.0);
        // cut the link where it passes behind the camera, or the divide below blows up
        const float NEAR = -1.0;
        if (va.z > NEAR && vb.z > NEAR) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
        if (va.z > NEAR) va = mix(vb, va, (vb.z - NEAR) / (vb.z - va.z));
        if (vb.z > NEAR) vb = mix(va, vb, (va.z - NEAR) / (va.z - vb.z));
        vec4 a = projectionMatrix * va;
        vec4 b = projectionMatrix * vb;
        vec2 sa = a.xy / a.w * uRes * 0.5;
        vec2 sb = b.xy / b.w * uRes * 0.5;
        vec2 dir = sb - sa;
        dir = length(dir) > 0.01 ? normalize(dir) : vec2(1.0, 0.0);
        float along = position.y + 0.5;
        vec4 c = mix(a, b, along);
        float hot = max(isOn(aInfo.y, uHover), isOn(aInfo.y, uSel));
        float width = aInfo.z > 1.5 ? 1.0 + hot * 2.6 : 1.2;
        c.xy += vec2(-dir.y, dir.x) * position.x * width * 2.0 / uRes * c.w;
        gl_Position = c;
        vColor = aColor;
        vAlong = along;
        vAcross = position.x * 2.0;
        vW = catWeight(aInfo.x);
        vHot = hot;
        vKind = aInfo.z;
        vSeed = aInfo.w;
      }`,
    fragmentShader: /* glsl */ `
      ${HEAD}
      varying vec3 vColor;
      varying float vAlong, vAcross, vW, vHot, vKind, vSeed;
      void main() {
        float edge = 1.0 - abs(vAcross);
        // pulses run outward from the core (and along the web both ways)
        float run = fract(vAlong * (vKind > 1.5 ? 1.2 : 2.0) - uTime * (0.35 + vSeed * 0.4) + vSeed * 7.0);
        float pulse = smoothstep(0.86, 1.0, run);
        float base = vKind < 0.5 ? 0.07 : vKind < 1.5 ? 0.16 * vW : 0.05 + 0.08 * vW;
        float strength = base + pulse * (vKind < 0.5 ? 0.25 : 0.7 * vW) + vHot * (0.9 + pulse * 1.5);
        gl_FragColor = vec4(vColor * edge * strength * uOpen, 1.0);
      }`,
  })
}

/** The star: domain-warped plasma, bright filaments, dark spots, limb darkening. */
function star(uniforms, low) {
  return new THREE.Mesh(
    new THREE.IcosahedronGeometry(STAR_R, low ? 3 : 4),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        varying vec3 vN, vW, vLocal;
        void main() {
          vLocal = normalize(position);
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${HEAD}
        ${NOISE3}
        varying vec3 vN, vW, vLocal;
        void main() {
          vec3 view = normalize(cameraPosition - vW);
          float mu = clamp(dot(normalize(vN), view), 0.0, 1.0);
          float t = uTime * 0.05;
          vec3 p = vLocal * 2.6;
          vec3 q = vec3(fbm3(p + vec3(t, 0.0, 0.0)), fbm3(p + vec3(5.2, 1.3 - t, 2.1)), fbm3(p + vec3(1.7, 9.2, t)));
          float plasma = fbm3(p * 1.7 + q * 2.4 + t);
          float fil = 1.0 - abs(noise3(p * 7.0 + q * 3.0 - t * 3.0) * 2.0 - 1.0);
          fil *= fil * fil;
          float spots = smoothstep(0.66, 0.78, fbm3(p * 0.9 + 3.0 + t * 0.3));
          float gran = 1.0 - abs(noise3(p * 15.0 + q * 2.0 + t * 2.0) * 2.0 - 1.0); // granulation: bright cell walls
          float heat = clamp(plasma * 0.85 + fil * 0.5 + (gran - 0.5) * 0.3 - spots * 0.6, 0.0, 1.2);
          // white-hot where it is hottest, through yellow to deep orange, redder toward the limb
          vec3 red = vec3(0.9, 0.2, 0.03);
          vec3 col = mix(red, vec3(1.0, 0.6, 0.16), smoothstep(0.15, 0.65, heat));
          col = mix(col, vec3(1.0, 0.95, 0.85), smoothstep(0.7, 1.1, heat));
          col = mix(col, red * 0.7, pow(1.0 - mu, 2.0) * 0.55);
          col *= (0.2 + heat * 0.7) * (0.4 + 0.6 * pow(mu, 0.5)); // only the hottest filaments are past the bloom's threshold
          col += mix(vec3(1.0, 0.5, 0.2), uAccent, 0.4) * pow(1.0 - mu, 3.0) * 0.5; // the chromosphere
          gl_FragColor = vec4(col * uOpen, 1.0);
        }`,
    }),
  )
}

/** The corona: a glow with streamers running out of it, and a thin horizontal flare. */
function corona(uniforms, size) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uSize: { value: size } },
      ...additive,
      vertexShader: /* glsl */ `
        uniform vec3 uCore;
        uniform float uSize;
        varying vec2 vUv;
        void main() {
          vUv = position.xy;
          vec4 mv = viewMatrix * vec4(uCore, 1.0);
          mv.xy += position.xy * uSize;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        ${HEAD}
        uniform float uSize;
        varying vec2 vUv;
        void main() {
          float r = length(vUv) * 2.0;
          float r0 = ${STAR_R.toFixed(1)} * 2.0 / uSize; // the star's edge
          float h = max(r - r0, 0.0);
          vec2 around = normalize(vUv + 1e-5);
          float s1 = noise(around * 3.0 + vec2(h * 3.0 - uTime * 0.12, uTime * 0.04));
          float s2 = noise(around * 8.0 + vec2(-h * 6.0 - uTime * 0.25, 3.0));
          float streamers = pow(clamp(s1 * 0.65 + s2 * 0.35, 0.0, 1.0), 3.0) * exp(-h * 16.0) * 0.7;
          float glow = exp(-h * 45.0) * 0.45;
          vec3 col = mix(mix(vec3(1.0, 0.6, 0.3), uAccent, 0.45), vec3(1.0, 0.95, 0.85), exp(-h * 7.0) * 0.6) * (glow + streamers);
          col *= 1.0 - smoothstep(0.7, 1.0, r);
          float flare = exp(-abs(vUv.y) * 190.0) * exp(-abs(vUv.x) * 5.0) * (1.0 - smoothstep(0.3, 0.5, abs(vUv.x)));
          col += mix(uAccent, vec3(1.0), 0.4) * flare * 0.15;
          gl_FragColor = vec4(col * uOpen, 1.0);
        }`,
    }),
  )
  mesh.frustumCulled = false
  return mesh
}

/** The belts of the armillary: great rings round the shell, each `[axis, radius, width, spin]`. */
const RINGS = [
  [new THREE.Vector3(0.35, 1, -0.15).normalize(), 39, 2.4, 0.05],
  [new THREE.Vector3(1, 0.25, 0.5).normalize(), 45, 1.5, -0.035],
  [new THREE.Vector3(-0.6, 0.45, 1).normalize(), 51, 3.2, 0.022],
]

/**
 * The Dyson shell, all of it drawn in one shader on one sphere. Square-ish plates on bands of
 * latitude, heavy frames every few cells. Where it is built: dark hull plates with sub-panels,
 * rows of windows and seams leaking the star's light. Where it is not: the bare frame, with the
 * star showing through (the equator is kept open as a window, so it shows from every side).
 * Between the two, the construction front: plates being printed as holographic grids, with
 * welding sparks. Seen through the gaps, the far side's inner faces glow with the star's heat.
 */
function shell(uniforms, low) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(SHELL_R, low ? 96 : 160, low ? 48 : 80),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec3 vO, vN, vW;
        void main() {
          vO = position;
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${HEAD}
        ${NOISE3}
        varying vec3 vO, vN, vW;
        ${HEX}
        const float K = 7.0; // hex cells across half a cube face
        void main() {
          vec3 o = normalize(vO);
          float pole = abs(o.y);
          if (pole > 0.982) discard; // the apertures the spindle's plasma comes out of
          // a cube-sphere: which face, and where on it (equal-angle, so the cells stay even)
          vec3 ao = abs(o);
          float face;
          vec2 f;
          vec3 fx, fy, fz;
          if (ao.x >= ao.y && ao.x >= ao.z) { face = o.x > 0.0 ? 0.0 : 1.0; fz = vec3(sign(o.x), 0.0, 0.0); fx = vec3(0.0, 0.0, 1.0); fy = vec3(0.0, 1.0, 0.0); }
          else if (ao.y >= ao.z) { face = o.y > 0.0 ? 2.0 : 3.0; fz = vec3(0.0, sign(o.y), 0.0); fx = vec3(1.0, 0.0, 0.0); fy = vec3(0.0, 0.0, 1.0); }
          else { face = o.z > 0.0 ? 4.0 : 5.0; fz = vec3(0.0, 0.0, sign(o.z)); fx = vec3(1.0, 0.0, 0.0); fy = vec3(0.0, 1.0, 0.0); }
          float m = dot(o, fz);
          f = vec2(dot(o, fx), dot(o, fy)) / m;
          vec2 fa = atan(f) * 1.2732395; // -1..1
          vec4 hc = hexCell(fa * K);
          vec2 lp = hc.xy; // -0.5..0.5 across the cell
          vec2 id = hc.zw + face * 37.0;
          float h = hash(id);
          float hd = max(dot(abs(lp), vec2(0.5, 0.8660254)), abs(lp.x));
          float e = 0.5 - hd; // to the cell's edge, in cell widths
          // the heavy frames: along the cube's edges and across each face's middle
          float edgeD = min(1.0 - abs(fa.x), 1.0 - abs(fa.y));
          float midD = min(abs(fa.x), abs(fa.y));
          float major = 1.0 - smoothstep(0.022, 0.034, min(edgeD, midD));
          float hub = (1.0 - smoothstep(0.03, 0.06, length(vec2(min(1.0 - abs(fa.x), abs(fa.x)), min(1.0 - abs(fa.y), abs(fa.y)))))); // where frames cross
          float strut = max((1.0 - smoothstep(0.025, 0.045, e)) * step(0.5, hash(id + 2.3)), major); // the open scaffold is sparse
          // what is built: a slow field over the sphere, the equator left open as a window, a collar round each aperture
          vec2 cf = tan(hc.zw * HS / K * 0.7853982);
          vec3 c = normalize(fz + fx * cf.x + fy * cf.y);
          float window = 1.0 - smoothstep(0.12, 0.34, abs(c.y));
          float built = noise3(c * 2.3 + 3.0) * 0.75 + h * 0.25 - 0.34 - window * 0.6 + smoothstep(0.86, 0.94, pole) * 0.8;
          float plate = step(0.0, built);
          float front = (1.0 - plate) * (1.0 - smoothstep(0.0, 0.13, -built)); // being printed
          float gl = abs(fract((lp.x + lp.y * 0.57735) * 5.0) - 0.5);
          float gl2 = abs(fract((lp.x - lp.y * 0.57735) * 5.0) - 0.5);
          float grid = (1.0 - smoothstep(0.0, 0.06, min(gl, gl2))) * front * step(0.06, e);
          if (plate < 0.5 && strut < 0.05 && grid < 0.05) discard;

          vec3 n = normalize(vN);
          vec3 view = normalize(cameraPosition - vW);
          vec3 hot = mix(vec3(1.0, 0.66, 0.32), uAccent, 0.12);
          float key = 0.2 + 0.8 * pow(max(dot(n, normalize(view + vec3(0.0, 0.55, 0.0))), 0.0), 2.0);
          float rim = pow(1.0 - abs(dot(n, view)), 3.0);
          vec3 col;
          if (gl_FrontFacing) {
            // the hull plate: raised (lit along its upper edges), an inner hexagon, greebles, windows
            float bevel = (1.0 - smoothstep(0.0, 0.07, e)) * (lp.y > 0.0 ? 0.9 : -0.45);
            float inner = 1.0 - smoothstep(0.0, 0.02, abs(hd - 0.3));
            float greeble = 0.75 + 0.5 * hash(floor(lp * 9.0) + id * 1.3);
            vec3 metal = mix(vec3(0.01, 0.011, 0.016), vec3(0.036, 0.038, 0.046), hash(id + 3.1)) * key * (0.6 + 0.8 * h) * greeble * (1.0 + bevel) * (1.0 - inner * 0.4);
            vec2 wq = vec2(lp.x * 26.0, lp.y * 13.0);
            float win = step(0.7, h) * step(0.55, hash(floor(wq) + id)) * (1.0 - smoothstep(0.15, 0.3, abs(fract(wq.y) - 0.5))) * step(0.12, e) * step(0.32, hd);
            metal += mix(vec3(1.0, 0.74, 0.45), vec3(0.6, 0.9, 1.0), step(0.85, hash(id + 5.0))) * win * 0.5;
            // a few seams leak the star's light, most near the open parts
            float seam = 1.0 - smoothstep(0.0, 0.035, e);
            float leak = (1.0 - smoothstep(0.0, 0.3, built)) * step(0.45, hash(id + 9.0)) + step(0.9, hash(id + 9.0)) * 0.5;
            vec3 platedCol = metal + hot * seam * leak * 1.2 + uAccent * rim * 0.12;
            // the frame: dark, its open edges caught by the star behind, lights running along the heavy beams, a light at each hub
            float run = smoothstep(0.93, 1.0, fract(dot(fa, vec2(1.0)) * 3.0 - uTime * 0.12 + face * 0.3)) * major;
            vec3 frameCol = vec3(0.028, 0.03, 0.04) * key * (1.0 + major * 0.6) + hot * 0.1 * (1.0 - plate) * (1.0 - major) + uAccent * (run * 1.5 + major * 0.04) + mix(uAccent, vec3(1.0), 0.5) * hub * 1.2;
            col = mix(platedCol, frameCol, plate > 0.5 ? max(major, hub) : strut);
            // plates being printed: a triangular grid of the category's colour, and welding sparks
            float tick = floor(uTime * 2.0);
            vec2 at = vec2(hash(id + tick), hash(id + tick + 1.7)) - 0.5;
            float spark = step(0.92, hash(id + tick + 4.4)) * exp(-dot(lp - at * 0.6, lp - at * 0.6) * 900.0) * front;
            col += uAccent * grid * 0.5 * (1.0 - strut) + vec3(1.0, 0.95, 0.9) * spark * 3.0;
          } else {
            // the far side's inner faces: dark, warm where the star's light reaches them
            col = hot * mix(0.03, 0.1 * (0.6 + 0.8 * h) * (1.0 - smoothstep(0.0, 0.2, e) * 0.5), plate) * (1.0 - strut * 0.7);
            col += uAccent * grid * 0.15;
          }
          // the pulse: a line of light sweeping over the shell from pole to pole, lighting its frames and seams
          float dy = (o.y - mix(-1.15, 1.15, uPulse)) / 0.06;
          float sweep = exp(-dy * dy) * step(uPulse, 0.999);
          col += mix(uAccent, vec3(1.0), 0.35) * sweep * (strut * 2.5 + (1.0 - smoothstep(0.0, 0.05, e)) * 1.5 + 0.12);
          gl_FragColor = vec4(col * uOpen, 1.0);
        }`,
    }),
  )
  mesh.renderOrder = -1 // before the star, so the star's plasma is only worked out where it shows
  return mesh
}

/** One great ring of the armillary: segmented hull, windows, docks and running lights. */
function greatRing(uniforms, radius, width, low) {
  return new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, low ? 180 : 360, 1, true),
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uSeed: { value: radius } },
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vN, vW;
        void main() {
          vUv = uv;
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${HEAD}
        uniform float uSeed;
        varying vec2 vUv;
        varying vec3 vN, vW;
        void main() {
          float x = vUv.x * ${Math.round(radius * 4)}.0;
          float fu = fract(x);
          float seg = floor(x);
          float h = hash(vec2(seg, uSeed));
          float v = vUv.y;
          float edge = min(v, 1.0 - v);
          vec3 n = normalize(vN);
          vec3 view = normalize(cameraPosition - vW);
          vec3 hot = mix(vec3(1.0, 0.66, 0.32), uAccent, 0.12);
          float joint = 1.0 - smoothstep(0.0, 0.05, min(fu, 1.0 - fu));
          vec3 col;
          if (gl_FrontFacing) {
            float key = 0.3 + 0.7 * abs(dot(n, normalize(view + vec3(0.0, 0.55, 0.0))));
            col = mix(vec3(0.015, 0.017, 0.022), vec3(0.05, 0.053, 0.063), h) * key * (1.0 - joint * 0.5);
            // two rows of windows
            float row = (1.0 - smoothstep(0.03, 0.06, abs(v - 0.34))) + (1.0 - smoothstep(0.03, 0.06, abs(v - 0.66)));
            float lit = step(0.45, hash(vec2(floor(x * 3.0), uSeed + 2.0)));
            col += vec3(1.0, 0.8, 0.55) * row * lit * (1.0 - joint) * 0.6;
            // docks: a bright block every so often
            float dock = step(0.965, hash(vec2(floor(x / 6.0), uSeed + 7.0))) * step(0.2, v) * step(v, 0.8);
            col += mix(uAccent, vec3(1.0), 0.5) * dock * 0.7;
            // the edges, lit in the category's colour, and lights running round
            float rim = 1.0 - smoothstep(0.03, 0.08, edge);
            float run = smoothstep(0.96, 1.0, fract(vUv.x * 9.0 - uTime * 0.08 * (h > 0.5 ? 1.0 : 1.0) + uSeed));
            col += uAccent * rim * (0.35 + run * 2.0);
          } else {
            // the inner face, lit by the star
            col = vec3(0.02, 0.022, 0.028) + hot * (0.04 + 0.05 * h) * (1.0 - joint * 0.6) + uAccent * (1.0 - smoothstep(0.03, 0.08, edge)) * 0.3;
            col += vec3(1.0, 0.8, 0.55) * step(0.5, hash(vec2(floor(x * 3.0), uSeed + 4.0))) * (1.0 - smoothstep(0.03, 0.06, abs(v - 0.5))) * (1.0 - joint) * 0.4;
          }
          // the pulse: a light running once round the ring, its tail fading behind it
          float behind = fract(uPulse + uSeed * 0.37 - vUv.x);
          col += mix(uAccent, vec3(1.0), 0.4) * exp(-behind * 9.0) * (1.0 - uPulse) * step(uPulse, 0.999) * 1.8;
          gl_FragColor = vec4(col * uOpen, 1.0);
        }`,
    }),
  )
}

/**
 * The spindle through the poles: at each end a crown of three focusing rings, glowing on their
 * inner faces, and a short plume of harvested plasma flowing out through them.
 */
function spindle(uniforms) {
  const group = new THREE.Group()
  const ringMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vP, vNo, vN, vW;
      void main() {
        vP = position;
        vNo = normal;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${HEAD}
      varying vec3 vP, vNo, vN, vW;
      void main() {
        vec3 view = normalize(cameraPosition - vW);
        vec3 n = normalize(vN);
        float inner = clamp(-dot(normalize(vNo.xy), normalize(vP.xy + 1e-4)), 0.0, 1.0);
        float key = 0.3 + 0.7 * max(dot(n, normalize(view + vec3(0.0, 0.55, 0.0))), 0.0);
        float a = atan(vP.y, vP.x + 1e-4) / 6.2831853 + 0.5;
        float seg = 1.0 - smoothstep(0.0, 0.08, abs(fract(a * 24.0) - 0.5) * 2.0 - 0.85);
        vec3 hot = mix(vec3(1.0, 0.8, 0.5), uAccent, 0.35);
        vec3 col = vec3(0.05, 0.055, 0.07) * key * seg;
        col += hot * pow(inner, 3.0) * 1.3;
        col += uAccent * step(0.94, fract(a * 24.0 - uTime * 0.5)) * (1.0 - inner) * 0.8;
        gl_FragColor = vec4(col * uOpen, 1.0);
      }`,
  })
  for (const side of [1, -1]) {
    ;[[SHELL_R + 3, 6.5, 0.6], [SHELL_R + 8.5, 5, 0.48], [SHELL_R + 14, 3.6, 0.36]].forEach(([at, r, tube]) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 10, 72), ringMaterial)
      ring.rotation.x = Math.PI / 2
      ring.position.y = at * side
      group.add(ring)
    })
  }
  // the plumes: camera-facing ribbons along the axis
  const quad = new THREE.PlaneGeometry(1, 1, 1, 24)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.index = quad.index
  geometry.setAttribute('position', quad.getAttribute('position'))
  geometry.setAttribute('aSide', new THREE.InstancedBufferAttribute(new Float32Array([1, -1]), 1))
  geometry.instanceCount = 2
  const plume = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      ...additive,
      vertexShader: /* glsl */ `
        attribute float aSide;
        varying vec2 vQ;
        void main() {
          float s = position.y + 0.5; // 0 at the aperture, 1 at the far end
          vec3 axis = normalize(mat3(modelMatrix) * vec3(0.0, aSide, 0.0));
          vec3 origin = modelMatrix[3].xyz;
          vec3 p = origin + axis * (${(SHELL_R * 0.9).toFixed(1)} + s * 46.0);
          vec3 across = normalize(cross(axis, cameraPosition - p) + 1e-5);
          float width = mix(4.8, 1.0, pow(s, 0.7));
          p += across * position.x * 2.0 * width;
          vQ = vec2(position.x * 2.0, s);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${HEAD}
        varying vec2 vQ;
        void main() {
          float x = vQ.x;
          float core = exp(-x * x * 14.0);
          float sheath = exp(-x * x * 3.0);
          // two strands of plasma twisting round each other as they flow out
          float tw = vQ.y * 26.0 - uTime * 3.0;
          float s1x = (x - 0.45 * sin(tw)) * 5.0;
          float s1 = exp(-s1x * s1x);
          float s2x = (x + 0.45 * sin(tw)) * 5.0;
          float s2 = exp(-s2x * s2x);
          float knots = 0.6 + 0.4 * noise(vec2(x * 3.0, vQ.y * 18.0 - uTime * 2.5));
          float fade = pow(clamp(1.0 - vQ.y, 0.0, 1.0), 1.4) * smoothstep(0.0, 0.08, vQ.y);
          vec3 hot = vec3(1.0, 0.92, 0.8);
          vec3 col = mix(uAccent, hot, core) * (core * 0.9 + (s1 + s2) * 0.35 * knots + sheath * 0.12) * fade;
          col *= 1.0 + 2.2 * (1.0 - uPulse) * (1.0 - uPulse); // the pulse flares it
          gl_FragColor = vec4(col * uOpen, 1.0);
        }`,
    }),
  )
  plume.frustumCulled = false
  group.add(plume)
  group.userData.rings = group.children.filter((c) => c !== plume)
  return group
}

/** The Dyson swarm: collectors on inclined orbits round the shell, glinting as they turn. */
function swarm(uniforms, count) {
  const random = seededRandom(41)
  const planes = Array.from({ length: 7 }, () => new THREE.Vector3(random() - 0.5, random() * 0.6 + 0.4, random() - 0.5).normalize())
  const orbit = new Float32Array(count * 4) // radius, phase, speed, size
  const normal = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const n = random() < 0.75 ? planes[i % planes.length].clone() : new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5)
    n.x += (random() - 0.5) * 0.04
    n.z += (random() - 0.5) * 0.04
    n.normalize().toArray(normal, i * 3)
    const r = SHELL_R + 3 + Math.pow(random(), 1.6) * 34
    orbit.set([r, random() * Math.PI * 2, (random() < 0.85 ? 1 : -1) * 7 / Math.pow(r, 1.5), 0.6 + random()], i * 4)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
  geometry.setAttribute('aOrbit', new THREE.BufferAttribute(orbit, 4))
  geometry.setAttribute('aNormal', new THREE.BufferAttribute(normal, 3))
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        ${HEAD}
        uniform float uPixelRatio;
        attribute vec4 aOrbit;
        attribute vec3 aNormal;
        varying float vGlint;
        void main() {
          vec3 u1 = normalize(cross(aNormal, abs(aNormal.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
          vec3 u2 = cross(aNormal, u1);
          float a = aOrbit.y + uTime * aOrbit.z;
          vec3 p = uCore + (u1 * cos(a) + u2 * sin(a)) * aOrbit.x;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aOrbit.w * uPixelRatio * 170.0 / -mv.z, 1.0, 3.0);
          // each collector catches the star as it turns
          vGlint = pow(0.5 + 0.5 * sin(a * 3.0 + aOrbit.y * 20.0 + uTime * 0.6), 30.0);
        }`,
      fragmentShader: /* glsl */ `
        ${HEAD}
        varying float vGlint;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float a = 1.0 - smoothstep(0.2, 1.0, r);
          vec3 col = mix(vec3(0.9, 0.7, 0.45) * 0.16, vec3(1.0, 0.95, 0.85) * 2.0, vGlint);
          gl_FragColor = vec4(col * a * uOpen, 1.0);
        }`,
    }),
  )
  points.frustumCulled = false
  return points
}

/**
 * The pulse's shield: a sphere of hexagonal energy cells blooming out of the shell when the
 * category changes, burning away cell by cell as it spreads (the cells about to go glow hottest).
 */
function pulseShield(uniforms) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 64, 32),
    new THREE.ShaderMaterial({
      uniforms,
      ...additive,
      vertexShader: /* glsl */ `
        varying vec3 vO, vN, vW;
        void main() {
          vO = position;
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${HEAD}
        ${HEX}
        varying vec3 vO, vN, vW;
        void main() {
          vec3 cf = cubeFace(normalize(vO));
          vec4 hc = hexCell(cf.xy * 4.0);
          float h = hash(hc.zw + cf.z * 37.0);
          float e = 0.5 - max(dot(abs(hc.xy), vec2(0.5, 0.8660254)), abs(hc.x));
          float gone = uPulse * 1.5 - 0.5; // cells below this have burnt away
          if (h < gone) discard;
          float burn = 1.0 - smoothstep(0.0, 0.12, h - gone);
          float line = 1.0 - smoothstep(0.0, 0.04, e);
          float fres = pow(1.0 - abs(dot(normalize(vN), normalize(cameraPosition - vW))), 2.0);
          vec3 col = mix(uAccent, vec3(1.0), 0.3 * line + 0.5 * burn) * (line * 0.75 + 0.03 + burn * 0.28) * (0.25 + 0.75 * fres);
          gl_FragColor = vec4(col * pow(1.0 - uPulse, 1.2) * uOpen, 1.0);
        }`,
    }),
  )
  mesh.visible = false
  return mesh
}

/** Motes drifting round the core, slower further out. */
function motes(uniforms, count) {
  const seeds = new Float32Array(count * 4)
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4))
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      ...additive,
      vertexShader: /* glsl */ `
        ${HEAD}
        uniform float uPixelRatio;
        attribute vec4 aSeed;
        varying float vTone, vTwinkle;
        void main() {
          float r = 62.0 + pow(aSeed.x, 0.7) * 260.0;
          float a = aSeed.y * 6.2831853 + uTime * 6.0 / r;
          float y = (aSeed.z - 0.5) * 2.0 * min(r, 160.0) * 0.7;
          vec3 p = uCore + vec3(cos(a) * r, y, sin(a) * r);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((1.0 + aSeed.w * 2.4) * uPixelRatio * 260.0 / -mv.z, 0.0, 9.0);
          vTone = aSeed.w;
          vTwinkle = 0.55 + 0.45 * sin(uTime * (1.0 + aSeed.w * 3.0) + aSeed.y * 40.0);
        }`,
      fragmentShader: /* glsl */ `
        ${HEAD}
        varying float vTone, vTwinkle;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float a = exp(-r * r * 5.0) * smoothstep(1.0, 0.7, r);
          gl_FragColor = vec4(mix(uAccent, uAccent2, vTone) * a * vTwinkle * 0.9 * uOpen, 1.0);
        }`,
    }),
  )
  points.frustumCulled = false
  return points
}

/**
 * The nebula's shapes, baked into a cubemap once (so detail costs nothing per frame): r, g two
 * nebulae with ridged filaments, b the galaxy's band, a the dust (lanes and the band's dark rift).
 */
function bakeNebula(renderer, size) {
  const target = new THREE.WebGLCubeRenderTarget(size, { generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })
  const scene = new THREE.Scene()
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(5, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        ${NOISE3}
        varying vec3 vDir;
        float fbm6(vec3 p) {
          float s = 0.0, a = 0.5;
          for (int i = 0; i < 6; i++) { s += a * noise3(p); p = p * 2.07 + 17.1; a *= 0.5; }
          return s / 0.984;
        }
        float ridged(vec3 p) {
          float s = 0.0, a = 0.5;
          for (int i = 0; i < 5; i++) { float n = 1.0 - abs(noise3(p) * 2.0 - 1.0); s += a * n * n; p = p * 2.13 + 9.3; a *= 0.5; }
          return s / 0.97;
        }
        void main() {
          vec3 d = normalize(vDir);
          vec3 p = d * 2.0;
          vec3 q = vec3(fbm6(p), fbm6(p + 5.2), fbm6(p + 9.7));
          float fil = ridged(p * 2.6 + q * 2.4);
          float a = smoothstep(0.42, 0.9, fbm6(p * 1.2 + q * 2.0)) * (0.35 + 0.9 * fil * fil);
          float b = smoothstep(0.5, 0.92, fbm6(p * 2.1 - q * 1.4 + 3.0)) * (0.4 + 0.8 * ridged(p * 3.4 - q * 2.0 + 4.0));
          float k = dot(d, normalize(vec3(0.3, 1.0, -0.2))) / 0.2;
          float band = exp(-k * k) * (0.4 + 0.6 * fbm6(p * 6.0));
          float rift = exp(-(k - 0.12) * (k - 0.12) * 9.0) * smoothstep(0.42, 0.7, fbm6(p * 5.0 + q * 2.0 + 2.0));
          float dust = smoothstep(0.52, 0.74, fbm6(p * 3.6 + q * 2.6 + 11.0)) * (a + b * 0.5);
          gl_FragColor = vec4(a, b, band, clamp(max(dust, rift), 0.0, 1.0));
        }`,
    }),
  )
  scene.add(sphere)
  const camera = new THREE.CubeCamera(0.1, 10, target)
  camera.update(renderer, scene)
  sphere.geometry.dispose()
  sphere.material.dispose()
  return target
}

/**
 * The sky, always centred on the camera so it never arrives: the baked nebula, darker and
 * subtler than the category's colours alone, crisp stars, the galaxy's band with its dark rift,
 * and two far-off spiral galaxies.
 */
function sky(uniforms) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(420, 32, 16),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        ${HEAD}
        ${NOISE3}
        uniform samplerCube uNebula;
        varying vec3 vDir;
        vec3 stars(vec3 d, float scale, float keep, float size) {
          vec3 s = d * scale;
          vec3 cell = floor(s);
          float h = hash3(cell);
          vec3 at = vec3(hash3(cell + 1.3), hash3(cell + 2.7), hash3(cell + 4.1)) * 0.7 + 0.15;
          vec3 f = fract(s) - at;
          float lit = step(keep, h) * exp(-dot(f, f) * size) * (h - keep) / (1.0 - keep);
          float twinkle = 0.7 + 0.3 * sin(uTime * (1.0 + h * 3.0) + h * 80.0);
          return mix(vec3(0.68, 0.78, 1.0), vec3(1.0, 0.84, 0.66), hash3(cell + 9.0)) * lit * twinkle;
        }
        // a spiral galaxy far off along G, its disc tipped toward us
        vec3 galaxy(vec3 d, vec3 G, float size, float turn, float tip) {
          G = normalize(G);
          if (dot(d, G) < cos(size * 1.2)) return vec3(0.0);
          vec3 e1 = normalize(cross(G, vec3(0.0, 1.0, 0.0)));
          vec3 e2 = cross(e1, G);
          vec2 p = vec2(dot(d, e1), dot(d, e2)) / size;
          p = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * p;
          p.y /= tip;
          float r = length(p);
          float th = atan(p.y, p.x + 1e-5);
          float arms = pow(0.5 + 0.5 * cos(2.0 * (th - 3.4 * log(r + 0.04))), 3.0);
          float clumps = 0.5 + noise3(vec3(p * 14.0, 3.0));
          float disc = exp(-r * 3.4);
          float lane = 1.0 - 0.6 * pow(0.5 + 0.5 * cos(2.0 * (th - 3.4 * log(r + 0.04)) + 0.9), 6.0) * smoothstep(0.08, 0.3, r);
          vec3 col = vec3(0.55, 0.68, 1.0) * arms * disc * clumps * 0.55 + vec3(1.0, 0.88, 0.7) * (exp(-r * r * 90.0) * 1.1 + disc * 0.12);
          return col * lane * (1.0 - smoothstep(0.7, 1.0, r));
        }
        void main() {
          vec3 d = normalize(vDir);
          vec4 m = textureCube(uNebula, d);
          vec3 tintA = mix(uAccent, vec3(0.45, 0.52, 0.8), 0.5);
          vec3 tintB = mix(uAccent2, vec3(0.62, 0.45, 0.72), 0.55);
          vec3 col = vec3(0.002, 0.002, 0.005);
          col += tintA * m.r * 0.11 + tintB * m.g * 0.075;
          col += vec3(0.55, 0.6, 0.78) * m.b * 0.075;
          col *= 1.0 - m.a * 0.8;
          col += stars(d, 260.0, 0.9, 110.0) * 0.8 + stars(d, 80.0, 0.978, 170.0) * 1.7;
          col += vec3(0.8, 0.85, 1.0) * m.b * (1.0 - m.a) * stars(d, 520.0, 0.55, 70.0).r * 0.7; // the band's dense fine stars
          col += galaxy(d, vec3(-0.62, 0.16, -1.0), 0.11, 0.6, 0.42);
          col += galaxy(d, vec3(0.05, 0.1, 1.0), 0.06, -0.9, 0.7) * 0.8;
          gl_FragColor = vec4(col * uOpen, 1.0);
        }`,
    }),
  )
  mesh.renderOrder = -2 // first of all, behind even the tunnel
  mesh.frustumCulled = false
  return mesh
}

export function createCore(world, { low = false } = {}) {
  const uniforms = {
    uTime: world.uTime,
    uPixelRatio: world.uPixelRatio,
    uOpen: { value: 1 },
    uRepel: { value: 0 },
    uCore: { value: CORE.clone() },
    uRayO: { value: new THREE.Vector3() },
    uRayD: { value: new THREE.Vector3(0, 0, -1) },
    uAccent: { value: new THREE.Color(0x00f5ff) },
    uAccent2: { value: new THREE.Color(0xff00d4) },
    uSpin: { value: new THREE.Matrix3() },
    uCatW: { value: [1, 0.25, 0.25, 0.25, 0.25, 0.5] },
    uHover: { value: -1 },
    uSel: { value: -1 },
    uPulse: { value: 1 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uNebula: { value: null },
  }
  const group = new THREE.Group()
  const sun = star(uniforms, low)
  sun.position.copy(CORE)
  // the shell and its spindle share the shell's axis; the shell turns slowly about it
  const pivot = new THREE.Group()
  pivot.position.copy(CORE)
  pivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), SHELL_AXIS)
  const hull = shell(uniforms, low)
  const poles = spindle(uniforms)
  pivot.add(hull, poles)
  // the great rings, each tilted onto its own axis
  const rings = RINGS.map(([axis, radius, width]) => {
    const tilt = new THREE.Group()
    tilt.position.copy(CORE)
    tilt.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis)
    tilt.add(greatRing(uniforms, radius, width, low))
    return tilt
  })
  const wave = pulseShield(uniforms)
  wave.position.copy(CORE)
  const backdrop = sky(uniforms)
  group.add(backdrop, sun, corona(uniforms, 150), pivot, ...rings, wave, swarm(uniforms, low ? 1200 : 3200), motes(uniforms, low ? 300 : 800))
  group.visible = false
  let nebula = null

  let nodes = null
  let links = null
  const skillBase = [] // each skill's resting place, relative to the core
  const accents = []
  const waveState = { t: 1 }
  const spin = new THREE.Matrix4()
  const tilt = new THREE.Euler()

  group.userData = {
    uniforms,
    /** Shows or hides the skills themselves (nodes and links); the star and the sky stay. */
    showNetwork(on) {
      if (nodes) nodes.visible = on
      if (links) links.visible = on
    },
    /** Bakes the nebula once; until then the sky is stars alone. */
    bake(renderer) {
      if (nebula) return
      nebula = bakeNebula(renderer, low ? 384 : 768)
      uniforms.uNebula.value = nebula.texture
    },
    /**
     * Builds the network. `skills`: [{ name, level, cat, color }]; `categories`: [accent].
     */
    setSkills(skills, categories) {
      for (const old of [nodes, links]) {
        if (!old) continue
        group.remove(old)
        old.geometry.dispose()
        old.material.dispose()
      }
      accents.splice(0, accents.length, ...categories.map((c) => new THREE.Color(c)))
      skillBase.length = 0
      const random = seededRandom(7)
      const nodeList = [] // [base, color, size, cat, index]
      // each category is a cluster on its own side of the core, spread on a sunflower spiral
      skills.forEach((skill) => {
        const mates = skills.filter((s) => s.cat === skill.cat)
        const j = mates.indexOf(skill)
        const spread = Math.sqrt((j + 0.5) / mates.length)
        const turn = j * 2.39996
        const yaw = -skill.cat * CATEGORY_TURN + Math.cos(turn) * spread * 0.62 // where the camera turns to for it
        const pitch = Math.sin(turn) * spread * 0.5
        const r = CLUSTER_R + (random() - 0.5) * 18
        const base = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(r)
        skillBase.push(base)
        nodeList.push([base, new THREE.Color(skill.color), 3.2 + (skill.level / 100) * 4.2, skill.cat, nodeList.length])
      })
      // a looser web of small nodes all round
      const web = []
      for (let i = 0; i < (low ? 140 : 300); i++) {
        const u = random() * 2 - 1
        const a = random() * Math.PI * 2
        const r = 38 + Math.pow(random(), 0.8) * 120
        const s = Math.sqrt(1 - u * u)
        web.push(new THREE.Vector3(Math.cos(a) * s, u * 0.75, Math.sin(a) * s).multiplyScalar(r))
      }
      web.forEach((base) => nodeList.push([base, null, 1.3 + random() * 1.2, 5, -1]))

      const n = nodeList.length
      const at = new Float32Array(n * 3)
      const color = new Float32Array(n * 3)
      const info = new Float32Array(n * 4)
      nodeList.forEach(([base, c, size, cat, index], i) => {
        base.toArray(at, i * 3)
        ;(c ?? new THREE.Color(0x7fa8ff)).toArray(color, i * 3)
        info.set([size, cat, index, random()], i * 4)
      })
      nodes = new THREE.Mesh(quads(n, { aBase: [at, 3], aColor: [color, 3], aInfo: [info, 4] }), nodeMaterial(uniforms))
      nodes.frustumCulled = false

      const linkList = [] // [a, b, color, cat, skill index, kind]
      const near = (list, from, k, max) =>
        list
          .map((p, i) => [p.distanceTo(from), i])
          .filter(([d]) => d > 0.01 && d < max)
          .sort((x, y) => x[0] - y[0])
          .slice(0, k)
      skills.forEach((skill, i) => {
        const c = new THREE.Color(skill.color)
        // to the lattice
        linkList.push([skillBase[i].clone().setLength(LATTICE_OUT), skillBase[i], c, skill.cat, i, 2])
        // to its two nearest neighbours in the same category
        const mates = skills.map((s, k) => (s.cat === skill.cat ? skillBase[k] : new THREE.Vector3(1e5, 0, 0)))
        for (const [, k] of near(mates, skillBase[i], 2, 200)) if (k > i) linkList.push([skillBase[i], skillBase[k], c.clone().lerp(new THREE.Color(skills[k].color), 0.5), skill.cat, -1, 1])
      })
      web.forEach((p, i) => {
        for (const [, k] of near(web, p, 3, 34)) if (k > i) linkList.push([p, web[k], new THREE.Color(0x5a6cff), 5, -1, 0])
        const [hit] = near(skillBase, p, 1, 30)
        if (hit) linkList.push([p, skillBase[hit[1]], new THREE.Color(skills[hit[1]].color).multiplyScalar(0.6), skills[hit[1]].cat, -1, 0])
      })
      const m = linkList.length
      const a = new Float32Array(m * 3)
      const b = new Float32Array(m * 3)
      const lc = new Float32Array(m * 3)
      const li = new Float32Array(m * 4)
      linkList.forEach(([pa, pb, c, cat, index, kind], i) => {
        pa.toArray(a, i * 3)
        pb.toArray(b, i * 3)
        c.toArray(lc, i * 3)
        li.set([cat, index, kind, random()], i * 4)
      })
      links = new THREE.Mesh(quads(m, { aA: [a, 3], aB: [b, 3], aColor: [lc, 3], aInfo: [li, 4] }), linkMaterial(uniforms))
      links.frustumCulled = false
      group.add(links, nodes)
      group.traverse((node) => node.layers.set(1)) // FOREGROUND: the wet street never mirrors it
    },

    /** The category's accent, for anything else that should match. */
    accent(index) {
      return accents[Math.max(0, Math.min(accents.length - 1, index))]
    },

    /** A ring bursts out of the core. */
    pulse() {
      waveState.t = 0
    },

    /**
     * Per frame. `focus` is the category being shown (fractional while moving between two);
     * `px`, `py` the cursor (-1..1); `ray` its line of sight.
     */
    update(dt, focus, px, py, ray, camera, pointerSeen) {
      const t = uniforms.uTime.value
      // the network leans a little toward the cursor and breathes
      tilt.set(-py * 0.06 + Math.sin(t * 0.21) * 0.03, px * 0.1 + Math.sin(t * 0.17) * 0.03, 0)
      spin.makeRotationFromEuler(tilt)
      uniforms.uSpin.value.setFromMatrix4(spin)
      uniforms.uRayO.value.copy(ray.origin)
      uniforms.uRayD.value.copy(ray.direction)
      uniforms.uRepel.value += ((pointerSeen ? 1 : 0) - uniforms.uRepel.value) * (1 - Math.exp(-dt * 3))
      const w = uniforms.uCatW.value
      for (let k = 0; k < 5; k++) {
        const target = 0.22 + 0.78 * Math.max(0, 1 - Math.abs(focus - k))
        w[k] += (target - w[k]) * (1 - Math.exp(-dt * 6))
      }
      const index = Math.round(focus)
      if (accents.length) {
        uniforms.uAccent.value.lerp(accents[Math.max(0, Math.min(accents.length - 1, index))], 1 - Math.exp(-dt * 3))
        uniforms.uAccent2.value.lerp(accents[Math.max(0, Math.min(accents.length - 1, index + 1)) % accents.length], 1 - Math.exp(-dt * 3))
      }
      hull.rotation.y += dt * 0.012
      poles.userData.rings.forEach((ring, i) => (ring.rotation.z += dt * (i % 2 ? -0.3 : 0.2)))
      rings.forEach((tilt, i) => (tilt.children[0].rotation.y += dt * RINGS[i][3]))
      backdrop.position.copy(camera.position)

      waveState.t = Math.min(1, waveState.t + dt / 1.8)
      uniforms.uPulse.value = waveState.t
      wave.visible = waveState.t < 1
      if (wave.visible) wave.scale.setScalar(SHELL_R * (1.04 + (1 - Math.pow(1 - waveState.t, 3)) * 1.1)) // stays short of the skills
    },
  }
  return group
}

