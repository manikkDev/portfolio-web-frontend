/**
 * The editor's timeline floating under the broadcast screen: the sequence of the reel playing
 * on that screen, laid out the way a real NLE shows it.
 *
 * - a sequence tab bar, a timecode readout, the tool icons; a ruler in timecode with markers,
 *   the work-area bar and the render bar
 * - track headers (target, eye, lock, mute, solo, voice-over) for V3 V2 V1 A1 A2 A3, and a
 *   master track
 * - clips in editor label colours with names and fx badges; V1 with a filmstrip that fills
 *   with real frames of the reel as it plays; an adjustment layer and titles on V3, overlays
 *   with opacity keyframes on V2, time remapping on one clip
 * - transitions over the cuts, stereo waveforms with volume rubber bands and crossfades, the
 *   music ducking under the SFX
 * - live: the playhead follows the reel's own time, the timecode counts with it, the audio
 *   meters bounce with peak holds
 *
 * Everything static is drawn once into a canvas; the live parts are drawn by the shader over
 * it. On tall screens the deck shows the track headers and a window of the clips that pages
 * along with the playhead, the way an editor scrolls during playback.
 */
import * as THREE from 'three'
import { seededRandom } from './shared.js'

// canvas layout, in canvas pixels
const W = 2400
const TOP = 64 // sequence tabs
const RULER = 84 // timecode ruler (with markers, work area and render bar)
const HEAD_W = 340 // track headers
const METER_W = 150
const X0 = HEAD_W // where the clips start...
const X1 = W - METER_W // ...and end
const TRACKS = [
  { id: 'V3', name: 'Titles', h: 92, kind: 'v' },
  { id: 'V2', name: 'Overlays', h: 96, kind: 'v' },
  { id: 'V1', name: 'Video 1', h: 150, kind: 'v', target: true },
  { id: 'A1', name: 'Audio 1', h: 118, kind: 'a', target: true },
  { id: 'A2', name: 'SFX', h: 88, kind: 'a' },
  { id: 'A3', name: 'Music', h: 118, kind: 'a' },
]
const GAP = 10 // between the video and the audio tracks
const MASTER = 48
const BOTTOM = 56 // zoom bar
let y = TOP + RULER
for (const t of TRACKS) {
  if (t.id === 'A1') y += GAP
  t.y = y
  y += t.h
}
const MASTER_Y = y
// the V1 filmstrip band (where the reel's frames go): its own small texture, so a new frame
// re-sends only this strip and not the whole timeline
const V1 = TRACKS.find((t) => t.id === 'V1')
const STRIP_Y = V1.y + 37
const STRIP_H = V1.h - 48
const H = MASTER_Y + MASTER + BOTTOM
export const CANVAS_ASPECT = W / H
export const TALL_ASPECT = (HEAD_W + 640) / H // header + a window of the clips

const FPS = 30
// premiere's label colours
const LABEL = {
  violet: '#a385e0', iris: '#6e8ef0', caribbean: '#2ac4a8', lavender: '#e384e3', cerulean: '#22a5e0',
  forest: '#5cab4d', rose: '#e46b8c', mango: '#f29a3a', magenta: '#ff3cd2', cyan: '#00d7ff',
}
const UI = { bg: '#141418', panel: '#1c1c22', header: '#202028', line: '#2c2c36', text: '#d8dbe6', dim: '#8a8fa3', accent: '#00e5ff' }

const tc = (s) => {
  const f = Math.max(0, Math.round(s * FPS))
  const p = (n) => String(n).padStart(2, '0')
  return `${p(Math.floor(f / (FPS * 3600)))}:${p(Math.floor(f / (FPS * 60)) % 60)}:${p(Math.floor(f / FPS) % 60)}:${p(f % FPS)}`
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}

const WAVES = new Map() // drawn waveforms, by seed and size
const SANS = 'system-ui, "Segoe UI", Roboto, sans-serif'
const MONO = '"JetBrains Mono", ui-monospace, Consolas, monospace'

/**
 * The edit: every clip on every track, in seconds. `dur` is the reel's length, so the
 * sequence and the reel on the screen run together.
 */
function buildEdit(dur) {
  const r = seededRandom(51)
  const cuts = [0, 3.1, 5.4, 8.9, 11.2, 14.6, 17.3, dur]
  const names = ['tiger_vs_yeti_4K.mov', 'lightning_vs_pain.mov', 'control_rework.mov', 'dragonstorm_combo.mov', 'aura_farmer.mov', 'admin_slayer.mov', 'love_fruit_dlss.mov']
  const colors = [LABEL.iris, LABEL.violet, LABEL.cerulean, LABEL.iris, LABEL.violet, LABEL.cerulean, LABEL.iris]
  const v1 = cuts.slice(0, -1).map((a, i) => ({ a, b: cuts[i + 1], name: names[i], color: colors[i], fx: r() < 0.7, speed: i === 3 ? 220 : 0 }))
  const v2 = [
    { a: 2.7, b: 3.6, name: 'flash_overlay.mp4', color: LABEL.mango, fx: true, keys: [0, 0.3, 1] },
    { a: 6.2, b: 8.4, name: 'lightning_fx.mov', color: LABEL.lavender, fx: true, keys: [0, 0.15, 0.8, 1] },
    { a: 10.6, b: 11.8, name: 'shake_cam', color: LABEL.mango, fx: true, keys: [0, 0.5, 1] },
    { a: 13.0, b: 16.2, name: 'glow_layer.mov', color: LABEL.lavender, fx: true, keys: [0, 0.2, 0.75, 1] },
    { a: 18.4, b: 20.6, name: 'smoke_overlay', color: LABEL.mango, fx: true, keys: [0, 0.4, 1] },
  ]
  const v3 = [
    { a: 0, b: 2.4, name: 'Text - SWERTZ', color: LABEL.magenta, fx: true, title: true },
    { a: 4.1, b: 12.6, name: 'Adjustment Layer · Lumetri', color: LABEL.rose, fx: true },
    { a: 15.2, b: 19.0, name: 'Adjustment Layer · S_Glow', color: LABEL.rose, fx: true },
    { a: 19.6, b: dur, name: 'Text - SUBSCRIBE', color: LABEL.magenta, fx: true, title: true },
  ]
  const a1 = v1.map((c) => ({ ...c, color: LABEL.forest, audio: true, name: c.name.replace('.mov', '.mov  [A]') }))
  const sfx = [0.2, 2.9, 5.3, 8.8, 11.1, 14.5, 17.2, 20.1].map((t, i) => ({
    a: t,
    b: t + 0.7 + r() * 0.6,
    name: ['whoosh_01.wav', 'impact_heavy.wav', 'riser_short.wav', 'bass_drop.wav', 'whoosh_03.wav', 'glitch_hit.wav', 'boom_sub.wav', 'swipe.wav'][i],
    color: LABEL.caribbean,
    audio: true,
  }))
  const music = [{ a: 0, b: dur, name: 'phonk_edit_beat.wav', color: LABEL.caribbean, audio: true, music: true, seed: 300 }]
  v1.forEach((c, i) => (c.link = `L${i}`))
  a1.forEach((c, i) => Object.assign(c, { link: `L${i}`, seed: 100 + i }))
  sfx.forEach((c, i) => (c.seed = 200 + i))
  const markers = [
    { t: 3.1, c: '#3ddc84', label: 'DROP' },
    { t: 8.9, c: '#ff5470', label: 'FLASH' },
    { t: 11.2, c: '#ffb020', label: 'BEAT' },
    { t: 14.6, c: '#00d7ff', label: 'TRANS' },
    { t: 17.3, c: '#ff5470', label: 'HIT' },
  ]
  const tracks = { V3: v3, V2: v2, V1: v1, A1: a1, A2: sfx, A3: music }
  for (const [id, list] of Object.entries(tracks)) list.forEach((c, i) => Object.assign(c, { id: `${id}-${i}`, track: id, src: c.a }))
  // what each track's header switches are set to
  const state = Object.fromEntries(TRACKS.map((t) => [t.id, { lock: false, eye: true, sync: true, mute: false, solo: false }]))
  return { dur, tracks, markers, state }
}

/**
 * Draws the timeline as the edit stands. `selected`: the selected clip's id (it and its linked
 * partner get a white outline). Returns the filmstrip cells: [{ x, y, w, h, fw, src }], where
 * `src` is the moment of the reel the cell shows.
 */
function drawTimeline(g, edit, poster, selected = null) {
  const { dur } = edit
  const sx = (s) => X0 + (s / dur) * (X1 - X0)
  const track = (id) => TRACKS.find((t) => t.id === id)
  const cells = []

  g.fillStyle = UI.bg
  g.fillRect(0, 0, W, H)

  // ── tabs ──
  g.fillStyle = UI.panel
  g.fillRect(0, 0, W, TOP)
  g.font = `600 24px ${SANS}`
  g.textBaseline = 'middle'
  const tabs = [['Swertz_Final_Edit_v12', true], ['Shorts_Vertical_9x16', false], ['Thumbnail_Comp', false]]
  let tx = 22
  for (const [name, active] of tabs) {
    const w = g.measureText(name).width + 70
    g.fillStyle = active ? UI.header : 'transparent'
    g.fillRect(tx, 8, w, TOP - 8)
    g.fillStyle = active ? UI.text : UI.dim
    g.fillText(name, tx + 18, TOP / 2 + 4)
    g.fillText('×', tx + w - 30, TOP / 2 + 4)
    if (active) {
      g.fillStyle = UI.accent
      g.fillRect(tx, TOP - 4, w, 4)
    }
    tx += w + 6
  }
  g.textAlign = 'right'
  g.fillStyle = UI.dim
  g.font = `500 22px ${MONO}`
  g.fillText('1920×1080 · 30 fps · 48 kHz', W - 24, TOP / 2 + 4)
  g.textAlign = 'left'

  // ── the header column above the tracks: tools (the timecode is drawn live over it) ──
  g.fillStyle = UI.header
  g.fillRect(0, TOP, HEAD_W, RULER)
  const toolY = TOP + RULER - 20
  g.strokeStyle = UI.dim
  g.lineWidth = 2.5
  // snap (magnet), linked selection, marker, wrench
  ;[[214, 'magnet'], [250, 'link'], [286, 'marker'], [318, 'wrench']].forEach(([x, k]) => {
    g.beginPath()
    if (k === 'magnet') {
      g.arc(x, toolY - 2, 8, Math.PI, 0)
      g.moveTo(x - 8, toolY - 2)
      g.lineTo(x - 8, toolY + 8)
      g.moveTo(x + 8, toolY - 2)
      g.lineTo(x + 8, toolY + 8)
    } else if (k === 'link') {
      g.ellipse(x - 5, toolY, 7, 5, -0.6, 0, Math.PI * 2)
      g.moveTo(x + 12, toolY)
      g.ellipse(x + 5, toolY, 7, 5, -0.6, 0, Math.PI * 2)
    } else if (k === 'marker') {
      g.moveTo(x - 7, toolY - 9)
      g.lineTo(x + 7, toolY - 9)
      g.lineTo(x + 7, toolY + 3)
      g.lineTo(x, toolY + 9)
      g.lineTo(x - 7, toolY + 3)
      g.closePath()
    } else {
      g.moveTo(x - 8, toolY + 8)
      g.lineTo(x + 3, toolY - 3)
      g.arc(x + 5, toolY - 5, 5, 0.8, 5.5)
    }
    g.stroke()
  })
  g.fillStyle = UI.accent
  g.fillRect(203, toolY + 14, 22, 3) // snap is on

  // ── ruler ──
  g.fillStyle = UI.panel
  g.fillRect(X0, TOP, X1 - X0, RULER)
  g.strokeStyle = '#4a4d5c'
  g.fillStyle = UI.dim
  g.font = `500 19px ${MONO}`
  for (let f = 0; f <= dur * FPS; f += 5) {
    const x = sx(f / FPS)
    const sec = f % FPS === 0
    const len = sec ? 22 : f % 15 === 0 ? 13 : 7
    g.lineWidth = sec ? 2 : 1
    g.beginPath()
    g.moveTo(x, TOP + 44)
    g.lineTo(x, TOP + 44 + len)
    g.stroke()
    if (sec && (f / FPS) % 2 === 0 && x < X1 - 120) g.fillText(tc(f / FPS), x + 6, TOP + 22)
  }
  // work area bar and render bar
  g.fillStyle = '#5a5e70'
  g.fillRect(sx(0), TOP + RULER - 14, sx(dur) - sx(0), 6)
  const renders = [[0, 4.1, '#3ddc84'], [4.1, 12.6, '#ffcc33'], [12.6, 13.0, '#ff4d5e'], [13.0, dur, '#3ddc84']]
  for (const [a, b, c] of renders) {
    g.fillStyle = c
    g.fillRect(sx(a), TOP + RULER - 6, sx(b) - sx(a), 5)
  }
  // markers
  g.font = `700 15px ${SANS}`
  for (const m of edit.markers) {
    const x = sx(m.t)
    g.fillStyle = m.c
    g.beginPath()
    g.moveTo(x - 9, TOP + 30)
    g.lineTo(x + 9, TOP + 30)
    g.lineTo(x + 9, TOP + 40)
    g.lineTo(x, TOP + 47)
    g.lineTo(x - 9, TOP + 40)
    g.closePath()
    g.fill()
    g.fillText(m.label, x + 13, TOP + 39)
  }

  // ── track headers and lanes ──
  const icon = (k, x, cy, on = false) => {
    g.strokeStyle = on ? UI.accent : UI.dim
    g.fillStyle = on ? UI.accent : UI.dim
    g.lineWidth = 2.2
    g.beginPath()
    if (k === 'eye') {
      g.ellipse(x, cy, 11, 6.5, 0, 0, Math.PI * 2)
      g.stroke()
      g.beginPath()
      g.arc(x, cy, 3, 0, Math.PI * 2)
      g.fill()
      return
    }
    if (k === 'lock') {
      g.rect(x - 8, cy - 2, 16, 12)
      g.moveTo(x - 5, cy - 2)
      g.arc(x, cy - 5, 5, Math.PI, 0)
      g.stroke()
      return
    }
    if (k === 'sync') {
      g.arc(x, cy, 8, 0.3, Math.PI * 1.7)
      g.stroke()
      return
    }
    if (k === 'mic') {
      roundRect(g, x - 4, cy - 10, 8, 13, 4)
      g.moveTo(x - 8, cy)
      g.arc(x, cy, 8, Math.PI, 0, true)
      g.moveTo(x, cy + 8)
      g.lineTo(x, cy + 12)
      g.stroke()
      return
    }
    // M / S boxes
    g.strokeRect(x - 12, cy - 12, 24, 24)
    g.font = `800 16px ${SANS}`
    g.textAlign = 'center'
    g.fillText(k, x, cy + 1)
    g.textAlign = 'left'
  }
  for (const t of TRACKS) {
    g.fillStyle = UI.header
    g.fillRect(0, t.y, HEAD_W, t.h - 2)
    g.fillStyle = t.kind === 'v' ? '#17171d' : '#16191a'
    g.fillRect(X0, t.y, X1 - X0, t.h - 2)
    // target / source patch
    g.fillStyle = t.target ? '#1e6bd6' : '#2a2d38'
    roundRect(g, 12, t.y + 12, 46, 32, 5)
    g.fill()
    g.fillStyle = t.target ? '#ffffff' : UI.dim
    g.font = `800 19px ${SANS}`
    g.textAlign = 'center'
    g.fillText(t.id, 35, t.y + 29)
    g.textAlign = 'left'
    const cy = t.y + 28
    const on = edit.state[t.id]
    if (t.kind === 'v') {
      icon('lock', 84, cy, on.lock)
      icon('sync', 120, cy, on.sync)
      icon('eye', 158, cy, on.eye)
    } else {
      icon('lock', 84, cy, on.lock)
      icon('M', 122, cy, on.mute)
      icon('S', 156, cy, on.solo)
      icon('mic', 190, cy)
    }
    if (t.h > 80) {
      g.fillStyle = UI.dim
      g.font = `600 19px ${SANS}`
      g.fillText(t.name, 14, t.y + t.h - 26)
    }
    if (t.kind === 'a') {
      // the track's volume knob
      g.strokeStyle = '#3a3d4a'
      g.lineWidth = 4
      g.beginPath()
      g.arc(HEAD_W - 40, cy + 2, 13, 0.75 * Math.PI, 2.25 * Math.PI)
      g.stroke()
      g.strokeStyle = LABEL.caribbean
      g.beginPath()
      g.arc(HEAD_W - 40, cy + 2, 13, 0.75 * Math.PI, (t.id === 'A3' ? 1.35 : 1.75) * Math.PI)
      g.stroke()
    }
  }
  // master
  g.fillStyle = UI.header
  g.fillRect(0, MASTER_Y, HEAD_W, MASTER - 2)
  g.fillStyle = UI.dim
  g.font = `700 18px ${SANS}`
  g.fillText('Mix', 14, MASTER_Y + MASTER / 2)
  g.font = `500 18px ${MONO}`
  g.fillText('0.0', 180, MASTER_Y + MASTER / 2)
  g.fillStyle = '#121216'
  g.fillRect(X0, MASTER_Y, X1 - X0, MASTER - 2)

  // beat grid: faint lines down every marker
  g.strokeStyle = 'rgba(0, 229, 255, 0.07)'
  g.lineWidth = 2
  for (const m of edit.markers) {
    g.beginPath()
    g.moveTo(sx(m.t), TOP + RULER)
    g.lineTo(sx(m.t), MASTER_Y)
    g.stroke()
  }

  // ── clips ──
  const clip = (c, tr, opts = {}) => {
    const x = sx(c.a) + 1
    const w = sx(c.b) - sx(c.a) - 2
    const yy = tr.y + 4
    const h = tr.h - 10
    g.save()
    roundRect(g, x, yy, w, h, 6)
    g.clip()
    g.fillStyle = c.color
    g.globalAlpha = 0.33
    g.fillRect(x, yy, w, h)
    g.globalAlpha = 1
    // name strip
    g.fillStyle = c.color
    g.globalAlpha = 0.9
    g.fillRect(x, yy, w, 30)
    g.globalAlpha = 1
    g.fillStyle = '#0d0d12'
    g.font = `700 18px ${SANS}`
    let nx = x + 8
    if (c.fx) {
      g.fillStyle = '#ffd34d'
      roundRect(g, nx, yy + 6, 26, 18, 3)
      g.fill()
      g.fillStyle = '#0d0d12'
      g.font = `800 14px ${SANS}`
      g.fillText('fx', nx + 5, yy + 16)
      nx += 34
      g.font = `700 18px ${SANS}`
    }
    if (w > 70) g.fillText(c.speed ? `${c.name} [${c.speed}%]` : c.name, nx, yy + 16)
    if (opts.body) opts.body(x, yy + 30, w, h - 30)
    g.restore()
    // outline
    roundRect(g, x, yy, w, h, 6)
    g.strokeStyle = opts.selected ? '#ffffff' : c.color
    g.lineWidth = opts.selected ? 4 : 2
    g.stroke()
  }

  // audio: stereo waveforms with a volume rubber band
  // stereo waveforms, each drawn once into its own little canvas and reused: redrawing the
  // timeline after an edit then only stamps them
  const wave = (x, by, w, bh, dense, seed) => {
    const key = `${seed}|${Math.round(w)}|${bh}|${dense}`
    let img = WAVES.get(key)
    if (!img) {
      img = document.createElement('canvas')
      img.width = Math.max(1, Math.ceil(w))
      img.height = Math.ceil(bh)
      const wg = img.getContext('2d')
      const rr = seededRandom(seed)
      const half = bh / 2
      for (let ch = 0; ch < 2; ch++) {
        const mid = half * ch + half / 2
        wg.fillStyle = 'rgba(210, 255, 240, 0.55)'
        let env = 0.5
        for (let k = 0; k < w; k += 2) {
          env += (rr() - 0.5) * 0.25
          env = Math.min(Math.max(env, 0.15), 0.95)
          const beat = dense ? Math.pow(Math.abs(Math.sin((k / w) * Math.PI * dense)), 6) * 0.5 : 0
          const amp = (env * 0.6 + beat + rr() * 0.25) * half * 0.42
          wg.fillRect(k, mid - amp, 1.6, amp * 2)
        }
        wg.fillStyle = 'rgba(0,0,0,0.35)'
        wg.fillRect(0, half * ch + half - 1, w, 1)
      }
      if (WAVES.size > 120) WAVES.clear() // trims make new sizes; keep the cache small
      WAVES.set(key, img)
    }
    g.drawImage(img, x, by)
  }
  const partnerOf = (id) => {
    const all = Object.values(edit.tracks).flat()
    const c = all.find((k) => k.id === id)
    return c?.link ? all.find((k) => k.link === c.link && k.id !== id)?.id : null
  }
  const sel = new Set([selected, partnerOf(selected)].filter(Boolean))
  const solo = TRACKS.some((t) => t.kind === 'a' && edit.state[t.id].solo)
  const bodies = {
    // V1: filmstrip cells (the reel's frames go here; the poster stands in), time remap on one
    V1: (c, x, by, w, bh) => {
      const ch = bh - 8
      const cw = Math.round((ch * 16) / 9)
      for (let cx = x + 2; cx < x + w - 6; cx += cw + 3) {
        const ww = Math.min(cw, x + w - 4 - cx)
        const src = c.src + ((cx - x + ww / 2) / w) * (c.b - c.a)
        cells.push({ x: cx, y: by + 3, w: ww, h: ch, fw: cw, src })
        if (poster) {
          const alpha = g.globalAlpha
          g.globalAlpha = alpha * 0.45
          g.drawImage(poster, (src / edit.dur) * (poster.width - poster.width / 4), 0, poster.width / 4, poster.height, cx, by + 3, ww, ch)
          g.globalAlpha = alpha
        } else {
          g.fillStyle = 'rgba(255,255,255,0.05)'
          g.fillRect(cx, by + 3, ww, ch)
        }
      }
      if (c.speed) {
        g.strokeStyle = '#ffd34d'
        g.lineWidth = 3
        g.beginPath()
        for (let k = 0; k <= 40; k++) {
          const u = k / 40
          g.lineTo(x + u * w, by + (0.5 - 0.32 * Math.sin(u * Math.PI) * (u < 0.5 ? 1 : 0.6)) * bh)
        }
        g.stroke()
        g.fillStyle = '#ffd34d'
        ;[0.22, 0.5, 0.78].forEach((u) => g.fillRect(x + u * w - 5, by + bh * 0.5 - 5, 10, 10))
      }
    },
    // V2: overlays with opacity rubber bands and keyframes
    V2: (c, x, by, w, bh) => {
      const pts = c.keys.map((u, k) => [x + u * w, by + (k === 0 || k === c.keys.length - 1 ? 0.85 : 0.2) * bh])
      g.strokeStyle = '#ffe066'
      g.lineWidth = 2.5
      g.beginPath()
      pts.forEach(([px, py]) => g.lineTo(px, py))
      g.stroke()
      pts.forEach(([px, py]) => {
        g.save()
        g.translate(Math.min(Math.max(px, x + 8), x + w - 8), py)
        g.rotate(Math.PI / 4)
        g.fillStyle = '#ffe066'
        g.fillRect(-5, -5, 10, 10)
        g.restore()
      })
    },
    // V3: titles and adjustment layers
    V3: (c, x, by, w, bh) => {
      if (c.title) {
        g.fillStyle = 'rgba(255,255,255,0.75)'
        g.font = `900 ${Math.min(30, bh - 12)}px ${SANS}`
        g.fillText('T', x + 10, by + bh / 2)
        return
      }
      g.strokeStyle = 'rgba(255,255,255,0.12)'
      g.lineWidth = 2
      for (let k = -bh; k < w; k += 16) {
        g.beginPath()
        g.moveTo(x + k, by + bh)
        g.lineTo(x + k + bh, by)
        g.stroke()
      }
    },
    A1: (c, x, by, w, bh) => wave(x, by, w, bh, 0, c.seed),
    A2: (c, x, by, w, bh) => wave(x, by, w, bh, 0, c.seed),
    // the music, ducking under the SFX wherever they now are
    A3: (c, x, by, w, bh) => {
      wave(x, by, w, bh, Math.round(edit.dur * 2.2), c.seed)
      const span = c.b - c.a
      const pts = [[0, 0.3]]
      for (const s of [...edit.tracks.A2].sort((p, q) => p.a - q.a)) {
        const u0 = (s.a - c.a) / span
        const u1 = (s.b - c.a) / span
        if (u1 < 0 || u0 > 1) continue
        pts.push([u0 - 0.006, 0.3], [u0 + 0.004, 0.55], [u1 - 0.004, 0.55], [u1 + 0.006, 0.3])
      }
      pts.push([1, 0.3])
      g.strokeStyle = '#ffe066'
      g.lineWidth = 2.5
      g.beginPath()
      pts.forEach(([u, v]) => g.lineTo(x + u * w, by + v * bh))
      g.stroke()
      g.fillStyle = '#ffe066'
      pts.forEach(([u, v]) => {
        g.save()
        g.translate(x + u * w, by + v * bh)
        g.rotate(Math.PI / 4)
        g.fillRect(-3.5, -3.5, 7, 7)
        g.restore()
      })
    },
  }
  for (const t of TRACKS) {
    const on = edit.state[t.id]
    // a hidden video track or a silent audio track shows faintly
    const faint = (t.kind === 'v' && !on.eye) || (t.kind === 'a' && (on.mute || (solo && !on.solo)))
    g.globalAlpha = faint ? 0.3 : 1
    for (const c of edit.tracks[t.id]) clip(c, t, { selected: sel.has(c.id), body: (x, by, w, bh) => bodies[t.id](c, x, by, w, bh) })
    g.globalAlpha = 1
    if (on.lock) {
      // a locked track is hatched over
      g.save()
      g.beginPath()
      g.rect(X0, t.y, X1 - X0, t.h - 2)
      g.clip()
      g.strokeStyle = 'rgba(255, 80, 100, 0.22)'
      g.lineWidth = 3
      for (let k = X0 - t.h; k < X1; k += 22) {
        g.beginPath()
        g.moveTo(k, t.y + t.h)
        g.lineTo(k + t.h, t.y)
        g.stroke()
      }
      g.restore()
    }
  }

  // transitions where two clips meet: every other cut on V1, the ones between on A1
  const transitions = []
  for (const [id, names, parity] of [['V1', ['Cross Dissolve', 'Dip to White', 'Film Dissolve'], 0], ['A1', ['Constant Power'], 1]]) {
    const list = [...edit.tracks[id]].sort((p, q) => p.a - q.a)
    let n = 0
    for (let k = 1; k < list.length; k++) {
      if (Math.abs(list[k].a - list[k - 1].b) > 0.05) continue
      if (n % 2 === parity) transitions.push({ at: list[k].a, name: names[Math.floor(n / 2) % names.length], track: id })
      n += 1
    }
  }
  for (const tr of transitions) {
    const t = track(tr.track)
    const x = sx(tr.at - 0.32)
    const w = sx(tr.at + 0.32) - x
    const yy = t.y + 34
    const h = t.h - 40
    const grad = g.createLinearGradient(x, yy, x + w, yy + h)
    grad.addColorStop(0, 'rgba(200, 210, 255, 0.85)')
    grad.addColorStop(1, 'rgba(120, 130, 200, 0.85)')
    g.fillStyle = grad
    roundRect(g, x, yy, w, h, 4)
    g.fill()
    g.strokeStyle = 'rgba(20, 20, 30, 0.8)'
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(x, yy + h)
    g.lineTo(x + w, yy)
    g.stroke()
    g.save()
    g.translate(x + w / 2 + 7, yy + h / 2)
    g.rotate(-Math.PI / 2)
    g.fillStyle = '#10101a'
    g.font = `700 13px ${SANS}`
    g.textAlign = 'center'
    g.fillText(tr.name.split(' ')[0].toUpperCase(), 0, 0)
    g.restore()
  }

  // ── meters column (the bars are live, in the shader) ──
  g.fillStyle = UI.panel
  g.fillRect(X1, TOP, METER_W, H - TOP)
  g.fillStyle = UI.dim
  g.font = `500 16px ${MONO}`
  g.textAlign = 'right'
  const mTop = TOP + RULER + 10
  const mBot = MASTER_Y + MASTER - 10
  for (let db = 0; db >= -48; db -= 6) {
    const yy = mTop + (-db / 48) * (mBot - mTop)
    g.fillText(String(db), X1 + 44, yy + 1)
    g.fillRect(X1 + 50, yy, 8, 2)
  }
  g.textAlign = 'center'
  g.fillText('L', X1 + 82, mBot + 22)
  g.fillText('R', X1 + 116, mBot + 22)
  g.textAlign = 'left'
  g.fillStyle = '#0c0c10'
  g.fillRect(X1 + 68, mTop, 28, mBot - mTop)
  g.fillRect(X1 + 102, mTop, 28, mBot - mTop)

  // ── zoom bar ──
  g.fillStyle = UI.panel
  g.fillRect(0, H - BOTTOM, X1, BOTTOM)
  g.fillStyle = '#34374a'
  roundRect(g, X0 + 10, H - BOTTOM + 16, X1 - X0 - 20, 24, 12)
  g.fill()
  g.fillStyle = '#5b6080'
  roundRect(g, X0 + 30, H - BOTTOM + 18, (X1 - X0) * 0.82, 20, 10)
  g.fill()
  g.fillStyle = UI.dim
  g.font = `500 18px ${MONO}`
  g.fillText(`Seq ${tc(edit.dur)}`, 14, H - BOTTOM / 2 + 2)

  // divider lines
  g.fillStyle = '#000000'
  g.fillRect(HEAD_W - 2, TOP, 2, H - TOP - BOTTOM)
  return cells
}

/** The digits for the live timecode, in a strip: 0-9 then ':'. */
function glyphs() {
  const c = document.createElement('canvas')
  c.width = 11 * 48
  c.height = 64
  const g = c.getContext('2d')
  g.fillStyle = '#ffffff'
  g.font = `700 52px ${MONO}`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  '0123456789:'.split('').forEach((ch, i) => g.fillText(ch, i * 48 + 24, 34))
  const t = new THREE.CanvasTexture(c)
  t.minFilter = THREE.LinearFilter
  t.generateMipmaps = false
  return t
}

/**
 * The deck: a plane in local x (along the timeline) and y (up the deck). Its uniforms take
 * the reel's time; userData.setLayout(tall) switches between the full sequence and the
 * paging window. userData.size is its width and height in world units.
 */
export function createTimeline(uniforms, { reelDuration = 21.77, widthWide = 220, widthTall = 118 } = {}) {
  const edit = buildEdit(reelDuration)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')
  let selected = 'V1-2'
  let cells = drawTimeline(g, edit, null, selected)
  const strip = document.createElement('canvas')
  strip.width = X1 - X0
  strip.height = STRIP_H
  const sg = strip.getContext('2d')
  const stripTexture = new THREE.CanvasTexture(strip)
  stripTexture.colorSpace = THREE.SRGBColorSpace
  stripTexture.minFilter = THREE.LinearFilter
  stripTexture.generateMipmaps = false
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  // the poster stands in for the filmstrip until frames come from the reel
  const posterImg = new Image()
  let posterReady = false
  // frames of the reel caught so far, by quarter second of the reel: a moved or trimmed clip
  // shows the same frames at its new place
  const frames = new Map()
  const frameKey = (src) => Math.round(src * 4)
  const NONE = new THREE.Vector4(0, 0, 0, 0)
  const local = {
    uMap: { value: new THREE.Vector4(1, 0, 1, 0) }, // x: tall? y: header share of the width, z: window start, w: window width (canvas u)
    uPlay: { value: 0 }, // playhead, canvas u
    uTC: { value: new Array(8).fill(0) },
    uLevels: { value: new THREE.Vector4() }, // L, R, peak L, peak R (0..1)
    uTimeline: { value: texture },
    uStrip: { value: stripTexture },
    uGlyphs: { value: glyphs() },
    // live editing, in canvas pixels: where the dragged clips were (dimmed), where they would go,
    // what to show there (the clip itself, moved), whether that is allowed, the snap line, hover
    uGhost: { value: [NONE.clone(), NONE.clone()] },
    uDrop: { value: [NONE.clone(), NONE.clone()] },
    uShift: { value: [new THREE.Vector2(), new THREE.Vector2()] },
    uDropColor: { value: new THREE.Color() },
    uDropOk: { value: 1 },
    uSnap: { value: -1 },
    uHover: { value: NONE.clone() },
  }
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, ...local },
      transparent: true,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTimeline, uGlyphs, uStrip;
        uniform vec4 uMap, uLevels, uHover;
        uniform vec4 uGhost[2];
        uniform vec4 uDrop[2];
        uniform vec2 uShift[2];
        uniform vec3 uDropColor;
        uniform float uPlay, uDeck, uDim, uTime, uOpen, uDropOk, uSnap;
        uniform float uTC[8];
        varying vec2 vUv;
        const vec2 SIZE = vec2(${W.toFixed(1)}, ${H.toFixed(1)});
        const float HU = ${(HEAD_W / W).toFixed(5)};
        float glyph(vec2 p, float index) { // p in 0..1 inside one character cell
          if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return 0.0;
          return texture2D(uGlyphs, vec2((index + p.x) / 11.0, p.y)).a;
        }
        bool inside(vec2 p, vec4 r) { return r.z > 0.0 && p.x >= r.x && p.x <= r.x + r.z && p.y >= r.y && p.y <= r.y + r.w; }
        // the timeline at a canvas pixel, with the reel's frames where they have been caught
        vec3 at(vec2 p) {
          vec3 c = texture2D(uTimeline, vec2(p.x, SIZE.y - p.y) / SIZE).rgb; // the canvas is flipped on upload
          float sy = (p.y - ${STRIP_Y.toFixed(1)}) / ${STRIP_H.toFixed(1)};
          if (p.x > ${X0.toFixed(1)} && p.x < ${X1.toFixed(1)} && sy > 0.0 && sy < 1.0) {
            vec4 f = texture2D(uStrip, vec2((p.x - ${X0.toFixed(1)}) / ${(X1 - X0).toFixed(1)}, 1.0 - sy));
            c = mix(c, f.rgb, f.a * 0.92);
          }
          return c;
        }
        void main() {
          // display uv to canvas uv: the full sequence, or (tall) the headers plus a window of clips
          vec2 cu = vec2(vUv.x, 1.0 - vUv.y);
          if (uMap.x > 0.5) {
            cu.x = vUv.x < uMap.y ? vUv.x / uMap.y * HU : uMap.z + (vUv.x - uMap.y) / (1.0 - uMap.y) * uMap.w;
          }
          vec2 px = cu * SIZE; // canvas pixels, y down
          vec3 col = at(px);
          float clipsY0 = ${(TOP + RULER).toFixed(1)};
          float clipsY1 = ${MASTER_Y.toFixed(1)};
          bool inClips = px.x > ${X0.toFixed(1)} && px.x < ${X1.toFixed(1)};

          // a drag in progress: the clips' old places dim, the clips show where they would land
          for (int k = 0; k < 2; k++) {
            if (inside(px, uGhost[k])) col = mix(col, vec3(dot(col, vec3(0.3, 0.5, 0.2))), 0.7) * 0.4;
          }
          for (int k = 0; k < 2; k++) {
            vec4 r = uDrop[k];
            if (inside(px, r)) {
              vec2 src = px + uShift[k];
              vec3 c = inside(src, uGhost[k]) ? at(src) : mix(col, uDropColor, 0.55); // a trim's new part: the clip's colour
              col = mix(c, vec3(1.0, 0.2, 0.3), (1.0 - uDropOk) * 0.45);
              vec2 e = min(px - r.xy, r.xy + r.zw - px);
              float edge = 1.0 - smoothstep(2.0, 4.0, min(e.x, e.y));
              col = mix(col, uDropOk > 0.5 ? vec3(1.0) : vec3(1.0, 0.25, 0.35), edge);
              col *= 1.08;
            }
          }
          // the hovered clip's outline
          if (inside(px, uHover)) {
            vec2 e = min(px - uHover.xy, uHover.xy + uHover.zw - px);
            col = mix(col * 1.12, vec3(0.75, 0.95, 1.0), 1.0 - smoothstep(1.5, 3.0, min(e.x, e.y)));
          }
          // the snap line
          if (uSnap >= 0.0 && px.y > clipsY0 - 30.0 && px.y < clipsY1) {
            col = mix(col, vec3(1.0, 0.85, 0.2), 1.0 - smoothstep(1.0, 2.5, abs(px.x - uSnap)));
          }

          // the playhead: a line down the clips and a head in the ruler
          float playX = uPlay * SIZE.x;
          float dx = px.x - playX;
          if (inClips && px.y > ${(TOP + 20).toFixed(1)} && px.y < clipsY1 + ${MASTER.toFixed(1)}) {
            float line = 1.0 - smoothstep(1.2, 2.6, abs(dx));
            float glow = exp(-dx * dx / 900.0) * 0.18;
            float head = step(px.y, ${(TOP + 58).toFixed(1)}) * step(abs(dx), 13.0 - max(px.y - ${(TOP + 44).toFixed(1)}, 0.0));
            col = mix(col, vec3(0.0, 0.9, 1.0), clamp(line + head, 0.0, 1.0));
            col += vec3(0.0, 0.55, 0.7) * glow;
            col *= 1.0 + 0.25 * exp(-dx * dx / 400.0) * step(clipsY0, px.y);
          }
          if (inClips && dx < 0.0 && px.y > clipsY0 && px.y < clipsY1) col *= 1.06;

          // live timecode in the header corner
          vec2 tcp = (px - vec2(18.0, ${(TOP + 10).toFixed(1)})) / vec2(30.0, 44.0);
          if (tcp.x >= 0.0 && tcp.x < 11.0 && tcp.y >= 0.0 && tcp.y < 1.0) {
            float slot = floor(tcp.x);
            float idx = mod(slot, 3.0) == 2.0 ? 10.0 : uTC[int(slot - floor(slot / 3.0))];
            float a = glyph(vec2(fract(tcp.x) * 1.12 - 0.06, 1.0 - tcp.y), idx);
            col = mix(col, vec3(0.0, 0.9, 1.0), a);
          }

          // the audio meters with their peak holds
          float mTop = clipsY0 + 10.0;
          float mBot = clipsY1 + ${(MASTER - 10).toFixed(1)};
          for (int ch = 0; ch < 2; ch++) {
            float x0 = ${(X1 + 70).toFixed(1)} + float(ch) * 34.0;
            if (px.x > x0 && px.x < x0 + 24.0 && px.y > mTop && px.y < mBot) {
              float level = ch == 0 ? uLevels.x : uLevels.y;
              float peak = ch == 0 ? uLevels.z : uLevels.w;
              float h = 1.0 - (px.y - mTop) / (mBot - mTop); // 0 at the bottom
              vec3 c = h > 0.875 ? vec3(1.0, 0.25, 0.3) : h > 0.75 ? vec3(1.0, 0.85, 0.2) : vec3(0.25, 1.0, 0.45);
              float seg = step(0.25, fract(h * 48.0));
              col = mix(col, c * (0.25 + 0.75 * step(h, level)) * (0.6 + 0.4 * seg), step(h, level) * 0.95 + 0.08);
              col = mix(col, c, (1.0 - smoothstep(0.0, 0.006, abs(h - peak))));
            }
          }

          // a hologram: lines across it, an edge of light, and it boots on from the left
          col *= 0.97 + 0.03 * sin(vUv.y * 90.0 - uTime * 3.0);
          vec2 e = min(vUv, 1.0 - vUv);
          col += vec3(0.0, 0.7, 0.9) * (1.0 - smoothstep(0.0, 0.004, min(e.x * 0.4, e.y))) * 0.8;
          float boot = smoothstep(vUv.x - 0.06, vUv.x, uDeck * 1.12);
          col += vec3(0.4, 0.9, 1.0) * exp(-((vUv.x - uDeck * 1.12) * 40.0) * ((vUv.x - uDeck * 1.12) * 40.0)) * 0.6 * step(uDeck, 0.99);
          gl_FragColor = vec4(col * mix(1.05, 0.38, uDim) * uOpen, mix(1.0, 0.72, uDim) * boot);
        }`,
    }),
  )
  mesh.frustumCulled = false
  // drawn before the other see-through things, and writing depth, so the beam behind it stays behind
  mesh.renderOrder = -1

  let tall = false
  let dirty = 0
  let lastUpload = 0
  let gl = null // the renderer, once prepare() has run: redraws upload at once, not on first sight
  let handlers = { seek: () => {}, scrub: () => {} }
  let playTime = 0
  const levels = { l: 0, r: 0, pl: 0, pr: 0 }
  const view = { start: X0 / W }
  const WIN = 640 // tall layout: canvas pixels of clips in the window
  const size = { width: widthWide, height: widthWide / CANVAS_ASPECT }

  const sx = (s) => X0 + (s / edit.dur) * (X1 - X0)
  const toT = (x) => ((x - X0) / (X1 - X0)) * edit.dur
  const all = () => Object.values(edit.tracks).flat()
  const trackOf = (id) => TRACKS.find((t) => t.id === id)
  const partnerOf = (c) => (c.link ? all().find((k) => k.link === c.link && k !== c) : null)
  const rectOf = (c, trackId, a = c.a, b = c.b) => {
    const t = trackOf(trackId)
    return new THREE.Vector4(sx(a) + 1, t.y + 4, sx(b) - sx(a) - 2, t.h - 10)
  }

  // repaints the filmstrip from the frames caught so far
  const paintStrip = () => {
    sg.clearRect(0, 0, strip.width, strip.height)
    sg.globalAlpha = edit.state.V1.eye ? 1 : 0.3 // a hidden V1 shows faintly, frames too
    for (const c of cells) {
      const f = frames.get(frameKey(c.src)) ?? frames.get(frameKey(c.src) - 1) ?? frames.get(frameKey(c.src) + 1)
      if (f) sg.drawImage(f, 0, 0, f.width * (c.w / c.fw), f.height, c.x - X0, c.y - STRIP_Y, c.w, c.h)
    }
    stripTexture.needsUpdate = true
  }
  const redraw = () => {
    cells = drawTimeline(g, edit, posterReady ? posterImg : null, selected)
    paintStrip()
    texture.needsUpdate = true
    gl?.initTexture(texture)
    gl?.initTexture(stripTexture)
  }
  posterImg.onload = () => {
    posterReady = true
    redraw()
  }

  // ── editing ──
  const snapshot = () => all().map((c) => ({ id: c.id, track: c.track, a: c.a, b: c.b, src: c.src }))
  const restore = (snap) => {
    const byId = new Map(all().map((c) => [c.id, c]))
    for (const id of Object.keys(edit.tracks)) edit.tracks[id] = []
    for (const s of snap) {
      const c = Object.assign(byId.get(s.id), s)
      edit.tracks[c.track].push(c)
    }
  }
  const initial = snapshot()
  const history = []
  const op = { mode: null }
  // free on a track for [a, b], leaving out the given clips
  const free = (trackId, a, b, skip) => edit.tracks[trackId].every((c) => skip.includes(c) || b <= c.a + 0.01 || a >= c.b - 0.01)
  const clearDrag = () => {
    for (const v of local.uGhost.value) v.set(0, 0, 0, 0)
    for (const v of local.uDrop.value) v.set(0, 0, 0, 0)
    for (const v of local.uShift.value) v.set(0, 0)
    local.uSnap.value = -1
  }
  // the nearest edge, marker or the playhead within reach of any of `times` that `ok(shift)`
  // accepts (so a clip snaps up against a neighbour, never on top of it); returns the shift
  const snapTo = (times, skip, ok = () => true) => {
    const reach = toT(X0 + 14) // 14 canvas pixels
    const points = [0, edit.dur, playTime, ...edit.markers.map((m) => m.t)]
    for (const c of all()) if (!skip.includes(c)) points.push(c.a, c.b)
    const near = []
    for (const t of times) for (const p of points) if (Math.abs(p - t) < reach) near.push({ d: p - t, at: p })
    near.sort((p, q) => Math.abs(p.d) - Math.abs(q.d))
    const best = near.find((n) => ok(n.d))
    local.uSnap.value = best ? sx(best.at) : -1
    return best ? best.d : 0
  }
  const toCanvas = (uv) => {
    const hd = HEAD_W / (HEAD_W + WIN)
    const x = !tall ? uv.x * W : uv.x < hd ? (uv.x / hd) * HEAD_W : (view.start + ((uv.x - hd) / (1 - hd)) * (WIN / W)) * W
    return { x, y: (1 - uv.y) * H }
  }
  const trackAtY = (y) => TRACKS.find((t) => y >= t.y && y < t.y + t.h)
  const clipAt = (p) => {
    const t = trackAtY(p.y)
    if (!t || p.x < X0 || p.x > X1) return null
    const c = edit.tracks[t.id].find((k) => p.x >= sx(k.a) - 2 && p.x <= sx(k.b) + 2)
    return c ? { c, t, edge: p.x - sx(c.a) < 12 ? 'L' : sx(c.b) - p.x < 12 ? 'R' : null } : { t }
  }
  const switchAt = (p) => {
    if (p.x > HEAD_W) return null
    const t = trackAtY(p.y)
    if (!t || Math.abs(p.y - (t.y + 28)) > 18) return null
    const keys = t.kind === 'v' ? [[84, 'lock'], [120, 'sync'], [158, 'eye']] : [[84, 'lock'], [122, 'mute'], [156, 'solo']]
    const hit = keys.find(([x]) => Math.abs(p.x - x) < 18)
    return hit ? { t, key: hit[1] } : null
  }
  const commit = (apply) => {
    history.push(snapshot())
    if (history.length > 50) history.shift()
    apply()
    redraw()
  }

  /**
   * A pointer on the deck: `type` 'move' | 'down' | 'up' | 'leave', `uv` where it is on the deck
   * (may be outside 0..1 while dragging). Returns { hit, cursor }: hit means the timeline takes
   * the pointer (the page should not).
   */
  const pointer = (type, uv) => {
    const p = toCanvas(uv)
    const onDeck = uv.x >= 0 && uv.x <= 1 && uv.y >= 0 && uv.y <= 1
    if (type === 'leave' && !op.mode) {
      local.uHover.value.set(0, 0, 0, 0)
      return { hit: false, cursor: '' }
    }
    if (type === 'up' || type === 'leave') {
      const o = { ...op } // a copy: op is cleared below
      op.mode = null
      if (o.mode === 'scrub') handlers.scrub(false)
      if ((o.mode === 'move' || o.mode === 'trimL' || o.mode === 'trimR') && o.ok && o.changed) {
        commit(() => {
          for (const m of o.moves) {
            if (m.track !== m.c.track) {
              edit.tracks[m.c.track] = edit.tracks[m.c.track].filter((k) => k !== m.c)
              edit.tracks[m.track].push(m.c)
              m.c.track = m.track
            }
            m.c.src += o.mode === 'trimL' ? m.a - m.c.a : 0 // trimming the head moves the source in-point
            m.c.a = m.a
            m.c.b = m.b
          }
        })
      }
      clearDrag()
      return { hit: Boolean(o.mode), cursor: '' }
    }

    if (type === 'move' && op.mode) {
      if (op.mode === 'scrub') {
        const t = THREE.MathUtils.clamp(toT(p.x), 0, edit.dur - 0.01)
        playTime = t
        handlers.seek(t)
        return { hit: true, cursor: 'ew-resize' }
      }
      const dt = toT(p.x) - toT(op.x)
      op.changed ||= Math.abs(p.x - op.x) > 3
      const skip = op.moves.map((m) => m.c)
      if (op.mode === 'move') {
        const len = op.b0 - op.a0
        // a clip may change track within its kind (not its linked partner), never onto a locked one
        const over = trackAtY(p.y)
        const target = over && over.kind === op.t.kind && !edit.state[over.id].lock ? over.id : op.t.id
        const fits = (shift) => op.moves.every((m, k) => free(k === 0 ? target : m.c.track, m.a0 + shift, m.b0 + shift, skip))
        let a = THREE.MathUtils.clamp(op.a0 + dt, 0, edit.dur - len)
        a += snapTo([a, a + len], skip, (d) => fits(a + d - op.a0))
        a = THREE.MathUtils.clamp(a, 0, edit.dur - len)
        const shift = a - op.a0
        op.ok = true
        op.moves.forEach((m, k) => {
          m.a = m.a0 + shift
          m.b = m.b0 + shift
          m.track = k === 0 ? target : m.c.track
          op.ok &&= free(m.track, m.a, m.b, skip) && !edit.state[m.track].lock
          const ghost = rectOf(m.c, m.c.track, m.a0, m.b0)
          const drop = rectOf(m.c, m.track, m.a, m.b)
          local.uGhost.value[k].copy(ghost)
          local.uDrop.value[k].copy(drop)
          local.uShift.value[k].set(ghost.x - drop.x, ghost.y - drop.y)
        })
      } else {
        // trims: never past a neighbour, never shorter than a third of a second
        const left = op.mode === 'trimL'
        let edge = (left ? op.a0 : op.b0) + dt
        edge += snapTo([edge], skip)
        op.ok = true
        op.moves.forEach((m, k) => {
          const others = edit.tracks[m.c.track].filter((c) => c !== m.c)
          if (left) {
            const lo = Math.max(0, ...others.filter((c) => c.b <= m.a0 + 0.01).map((c) => c.b), m.c.src > 0 ? m.a0 - m.c.src : 0)
            m.a = THREE.MathUtils.clamp(edge, lo, m.b0 - 0.33)
            m.b = m.b0
          } else {
            const hi = Math.min(edit.dur, m.a0 + (edit.dur - m.c.src), ...others.filter((c) => c.a >= m.b0 - 0.01).map((c) => c.a))
            m.b = THREE.MathUtils.clamp(edge, m.a0 + 0.33, hi)
            m.a = m.a0
          }
          m.track = m.c.track
          local.uGhost.value[k].copy(rectOf(m.c, m.track, m.a0, m.b0))
          local.uDrop.value[k].copy(rectOf(m.c, m.track, m.a, m.b))
          local.uShift.value[k].set(0, 0)
        })
      }
      local.uDropOk.value = op.ok ? 1 : 0
      return { hit: true, cursor: op.mode === 'move' ? (op.ok ? 'grabbing' : 'no-drop') : 'ew-resize' }
    }

    // not dragging: what is under the pointer
    if (!onDeck) {
      local.uHover.value.set(0, 0, 0, 0)
      return { hit: false, cursor: '' }
    }
    const sw = switchAt(p)
    const inRuler = p.y > TOP && p.y < TOP + RULER && p.x > X0 && p.x < X1
    const nearHead = p.x > X0 && p.x < X1 && Math.abs(p.x - sx(playTime)) < 10 && p.y > TOP && p.y < MASTER_Y
    const under = !sw && !inRuler && !nearHead ? clipAt(p) : null
    const c = under?.c
    const locked = under?.t && edit.state[under.t.id].lock
    local.uHover.value.copy(c && !locked ? rectOf(c, c.track) : NONE)

    if (type === 'down') {
      if (sw) {
        edit.state[sw.t.id][sw.key] = !edit.state[sw.t.id][sw.key] // a switch, not an edit: undo leaves it
        redraw()
        return { hit: true, cursor: 'pointer' }
      }
      if (inRuler || nearHead) {
        op.mode = 'scrub'
        handlers.scrub(true)
        const t = THREE.MathUtils.clamp(toT(p.x), 0, edit.dur - 0.01)
        playTime = t
        handlers.seek(t)
        return { hit: true, cursor: 'ew-resize' }
      }
      if (c && !locked) {
        if (selected !== c.id) {
          selected = c.id
          redraw()
        }
        // linked selection (the chain icon on V1) drags a clip's sound along with it
        const partner = edit.state.V1.sync ? partnerOf(c) : null
        const moves = [c, partner].filter(Boolean).map((k) => ({ c: k, a0: k.a, b0: k.b, a: k.a, b: k.b, track: k.track }))
        Object.assign(op, { mode: under.edge ? `trim${under.edge}` : 'move', x: p.x, a0: c.a, b0: c.b, t: under.t, moves, ok: true, changed: false })
        local.uDropColor.value.set(c.color)
        return { hit: true, cursor: under.edge ? 'ew-resize' : 'grabbing' }
      }
      if (selected) {
        selected = null
        redraw()
      }
      return { hit: true, cursor: '' }
    }
    const cursor = sw ? 'pointer' : inRuler || nearHead ? 'ew-resize' : c ? (locked ? 'not-allowed' : under.edge ? 'ew-resize' : 'grab') : ''
    return { hit: Boolean(sw || inRuler || nearHead || c), cursor }
  }

  mesh.userData = {
    size,
    pointer,
    /** Takes `seek(t)` (move the reel to t seconds) and `scrub(on)` (the playhead is being dragged). */
    setHandlers(h) {
      handlers = { ...handlers, ...h }
    },
    undo() {
      const snap = history.pop()
      if (!snap) return false
      restore(snap)
      redraw()
      return true
    },
    reset() {
      history.push(snapshot())
      restore(initial)
      for (const s of Object.values(edit.state)) Object.assign(s, { lock: false, eye: true, sync: true, mute: false, solo: false })
      redraw()
    },
    /** The clips as they stand: [{ id, track, a, b, src }]. */
    snapshot,
    /** Whether V1 is showing (its eye is on): the big screen goes dark without it. */
    videoOn: () => edit.state.V1.eye,
    poster(src) {
      if (!posterImg.src) posterImg.src = src
    },
    prepare(renderer) {
      gl = renderer
      renderer.initTexture(texture)
      renderer.initTexture(stripTexture)
      renderer.initTexture(local.uGlyphs.value)
    },
    setLayout(isTall) {
      tall = isTall
      size.width = isTall ? widthTall : widthWide
      size.height = size.width / (isTall ? TALL_ASPECT : CANVAS_ASPECT)
      mesh.scale.set(size.width, size.height, 1)
    },
    /** `time`: where the reel is (s); `video`: its element, for the filmstrip; `now`: the clock. */
    update(dt, time, video, now) {
      playTime = time
      const u = sx(time) / W
      local.uPlay.value = u
      const f = Math.round(time * FPS)
      const digits = [Math.floor(f / 108000), Math.floor(f / 1800) % 60, Math.floor(f / 30) % 60, f % 30]
      digits.forEach((d, i) => {
        local.uTC.value[i * 2] = Math.floor(d / 10) % 10
        local.uTC.value[i * 2 + 1] = d % 10
      })
      // tall: the window pages along with the playhead, like an editor scrolling in playback
      // (but holds still while something is being dragged)
      const winW = WIN / W
      const target = THREE.MathUtils.clamp(u - winW * 0.35, X0 / W, X1 / W - winW)
      if (!op.mode || op.mode === 'scrub') view.start += (target - view.start) * (1 - Math.exp(-dt * 5))
      local.uMap.value.set(tall ? 1 : 0, HEAD_W / (HEAD_W + WIN), view.start, winW)
      // meters: louder on the cuts and the SFX, with peak holds; silent tracks take their share away
      const audio = TRACKS.filter((t) => t.kind === 'a')
      const solo = audio.some((t) => edit.state[t.id].solo)
      const heard = audio.filter((t) => !edit.state[t.id].mute && (!solo || edit.state[t.id].solo)).length / audio.length
      const sounding = (id) => edit.tracks[id].some((c) => time >= c.a && time <= c.b)
      const hit = edit.markers.reduce((m, k) => Math.max(m, Math.exp(-Math.abs(time - k.t) * 6)), 0)
      const base = (0.52 + 0.12 * Math.sin(now * 13.0) * Math.sin(now * 3.1) + (sounding('A2') ? 0.14 : 0) + hit * 0.25) * Math.sqrt(heard)
      const l = THREE.MathUtils.clamp(base + (Math.random() - 0.5) * 0.08 * heard, 0, 0.97)
      const r = THREE.MathUtils.clamp(base + (Math.random() - 0.5) * 0.08 * heard - 0.02 * heard, 0, 0.97)
      levels.l += (l - levels.l) * (l > levels.l ? 0.6 : 0.12)
      levels.r += (r - levels.r) * (r > levels.r ? 0.6 : 0.12)
      levels.pl = Math.max(levels.l, levels.pl - dt * 0.25)
      levels.pr = Math.max(levels.r, levels.pr - dt * 0.25)
      local.uLevels.value.set(levels.l, levels.r, levels.pl, levels.pr)
      // the filmstrip fills with real frames of the reel as it plays (or is scrubbed) past them
      if (video && video.readyState >= 2 && !video.seeking) {
        const key = frameKey(time)
        if (!frames.has(key) && cells.some((c) => frameKey(c.src) === key)) {
          const fc = document.createElement('canvas')
          fc.width = 192
          fc.height = 108
          fc.getContext('2d').drawImage(video, 0, 0, 192, 108)
          frames.set(key, fc)
          for (const c of cells) if (frameKey(c.src) === key) sg.drawImage(fc, 0, 0, 192 * (c.w / c.fw), 108, c.x - X0, c.y - STRIP_Y, c.w, c.h)
          dirty += 1
        }
      }
      if (dirty && now - lastUpload > 0.4) {
        stripTexture.needsUpdate = true
        dirty = 0
        lastUpload = now
      }
    },
    dispose() {
      texture.dispose()
      stripTexture.dispose()
      local.uGlyphs.value.dispose()
      frames.clear()
    },
  }
  mesh.userData.setLayout(false)
  return mesh
}
