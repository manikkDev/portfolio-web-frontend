/**
 * Past the Skills star: what its builders do with all that power. They broadcast. A giant
 * curved screen hangs above the star's north pole, fed by the polar beam, and the channel reel
 * plays on it.
 *
 * - the screen: a concave arc like a cinema wall, the reel on it as a video texture, with an
 *   LED sub-pixel grid up close, colour fringing toward the edges, a slow scan band and now and
 *   then an "edit glitch". It powers on like a CRT: a line across the middle, then the picture
 *   opens from it
 * - a halo round it in the picture's own colours (ambilight), the frame with running lights,
 *   pylons at both ends
 * - the polar beam climbing from the star to the screen, pulses flowing up it
 * - under the screen, an editor's timeline floating in space: video and audio tracks of clips,
 *   laid out like a real editor (timeline.js), its playhead running with the reel
 *
 * createBroadcast(world, { low }) returns the group; group.userData has setReel, setSound,
 * reelTime and update. Everything is drawn with its own light (no scene lights needed).
 */
import * as THREE from 'three'
import { GLSL } from './shared.js'
import { CATEGORY_TURN, CORE, SHELL_AXIS } from './skillCore.js'
import { createTimeline } from './timeline.js'

const UP = new THREE.Vector3(0, 1, 0)
// which way the last Skills view looks from: the screen faces that way, so the camera only
// has to rise to it, never turn sideways
const LAST_VIEW = -4 * CATEGORY_TURN
export const FACING = new THREE.Vector3(Math.sin(LAST_VIEW), 0, Math.cos(LAST_VIEW))
export const RIGHT = new THREE.Vector3().crossVectors(FACING.clone().negate(), UP).normalize()
const SCREEN_W = 150
const SCREEN_H = 84
const SCREEN_R = 150 // radius of the arc; the camera sits near its axis, so it wraps round you
// the middle of the picture: straight above the star, so rising to it never drifts sideways
export const SCREEN = CORE.clone().addScaledVector(UP, 150)
const SCREEN_BOTTOM = SCREEN.clone().addScaledVector(UP, -SCREEN_H / 2)
// the timeline: under the screen like an editor's timeline under its program monitor, a little
// out in front and leaning back
export const DECK = SCREEN.clone().addScaledVector(UP, -112).addScaledVector(FACING, 46)
const DECK_LEAN = THREE.MathUtils.degToRad(24) // back from upright
export const DECK_UP = UP.clone().multiplyScalar(Math.cos(DECK_LEAN)).addScaledVector(FACING, -Math.sin(DECK_LEAN))
export const DECK_NORMAL = new THREE.Vector3().crossVectors(RIGHT, DECK_UP).normalize()

const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }

const COLORS = /* glsl */ `
  const vec3 CYAN = vec3(0.0, 0.96, 1.0);
  const vec3 MAGENTA = vec3(1.0, 0.0, 0.83);
  const vec3 RED = vec3(1.0, 0.16, 0.31);
  const vec3 VIOLET = vec3(0.55, 0.36, 1.0);
  const vec3 GREEN = vec3(0.22, 1.0, 0.08);
`

/** The screen itself. Its uv runs 0..1 left to right and bottom to top, as the viewer sees it. */
function screen(uniforms, low) {
  const theta = SCREEN_W / SCREEN_R
  const geometry = new THREE.CylinderGeometry(SCREEN_R, SCREEN_R, SCREEN_H, low ? 40 : 72, 1, true, Math.PI - theta / 2, theta)
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      defines: low ? { LOW: 1 } : {},
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = vec2(1.0 - uv.x, uv.y); // seen from inside the arc, the geometry's u runs right to left
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uVideo;
        uniform float uTime, uPower, uGlitch, uHasVideo, uOpen, uFeed;
        varying vec2 vUv;
        ${GLSL}
        ${COLORS}
        void main() {
          vec2 uv = vUv;
          vec2 c = uv - 0.5;
          // power on: a bright line opens across the middle, then the picture opens up from it
          float across = smoothstep(0.0, 0.32, uPower);
          float open = smoothstep(0.28, 0.9, uPower);
          float halfH = mix(0.003, 0.5, open * open);
          float lit = (1.0 - smoothstep(across * 0.5 - 0.01, across * 0.5, abs(c.x)))
                    * (1.0 - smoothstep(halfH, halfH + 0.006, abs(c.y)));

          // the edit glitch: some rows slip sideways for a moment
          float row = floor(uv.y * 18.0);
          float tick = floor(uTime * 24.0);
          float slip = (hash(vec2(row, tick)) - 0.5) * 0.09 * uGlitch * step(0.62, hash(vec2(row * 1.7, tick + 3.0)));
          vec2 st = vec2(uv.x + slip, uv.y);
          // colour fringing, more toward the edges and in a glitch
          float ca = 0.0012 + dot(c, c) * 0.012 + uGlitch * 0.008;
          vec3 pic = vec3(texture2D(uVideo, st + vec2(ca, 0.0)).r, texture2D(uVideo, st).g, texture2D(uVideo, st - vec2(ca, 0.0)).b);
          pic = mix(vec3(0.02, 0.03, 0.06), pic, uHasVideo * uFeed); // V1 hidden on the timeline: no picture

          #ifndef LOW
          // LED sub-pixels up close, fading out with distance so they never shimmer
          vec2 cells = uv * vec2(384.0, 216.0);
          vec2 f = fract(cells);
          float near = 1.0 - smoothstep(0.22, 0.55, fwidth(cells.x));
          vec3 sub = vec3(smoothstep(0.0, 0.1, f.x) * smoothstep(0.38, 0.28, f.x),
                          smoothstep(0.28, 0.38, f.x) * smoothstep(0.71, 0.61, f.x),
                          smoothstep(0.61, 0.71, f.x) * smoothstep(1.0, 0.9, f.x));
          float gap = smoothstep(0.0, 0.14, f.y) * smoothstep(1.0, 0.86, f.y);
          pic *= mix(vec3(1.0), sub * 2.4 * gap + 0.12, near * 0.55);
          #endif

          // a slow bright band rolling down, and a little flicker
          float bx = (fract(uv.y + uTime * 0.07) - 0.5) * 16.0;
          float band = exp(-bx * bx); // not pow(): pow of a negative is undefined in GLSL
          pic *= 1.0 + band * 0.1 + (hash(vec2(tick, 7.0)) - 0.5) * 0.03;
          pic *= 1.0 - dot(c * vec2(1.2, 1.6), c * vec2(1.2, 1.6)) * 0.55; // vignette
          // the line glares white while it is thin, and the picture flashes as it opens
          vec3 glare = vec3(0.85, 0.97, 1.0) * (1.0 - open) * 2.2 + vec3(0.6, 0.9, 1.0) * open * (1.0 - open) * 1.4;

          // switched off: dark glass, a faint grid
          vec2 g = abs(fract(uv * vec2(32.0, 18.0)) - 0.5);
          vec3 off = vec3(0.008, 0.01, 0.02) + CYAN * 0.025 * (1.0 - smoothstep(0.0, 0.04, min(g.x, g.y)));
          vec3 col = mix(off, pic * 0.92 + glare, lit);

          // the bezel: a thin rim of light, cyan at the left running to magenta at the right
          float e = min(min(uv.x, 1.0 - uv.x) * 1.79, min(uv.y, 1.0 - uv.y));
          float rim = 1.0 - smoothstep(0.0, 0.004, e);
          col += mix(CYAN, MAGENTA, uv.x) * rim * (0.5 + 0.8 * uPower);
          gl_FragColor = vec4(col * uOpen, 1.0);
        }`,
    }),
  )
  return mesh
}

/** Ambilight: a glow behind the screen in the colours along its edge. */
function halo(uniforms) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(SCREEN_W * 1.7, SCREEN_H * 2.0),
    new THREE.ShaderMaterial({
      uniforms,
      ...additive,
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() {
          vP = vec2(uv.x - 0.5, uv.y - 0.5) * vec2(1.7, 2.0) + 0.5; // in the screen's uv: 0..1 is the picture
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uVideo;
        uniform float uPower, uHasVideo, uOpen, uFeed;
        varying vec2 vP;
        ${COLORS}
        void main() {
          vec2 q = clamp(vP, 0.04, 0.96);
          float d = length((vP - q) * vec2(1.79, 1.0));
          // a few taps round the nearest edge point, so one pixel does not decide the colour
          vec3 a = texture2D(uVideo, q).rgb;
          a += texture2D(uVideo, clamp(q + vec2(0.07, 0.0), 0.04, 0.96)).rgb;
          a += texture2D(uVideo, clamp(q - vec2(0.07, 0.0), 0.04, 0.96)).rgb;
          a += texture2D(uVideo, clamp(q + vec2(0.0, 0.1), 0.04, 0.96)).rgb;
          a += texture2D(uVideo, clamp(q - vec2(0.0, 0.1), 0.04, 0.96)).rgb;
          a = mix(mix(CYAN, MAGENTA, vP.x) * 0.5, a / 5.0, uHasVideo);
          float glow = exp(-d * 10.0) * 0.32 + exp(-d * 3.5) * 0.05;
          glow *= step(0.001, d); // only round the screen, not over it
          gl_FragColor = vec4(a * glow * smoothstep(0.3, 1.0, uPower) * mix(0.1, 1.0, uFeed) * uOpen, 1.0);
        }`,
    }),
  )
  return mesh
}

/** The frame: rails along the top and bottom of the arc and a pylon at each end. */
function frame(uniforms, low) {
  const theta = (SCREEN_W + 6) / SCREEN_R
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aKind; // 0 rail, 1 pylon
      varying vec2 vUv;
      varying float vKind;
      varying vec3 vN, vW;
      void main() {
        vUv = uv;
        vKind = aKind;
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uPower, uBeam, uOpen;
      varying vec2 vUv;
      varying float vKind;
      varying vec3 vN, vW;
      ${GLSL}
      ${COLORS}
      void main() {
        vec3 view = normalize(cameraPosition - vW);
        float fres = pow(1.0 - abs(dot(normalize(vN), view)), 3.0);
        // dark hull in panels, lit a little by the screen
        float along = vKind < 0.5 ? vUv.x * 64.0 : vUv.y * 22.0;
        float seam = 1.0 - smoothstep(0.0, 0.05, abs(fract(along) - 0.5) - 0.42);
        vec3 col = vec3(0.012, 0.014, 0.024) + vec3(0.03, 0.04, 0.07) * fres;
        col *= 1.0 - seam * 0.5;
        // a strip of light down the middle, with lights running along it
        float mid = vKind < 0.5 ? vUv.y : vUv.x;
        float strip = 1.0 - smoothstep(0.015, 0.04, abs(mid - 0.5));
        float runner = pow(fract((vKind < 0.5 ? vUv.x * 9.0 : vUv.y * 3.0) - uTime * 0.35), 10.0);
        vec3 tone = mix(CYAN, MAGENTA, vKind < 0.5 ? vUv.x : vUv.y);
        col += tone * strip * (0.12 + 0.5 * uBeam + 1.6 * runner * uPower);
        // a small light in each panel
        // (the kind is rounded: hashing an interpolated value turns into per-pixel noise)
        col += mix(CYAN, vec3(1.0), 0.5) * step(0.95, hash(vec2(floor(along), floor(vKind + 0.5) * 9.0))) * (1.0 - strip) * step(abs(mid - 0.5), 0.3) * 0.12 * uBeam;
        gl_FragColor = vec4(col * uOpen, 1.0);
      }`,
  })
  const parts = []
  const segs = low ? 40 : 72
  for (const y of [SCREEN_H / 2 + 2.6, -SCREEN_H / 2 - 2.6]) {
    const rail = new THREE.CylinderGeometry(SCREEN_R - 1.5, SCREEN_R - 1.5, 4, segs, 1, true, Math.PI - theta / 2, theta)
    rail.translate(0, y, 0)
    parts.push(rail)
  }
  for (const side of [-1, 1]) {
    const a = Math.PI + side * (theta / 2 + 0.012)
    const pylon = new THREE.BoxGeometry(4.5, SCREEN_H + 22, 4.5)
    pylon.rotateY(a)
    pylon.translate(Math.sin(a) * (SCREEN_R - 1.5), -4, Math.cos(a) * (SCREEN_R - 1.5))
    parts.push(pylon)
  }
  parts.forEach((g, i) => g.setAttribute('aKind', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count).fill(i < 2 ? 0 : 1), 1)))
  const merged = mergeGeometries(parts)
  return new THREE.Mesh(merged, material)
}

/** Joins non-indexed and indexed geometries with the same attributes into one. */
function mergeGeometries(list) {
  const out = new THREE.BufferGeometry()
  const names = Object.keys(list[0].attributes)
  let vertices = 0
  const index = []
  for (const g of list) {
    const ix = g.index ? g.index.array : [...Array(g.attributes.position.count).keys()]
    for (const i of ix) index.push(i + vertices)
    vertices += g.attributes.position.count
  }
  for (const name of names) {
    const size = list[0].attributes[name].itemSize
    const data = new Float32Array(vertices * size)
    let at = 0
    for (const g of list) {
      data.set(g.attributes[name].array, at)
      at += g.attributes[name].array.length
    }
    out.setAttribute(name, new THREE.BufferAttribute(data, size))
  }
  out.setIndex(index)
  return out
}

/** The polar beam: from just above the star's crown of rings up into the screen's base. */
function beam(uniforms) {
  const from = CORE.clone().addScaledVector(SHELL_AXIS, 46)
  const to = SCREEN_BOTTOM.clone().addScaledVector(UP, -3)
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1, 1, 24),
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uFrom: { value: from }, uTo: { value: to } },
      ...additive,
      vertexShader: /* glsl */ `
        uniform vec3 uFrom, uTo;
        varying vec2 vQ;
        void main() {
          float s = position.y + 0.5; // 0 at the star, 1 at the screen
          vec3 p = mix(uFrom, uTo, s);
          vec3 axis = normalize(uTo - uFrom);
          vec3 across = normalize(cross(axis, cameraPosition - p));
          p += across * position.x * mix(5.0, 3.0, s);
          vQ = vec2(position.x * 2.0, s);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uBeam, uPower, uOpen;
        varying vec2 vQ;
        ${GLSL}
        ${COLORS}
        void main() {
          float core = exp(-vQ.x * vQ.x * 14.0);
          float halo = exp(-vQ.x * vQ.x * 2.5) * 0.25;
          // pulses climbing to the screen, and finer flow inside the core
          float pulse = pow(fract(vQ.y * 5.0 - uTime * 0.9), 6.0);
          float flow = noise(vec2(vQ.x * 3.0, vQ.y * 30.0 - uTime * 6.0)) * 0.5 + 0.5;
          // it lights from the star upward as the camera arrives
          float reach = smoothstep(vQ.y - 0.08, vQ.y, uBeam * 1.15);
          vec3 col = mix(vec3(1.0, 0.55, 0.2), mix(CYAN, vec3(1.0), 0.3), smoothstep(0.0, 0.7, vQ.y));
          float a = (core * (0.55 + 0.45 * flow) + halo + pulse * core * 1.4) * reach;
          a *= smoothstep(0.0, 0.05, vQ.y) * (1.0 - smoothstep(0.96, 1.0, vQ.y) * 0.6);
          gl_FragColor = vec4(col * a * (0.9 + uPower * 0.4) * uOpen, 1.0);
        }`,
    }),
  )
  mesh.frustumCulled = false
  return mesh
}

/** The receiver where the beam meets the screen: a ring that spins up with the power. */
function receiver(uniforms) {
  const mesh = new THREE.Mesh(
    new THREE.TorusGeometry(4.2, 0.45, 8, 48),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uBeam, uPower, uOpen;
        varying vec2 vUv;
        ${COLORS}
        void main() {
          float dash = step(0.5, fract(vUv.x * 12.0 - uTime * (0.6 + uPower * 2.0)));
          vec3 col = mix(CYAN, vec3(1.0), 0.3) * (0.15 + dash * (0.4 + uPower)) * uBeam;
          gl_FragColor = vec4(col * uOpen, 1.0);
        }`,
    }),
  )
  mesh.position.copy(SCREEN_BOTTOM).addScaledVector(UP, -3)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), UP)
  return mesh
}

export function createBroadcast(world, { low = false } = {}) {
  const uniforms = {
    uTime: world.uTime,
    uOpen: { value: 1 },
    uVideo: { value: null },
    uHasVideo: { value: 0 },
    uPower: { value: 0 },
    uBeam: { value: 0 },
    uGlitch: { value: 0 },
    uDeck: { value: 0 },
    uDim: { value: 0 },
    uFeed: { value: 1 },
  }
  const group = new THREE.Group()

  // the screen, its halo and frame share one place: the arc's axis, out in front of the picture
  const rig = new THREE.Group()
  rig.position.copy(SCREEN).addScaledVector(FACING, SCREEN_R)
  rig.rotation.y = Math.atan2(FACING.x, FACING.z)
  const panel = screen(uniforms, low)
  rig.add(panel, frame(uniforms, low))
  const glow = halo(uniforms)
  glow.position.copy(SCREEN).addScaledVector(FACING, -8)
  glow.lookAt(glow.position.clone().add(FACING))

  const deck = createTimeline(uniforms)
  deck.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(RIGHT, DECK_UP, DECK_NORMAL))
  deck.position.copy(DECK)

  group.add(glow, rig, beam(uniforms), receiver(uniforms), deck)
  group.visible = false

  // the reel: its own video element, off the page, so nothing pauses it for being hidden
  let video = null
  let texture = null
  let poster = null
  let scrubbing = false
  let feed = 1 // the big screen's picture: 0 while V1's eye is off on the timeline
  // scrubbing the timeline moves the reel (and the big screen with it)
  deck.userData.setHandlers({
    seek: (t) => {
      if (video?.readyState >= 1) video.currentTime = t
    },
    scrub: (on) => {
      scrubbing = on
      if (on) video?.pause()
    },
  })
  const glitch = { next: 2.5, until: 0 }

  group.userData = {
    uniforms,
    /** Starts streaming the reel (or only shows its poster when `still`). Safe to call again. */
    setReel(src, posterSrc, still = false) {
      if (posterSrc) deck.userData.poster(posterSrc)
      if (!poster && posterSrc) {
        poster = new THREE.TextureLoader().load(posterSrc, () => {
          if (!uniforms.uHasVideo.value || !video) {
            uniforms.uVideo.value = poster
            uniforms.uHasVideo.value = 1
          }
        })
        poster.colorSpace = THREE.SRGBColorSpace
      }
      if (still || video || !src) return
      video = document.createElement('video')
      Object.assign(video, { src, muted: true, loop: true, playsInline: true, preload: 'auto', crossOrigin: 'anonymous' })
      texture = new THREE.VideoTexture(video)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.minFilter = THREE.LinearFilter
      texture.generateMipmaps = false
      video.addEventListener('loadeddata', () => {
        uniforms.uVideo.value = texture
        uniforms.uHasVideo.value = 1
      })
    },
    /** Sound on or off. Call it straight from a click, so the browser counts it as asked for. */
    setSound(on) {
      if (!video) return
      video.muted = !on
      if (on) video.play()?.catch(() => {})
    },
    /** Where the reel is, in seconds (0 before it plays). */
    reelTime: () => video?.currentTime ?? 0,
    /** The timeline's size in world units ({ width, height }); `tall` lays it out for a tall screen. */
    deckSize: () => deck.userData.size,
    /** The timeline mesh, for pointing at it. */
    deck,
    /** A pointer on the timeline (see timeline.js); `uv` is where on the deck it is. */
    deckPointer: (type, uv) => deck.userData.pointer(type, uv),
    deckUndo: () => deck.userData.undo(),
    deckReset: () => deck.userData.reset(),
    prepare(renderer) {
      deck.userData.prepare(renderer)
    },
    setTall(tall) {
      deck.userData.setLayout(tall)
    },
    /**
     * `arrive` 0..1: the camera coming up from the star (the beam lights); `power` 0..1: the
     * screen switching on; `deck` 0..1: the timeline booting on. Its playhead follows the reel.
     * `live`: whether the section is on screen (the reel only plays then).
     */
    update(dt, { arrive, power, deck: deckIn, dim = 0, live }) {
      const t = world.uTime.value
      // the beam feeds the screen; once the camera is down at the timeline it has done its job
      uniforms.uBeam.value = THREE.MathUtils.smoothstep(arrive, 0.05, 0.75) * (1 - THREE.MathUtils.smoothstep(deckIn, 0.2, 0.9))
      feed += ((deck.userData.videoOn() ? 1 : 0) - feed) * (1 - Math.exp(-dt * 8))
      uniforms.uPower.value = power
      uniforms.uFeed.value = feed
      uniforms.uDeck.value = deckIn
      uniforms.uDim.value = dim
      deck.visible = deckIn > 0.001
      if (deck.visible) deck.userData.update(dt, video?.currentTime ?? 0, video, t)
      // now and then an edit glitch: a quarter of a second of slipping rows
      if (t > glitch.next) {
        glitch.until = t + 0.18 + Math.random() * 0.14
        glitch.next = t + 3 + Math.random() * 5
      }
      uniforms.uGlitch.value = t < glitch.until && power > 0.9 ? 1 : 0
      if (video) {
        const play = live && power > 0.05 && !scrubbing
        if (play && video.paused) video.play()?.catch(() => {})
        else if (!play && !video.paused) video.pause()
      }
    },
    dispose() {
      video?.pause()
      video?.removeAttribute('src')
      video?.load()
      texture?.dispose()
      poster?.dispose()
    },
  }
  return group
}
