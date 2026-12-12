/**
 * The tunnel on the far side of the warp gate, where Projects plays out. It is real geometry
 * in the world, starting right behind the gate's rings, so the camera can fly down the
 * avenue, through the gate and on into it in one unbroken move.
 *
 * - walls: a hex-plated tube with rails that carry pulses of light, ribs, flickering cells,
 *   and a scanner pool of light wherever the cursor points (with ripples running out of it)
 * - one ring of light per project boundary, in the colours of the project it leads to: flying
 *   through one is moving on to the next project
 * - each project's name written along both walls, coming up as you reach it
 * - streaks of light streaming toward the camera, stretched by how fast you are moving
 * - a light at the far end, wound into a spiral like the gate's energy, round the Skills star
 *   (skillCore.js) that shows through the open far end; after the last project the camera
 *   flies on out of the mouth, where the walls flare open and their plates break away
 *
 * The far end of everything swings toward the cursor (`bend`), so the tube seems to curve.
 */
import * as THREE from 'three'
import { GLSL } from './shared.js'

export const AXIS_Y = 52.2 // the middle of the gate (its CENTRE_Y x its scale)
export const GATE_Z = -264
export const RADIUS = 37.5 // just inside the gate's inner ring
export const PARK = -300 // where the camera settles once through the gate (first project)
export const GAP = 70 // depth between two projects
const START = GATE_Z + 2
const LENGTH = 420 // ends a little past the last project, so the flight out is short and steady
export const TUNNEL_END = START - LENGTH // the mouth that opens onto the Skills space
export const CORE_Z = TUNNEL_END - 190 // the Skills star: the light seen down the tunnel
const LIP = 45 // how far back from the mouth the walls start to flare open

const f = (n) => n.toFixed(2)
const HEAD = /* glsl */ `
  uniform float uTime, uCamZ, uOpen, uFlow, uSpeed, uExit;
  uniform vec2 uBend;
  uniform vec3 uColA, uColB;
  const float TAU = 6.2831853;
  const float AXIS_Y = ${f(AXIS_Y)};
  const float RADIUS = ${f(RADIUS)};
  // the further ahead of the camera, the more a point swings toward the cursor
  vec3 bend(vec3 p) {
    float d = clamp((uCamZ - p.z) / 260.0, 0.0, 1.7);
    p.xy += uBend * d * d * vec2(30.0, 18.0) * (1.0 - uExit);
    return p;
  }
  ${GLSL}
`

function walls(uniforms, low) {
  const geometry = new THREE.CylinderGeometry(RADIUS, RADIUS, LENGTH, low ? 64 : 96, low ? 40 : 76, true).rotateX(Math.PI / 2)
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      transparent: true, // only while the portal opens; it is opaque from then on
      vertexShader: /* glsl */ `
        ${HEAD}
        varying vec3 vW;
        varying float vLip;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          // the mouth flares open like a bell
          float lip = 1.0 - smoothstep(${f(TUNNEL_END)}, ${f(TUNNEL_END + LIP)}, w.z);
          w.xy = vec2(0.0, AXIS_Y) + (w.xy - vec2(0.0, AXIS_Y)) * (1.0 + 1.3 * lip * lip);
          vLip = lip;
          gl_Position = projectionMatrix * viewMatrix * vec4(bend(w.xyz), 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${HEAD}
        uniform vec3 uPointerDir;
        varying vec3 vW;
        varying float vLip;
        float hexDist(vec2 p) { p = abs(p); return max(dot(p, normalize(vec2(1.0, 1.73))), p.x); }
        // x: distance to the cell's edge (0 on it), yz: the cell's id
        vec3 hexCell(vec2 uv) {
          vec2 r = vec2(1.0, 1.73);
          vec2 h = r * 0.5;
          vec2 a = mod(uv, r) - h;
          vec2 b = mod(uv - h, r) - h;
          vec2 gv = dot(a, a) < dot(b, b) ? a : b;
          return vec3(0.5 - hexDist(gv), uv - gv);
        }
        void main() {
          float ang = atan(vW.y - AXIS_Y, vW.x);
          float dist = length(vW - cameraPosition);
          vec3 look = (vW - cameraPosition) / dist;
          float fog = exp(-dist * 0.0055);
          float detail = smoothstep(300.0, 40.0, dist); // fine lines melt away in the distance
          vec3 tone = mix(uColA, uColB, 0.5 + 0.5 * sin(ang * 2.0 + vW.z * 0.015 + uTime * 0.25));

          // the cursor is a scanner: a pool of light with ripples running out of it
          float aim = max(dot(look, uPointerDir), 0.0);
          float pool = pow(aim, 16.0);
          float hot = pow(aim, 120.0);
          float ripple = smoothstep(0.82, 1.0, sin(acos(min(aim, 1.0)) * 70.0 - uTime * 7.0)) * pool;

          vec3 cell = hexCell(vec2(ang / TAU * 44.0, vW.z / 3.0));
          float edgeW = fwidth(cell.x) * 1.3 + 0.015;
          float line = 1.0 - smoothstep(0.0, edgeW, cell.x);
          float inside = smoothstep(0.02, 0.2, cell.x);
          float seed = hash(cell.yz);
          // toward the mouth the plates have broken away into space
          if (hash(cell.yz + 7.0) < vLip * 1.25 - 0.2) discard;
          float lit = step(0.93, hash(cell.yz + floor(uTime * 0.8 + seed * 9.0)));

          vec3 col = vec3(0.011, 0.008, 0.026);
          col += tone * line * detail * (0.07 + pool * 1.3 + hot * 2.0);
          col += tone * lit * inside * 0.22 * (0.5 + 0.5 * detail);
          col += tone * ripple * inside * 0.45;
          col += mix(tone, vec3(1.0), 0.5) * hot * inside * 0.35;

          // structural ribs every 14 units, each with a lit seam
          float rib = abs(fract(vW.z / 14.0) - 0.5);
          col *= 1.0 - 0.45 * step(0.43, rib);
          col += tone * smoothstep(0.475, 0.5, rib) * 0.35 * (0.4 + 0.6 * detail);

          // eight rails down the tube, each carrying pulses toward the camera
          float lanes = ang / TAU * 8.0;
          float lane = floor(lanes + 0.5);
          float off = abs(lanes - lane) * TAU * RADIUS / 8.0;
          float rail = 1.0 - smoothstep(0.12, 0.45, off);
          float run = fract((vW.z - uFlow * (1.0 + hash(vec2(lane, 2.0))) + hash(vec2(lane, 9.0)) * 300.0) / 64.0);
          float pulse = smoothstep(1.0 - (0.05 + uSpeed * 0.35), 1.0, run);
          col += tone * rail * 0.16;
          col += mix(tone, vec3(1.0), 0.45) * rail * pulse * (1.6 + uSpeed * 1.2);

          // a slow wave of light rolling down the whole tube
          float wave = fract((vW.z - uFlow * 0.55) / 210.0);
          col += tone * smoothstep(0.93, 0.995, wave) * (1.0 - smoothstep(0.995, 1.0, wave)) * 0.35;

          // far away everything melts into the light at the end
          col = mix(tone * 0.09, col, fog);
          col += mix(tone, vec3(1.0), 0.3) * line * vLip * 1.1; // the broken edges glow
          // seen from outside, once the camera is out, only a ghost of its plating is left
          float ghost = smoothstep(0.5, 0.95, uExit);
          float alpha = uOpen * mix(1.0, line * 0.35 * detail, ghost) * (1.0 - smoothstep(0.8, 0.97, uExit)); // gone before it is hidden
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
        }`,
    }),
  )
  mesh.position.set(0, AXIS_Y, START - LENGTH / 2)
  mesh.renderOrder = -1 // before the additive glows, which must land on top of it
  return mesh
}

/** Light streaks flowing toward the camera; their length is how fast the camera is moving. */
function streaks(uniforms, count) {
  const quad = new THREE.PlaneGeometry(1, 1)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.index = quad.index
  geometry.setAttribute('position', quad.getAttribute('position'))
  const random = new Float32Array(count * 3)
  for (let i = 0; i < random.length; i++) random[i] = Math.random()
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(random, 3))
  geometry.instanceCount = count
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        ${HEAD}
        uniform vec2 uRes;
        attribute vec3 aSeed;
        varying float vFade, vTone;
        varying vec2 vQ;
        void main() {
          const float SPAN = 340.0;
          float d = mod(aSeed.z * SPAN - uFlow * (0.7 + aSeed.y * 0.7), SPAN) + 3.0; // distance ahead
          float a = aSeed.x * TAU;
          float r = RADIUS * (0.18 + 0.74 * aSeed.y);
          vec3 head = vec3(cos(a) * r, AXIS_Y + sin(a) * r, uCamZ - d);
          vec3 tail = head - vec3(0.0, 0.0, (0.5 + uSpeed * 34.0) * (0.6 + aSeed.y));
          vec4 ch = projectionMatrix * viewMatrix * vec4(bend(head), 1.0);
          vec4 ct = projectionMatrix * viewMatrix * vec4(bend(tail), 1.0);
          // turned away from the tube (out at the Skills core) a streak can sit behind the camera
          if (ch.w < 0.5 || ct.w < 0.5) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
          vec2 sh = ch.xy / ch.w * uRes * 0.5;
          vec2 st = ct.xy / ct.w * uRes * 0.5;
          vec2 dir = st - sh;
          dir = length(dir) > 0.01 ? normalize(dir) : vec2(0.0, 1.0);
          float along = position.y + 0.5;
          vec4 c = mix(ch, ct, along);
          // a strip a couple of pixels wide on screen, whatever its depth
          c.xy += vec2(-dir.y, dir.x) * position.x * (1.3 + aSeed.y * 1.7) * 2.0 / uRes * c.w;
          gl_Position = c;
          vFade = smoothstep(SPAN, SPAN * 0.5, d) * smoothstep(3.0, 30.0, d) * step(uCamZ - d, ${f(GATE_Z)}) * smoothstep(${f(TUNNEL_END)}, ${f(TUNNEL_END + 50)}, uCamZ - d) * (1.0 - smoothstep(0.3, 0.8, uExit));
          vTone = aSeed.y;
          vQ = vec2(position.x * 2.0, along);
        }`,
      fragmentShader: /* glsl */ `
        ${HEAD}
        varying float vFade, vTone;
        varying vec2 vQ;
        void main() {
          float a = (1.0 - abs(vQ.x)) * mix(1.0, 0.15, vQ.y) * vFade;
          vec3 col = mix(mix(uColA, uColB, vTone), vec3(1.0), 0.3);
          gl_FragColor = vec4(col * a * (0.7 + uSpeed * 1.6) * uOpen, 1.0);
        }`,
    }),
  )
  mesh.frustumCulled = false
  return mesh
}

/** The light at the far end: always the same distance ahead, so it is never reached. */
function farLight(uniforms) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        ${HEAD}
        varying vec2 vUv;
        void main() {
          vUv = position.xy;
          // it never comes nearer than the Skills core, which it is
          vec3 centre = bend(vec3(0.0, AXIS_Y, max(min(uCamZ - 380.0, ${f(GATE_Z - 360)}), ${f(CORE_Z)})));
          vec4 mv = viewMatrix * vec4(centre, 1.0);
          mv.xy += position.xy * 150.0 * clamp(-mv.z / 380.0, 0.4, 1.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        ${HEAD}
        varying vec2 vUv;
        void main() {
          float r = length(vUv) * 2.0;
          float a = atan(vUv.y, vUv.x + 1e-4);
          float wound = a + 1.8 / (r + 0.08) - uTime * 0.8 - uFlow * 0.004;
          float arms = noise(vec2(cos(wound), sin(wound)) * 2.4 + vec2(r * 8.0 - uTime * 1.2, 0.0));
          vec3 col = mix(uColB, uColA, smoothstep(0.0, 0.5, r)) * pow(max(arms, 0.0), 2.2) * 1.6 * smoothstep(1.0, 0.2, r);
          col += mix(uColA, vec3(1.0), 0.6) * exp(-r * r * 40.0) * (1.2 + uSpeed);
          col += mix(uColA, uColB, 0.5) * exp(-r * 3.0) * 0.25;
          // it gives way to the star itself as that comes near, and is gone once out
          col *= mix(1.0, 0.45, 1.0 - smoothstep(-570.0, -430.0, uCamZ)) * (1.0 - smoothstep(0.0, 0.45, uExit));
          gl_FragColor = vec4(col * uOpen, 1.0);
        }`,
    }),
  )
  mesh.frustumCulled = false
  return mesh
}

/** A ring of light at a project boundary, in the colours of the project beyond it. */
function projectRing(uniforms, z, colors) {
  const group = new THREE.Group()
  const pass = { value: 0 }
  const part = (radius, tube, color, strength, dashes) =>
    new THREE.Mesh(
      new THREE.TorusGeometry(radius, tube, 6, 200),
      new THREE.ShaderMaterial({
        uniforms: { ...uniforms, uColor: { value: new THREE.Color(color).multiplyScalar(strength) }, uPass: pass, uDashes: { value: dashes } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          ${HEAD}
          varying vec2 vUv;
          varying float vFog;
          void main() {
            vUv = uv;
            vec4 w = modelMatrix * vec4(position, 1.0);
            vFog = exp(-length(w.xyz - cameraPosition) * 0.004);
            gl_Position = projectionMatrix * viewMatrix * vec4(bend(w.xyz), 1.0);
          }`,
        fragmentShader: /* glsl */ `
          ${HEAD}
          uniform vec3 uColor;
          uniform float uPass, uDashes;
          varying vec2 vUv;
          varying float vFog;
          void main() {
            float dash = uDashes > 0.0 ? step(0.42, fract(vUv.x * uDashes)) : 1.0;
            gl_FragColor = vec4(uColor * dash * (1.0 + uPass * 3.0) * (0.2 + 0.8 * vFog) * uOpen, 1.0);
          }`,
      }),
    )
  const main = part(RADIUS - 1.1, 0.32, colors[0], 2.6, 0)
  const outer = part(RADIUS - 2.5, 0.14, colors[1], 2.2, 64)
  const inner = part(RADIUS - 3.6, 0.08, colors[0], 1.8, 14)
  group.add(main, outer, inner)
  group.position.set(0, AXIS_Y, z)
  group.userData = { z, pass, outer, inner }
  return group
}

/** A project's name and kind, white on clear, for the walls. */
function titleTexture({ title, tag }) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 160
  const g = canvas.getContext('2d')
  g.fillStyle = '#fff'
  let size = 92
  const font = () => `900 ${size}px Orbitron, "Exo 2", sans-serif`
  g.font = font()
  while (g.measureText(title.toUpperCase()).width > 1000 && size > 40) {
    size -= 4
    g.font = font()
  }
  g.fillText(title.toUpperCase(), 8, 98)
  g.font = '700 30px "JetBrains Mono", monospace'
  g.fillText(tag.toUpperCase(), 10, 146)
  const texture = new THREE.CanvasTexture(canvas)
  texture.anisotropy = 4
  return texture
}

/** The name written along one wall, reading toward the far end. */
function wallTitle(uniforms, texture, z, side, colors) {
  const length = 50
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(length, length * (160 / 1024)),
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uMap: { value: texture }, uTint: { value: colors.map((c) => new THREE.Color(c)) } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        ${HEAD}
        varying vec2 vUv;
        varying float vNear;
        void main() {
          vUv = uv;
          vec4 w = modelMatrix * vec4(position, 1.0);
          vNear = uCamZ - w.z; // how far ahead of the camera
          gl_Position = projectionMatrix * viewMatrix * vec4(bend(w.xyz), 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${HEAD}
        uniform sampler2D uMap;
        uniform vec3 uTint[2];
        varying vec2 vUv;
        varying float vNear;
        void main() {
          // it writes itself on as it comes up: slices jump about until they settle
          float on = smoothstep(240.0, 120.0, vNear);
          float slice = floor(vUv.y * 9.0);
          float jitter = (hash(vec2(slice, floor(uTime * 18.0))) - 0.5) * 0.25 * (1.0 - on);
          vec2 uv = vec2(vUv.x + jitter, vUv.y);
          float mask = texture2D(uMap, uv).a * step(uv.x, on * 1.15);
          vec3 col = mix(uTint[0], uTint[1], vUv.x) * 2.4;
          col *= 0.85 + 0.15 * sin(vUv.y * 160.0 - uTime * 4.0); // scanlines
          float fade = smoothstep(-6.0, 20.0, vNear) * on;
          gl_FragColor = vec4(col * mask * fade * uOpen, 1.0);
        }`,
    }),
  )
  // left wall reads near-to-far, right wall far-to-near: both left-to-right on screen
  mesh.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2
  mesh.position.set(side * (RADIUS - 1.2), AXIS_Y + 6, z - length / 2)
  return mesh
}

export function createTunnel(world, { low = false } = {}) {
  const uniforms = {
    uTime: world.uTime,
    uCamZ: { value: 0 },
    uOpen: { value: 0 },
    uFlow: { value: 0 },
    uSpeed: { value: 0 },
    uExit: { value: 0 },
    uBend: { value: new THREE.Vector2() },
    uPointerDir: { value: new THREE.Vector3(0, 0, -1) },
    uRes: { value: new THREE.Vector2(1, 1) },
    uColA: { value: new THREE.Color(0x00f5ff) },
    uColB: { value: new THREE.Color(0xff00d4) },
  }
  const group = new THREE.Group()
  group.add(walls(uniforms, low), streaks(uniforms, low ? 500 : 1400), farLight(uniforms))
  const rings = []
  const labels = new THREE.Group()
  group.add(labels)
  group.visible = false

  group.userData = {
    uniforms,
    /**
     * One ring between each pair of projects, and every project's name on the walls.
     * `projects`: [{ title, tag, glow: [colour, colour] }] in page order.
     */
    async setProjects(projects) {
      try {
        await document.fonts?.load('900 92px Orbitron')
      } catch {
        // drawn in the fallback font
      }
      for (const old of [...rings.splice(0), ...labels.children.splice(0)]) {
        old.parent?.remove(old)
        old.traverse((node) => {
          node.geometry?.dispose()
          node.material?.uniforms?.uMap?.value.dispose()
          node.material?.dispose()
        })
      }
      projects.forEach((project, i) => {
        if (i > 0) {
          const ring = projectRing(uniforms, PARK - (i - 0.5) * GAP, project.glow)
          rings.push(ring)
          group.add(ring)
        }
        const texture = titleTexture(project)
        const z = PARK - i * GAP - 26
        labels.add(wallTitle(uniforms, texture, z, -1, project.glow), wallTitle(uniforms, texture, z, 1, project.glow))
      })
      group.traverse((node) => node.layers.set(1)) // FOREGROUND: the wet street never mirrors it
    },
    /** Per frame: spins the rings and flares the one the camera is passing through. */
    update(dt, camZ) {
      for (const ring of rings) {
        const { z, pass, outer, inner } = ring.userData
        pass.value = Math.exp(-Math.pow((camZ - z) / 14, 2))
        outer.rotation.z += dt * 0.25
        inner.rotation.z -= dt * 0.6
        ring.scale.setScalar(1 + pass.value * 0.05)
      }
    },
  }
  return group
}
