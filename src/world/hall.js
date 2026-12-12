/**
 * Above the broadcast screen: the Hall of Champions, a column of floating podiums, one per
 * first-place win, each higher than the last.
 *
 * - a gold trophy (real metal, lit by the scene's neon environment), a different design each:
 *   a two-handled cup, a goblet with a star, a cup holding a glowing crystal orb
 * - a dark hexagonal pedestal with lit edges and a gold rim, a column of light rising from it
 * - two holographic rings turning round the trophy, a floating plate with the win's name
 * - on arrival a burst of light shards, the rings flaring and spinning up, the trophy turning
 *
 * createHall(world, { low }) returns the group; group.userData has setWins, podium (where the
 * i-th one is), burst and update. Everything but the trophies draws its own light.
 */
import * as THREE from 'three'
import { FACING, RIGHT, SCREEN } from './broadcast.js'
import { buildArtifact, buildPedestal, createMaterials, hudHalo } from './trophies.js'

const UP = new THREE.Vector3(0, 1, 0)
export const MAX_WINS = 3
/** How high above the screen's middle the i-th podium's eye line is (fractional i blends). */
export const hallHeight = (i) => 170 + i * 230 // far enough apart that only one podium is in view
const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }
const GOLD = new THREE.Color(0xffc54d)
const CYAN = new THREE.Color(0x00f5ff)
const MAGENTA = new THREE.Color(0xff00d4)

/** The plate: the win's name, host, place and date, as a hologram in front of the pedestal. */
function plate(win) {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 300
  const g = c.getContext('2d')
  const grad = g.createLinearGradient(0, 0, 1024, 0)
  grad.addColorStop(0, 'rgba(0,245,255,0.0)')
  grad.addColorStop(0.15, 'rgba(0,245,255,0.16)')
  grad.addColorStop(0.85, 'rgba(255,0,212,0.16)')
  grad.addColorStop(1, 'rgba(255,0,212,0.0)')
  g.fillStyle = grad
  g.fillRect(0, 40, 1024, 220)
  g.fillStyle = '#ffc94d'
  g.fillRect(80, 40, 864, 4)
  g.fillRect(80, 256, 864, 4)
  g.textAlign = 'center'
  g.fillStyle = '#ffc94d'
  g.font = '800 46px "JetBrains Mono", ui-monospace, Consolas, monospace'
  g.fillText(`${(win.tag || '1st Place').toUpperCase()}  ·  ${win.year ?? ''}`, 512, 102)
  g.fillStyle = '#ffffff'
  let size = 64
  g.font = `900 ${size}px system-ui, "Segoe UI", sans-serif`
  while (g.measureText(win.title).width > 900 && size > 30) g.font = `900 ${(size -= 2)}px system-ui, "Segoe UI", sans-serif`
  g.fillText(win.title, 512, 178)
  g.fillStyle = 'rgba(234,252,255,0.7)'
  g.font = '600 34px "JetBrains Mono", ui-monospace, Consolas, monospace'
  g.fillText(win.organizer ?? '', 512, 232)
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(34, 10), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }))
  mesh.position.set(0, -15, 14)
  return mesh
}

/** All the bursts in one point cloud: each shard knows its podium and flies on its own clock. */
function shards(uniforms, count) {
  const seeds = new Float32Array(count * 4)
  const colors = new Float32Array(count * 3)
  const palette = [GOLD, GOLD, CYAN, MAGENTA, new THREE.Color(0xffffff)]
  for (let i = 0; i < count; i++) {
    seeds.set([i % MAX_WINS, Math.random(), Math.random(), Math.random()], i * 4)
    palette[Math.floor(Math.random() * palette.length)].toArray(colors, i * 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4))
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uOrigin: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] }, uBurst: { value: [-99, -99, -99] } },
      ...additive,
      vertexShader: /* glsl */ `
        uniform float uTime, uPixelRatio;
        uniform vec3 uOrigin[${MAX_WINS}];
        uniform float uBurst[${MAX_WINS}];
        attribute vec4 aSeed; // podium, three randoms
        attribute vec3 aColor;
        varying vec3 vColor;
        varying float vLife;
        void main() {
          int k = int(aSeed.x + 0.5);
          float t = uTime - uBurst[k];
          float life = clamp(1.0 - t / (1.6 + aSeed.w * 1.2), 0.0, 1.0);
          vLife = life * step(0.0, t);
          // out in every direction, mostly up and out, slowing; then drifting down and turning
          float th = aSeed.y * 6.2832;
          float ph = acos(1.0 - 1.6 * aSeed.z);
          vec3 dir = vec3(sin(ph) * cos(th), cos(ph) * 0.9 + 0.25, sin(ph) * sin(th));
          float speed = 26.0 + aSeed.w * 34.0;
          vec3 p = uOrigin[k] + dir * speed * (1.0 - exp(-max(t, 0.0) * 2.2)) / 2.2 * 2.0;
          p.y -= max(t, 0.0) * max(t, 0.0) * 3.0;
          vColor = aColor * (0.8 + 0.6 * abs(sin(uTime * 12.0 + aSeed.y * 40.0))); // glints as it turns
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_PointSize = vLife > 0.0 ? clamp((140.0 + aSeed.z * 120.0) / -mv.z, 1.0, 6.0) * uPixelRatio : 0.0;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uOpen;
        varying vec3 vColor;
        varying float vLife;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float d = max(abs(q.x), abs(q.y)); // a little square shard
          if (d > 0.5 || vLife <= 0.0) discard;
          gl_FragColor = vec4(vColor * (1.0 - d * 1.4) * vLife * 1.6 * uOpen, 1.0);
        }`,
    }),
  )
  points.frustumCulled = false
  return points
}

export function createHall(world, { low = false, envMap = null } = {}) {
  const uniforms = { uTime: world.uTime, uPixelRatio: world.uPixelRatio, uOpen: { value: 1 } }
  const group = new THREE.Group()
  group.visible = false
  const podiums = []
  const burst = shards(uniforms, low ? 900 : 2100)
  group.add(burst)
  let side = 40 // how far right of the eye line the trophies stand (0 on tall screens)

  const place = (p, i) => {
    p.position.copy(SCREEN).addScaledVector(UP, hallHeight(i) - 10).addScaledVector(RIGHT, side)
    p.rotation.y = Math.atan2(FACING.x, FACING.z) // facing the camera, plate and all
    p.scale.setScalar(1.45)
    burst.material.uniforms.uOrigin.value[i].copy(p.position).addScaledVector(UP, 32)
  }

  group.userData = {
    /** Builds a podium per win: [{ title, tag, organizer, year }], at most MAX_WINS. */
    setWins(wins) {
      for (const p of podiums.splice(0)) {
        group.remove(p)
        p.traverse((o) => {
          o.geometry?.dispose()
          o.material?.map?.dispose()
          o.material?.dispose()
        })
      }
      wins.slice(0, MAX_WINS).forEach((win, i) => {
        const p = new THREE.Group()
        const mats = createMaterials(world, envMap) // per podium, so each one's arrival flash is its own
        const cup = buildArtifact(i, mats, low)
        cup.position.y = 2
        const base = buildPedestal(mats, low)
        cup.scale.setScalar(1.3)
        const label = plate(win)
        label.position.y = -26
        // the HUD halo round the artifact, tipped toward the viewer
        const halo = hudHalo(mats.uniforms, 23)
        halo.rotation.x = -Math.PI / 2 + 0.32
        halo.position.y = 14
        p.add(base, cup, label, halo)
        p.userData = { cup, base, mats, halo, spin: 0, flare: 0 }
        place(p, i)
        group.add(p)
        podiums.push(p)
      })
    },
    count: () => podiums.length,
    /** Tall screens: trophies on the eye line rather than to the right of the card. */
    setTall(tall) {
      side = tall ? 0 : 40
      podiums.forEach(place)
    },
    /** The i-th podium celebrates: a burst of shards, the rings flare, the trophy turns. */
    burst(i) {
      const p = podiums[i]
      if (!p) return
      burst.material.uniforms.uBurst.value[i] = world.uTime.value
      p.userData.flare = 1
      p.userData.spin += Math.PI * 2
    },
    update(dt) {
      const t = world.uTime.value
      podiums.forEach((p, i) => {
        const u = p.userData
        u.flare = Math.max(0, u.flare - dt * 0.9)
        // the trophy turns slowly, and a whole turn more (easing off) after a burst
        const extra = u.spin * (1 - Math.exp(-dt * 2.2))
        u.spin -= extra
        u.cup.rotation.y += dt * 0.22 + extra
        u.cup.position.y = 2.5 + Math.sin(t * 0.9 + i) * 0.6
        u.cup.userData.tick(t, dt, u.flare)
        u.base.userData.tick(t, dt)
        u.mats.uniforms.uFlare.value = u.flare
        u.halo.scale.setScalar(1 + u.flare * 0.08)
      })
    },
    dispose() {
      this.setWins([])
      burst.geometry.dispose()
      burst.material.dispose()
    },
  }
  return group
}
