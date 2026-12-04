import { useCallback, useEffect, useRef, useState } from 'react'
import { Eraser } from 'lucide-react'

// A box to sign in with a finger, a stylus or a mouse. The strokes are kept as fractions of the box, so rotating the phone or resizing the window redraws the same
// signature instead of wiping it. `onChange(dataUrl)` gets a transparent PNG of the signature, or '' while the box is empty or holds only a dot.
const INK = '#0e224e'
const HEIGHT = 190
const EXPORT_WIDTH = 800

function paint(ctx, strokes, w, h, line) {
  ctx.clearRect(0, 0, w, h)
  ctx.strokeStyle = INK
  ctx.fillStyle = INK
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = line
  for (const s of strokes) {
    if (s.length === 1) {
      ctx.beginPath()
      ctx.arc(s[0].x * w, s[0].y * h, line / 2, 0, Math.PI * 2)
      ctx.fill()
      continue
    }
    ctx.beginPath()
    ctx.moveTo(s[0].x * w, s[0].y * h)
    for (let i = 1; i < s.length - 1; i += 1) {
      const mx = ((s[i].x + s[i + 1].x) / 2) * w
      const my = ((s[i].y + s[i + 1].y) / 2) * h
      ctx.quadraticCurveTo(s[i].x * w, s[i].y * h, mx, my)
    }
    const last = s[s.length - 1]
    ctx.lineTo(last.x * w, last.y * h)
    ctx.stroke()
  }
}

function isSignature(strokes) {
  const pts = strokes.flat()
  if (pts.length < 8) return false
  const xs = pts.map((p) => p.x)
  return Math.max(...xs) - Math.min(...xs) > 0.08 // wider than a dot or a tap
}

export default function SignaturePad({ onChange, disabled }) {
  const wrap = useRef(null)
  const canvas = useRef(null)
  const strokes = useRef([])
  const drawing = useRef(false)
  const size = useRef({ w: 0, h: HEIGHT })
  const [empty, setEmpty] = useState(true)

  const redraw = useCallback(() => {
    const c = canvas.current
    if (!c) return
    const dpr = window.devicePixelRatio || 1
    const ctx = c.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    paint(ctx, strokes.current, size.current.w, size.current.h, 3)
  }, [])

  useEffect(() => {
    const el = wrap.current
    const fit = () => {
      const w = el.clientWidth
      const dpr = window.devicePixelRatio || 1
      size.current = { w, h: HEIGHT }
      canvas.current.width = Math.floor(w * dpr)
      canvas.current.height = Math.floor(HEIGHT * dpr)
      canvas.current.style.width = `${w}px`
      canvas.current.style.height = `${HEIGHT}px`
      redraw()
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [redraw])

  function emit() {
    const ok = isSignature(strokes.current)
    setEmpty(strokes.current.length === 0)
    if (!ok) return onChange('')
    const out = document.createElement('canvas')
    const w = EXPORT_WIDTH
    const h = Math.round((EXPORT_WIDTH * size.current.h) / size.current.w)
    out.width = w
    out.height = h
    paint(out.getContext('2d'), strokes.current, w, h, 5)
    onChange(out.toDataURL('image/png'))
  }

  function point(e) {
    const r = canvas.current.getBoundingClientRect()
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
  }

  function down(e) {
    if (disabled) return
    e.preventDefault()
    canvas.current.setPointerCapture(e.pointerId)
    drawing.current = true
    strokes.current.push([point(e)])
    setEmpty(false)
    redraw()
  }

  function move(e) {
    if (!drawing.current) return
    e.preventDefault()
    const s = strokes.current[strokes.current.length - 1]
    s.push(point(e))
    redraw()
  }

  function up() {
    if (!drawing.current) return
    drawing.current = false
    emit()
  }

  function clear() {
    strokes.current = []
    redraw()
    setEmpty(true)
    onChange('')
  }

  return (
    <div>
      <div ref={wrap} className="relative overflow-hidden rounded-xl border-2 border-dashed border-[#9db6df] bg-white">
        <canvas
          ref={canvas}
          aria-label="Signature box. Sign here with your finger or mouse."
          className="block cursor-crosshair"
          style={{ touchAction: 'none' }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        />
        {empty && <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm font-medium text-[#98b0d7] select-none">Sign here with your finger or mouse</span>}
        <span className="pointer-events-none absolute right-6 bottom-12 left-6 border-b border-[#dbe4f3]" />
      </div>
      <button type="button" onClick={clear} disabled={empty || disabled} className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-[#1a3f7a] hover:bg-[#f3f6fc] disabled:opacity-40">
        <Eraser className="h-4 w-4" /> Clear and sign again
      </button>
    </div>
  )
}
