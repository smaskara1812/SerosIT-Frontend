import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { canvasScale, lowPowerDevice } from '@/lib/perf'
import { DEFAULT_LOOK } from '@/lib/seroOutfit'

const Sero = lazy(() => import('@/components/sero/Sero'))

// The birthday celebration, about eight seconds of show and then a quiet card that waits to be closed (it also closes itself after a while):
//   a spotlight that slowly turns behind the card, fireworks that rise and burst over the card, confetti cannons from both corners,
//   a shower of confetti, balloons floating up, gold sparkles twinkling, and a navy-and-gold card with Sero in a party hat.
// All plain shapes on one canvas, so there is nothing to download. With reduced motion there is only the still card.
const CONFETTI = ['#ffd24a', '#ff5ea8', '#5aa9ff', '#4ade80', '#a78bfa', '#ff8a3d', '#ffffff']
const FIREWORK = [['#ffd24a', '#fff1b8'], ['#ff5ea8', '#ffd1e6'], ['#5aa9ff', '#cfe6ff'], ['#4ade80', '#d4ffe4'], ['#a78bfa', '#e6dcff'], ['#ff8a3d', '#ffe0c7']]
const PARTY_LOOK = { ...DEFAULT_LOOK, head: { style: 'party', color: '#ff5ea8' } }
const SHOW_S = 8
const AUTO_CLOSE_MS = 18000
const TAU = Math.PI * 2
const rnd = (a, b) => a + Math.random() * (b - a)
const pick = (list) => list[Math.floor(Math.random() * list.length)]

function star(ctx, x, y, r) {
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2
    const rr = i % 2 ? r * 0.22 : r
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
  }
  ctx.closePath()
  ctx.fill()
}

function runShow(canvas, still) {
  if (still) return () => {}
  const ctx = canvas.getContext('2d')
  const scale = canvasScale()
  const low = lowPowerDevice()
  let W = 0
  let H = 0
  const size = () => {
    W = window.innerWidth
    H = window.innerHeight
    canvas.width = W * scale
    canvas.height = H * scale
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
  }
  size()
  window.addEventListener('resize', size)

  const bits = []
  const balloons = []
  const rockets = []
  const sparks = []
  const glints = []
  const per = low ? 0.5 : 1

  const cannon = (fromLeft, n) => {
    for (let i = 0; i < n; i++) {
      const a = fromLeft ? rnd(-1.35, -0.8) : rnd(-2.34, -1.8)
      const sp = rnd(560, 1050)
      bits.push({ x: fromLeft ? -6 : W + 6, y: H + 6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: rnd(0, TAU), spin: rnd(-9, 9), flip: rnd(0, TAU), fs: rnd(4, 12), w: rnd(6, 10), h: rnd(10, 16), c: pick(CONFETTI), t: 0, max: rnd(3.2, 4.8) })
    }
  }
  const shower = (n) => {
    for (let i = 0; i < n; i++) bits.push({ x: rnd(0, W), y: -12, vx: rnd(-40, 40), vy: rnd(60, 220), rot: rnd(0, TAU), spin: rnd(-6, 6), flip: rnd(0, TAU), fs: rnd(3, 9), w: rnd(6, 10), h: rnd(10, 15), c: pick(CONFETTI), t: 0, max: rnd(3.5, 5.5) })
  }
  const balloon = () => balloons.push({ x: rnd(0.06, 0.94) * W, y: H + 60, vy: rnd(70, 130), sway: rnd(0.8, 1.8), ph: rnd(0, TAU), r: rnd(20, 30), c: pick(CONFETTI.slice(0, 6)), t: 0 })
  // A rocket climbs to a point in the upper part of the screen, then bursts into a ring of sparks (some bursts are doubled, some are hearts of gold).
  const rocket = (x, y, palette) => rockets.push({ x: x * W + rnd(-30, 30), y: H + 10, ty: y * H, vy: -rnd(620, 760), palette, trail: [] })
  const burst = (r) => {
    const n = Math.round((low ? 42 : 76) * rnd(0.9, 1.2))
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rnd(-0.05, 0.05)
      const sp = rnd(120, 300) * (i % 2 ? 0.62 : 1)
      sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, c: r.palette[i % 5 === 0 ? 1 : 0], t: 0, max: rnd(1.1, 1.8) })
    }
    for (let i = 0; i < 10; i++) glints.push({ x: r.x + rnd(-60, 60), y: r.y + rnd(-60, 60), t: 0, max: rnd(0.5, 1), r: rnd(5, 11) })
  }

  const fired = new Set()
  const fire = (key, at, t, fn) => { if (t >= at && !fired.has(key)) { fired.add(key); fn() } }
  const plan = [[0.9, 0.22, 0.2], [1.5, 0.78, 0.26], [2.2, 0.5, 0.14], [3.0, 0.2, 0.34], [3.5, 0.82, 0.36], [4.3, 0.36, 0.18], [4.8, 0.66, 0.2], [5.6, 0.5, 0.12]]
  let start = 0
  let last = 0
  let raf = 0
  let nextGlint = 0
  const frame = (now) => {
    if (!start) start = last = now
    const t = (now - start) / 1000
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    fire('c1', 0.2, t, () => { cannon(true, 60 * per); cannon(false, 60 * per) })
    fire('s1', 1.0, t, () => shower(70 * per))
    fire('c2', 3.1, t, () => { cannon(true, 50 * per); cannon(false, 50 * per) })
    fire('s2', 4.4, t, () => shower(70 * per))
    fire('c3', 5.9, t, () => { cannon(true, 70 * per); cannon(false, 70 * per); shower(60 * per) })
    plan.forEach(([at, x, y], i) => fire(`r${i}`, at, t, () => rocket(x, y, FIREWORK[i % FIREWORK.length])))
    for (let i = 0; i < 9; i++) fire(`b${i}`, 0.4 + i * 0.5, t, balloon)
    if (t > 0.6 && t < SHOW_S + 2 && t > nextGlint) {
      nextGlint = t + (low ? 0.16 : 0.07)
      glints.push({ x: rnd(0, W), y: rnd(0, H * 0.8), t: 0, max: rnd(0.7, 1.3), r: rnd(4, 10) })
    }

    ctx.clearRect(0, 0, W, H)
    // balloons, behind everything else
    for (let i = balloons.length - 1; i >= 0; i--) {
      const b = balloons[i]
      b.t += dt
      b.y -= b.vy * dt
      const x = b.x + Math.sin(b.t * b.sway + b.ph) * 18
      if (b.y < -90) { balloons.splice(i, 1); continue }
      ctx.strokeStyle = 'rgba(255,255,255,.5)'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.moveTo(x, b.y + b.r * 1.25)
      ctx.lineTo(x + Math.sin(b.t * 2 + b.ph) * 4, b.y + b.r * 3.2)
      ctx.stroke()
      ctx.fillStyle = b.c
      ctx.beginPath()
      ctx.ellipse(x, b.y, b.r * 0.82, b.r, 0, 0, TAU)
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,.35)'
      ctx.beginPath()
      ctx.ellipse(x - b.r * 0.3, b.y - b.r * 0.35, b.r * 0.18, b.r * 0.3, 0.5, 0, TAU)
      ctx.fill()
    }
    // fireworks add light, so they are drawn with the "lighter" blend
    ctx.globalCompositeOperation = 'lighter'
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i]
      r.y += r.vy * dt
      r.vy *= 1 - 0.35 * dt
      r.trail.push([r.x, r.y])
      if (r.trail.length > 12) r.trail.shift()
      r.trail.forEach(([x, y], k) => {
        ctx.fillStyle = `rgba(255,230,160,${(k / r.trail.length) * 0.7})`
        ctx.fillRect(x - 1.5, y, 3, 3)
      })
      if (r.y <= r.ty) { burst(r); rockets.splice(i, 1) }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]
      s.t += dt
      if (s.t > s.max) { sparks.splice(i, 1); continue }
      s.vy += 150 * dt
      s.vx *= 1 - 1.4 * dt
      s.vy *= 1 - 1.4 * dt
      const px = s.x
      const py = s.y
      s.x += s.vx * dt
      s.y += s.vy * dt
      const k = 1 - s.t / s.max
      ctx.strokeStyle = s.c
      ctx.globalAlpha = k
      ctx.lineWidth = 2.2 * k + 0.6
      ctx.beginPath()
      ctx.moveTo(px, py)
      ctx.lineTo(s.x, s.y)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    for (let i = glints.length - 1; i >= 0; i--) {
      const g = glints[i]
      g.t += dt
      if (g.t > g.max) { glints.splice(i, 1); continue }
      const k = Math.sin((g.t / g.max) * Math.PI)
      ctx.fillStyle = `rgba(255,236,170,${0.9 * k})`
      star(ctx, g.x, g.y, g.r * (0.4 + k))
    }
    ctx.globalCompositeOperation = 'source-over'
    for (let i = bits.length - 1; i >= 0; i--) {
      const p = bits[i]
      p.t += dt
      p.vy += 760 * dt
      p.vx *= 1 - 0.9 * dt
      p.vy *= 1 - 0.55 * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.rot += p.spin * dt
      p.flip += p.fs * dt
      if (p.t > p.max || p.y > H + 30) { bits.splice(i, 1); continue }
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      ctx.globalAlpha = Math.min(1, (p.max - p.t) * 1.5)
      ctx.scale(1, Math.cos(p.flip))
      ctx.fillStyle = p.c
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h)
      ctx.restore()
    }
    const busy = bits.length || balloons.length || rockets.length || sparks.length
    if (t < SHOW_S || busy) raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)
  return () => {
    cancelAnimationFrame(raf)
    window.removeEventListener('resize', size)
  }
}

const TITLE = 'Happy Birthday,'

export default function BirthdayGreeting({ name, onClose }) {
  const canvas = useRef(null)
  const sero = useRef(null)
  const [still] = useState(() => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches))

  useEffect(() => (canvas.current ? runShow(canvas.current, still) : undefined), [still])
  useEffect(() => {
    const id = setTimeout(onClose, AUTO_CLOSE_MS)
    const esc = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => {
      clearTimeout(id)
      window.removeEventListener('keydown', esc)
    }
  }, [onClose])
  // Sero cheers with the first cannons, jumps with the second, then waves.
  useEffect(() => {
    if (still) return undefined
    const ids = [setTimeout(() => sero.current?.play?.('celebrate'), 600), setTimeout(() => sero.current?.play?.('jump'), 3300), setTimeout(() => sero.current?.play?.('celebrate'), 6000), setTimeout(() => sero.current?.play?.('wave'), 8600)]
    return () => ids.forEach(clearTimeout)
  }, [still])

  return (
    <div role="dialog" aria-modal="true" aria-label={`Happy birthday ${name}`} className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden p-4 motion-safe:animate-[bd-fade_.6s_ease-out]" style={{ background: 'radial-gradient(ellipse at 50% 45%, rgba(26,63,122,.88) 0%, rgba(10,24,58,.94) 70%)' }}>
      <style>{`
        @keyframes bd-fade{from{opacity:0}to{opacity:1}}
        @keyframes bd-rise{0%{opacity:0;transform:translateY(40px) scale(.9)}65%{transform:translateY(-6px) scale(1.015)}100%{opacity:1;transform:none}}
        @keyframes bd-letter{0%{opacity:0;transform:translateY(.6em) scale(.7)}60%{transform:translateY(-.08em) scale(1.06)}100%{opacity:1;transform:none}}
        @keyframes bd-shine{0%{background-position:-200% 0}100%{background-position:200% 0}}
        @keyframes bd-spin{to{transform:rotate(360deg)}}
        @keyframes bd-glow{0%,100%{opacity:.55}50%{opacity:.9}}
      `}</style>
      {/* the spotlight: soft rays turning slowly behind the card */}
      <div aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 h-[170vmax] w-[170vmax] -translate-x-1/2 -translate-y-1/2 motion-safe:animate-[bd-spin_60s_linear_infinite]" style={{ background: 'repeating-conic-gradient(from 0deg, rgba(255,214,102,.16) 0deg 7deg, transparent 7deg 22deg)', WebkitMaskImage: 'radial-gradient(circle, #000 0%, transparent 55%)', maskImage: 'radial-gradient(circle, #000 0%, transparent 55%)' }} />
      <div aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 h-[60vmin] w-[60vmin] -translate-x-1/2 -translate-y-1/2 rounded-full motion-safe:animate-[bd-glow_3s_ease-in-out_infinite]" style={{ background: 'radial-gradient(circle, rgba(255,205,90,.35), transparent 65%)' }} />
      <canvas ref={canvas} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />

      <div className="relative w-full max-w-lg rounded-[28px] p-[2px] shadow-[0_30px_90px_rgba(0,0,0,.55)] motion-safe:animate-[bd-rise_.9s_.2s_cubic-bezier(.2,.9,.3,1.1)_both]" style={{ background: 'linear-gradient(135deg,#ffe9a3,#d99a1c 35%,#fff1c2 55%,#c98a14)' }}>
        <div className="relative overflow-hidden rounded-[26px] px-8 pt-6 pb-8 text-center" style={{ background: 'linear-gradient(165deg,#1d4590 0%,#142f66 55%,#0e2250 100%)' }}>
          <div aria-hidden className="pointer-events-none absolute -top-24 left-1/2 h-56 w-[120%] -translate-x-1/2 rounded-full opacity-60" style={{ background: 'radial-gradient(ellipse, rgba(255,214,102,.45), transparent 65%)' }} />
          <button type="button" onClick={onClose} aria-label="Close" className="absolute top-3 right-3 z-10 rounded-full p-1.5 text-white/70 hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white">
            <X className="h-4 w-4" />
          </button>
          <div className="relative mx-auto flex h-44 items-end justify-center">
            <Suspense fallback={null}>
              <Sero ref={sero} size={160} expression="happy" outfit={{ look: PARTY_LOOK }} />
            </Suspense>
          </div>
          <p className="relative mt-2 text-[11px] font-bold tracking-[0.35em] text-amber-200/90 uppercase">Today is your day</p>
          <h2 className="relative mt-2 text-4xl leading-[1.1] font-extrabold text-white" aria-label={`Happy Birthday, ${name}!`}>
            <span aria-hidden>
              {TITLE.split('').map((ch, i) => (
                <span key={i} className="inline-block whitespace-pre motion-safe:animate-[bd-letter_.55s_both]" style={{ animationDelay: `${0.75 + i * 0.045}s` }}>{ch}</span>
              ))}
            </span>
            <br />
            <span aria-hidden className="inline-block bg-[linear-gradient(100deg,#ffd76a,#fff6d6,#ffb938,#ffd76a)] bg-[length:200%_100%] bg-clip-text pb-1 text-5xl text-transparent motion-safe:animate-[bd-letter_.7s_1.5s_both,bd-shine_3.5s_2.2s_linear_infinite]">
              {name}!
            </span>
          </h2>
          <p className="relative mt-3 text-sm text-white/75 motion-safe:animate-[bd-fade_.8s_2.1s_both]">Wishing you a wonderful year ahead from all of us at Seros.</p>
          <button type="button" onClick={onClose} className="relative mt-6 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 px-7 py-2.5 text-sm font-bold text-[#0e2250] shadow-lg hover:from-amber-200 hover:to-amber-400 focus-visible:ring-2 focus-visible:ring-white motion-safe:animate-[bd-fade_.8s_2.4s_both]">
            Thank you!
          </button>
        </div>
      </div>
    </div>
  )
}
