/**
 * The champion artifacts for the Hall of Champions: trophies built like loot from a game set in
 * space, in polished gold and carbon-black panels with glowing circuit traces.
 *
 * - Ascendant Cup: a sculpted cup with wing blades, a plasma core floating in the bowl and a
 *   crown of blades turning above it
 * - Nova Spire: a slim spire with collars and fins, crowned by a spiked iridescent crystal star
 *   inside a gyroscope of rings
 * - Singularity: curved claws cradling a tiny black hole with a swirling accretion disk
 * - the pedestal they hover over: tiers of carbon with lit grooves, a ring of running lights, a
 *   projector rim and a thruster glow underneath
 *
 * createMaterials(world) makes the shared materials once; buildArtifact(kind, mats, low) and
 * buildPedestal(mats, low) return groups whose userData.tick(t, dt, flare) animates them.
 */
import * as THREE from 'three'

const GOLD = 0xffc95a
const CYAN = new THREE.Color(0x00f5ff)
const MAGENTA = new THREE.Color(0xff00d4)
const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }

/**
 * Adds glowing circuit traces to a standard material, drawn in the mesh's own uv (a lathe's u
 * runs round it, v up it): engraved bands, traces running up between them, and pulses of light
 * climbing the traces. `kind` 0 is for gold, 1 for carbon (finer, denser).
 */
function withCircuits(material, uniforms, trim, kind) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime
    shader.uniforms.uFlare = uniforms.uFlare
    shader.uniforms.uTrim = { value: trim }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCircuitUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCircuitUv = uv;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vCircuitUv;
        uniform float uTime, uFlare;
        uniform vec3 uTrim;
        float cHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        // x: engraved groove (darkens), y: lit trace (glows)
        vec2 circuit(vec2 uv) {
          float bands = ${kind ? '26.0' : '9.0'};
          float cols = ${kind ? '48.0' : '24.0'};
          vec2 g = vec2(uv.x * cols, uv.y * bands);
          vec2 f = fract(g);
          vec2 id = floor(g);
          float groove = 1.0 - smoothstep(0.0, 0.06, min(f.y, 1.0 - f.y));
          // a trace runs up some of the columns, with a node where it meets a band
          float on = step(${kind ? '0.82' : '0.62'}, cHash(vec2(id.x, floor(id.y / 3.0))));
          float trace = on * (1.0 - smoothstep(0.015, 0.05, abs(f.x - 0.5)));
          float node = on * (1.0 - smoothstep(0.1, 0.2, length(vec2(f.x - 0.5, (f.y - 0.5) * 0.6))));
          float pulse = pow(fract(uv.y * 2.0 - uTime * 0.35 + cHash(vec2(id.x, 1.0))), 12.0);
          return vec2(groove, (trace * (0.25 + 1.8 * pulse) + node * 0.6) * (1.0 + uFlare * 1.5));
        }`,
      )
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec2 cc = circuit(vCircuitUv);\ndiffuseColor.rgb *= 1.0 - cc.x * 0.75;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += uTrim * cc.y * ${kind ? '0.55' : '0.75'};`)
  }
  material.customProgramCacheKey = () => `circuits-${kind}`
  return material
}

/**
 * The shared materials. `uniforms` gets uTime and uFlare (0..1, the arrival's flash). `envMap`:
 * the reflections for the metal (a neutral studio, so gold reads as gold, not the scene's neon).
 */
export function createMaterials(world, envMap = null) {
  const uniforms = { uTime: world.uTime, uFlare: { value: 0 } }
  const gold = withCircuits(
    new THREE.MeshPhysicalMaterial({ color: GOLD, metalness: 1, roughness: 0.17, clearcoat: 0.7, clearcoatRoughness: 0.08, envMapIntensity: 2.6, emissive: 0x000000 }),
    uniforms,
    CYAN,
    0,
  )
  const goldPlain = new THREE.MeshPhysicalMaterial({ color: GOLD, metalness: 1, roughness: 0.14, clearcoat: 0.8, clearcoatRoughness: 0.06, envMapIntensity: 2.8, emissive: 0x2a1800, emissiveIntensity: 1 })
  const carbon = withCircuits(
    new THREE.MeshPhysicalMaterial({ color: 0x0c0e19, metalness: 0.85, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.7, emissive: 0x000000 }),
    uniforms,
    MAGENTA,
    1,
  )
  const neonCyan = new THREE.MeshBasicMaterial({ color: CYAN, toneMapped: false })
  const neonMagenta = new THREE.MeshBasicMaterial({ color: MAGENTA, toneMapped: false })
  const neonGold = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.05, 0.35), toneMapped: false })
  // the crystal: iridescent, almost glass, lit from inside
  const crystal = new THREE.MeshPhysicalMaterial({
    color: 0xd8f6ff,
    metalness: 0.15,
    roughness: 0.04,
    iridescence: 1,
    iridescenceIOR: 1.6,
    iridescenceThicknessRange: [200, 900],
    clearcoat: 1,
    envMapIntensity: 3,
    emissive: new THREE.Color(0.55, 0.15, 0.7),
    emissiveIntensity: 0.6,
    flatShading: true,
  })
  if (envMap) {
    // the studio is bright: these strengths keep the gold rich and the carbon dark
    for (const [m, k] of [[gold, 0.75], [goldPlain, 0.8], [carbon, 0.22], [crystal, 0.9]]) {
      m.envMap = envMap
      m.envMapIntensity = k
    }
  }
  return { uniforms, gold, goldPlain, carbon, neonCyan, neonMagenta, neonGold, crystal }
}

/** A smooth lathe through `points` ([radius, height] from the bottom up). */
function lathe(points, material, segments, samples = 90) {
  const curve = new THREE.CatmullRomCurve3(points.map(([r, h]) => new THREE.Vector3(Math.max(r, 0.02), h, 0)), false, 'centripetal')
  const profile = curve.getSpacedPoints(samples).map((p) => new THREE.Vector2(Math.max(p.x, 0.02), p.y))
  return new THREE.Mesh(new THREE.LatheGeometry(profile, segments), material)
}

/** A blade: a curved, tapering fin, bevelled, as gold over a carbon core. */
function blade(mats, { length = 12, width = 3, curve = 0.35, depth = 0.6 } = {}) {
  const s = new THREE.Shape()
  s.moveTo(0, 0)
  s.bezierCurveTo(width * 0.9, length * 0.25, width * (1 + curve), length * 0.7, width * curve * 2, length)
  s.bezierCurveTo(width * curve, length * 0.72, width * 0.15, length * 0.35, -width * 0.25, length * 0.08)
  s.closePath()
  const geo = (d, bevel) => {
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 24 })
    g.translate(0, 0, -d / 2)
    return g
  }
  const group = new THREE.Group()
  group.add(new THREE.Mesh(geo(depth, 0.28), mats.goldPlain))
  const inner = new THREE.Mesh(geo(depth + 0.5, 0.05), mats.carbon)
  inner.scale.set(0.62, 0.8, 1)
  inner.position.set(width * 0.1, length * 0.1, 0)
  group.add(inner)
  return group
}

/** A glowing plasma core: churning noise, a hot rim; with a soft halo round it. */
function energyCore(radius, colorA, colorB, uniforms, low) {
  const group = new THREE.Group()
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(radius, low ? 3 : 5),
    new THREE.ShaderMaterial({
      uniforms: { uTime: uniforms.uTime, uFlare: uniforms.uFlare, uA: { value: colorA }, uB: { value: colorB } },
      vertexShader: /* glsl */ `
        varying vec3 vN, vP, vW;
        void main() {
          vP = position;
          vN = normalize(normalMatrix * normal);
          vec4 w = modelViewMatrix * vec4(position, 1.0);
          vW = w.xyz;
          gl_Position = projectionMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uFlare;
        uniform vec3 uA, uB;
        varying vec3 vN, vP, vW;
        float h(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n(vec3 x) {
          vec3 i = floor(x), f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(h(i), h(i + vec3(1, 0, 0)), f.x), mix(h(i + vec3(0, 1, 0)), h(i + vec3(1, 1, 0)), f.x), f.y),
                     mix(mix(h(i + vec3(0, 0, 1)), h(i + vec3(1, 0, 1)), f.x), mix(h(i + vec3(0, 1, 1)), h(i + vec3(1, 1, 1)), f.x), f.y), f.z);
        }
        void main() {
          vec3 p = normalize(vP) * 3.0;
          float t = uTime * 0.6;
          float q = n(p + vec3(t, -t * 0.7, t * 0.4));
          float plasma = n(p * 2.2 + q * 2.5 - t);
          float vein = 1.0 - abs(plasma * 2.0 - 1.0);
          vein = pow(vein, 6.0);
          float mu = clamp(dot(normalize(vN), normalize(-vW)), 0.0, 1.0);
          vec3 col = mix(uA, uB, plasma) * (0.6 + plasma) + vec3(1.0) * vein * 1.2;
          col += mix(uB, vec3(1.0), 0.5) * pow(1.0 - mu, 2.5) * 1.6;
          gl_FragColor = vec4(col * (1.3 + uFlare * 1.5), 1.0);
        }`,
    }),
  )
  group.add(core)
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: colorB }, uSize: { value: radius * 7 }, uFlare: uniforms.uFlare },
      ...additive,
      vertexShader: /* glsl */ `
        uniform float uSize;
        varying vec2 vUv;
        void main() {
          vUv = position.xy * 2.0;
          vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          mv.xy += position.xy * uSize;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uFlare;
        varying vec2 vUv;
        void main() {
          float r = length(vUv);
          float g = exp(-r * 6.0) * 0.9 + exp(-r * 2.2) * 0.18;
          gl_FragColor = vec4(uColor * g * (1.0 + uFlare * 2.0) * (1.0 - smoothstep(0.85, 1.0, r)), 1.0);
        }`,
    }),
  )
  halo.frustumCulled = false
  group.add(halo)
  return group
}

/** A ring of small parts (instanced), for crowns of blades and rings of running lights. */
function ringOf(geometry, material, count, radius, place) {
  const mesh = new THREE.InstancedMesh(geometry, material, count)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const s = new THREE.Vector3(1, 1, 1)
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2
    const p = new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius)
    q.setFromEuler(new THREE.Euler(0, -a, 0))
    if (place) place(i, a, p, q, s)
    mesh.setMatrixAt(i, m.compose(p, q, s))
  }
  return mesh
}

/** Small glowing shards circling the artifact on tilted orbits. */
function orbiters(mats, count, radius) {
  const geo = new THREE.OctahedronGeometry(0.55, 0)
  const mesh = new THREE.InstancedMesh(geo, mats.neonCyan, count)
  const data = Array.from({ length: count }, (_, i) => ({ a: (i / count) * Math.PI * 2, r: radius * (0.85 + ((i * 37) % 10) / 30), tilt: ((i % 3) - 1) * 0.5, speed: 0.25 + ((i * 13) % 7) / 20, y: ((i * 29) % 10) - 5 }))
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  const p = new THREE.Vector3()
  const s = new THREE.Vector3()
  mesh.userData.tick = (t, flare) => {
    data.forEach((d, i) => {
      const a = d.a + t * d.speed * (1 + flare * 3)
      p.set(Math.cos(a) * d.r, d.y + Math.sin(a) * d.r * d.tilt, Math.sin(a) * d.r)
      q.setFromEuler(e.set(t * 1.3 + i, t * 0.9 + i, 0))
      s.setScalar(0.7 + 0.3 * Math.sin(t * 3 + i) + flare * 0.6)
      mesh.setMatrixAt(i, m.compose(p, q, s))
    })
    mesh.instanceMatrix.needsUpdate = true
  }
  return mesh
}

/** The Ascendant Cup: a sculpted cup with wing blades, a plasma core and a crown of blades. */
function ascendantCup(mats, low) {
  const seg = low ? 48 : 128
  const g = new THREE.Group()
  // foot and stem in carbon, with gold collars
  g.add(lathe([[7.5, 0], [7.6, 0.8], [6.8, 1.6], [4.2, 2.4], [2.4, 3.6], [1.8, 6], [1.6, 8.5]], mats.carbon, seg))
  for (const [y, r] of [[1.0, 7.75], [3.7, 2.7], [8.6, 2.2]]) {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(r, 0.38, 12, seg), mats.goldPlain)
    collar.rotation.x = Math.PI / 2
    collar.position.y = y
    g.add(collar)
  }
  // the bowl: a sharp modern profile, gold with circuits, a neon lip
  g.add(lathe([[1.6, 8.5], [2.6, 10], [5.2, 12.5], [8.2, 16], [9.6, 20], [10.2, 23.4], [9.7, 23.6], [8.8, 21], [7.2, 17.6], [0.5, 15.5]], mats.gold, seg))
  const lip = new THREE.Mesh(new THREE.TorusGeometry(10, 0.22, 8, seg), mats.neonCyan)
  lip.rotation.x = Math.PI / 2
  lip.position.y = 23.5
  g.add(lip)
  // wings
  for (const side of [-1, 1]) {
    // rooted low on the bowl, sweeping up and out past the rim (the left one is the right
    // one turned round, so both lean outward)
    const w = blade(mats, { length: 16, width: 3.8, curve: 0.5 })
    w.position.set(side * 8.2, 9.5, 0)
    w.rotation.set(0, side > 0 ? 0 : Math.PI, -0.8)
    g.add(w)
  }
  // the plasma core above the bowl, and a crown of blades turning round it
  const core = energyCore(3.6, new THREE.Color(0.1, 0.6, 1.0), new THREE.Color(0.4, 0.95, 1.0), mats.uniforms, low)
  core.position.y = 25.5
  g.add(core)
  const crownBlade = new THREE.ConeGeometry(0.9, 6, 4)
  const crown = ringOf(crownBlade, mats.goldPlain, 10, 7.5, (i, a, p, q) => q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.5))))
  crown.position.y = 29
  g.add(crown)
  const orbit = orbiters(mats, 14, 15)
  orbit.position.y = 16
  g.add(orbit)
  g.userData.tick = (t, dt, flare) => {
    crown.rotation.y += dt * (0.5 + flare * 4)
    core.position.y = 25.5 + Math.sin(t * 1.6) * 0.5
    core.children[0].rotation.y += dt * 0.6
    orbit.userData.tick(t, flare)
  }
  return g
}

/** A spiky crystal star: an icosahedron's corners drawn out into spikes. */
function crystalStar(mats, radius, low) {
  const base = new THREE.IcosahedronGeometry(radius, low ? 1 : 2).toNonIndexed()
  const pos = base.attributes.position
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const n = v.clone().normalize()
    // the icosahedron's own corners (where five faces meet) reach out; the rest stay in
    const corner = Math.max(...[[0, 1, 1.618], [0, -1, 1.618], [1, 1.618, 0], [-1, 1.618, 0], [1.618, 0, 1], [-1.618, 0, 1]].map((c) => Math.abs(n.dot(new THREE.Vector3(...c).normalize()))))
    v.multiplyScalar(1 + Math.pow(corner, 40) * 1.6)
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  base.computeVertexNormals()
  return new THREE.Mesh(base, mats.crystal)
}

/** The Nova Spire: a slim spire with collars and fins, a crystal star in a gyroscope of rings. */
function novaSpire(mats, low) {
  const seg = low ? 48 : 128
  const g = new THREE.Group()
  g.add(lathe([[6.4, 0], [6.5, 0.9], [5.4, 1.8], [2.8, 3], [1.5, 5], [1.25, 12], [1.6, 13], [1.2, 14], [1.0, 22], [1.7, 23.5], [0.6, 25]], mats.gold, seg))
  for (const [y, r] of [[1.2, 6.6], [5.2, 2.1], [13, 2.1], [23.3, 2.2]]) {
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.9, seg), mats.carbon)
    collar.position.y = y
    g.add(collar)
    const glow = new THREE.Mesh(new THREE.TorusGeometry(r + 0.05, 0.08, 6, seg), mats.neonMagenta)
    glow.rotation.x = Math.PI / 2
    glow.position.y = y
    g.add(glow)
  }
  // four fins round the shaft
  for (let k = 0; k < 4; k++) {
    const fin = blade(mats, { length: 11, width: 2.6, curve: 0.25, depth: 0.45 })
    const pivot = new THREE.Group()
    fin.position.set(1.1, 0, 0)
    fin.rotation.z = -0.35
    pivot.add(fin)
    pivot.rotation.y = (k / 4) * Math.PI * 2 + Math.PI / 4
    pivot.position.y = 6
    g.add(pivot)
  }
  const star = crystalStar(mats, 3.2, low)
  star.position.y = 31
  g.add(star)
  const glow = energyCore(1.6, new THREE.Color(1.0, 0.3, 0.9), new THREE.Color(1.0, 0.7, 1.0), mats.uniforms, low)
  glow.position.y = 31
  g.add(glow)
  // a gyroscope of rings round the star
  const rings = [7.5, 9.2].map((r, k) => {
    const ring = new THREE.Group()
    const band = new THREE.Mesh(new THREE.TorusGeometry(r, 0.42, 12, seg), mats.goldPlain)
    const line = new THREE.Mesh(new THREE.TorusGeometry(r, 0.12, 6, seg), k ? mats.neonMagenta : mats.neonCyan)
    line.scale.setScalar(1.0)
    line.position.z = 0.42
    ring.add(band, line)
    ring.position.y = 31
    g.add(ring)
    return ring
  })
  const orbit = orbiters(mats, 12, 13)
  orbit.position.y = 20
  g.add(orbit)
  g.userData.tick = (t, dt, flare) => {
    star.rotation.y += dt * (0.6 + flare * 3)
    star.rotation.x = Math.sin(t * 0.5) * 0.3
    rings[0].rotation.set(t * 0.7 * (1 + flare * 2), t * 0.4, 0.3)
    rings[1].rotation.set(-t * 0.5, t * 0.6 * (1 + flare * 2), 1.2)
    orbit.userData.tick(t, flare)
  }
  return g
}

/** An accretion disk: hot gas swirling into the hole, with a bright inner edge. */
function accretionDisk(uniforms, inner, outer) {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 128, 1),
    new THREE.ShaderMaterial({
      uniforms: { uTime: uniforms.uTime, uFlare: uniforms.uFlare, uIn: { value: inner }, uOut: { value: outer } },
      ...additive,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uFlare, uIn, uOut;
        varying vec2 vP;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          float r = length(vP);
          float u = (r - uIn) / (uOut - uIn); // 0 at the inner edge
          float a = atan(vP.y, vP.x);
          // spiralling streaks, faster further in
          float swirl = a * 3.0 + log(r) * 6.0 - uTime * (2.4 / (0.3 + u));
          float gas = n(vec2(swirl * 1.5, r * 2.0)) * 0.6 + n(vec2(swirl * 4.0, r * 6.0)) * 0.4;
          vec3 hot = mix(vec3(1.0, 0.95, 0.85), vec3(1.0, 0.45, 0.1), smoothstep(0.0, 0.35, u));
          vec3 col = mix(hot, vec3(0.9, 0.1, 0.8), smoothstep(0.4, 1.0, u));
          float glow = (1.0 - smoothstep(0.0, 1.0, u)) * (0.35 + gas) + exp(-u * 24.0) * 2.0;
          glow *= smoothstep(0.0, 0.02, u) * (1.0 - smoothstep(0.85, 1.0, u));
          gl_FragColor = vec4(col * glow * (1.2 + uFlare * 1.5), 1.0);
        }`,
    }),
  )
  return mesh
}

/** The Singularity: curved gold claws cradling a tiny black hole and its accretion disk. */
function singularity(mats, low) {
  const seg = low ? 48 : 128
  const g = new THREE.Group()
  g.add(lathe([[7.2, 0], [7.3, 0.9], [6.2, 1.8], [3.6, 2.8], [2.6, 5], [3.4, 6.5], [5.2, 7.2], [5.4, 8]], mats.carbon, seg))
  const rim = new THREE.Mesh(new THREE.TorusGeometry(5.3, 0.3, 10, seg), mats.goldPlain)
  rim.rotation.x = Math.PI / 2
  rim.position.y = 8
  g.add(rim)
  // four claws curving up and in
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a))
    const curve = new THREE.CatmullRomCurve3([
      dir.clone().multiplyScalar(4.8).setY(8),
      dir.clone().multiplyScalar(8.2).setY(13),
      dir.clone().multiplyScalar(8.6).setY(20),
      dir.clone().multiplyScalar(5.6).setY(26.5),
      dir.clone().multiplyScalar(3.2).setY(28),
    ])
    const claw = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.75, 10, false), mats.goldPlain)
    g.add(claw)
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2.2, 10), mats.goldPlain)
    tip.position.copy(curve.getPoint(1))
    tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), curve.getTangent(1))
    g.add(tip)
    const trace = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.16, 6, false), mats.neonMagenta)
    trace.position.copy(dir).multiplyScalar(0.62)
    g.add(trace)
  }
  // the hole: a black sphere with a burning edge, the disk round it, and a lensing halo
  const hole = new THREE.Group()
  hole.position.y = 19
  const horizon = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 48, 24),
    new THREE.ShaderMaterial({
      uniforms: { uFlare: mats.uniforms.uFlare },
      vertexShader: /* glsl */ `
        varying vec3 vN, vW;
        void main() { vN = normalize(normalMatrix * normal); vec4 w = modelViewMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform float uFlare;
        varying vec3 vN, vW;
        void main() {
          float mu = clamp(dot(normalize(vN), normalize(-vW)), 0.0, 1.0);
          vec3 col = vec3(1.0, 0.6, 0.25) * pow(1.0 - mu, 6.0) * (2.0 + uFlare * 2.0);
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  )
  const disk = accretionDisk(mats.uniforms, 3.2, 9.5)
  disk.rotation.x = -Math.PI / 2 + 0.38
  const disk2 = accretionDisk(mats.uniforms, 2.8, 5.2) // the far side of the disk, bent over the top by the hole's gravity
  disk2.rotation.x = 0.1
  disk2.scale.set(1, 0.55, 1)
  const halo = energyCore(0.01, new THREE.Color(0, 0, 0), new THREE.Color(1.0, 0.55, 0.25), mats.uniforms, true)
  halo.children[0].visible = false
  halo.children[1].material.uniforms.uSize.value = 18
  hole.add(halo, disk, disk2, horizon)
  g.add(hole)
  const orbit = orbiters(mats, 12, 14)
  orbit.position.y = 18
  g.add(orbit)
  g.userData.tick = (t, dt, flare) => {
    hole.rotation.y += dt * 0.25
    disk.rotation.z += dt * (0.4 + flare * 2)
    orbit.userData.tick(t, flare)
  }
  return g
}

/** One of the three artifacts. */
export function buildArtifact(kind, mats, low) {
  return [ascendantCup, novaSpire, singularity][kind % 3](mats, low)
}

/**
 * The pedestal: tiers of carbon with lit grooves, a ring of running lights, a projector rim of
 * gold, and underneath a tapering keel with a thruster glow (it hovers).
 */
export function buildPedestal(mats, low) {
  const seg = low ? 8 : 8 // an octagon reads as machined
  const g = new THREE.Group()
  const tier = (rTop, rBottom, h, y, mat) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), mat)
    m.position.y = y
    m.rotation.y = Math.PI / 8
    g.add(m)
    return m
  }
  tier(15, 16.5, 2.4, -1.2, mats.carbon)
  tier(13.2, 15, 1.2, 0.6, mats.goldPlain)
  tier(12.4, 13.2, 3.2, -4.0, mats.carbon)
  tier(10, 12.4, 2.2, -6.7, mats.carbon)
  // neon grooves between the tiers
  for (const [y, r, mat] of [[1.25, 13.25, mats.neonGold], [-2.45, 16.0, mats.neonCyan], [-5.6, 12.45, mats.neonMagenta]]) {
    const groove = new THREE.Mesh(new THREE.TorusGeometry(r, 0.12, 6, 8), mat)
    groove.rotation.set(Math.PI / 2, 0, Math.PI / 8)
    groove.position.y = y
    g.add(groove)
  }
  // a ring of running lights round the middle tier
  const ticks = ringOf(new THREE.BoxGeometry(0.5, 0.9, 1.6), mats.neonCyan, 32, 12.95)
  ticks.position.y = -4
  g.add(ticks)
  // the projector: a glowing grid disc on top
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(12.6, 64),
    new THREE.ShaderMaterial({
      uniforms: { uTime: mats.uniforms.uTime, uFlare: mats.uniforms.uFlare },
      ...additive,
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uFlare;
        varying vec2 vP;
        void main() {
          float r = length(vP);
          float a = atan(vP.y, vP.x);
          float rings = 1.0 - smoothstep(0.0, 0.08, abs(fract(r * 0.9 - uTime * 0.4) - 0.5) - 0.42);
          float spokes = 1.0 - smoothstep(0.0, 0.05, abs(fract(a / 6.2832 * 24.0) - 0.5) - 0.46);
          float fade = smoothstep(12.6, 9.0, r) * smoothstep(1.0, 4.0, r);
          vec3 col = vec3(0.0, 0.85, 1.0) * (rings * 0.5 + spokes * 0.15) * fade + vec3(1.0, 0.75, 0.3) * exp(-r * 0.35) * 0.25;
          gl_FragColor = vec4(col * (1.0 + uFlare * 2.0), 1.0);
        }`,
    }),
  )
  disc.rotation.x = -Math.PI / 2
  disc.position.y = 1.32
  g.add(disc)
  // the keel and its thruster glow
  const keel = new THREE.Mesh(new THREE.ConeGeometry(9.6, 9, seg), mats.carbon)
  keel.rotation.set(Math.PI, Math.PI / 8, 0)
  keel.position.y = -12.3
  g.add(keel)
  const thruster = energyCore(0.9, new THREE.Color(0.1, 0.5, 1.0), new THREE.Color(0.3, 0.9, 1.0), mats.uniforms, true)
  thruster.position.y = -17.2
  thruster.children[1].material.uniforms.uSize.value = 14
  g.add(thruster)
  g.userData.tick = (t, dt) => {
    ticks.rotation.y += dt * 0.35
  }
  return g
}

/**
 * A HUD halo: a flat holographic ring of instrument marks round the artifact, the way a game
 * frames a reward. Three bands drawn crisp in one shader: fine ticks with longer ones every
 * fifth; four arc segments with notched ends, turning; a thin inner line with a spark running
 * round it. Each band turns at its own pace; the arrival's flare brightens and speeds it.
 */
export function hudHalo(uniforms, radius) {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.78, radius * 1.08, 192, 1),
    new THREE.ShaderMaterial({
      uniforms: { uTime: uniforms.uTime, uFlare: uniforms.uFlare, uR: { value: radius } },
      ...additive,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uFlare, uR;
        varying vec2 vP;
        const float TAU = 6.2831853;
        // 1 inside [a, b] (radius), antialiased
        float band(float r, float a, float b) {
          float w = fwidth(r);
          return smoothstep(a - w, a + w, r) * (1.0 - smoothstep(b - w, b + w, r));
        }
        void main() {
          float r = length(vP) / uR; // 0.78 .. 1.08
          float a = atan(vP.y, vP.x) / TAU + 0.5; // 0..1 round
          float spin = 1.0 + uFlare * 3.0;
          vec3 gold = vec3(1.0, 0.78, 0.35);
          vec3 cyan = vec3(0.0, 0.92, 1.0);
          vec3 col = vec3(0.0);

          // outer: fine ticks, a longer one every fifth, turning slowly one way
          float ta = fract(a + uTime * 0.01 * spin) * 120.0;
          float tick = 1.0 - smoothstep(0.0, fwidth(ta) * 1.5, abs(fract(ta) - 0.5) - 0.38);
          float longTick = step(mod(floor(ta), 5.0), 0.5);
          col += gold * tick * band(r, mix(1.0, 0.975, longTick), 1.05) * 0.9;

          // middle: four arcs with gaps and notched ends, turning the other way
          float sa = fract(a - uTime * 0.03 * spin) * 4.0;
          float seg = fract(sa);
          float arc = smoothstep(0.04, 0.05, seg) * (1.0 - smoothstep(0.78, 0.79, seg));
          float thick = band(r, 0.9, 0.935);
          float edge = band(r, 0.885, 0.893) + band(r, 0.94, 0.948);
          col += cyan * arc * (thick * 0.55 + edge * 0.9);
          // short caps at the arcs' ends
          col += cyan * (band(r, 0.875, 0.955) * (1.0 - smoothstep(0.0, 0.012, abs(seg - 0.05))) + band(r, 0.875, 0.955) * (1.0 - smoothstep(0.0, 0.012, abs(seg - 0.78))));

          // inner: a thin line and a spark running round it with a tail
          float line = band(r, 0.82, 0.826);
          float head = fract(a - uTime * 0.12 * spin);
          float spark = pow(head, 18.0) + pow(head, 3.0) * 0.25;
          col += mix(gold, vec3(1.0), 0.4) * line * (0.35 + spark * 2.5);

          // brighter facing the viewer's side, fainter behind, so it reads as a ring in space
          col *= 0.75 + 0.25 * sin(a * TAU);
          gl_FragColor = vec4(col * (1.0 + uFlare * 1.8), 1.0);
        }`,
    }),
  )
  return mesh
}
