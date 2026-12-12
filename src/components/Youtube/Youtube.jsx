import { AnimatePresence, animate, motion, useInView, useMotionValueEvent, useScroll, useSpring, useTransform } from 'framer-motion'
import { useCallback, useEffect, useRef, useState } from 'react'
import reel from '../../assets/youtube/channel-reel.mp4'
import reelPoster from '../../assets/youtube/channel-reel-poster.webp'
import swertzLogo from '../../assets/swertz-logo.jpg'
import { api } from '../../api/client'
import { useTheme } from '../../hooks/useTheme'
import { useMedia } from '../../utils/useMedia'
import { lineIn } from '../../utils/reveal'
import { timeAgo } from '../../utils/timeAgo'
import './Youtube.css'

const CHANNEL = 'https://www.youtube.com/@swertzyt'
// the 3D layout pins for HOLD vh of scroll: the big screen powers on under the channel's card,
// then the camera drops to the timeline
const PIN = '(min-width: 1024px) and (min-height: 700px)'
const HOLD = 170
const DECK_AT = 0.55 // how far through the pinned part the timeline takes over

// Hand-picked videos, shown until (or unless) the API answers with the latest uploads.
const PICKS = [
  {
    tag: 'Blox Fruits',
    title: 'Tiger vs Yeti in Blox Fruits [Edit/AMV] 4K',
    thumbnail: 'https://img.youtube.com/vi/3Jkq24CtaBQ/hqdefault.jpg',
    link: 'https://youtu.be/3Jkq24CtaBQ?si=6OLdld0pCKRDiCbe'
  },
  {
    tag: 'Blue Lock',
    title: 'Sae Itoshi vs Rin Itoshi — One Call (Blue Lock Rivals)',
    thumbnail: 'https://img.youtube.com/vi/vXrGrYDuG9Y/hqdefault.jpg',
    link: 'https://youtu.be/vXrGrYDuG9Y?si=xnNvYbtZfqJilcUt'
  },
  {
    tag: 'Blox Fruits',
    title: 'The Fastest Dragonstorm Combo in Blox Fruits',
    thumbnail: 'https://img.youtube.com/vi/hXFirA5le4E/hqdefault.jpg',
    link: 'https://youtu.be/hXFirA5le4E?si=-sXTeR6a30a4shni'
  }
]

// Shown until (or unless) the API answers: the channel's latest Shorts and its totals, as of
// December 2026. The free API host can take most of a minute to wake up.
const shortPick = (id, title, views) => ({ id, title, views, thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, link: `https://www.youtube.com/shorts/${id}` })
const PICK_SHORTS = [
  shortPick('qN-7WWB4bd4', 'Before the Era of brainrots #roblox #bloxfruits', 427670),
  shortPick('Ua8qpXrzA9Y', 'The real Aura farmer #bloxfruits', 54102),
  shortPick('Qk_ED8JwxDQ', 'Best Mutation in Blox Fruits | part 2 #bloxfruits #roblox', 24271),
  shortPick('DcKVYHFVtWo', 'Best Mutation in Blox Fruits edit #bloxfruits #roblox', 21124),
  shortPick('UzjEpK592QA', 'Admin Slayer edit #bloxfruits #roblox', 13472),
  shortPick('KcpBFWccjXU', 'Love Fruit on DLSS5 4k Rose Trend edit #bloxfruits', 5764)
]
const PICK_CHANNEL = { subscribers: 151000, videos: 220, views: 70182026 }
const MILESTONES = [100e3, 200e3, 250e3, 500e3, 1e6, 2e6, 5e6, 10e6]

const videoId = (link) => link.match(/(?:youtu\.be\/|[?&]v=|shorts\/)([\w-]{11})/)?.[1] ?? null
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })

const PATHS = {
  play: 'M8 5.5v13l10.5-6.5z',
  youtube:
    'M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31.6 31.6 0 0 0 0 12a31.6 31.6 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1c.4-1.9.5-3.8.5-5.8s-.1-3.9-.5-5.8zM9.6 15.6V8.4l6.2 3.6-6.2 3.6z',
  bell: 'M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  soundOn: 'M11 5 6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14',
  soundOff: 'M11 5 6 9H2v6h4l5 4V5zM22 9l-6 6M16 9l6 6',
  close: 'M18 6 6 18M6 6l12 12',
  external: 'M7 17 17 7M9 7h8v8'
}
const Icon = ({ name, filled }) => (
  <svg
    viewBox="0 0 24 24"
    aria-hidden="true"
    focusable="false"
    {...(filled
      ? { fill: 'currentColor' }
      : { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' })}
  >
    <path d={PATHS[name]} />
  </svg>
)

/** A number that counts up from zero the first time it is shown. */
function CountUp({ value }) {
  const ref = useRef(null)
  const seen = useInView(ref, { once: true, amount: 0.8 })
  useEffect(() => {
    if (!seen || !ref.current) return undefined
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      ref.current.textContent = compact.format(value)
      return undefined
    }
    const run = animate(0, value, {
      duration: 1.4,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => ref.current && (ref.current.textContent = compact.format(v))
    })
    return () => run.stop()
  }, [seen, value])
  return <span ref={ref}>0</span>
}

const pad2 = (n) => String(n).padStart(2, '0')
// a clip name the way an editor's bin shows it: tiger_vs_yeti_in_blox_fruits.mp4
const fileName = (title) =>
  `${title.toLowerCase().replace(/#\w+/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30).replace(/_$/, '')}.mp4`

/**
 * One video, as a clip in an editor's bin: a header with the clip number, file name and
 * resolution; viewfinder corners, a REC light with a running timecode and a scrub bar on the
 * picture; a colour-split glitch under the cursor. Shorts get a phone-shaped card instead.
 * Opens in the player on the page; the link still works on its own (new tab, middle click).
 */
function VideoCard({ video, onPlay, short, index }) {
  const id = video.id ?? videoId(video.link)
  // A Short's custom thumbnail sits in the middle of its wide maxres image (blurred bars either
  // side), so the 9:16 card, cropping to the centre, shows exactly the thumbnail set on YouTube.
  // Falls back to the smaller hqdefault if there is no maxres.
  const fallback = short && id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : video.thumbnail
  const [thumb, setThumb] = useState(short && id ? `https://i.ytimg.com/vi/${id}/maxresdefault.jpg` : video.thumbnail)
  const tcRef = useRef(null)
  const timer = useRef(0)
  const views = video.views ? `${compact.format(video.views)} views` : null
  const meta = video.tag ?? [timeAgo(video.published_at), views].filter(Boolean).join(' · ')
  const play = (e) => {
    if (!id || e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return
    e.preventDefault()
    onPlay({ ...video, id, short })
  }
  // the card leans toward the cursor; the sheen, the scrub bar and the glitch follow it
  const tilt = (e) => {
    if (e.pointerType !== 'mouse') return
    const r = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    const el = e.currentTarget.style
    el.setProperty('--rx', `${((0.5 - y) * 9).toFixed(2)}deg`)
    el.setProperty('--ry', `${((x - 0.5) * 11).toFixed(2)}deg`)
    el.setProperty('--mx', `${(x * 100).toFixed(1)}%`)
    el.setProperty('--my', `${(y * 100).toFixed(1)}%`)
  }
  // while the cursor is on it, the REC timecode runs
  const enter = () => {
    const start = performance.now()
    const step = () => {
      const f = Math.floor(((performance.now() - start) / 1000) * 30)
      if (tcRef.current) tcRef.current.textContent = `00:${pad2(Math.floor(f / 1800) % 60)}:${pad2(Math.floor(f / 30) % 60)}:${pad2(f % 30)}`
      timer.current = requestAnimationFrame(step)
    }
    cancelAnimationFrame(timer.current)
    timer.current = requestAnimationFrame(step)
  }
  const leave = (e) => {
    cancelAnimationFrame(timer.current)
    const el = e.currentTarget.style
    el.setProperty('--rx', '0deg')
    el.setProperty('--ry', '0deg')
  }
  useEffect(() => () => cancelAnimationFrame(timer.current), [])
  const res = /4k/i.test(video.title) ? '4K' : 'HD'
  return (
    <motion.li
      className={`yt-card${short ? ' yt-card--short' : ''}`}
      initial={{ opacity: 0, y: 34 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.25 }}
      transition={{ duration: 0.6, delay: index * 0.08, ease: [0.22, 1, 0.36, 1] }}
    >
      <a
        className="yt-card__link"
        href={video.link}
        target="_blank"
        rel="noopener noreferrer"
        onClick={play}
        onPointerMove={tilt}
        onPointerEnter={enter}
        onPointerLeave={leave}
      >
        <span className="yt-card__frame">
          <span className="yt-card__inner">
            {!short && (
              <span className="yt-card__bar" aria-hidden="true">
                <span className="yt-card__clip">Clip {pad2(index + 1)}</span>
                <span className="yt-card__file">{fileName(video.title)}</span>
                <span className="yt-card__res">{res}</span>
              </span>
            )}
            <span className="yt-card__thumb" style={{ '--thumb': `url("${thumb}")` }}>
              <img src={thumb} alt="" loading="lazy" decoding="async" onError={() => thumb !== fallback && setThumb(fallback)} />
              <span className="yt-card__split" aria-hidden="true" />
              <span className="yt-card__sheen" aria-hidden="true" />
              <span className="yt-card__corners" aria-hidden="true"><i /><i /><i /><i /></span>
              <span className="yt-card__rec" aria-hidden="true">
                <i /> Rec <b ref={tcRef}>00:00:00:00</b>
              </span>
              <span className="yt-card__scrub" aria-hidden="true"><i /></span>
              <span className="yt-card__play" aria-hidden="true"><Icon name="play" filled /></span>
              {short && <span className="yt-card__badge" aria-hidden="true">Shorts</span>}
              {short && video.views ? <span className="yt-card__views">{compact.format(video.views)} views</span> : null}
            </span>
            <span className="yt-card__body">
              {!short && <span className="yt-card__meta">{meta}</span>}
              <span className="yt-card__title">{short ? video.title.replace(/#\w+/g, '').trim() : video.title}</span>
              {!short && (
                <span className="yt-card__foot" aria-hidden="true">
                  <span>{res === '4K' ? '3840×2160' : '1920×1080'} · 60 fps</span>
                  <span className="yt-card__cta">Watch <Icon name="play" filled /></span>
                </span>
              )}
            </span>
          </span>
        </span>
      </a>
    </motion.li>
  )
}

/** The video playing over the page, in YouTube's privacy-enhanced player. */
function Player({ video, onClose }) {
  const closeRef = useRef(null)
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus({ preventScroll: true })
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  return (
    <motion.div className="yt-player" role="dialog" aria-modal="true" aria-label={video.title} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="yt-player__backdrop" onClick={onClose} aria-hidden="true" />
      <motion.div
        className={`yt-player__box${video.short ? ' yt-player__box--short' : ''}`}
        initial={{ scale: 0.94, y: 24 }}
        animate={{ scale: 1, y: 0, transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] } }}
        exit={{ scale: 0.96, y: 16, transition: { duration: 0.2 } }}
      >
        <div className="yt-player__bar">
          <p>{video.title}</p>
          <a href={video.link} target="_blank" rel="noopener noreferrer">
            YouTube <Icon name="external" />
          </a>
          <button type="button" onClick={onClose} ref={closeRef} aria-label="Close player">
            <Icon name="close" />
          </button>
        </div>
        <div className="yt-player__screen">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0&modestbranding=1`}
            title={video.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>
      </motion.div>
    </motion.div>
  )
}

/** Frames as a broadcast timecode: hh:mm:ss:ff at 30 fps. */
const timecode = (seconds) => {
  const f = Math.floor(seconds * 30)
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(Math.floor(f / 108000))}:${pad(Math.floor(f / 1800) % 60)}:${pad(Math.floor(f / 30) % 60)}:${pad(f % 30)}`
}

/**
 * `world` is the shared 3D scene. In the dark theme the camera rises off the Skills star to a
 * giant screen above it, where the reel plays; the channel's card sits over it like a TV
 * lower third, and the videos scroll by over an editor's timeline floating under the screen.
 * Otherwise (light theme, no WebGL, reduced motion) the reel plays in a stage on the page.
 */
const Youtube = ({ world }) => {
  const { theme } = useTheme()
  const scene = world?.scene ?? null
  const use3d = Boolean(scene) && theme === 'dark'
  const pinned = useMedia(PIN) && use3d
  const sectionRef = useRef(null)
  const airRef = useRef(null)
  const pinRef = useRef(null)
  const rowsRef = useRef(null)
  const stageRef = useRef(null)
  const videoRef = useRef(null)
  const tcRef = useRef(null)
  const [feed, setFeed] = useState({ videos: PICKS, shorts: PICK_SHORTS, channel: PICK_CHANNEL })
  const [soundOn, setSoundOn] = useState(false)
  const [playing, setPlaying] = useState(null)
  const [phase, setPhase] = useState('off') // the pinned part: 'off', 'air' (the card is up), 'edit' (the timeline)
  const closePlayer = useCallback(() => setPlaying(null), [])
  const near = useInView(use3d ? sectionRef : stageRef, { margin: '300px 0px' })
  const onScreen = useInView(stageRef, { amount: 0.3 })
  const sectionShown = useInView(sectionRef, { amount: 0 })

  // Starts with the hand-picked videos so the section is never empty, then swaps in the
  // channel's latest uploads and totals once the API answers (it refreshes them hourly).
  // The host sleeps when idle, so a first try that runs out of time gets one more, by when it
  // is awake.
  useEffect(() => {
    let alive = true
    const load = (tries) =>
      api
        .getVideos()
        .then(({ data }) => {
          if (alive && data?.videos?.length) {
            setFeed({
              videos: data.videos.slice(0, 3),
              shorts: data.shorts?.length ? data.shorts.slice(0, 6) : PICK_SHORTS,
              channel: data.channel ?? PICK_CHANNEL
            })
          }
        })
        .catch((err) => alive && tries > 1 && err.offline && setTimeout(() => load(tries - 1), 2000))
    load(2)
    return () => {
      alive = false
    }
  }, [])

  // The reel streams in only when the section comes near, and plays only while it is on
  // screen. Nobody who asked for less motion or less data gets it playing on its own.
  const [reelSrc, setReelSrc] = useState(null)
  const calm =
    window.matchMedia('(prefers-reduced-motion: reduce)').matches || Boolean(navigator.connection?.saveData)
  useEffect(() => {
    if (!near) return
    if (use3d) scene.setReel(reel, reelPoster, calm)
    else if (!calm) setReelSrc(reel)
  }, [near, calm, use3d, scene])
  useEffect(() => {
    const v = videoRef.current
    if (!v || !reelSrc) return
    v.muted = !soundOn
    if (onScreen && !playing) v.play()?.catch(() => {})
    else v.pause()
  }, [onScreen, soundOn, reelSrc, playing])

  // ── the 3D journey: three stretches of scroll drive the camera ──
  // up off the star as the section comes up the screen...
  const { scrollYProgress: arriving } = useScroll({ target: sectionRef, offset: ['start end', 'start 70px'] })
  // ...the screen powers on through the pinned part...
  const { scrollYProgress: holding } = useScroll({ target: use3d ? airRef : undefined, offset: ['start 70px', 'end end'] })
  // ...and down to the timeline as the videos go by
  const { scrollYProgress: leaving } = useScroll({ target: rowsRef, offset: ['start end', 'end end'] })
  useMotionValueEvent(arriving, 'change', (v) => use3d && scene.setBroadcast({ arrive: v }))
  useMotionValueEvent(holding, 'change', (v) => {
    if (!use3d) return
    scene.setBroadcast({ hold: v })
    setPhase(v < 0.16 ? 'off' : v < DECK_AT ? 'air' : 'edit')
  })
  useMotionValueEvent(leaving, 'change', (v) => use3d && scene.setBroadcast({ leave: v }))
  useEffect(() => {
    if (!scene) return
    if (use3d) scene.setBroadcast({ arrive: arriving.get(), hold: holding.get(), leave: leaving.get() })
    else scene.setBroadcast({ arrive: 0, hold: 0, leave: 0 })
  }, [scene, use3d, arriving, holding, leaving])
  useEffect(() => {
    scene?.setActive(use3d && sectionShown, 'youtube')
  }, [scene, use3d, sectionShown])
  useEffect(() => () => scene?.setActive(false, 'youtube'), [scene])

  // the lower third's timecode follows the reel on the big screen
  useEffect(() => {
    if (!use3d || !sectionShown) return undefined
    let frame = 0
    const step = () => {
      if (tcRef.current) tcRef.current.textContent = timecode(scene.reelTime())
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [use3d, sectionShown, scene])

  // the timeline under the screen is editable: the pointer goes to it wherever it is shown
  // (pinned: only once the camera is down at it)
  const editing = use3d && (!pinned || phase === 'edit')
  const deckEvent = (type) => (e) => {
    if (!editing) return
    if (type === 'down' && (e.button !== 0 || e.target.closest('a, button'))) return
    const r = scene.deckPointer(type, e.clientX, e.clientY)
    const el = pinRef.current
    if (!el) return
    el.style.cursor = r?.cursor ?? ''
    if (type === 'down' && r?.hit) {
      e.preventDefault() // no text selection, no page drag
      el.setPointerCapture?.(e.pointerId)
    }
  }
  useEffect(() => {
    if (!editing) return undefined
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && scene.deckUndo()) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing, scene])

  const toggleSound = () => {
    const next = !soundOn
    setSoundOn(next)
    if (use3d) scene.setReelSound(next) // from the click itself, so the browser lets it play aloud
  }

  // The stage opens up as it scrolls in, and the reel drifts inside it. (Each scroll watcher only
  // gets a target that is on the page in this layout.)
  const { scrollYProgress } = useScroll({ target: use3d ? undefined : stageRef, offset: ['start end', 'center center'] })
  const open = useSpring(scrollYProgress, { stiffness: 120, damping: 26 })
  const clip = useTransform(open, (p) => `inset(${(1 - p) * 9}% ${(1 - p) * 7}% round 0px)`)
  const zoom = useTransform(open, [0, 1], [1.18, 1])

  const stats = feed.channel
    ? [
        feed.channel.subscribers != null && { label: 'Subscribers', value: feed.channel.subscribers },
        { label: 'Videos', value: feed.channel.videos },
        { label: 'Views', value: feed.channel.views }
      ].filter(Boolean)
    : null
  const subs = feed.channel?.subscribers
  const goal = subs ? MILESTONES.find((m) => m > subs) : null
  // the news ticker along the card's foot: the latest uploads, then the latest Shorts
  const ticker = [...feed.videos, ...feed.shorts].map((v) => `${v.title.replace(/#\w+/g, '').trim()}${v.views ? ` · ${compact.format(v.views)} views` : ''}`)

  const head = (
    <motion.header className="yt-head" initial="hidden" whileInView="visible" viewport={{ amount: 0.6 }} transition={{ staggerChildren: 0.12 }}>
      <motion.h2 className="yt-title" variants={lineIn} data-text="YouTube Channel">
        YouTube Channel
      </motion.h2>
      <motion.p className="yt-sub" variants={lineIn}>
        <span aria-hidden="true">&gt;</span> Swertz — Roblox Gaming &amp; Advanced Editing
      </motion.p>
    </motion.header>
  )
  const totals = stats ? (
    <dl className="yt-stats">
      {stats.map((s) => (
        <div key={s.label}>
          <dt>{s.label}</dt>
          <dd><CountUp value={s.value} /></dd>
        </div>
      ))}
    </dl>
  ) : (
    <ul className="yt-chips">
      <li>100k+ subscribers</li>
      <li>Roblox gaming</li>
      <li>3+ years editing</li>
    </ul>
  )
  const actions = (
    <div className="yt-actions">
      <a className="yt-btn yt-btn--primary" href={CHANNEL} target="_blank" rel="noopener noreferrer">
        <Icon name="youtube" filled />
        <span>Visit channel</span>
        <i className="yt-btn__shine" aria-hidden="true" />
      </a>
      <a className="yt-btn yt-btn--bell" href={`${CHANNEL}?sub_confirmation=1`} target="_blank" rel="noopener noreferrer">
        <Icon name="bell" />
        <span>Subscribe</span>
      </a>
    </div>
  )
  const soundButton = !calm && (
    <button type="button" className="yt-sound" onClick={toggleSound} aria-pressed={soundOn}>
      <Icon name={soundOn ? 'soundOn' : 'soundOff'} />
      <span>{soundOn ? 'Sound on' : 'Sound off'}</span>
    </button>
  )
  const bay = (
    <div className="yt-bay">
      <span className="yt-bay__kicker"><i aria-hidden="true" /> Edit bay · Swertz_Final_Edit_v12</span>
      <p>Every cut on the beat: speed ramps, keyframed overlays, transitions and a sound mix under the reel above.</p>
      <ul className="yt-bay__how">
        <li><b>Drag</b> clips</li>
        <li><b>Pull</b> an edge to trim</li>
        <li><b>Scrub</b> the ruler</li>
        <li><b>Toggle</b> eye · lock · M · S</li>
        <li><kbd>Ctrl</kbd>+<kbd>Z</kbd> undo</li>
        <li>
          <button type="button" className="yt-bay__reset" onClick={() => scene?.deckReset()}>Reset edit</button>
        </li>
      </ul>
    </div>
  )
  const about = 'Roblox‑focused channel with 100k+ subscribers. Specialized in advanced edits and complex transitions, backed by 3+ years of hands‑on video editing experience.'

  return (
    <section
      className={`youtube ${theme}${use3d ? ' youtube--3d' : ''}${pinned ? ' youtube--pinned' : ''}`}
      ref={sectionRef}
      aria-label="YouTube"
    >
      {use3d ? (
        <div className="yt-air" ref={airRef} style={pinned ? { height: `calc(100vh - 70px + ${HOLD}vh)` } : undefined}>
          <div
            className={`yt-air__pin yt-air__pin--${phase}${editing ? ' yt-air__pin--editable' : ''}`}
            ref={pinRef}
            onPointerDown={deckEvent('down')}
            onPointerMove={deckEvent('move')}
            onPointerUp={deckEvent('up')}
            onPointerCancel={deckEvent('up')}
            onPointerLeave={deckEvent('leave')}
          >
            <div className="yt-wrap yt-air__top">
              {head}
              {pinned && bay}
            </div>
            <div className="yt-air__window" aria-hidden="true" />
            <div className="yt-wrap">
              {/* the channel, as a broadcast lower third over the big screen */}
              <motion.div
                className="yt-l3"
                initial={false}
                animate={phase === 'air' || !pinned ? 'on' : 'off'}
                variants={{ off: { opacity: 0, y: 24 }, on: { opacity: 1, y: 0 } }}
                transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
              >
                <motion.i
                  className="yt-l3__wipe"
                  aria-hidden="true"
                  variants={{ off: { scaleX: 0 }, on: { scaleX: [0, 1, 1], x: ['0%', '0%', '101%'] } }}
                  transition={{ duration: 0.9, times: [0, 0.45, 1], ease: [0.65, 0, 0.35, 1] }}
                />
                <div className="yt-l3__tag">
                  <span className="yt-onair"><i aria-hidden="true" /> On air</span>
                  <span className="yt-eq" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
                  <span className="yt-tc" ref={tcRef} aria-hidden="true">00:00:00:00</span>
                  <span className="yt-l3__ch" aria-hidden="true">CH-01 · Swertz</span>
                </div>
                <div className="yt-l3__main">
                  <div className="yt-l3__avatar">
                    <div className="yt-logo">
                      <img src={swertzLogo} alt="Swertz channel logo" loading="lazy" />
                    </div>
                    <span className="yt-l3__ring" aria-hidden="true" />
                    <span className="yt-l3__live" aria-hidden="true">Live</span>
                  </div>
                  <div className="yt-l3__text">
                    <h3>Swertz — Pro Gaming &amp; Editing</h3>
                    <p>{about}</p>
                    {goal ? (
                      <div className="yt-goal" role="img" aria-label={`${compact.format(subs)} of the next ${compact.format(goal)} subscriber milestone`}>
                        <span className="yt-goal__bar"><i style={{ '--p': `${Math.min(100, (subs / goal) * 100).toFixed(1)}%` }} /></span>
                        <span className="yt-goal__label">{compact.format(subs)} / {compact.format(goal)} next milestone</span>
                      </div>
                    ) : null}
                  </div>
                  <div className="yt-l3__side">
                    {totals}
                    <div className="yt-l3__buttons">
                      {actions}
                      {soundButton}
                    </div>
                  </div>
                </div>
                <div className="yt-ticker" aria-hidden="true">
                  <span className="yt-ticker__tag">Latest</span>
                  <div className="yt-ticker__track">
                    {[0, 1].map((k) => (
                      <span key={k}>
                        {ticker.map((t, i) => (
                          <span key={i}>{t}<i>▸</i></span>
                        ))}
                      </span>
                    ))}
                  </div>
                </div>
              </motion.div>
            </div>
            {!pinned && <div className="yt-wrap yt-air__bay">{bay}</div>}
          </div>
        </div>
      ) : null}

      <div className="yt-wrap">
        {!use3d && head}

        {!use3d && (
          <motion.div className="yt-stage" ref={stageRef} style={{ clipPath: clip }}>
            <motion.div className="yt-stage__reel" style={{ scale: zoom }} aria-hidden="true">
              {calm ? (
                <img src={reelPoster} alt="" />
              ) : (
                <video ref={videoRef} src={reelSrc ?? undefined} poster={reelPoster} muted={!soundOn} playsInline loop preload="none" />
              )}
            </motion.div>
            <span className="yt-stage__shade" aria-hidden="true" />

            <div className="yt-stage__content">
              <div className="yt-logo">
                <img src={swertzLogo} alt="Swertz channel logo" loading="lazy" />
              </div>
              <div className="yt-about">
                <h3>Swertz — Pro Gaming &amp; Editing</h3>
                <p>{about}</p>
                {totals}
                {actions}
              </div>
            </div>

            {soundButton}
          </motion.div>
        )}

        <div className="yt-rows" ref={rowsRef}>
          <div className="yt-row">
            <h3 className="yt-row__head">
              <span>Latest videos</span>
              <a href={`${CHANNEL}/videos`} target="_blank" rel="noopener noreferrer">
                See all <Icon name="external" />
              </a>
            </h3>
            <ul className="yt-grid">
              {feed.videos.map((v, i) => (
                <VideoCard key={v.link} video={v} index={i} onPlay={setPlaying} />
              ))}
            </ul>
          </div>

          {feed.shorts.length > 0 && (
            <div className="yt-row">
              <h3 className="yt-row__head">
                <span>Latest Shorts</span>
                <a href={`${CHANNEL}/shorts`} target="_blank" rel="noopener noreferrer">
                  See all <Icon name="external" />
                </a>
              </h3>
              <ul className="yt-grid yt-grid--shorts">
                {feed.shorts.map((v, i) => (
                  <VideoCard key={v.link} video={v} index={i} onPlay={setPlaying} short />
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>{playing && <Player key="player" video={playing} onClose={closePlayer} />}</AnimatePresence>
    </section>
  )
}

export default Youtube
