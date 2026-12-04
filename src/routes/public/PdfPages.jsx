import { useEffect, useRef, useState } from 'react'
import * as pdfjs from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { Minus, Plus } from 'lucide-react'

// Draws a PDF page by page on canvases, so the letter reads the same on every phone and computer (an inline PDF shows only its first page on many phones). Loaded only
// by the public offer page. `zoom` (1 to 2.5) widens the pages; the box scrolls sideways when they are wider than the screen.
pdfjs.GlobalWorkerOptions.workerSrc = workerSrc

const STEPS = [1, 1.5, 2, 2.5]

export default function PdfPages({ blob }) {
  const box = useRef(null)
  const holder = useRef(null)
  const [zoom, setZoom] = useState(1)
  const [pages, setPages] = useState(0)
  const [failed, setFailed] = useState(false)
  const [width, setWidth] = useState(0)
  const docRef = useRef(null)

  useEffect(() => {
    let alive = true
    blob.arrayBuffer().then((buf) => pdfjs.getDocument({ data: buf }).promise).then((doc) => {
      if (!alive) return
      docRef.current = doc
      setPages(doc.numPages)
    }).catch(() => alive && setFailed(true))
    return () => {
      alive = false
      docRef.current?.destroy()
      docRef.current = null
    }
  }, [blob])

  useEffect(() => {
    const el = box.current
    if (!el) return undefined
    const read = () => setWidth(el.clientWidth)
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const doc = docRef.current
    if (!doc || !pages || !width || !holder.current) return undefined
    let alive = true
    const css = Math.round(Math.max(width - 16, 0) * zoom) // 16 = the box's own padding
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
    ;(async () => {
      for (let n = 1; n <= pages && alive; n += 1) {
        const page = await doc.getPage(n)
        const base = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: (css / base.width) * dpr })
        const canvas = holder.current?.children[n - 1]
        if (!canvas || !alive) return
        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
        canvas.style.width = `${css}px`
        canvas.style.height = `${Math.floor((viewport.height / viewport.width) * css)}px`
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise
      }
    })().catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [pages, width, zoom])

  if (failed) return <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">The letter could not be shown here. Use Download to open it.</p>

  const at = STEPS.indexOf(zoom)
  return (
    <div>
      <div className="mb-2 flex items-center justify-end gap-2 text-xs text-[#626978]">
        <span>Text too small?</span>
        <button type="button" aria-label="Zoom out" disabled={at <= 0} onClick={() => setZoom(STEPS[at - 1])} className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#c7d5ea] bg-white text-[#1a3f7a] disabled:opacity-40">
          <Minus className="h-4 w-4" />
        </button>
        <span className="w-10 text-center font-semibold text-[#143167]">{Math.round(zoom * 100)}%</span>
        <button type="button" aria-label="Zoom in" disabled={at >= STEPS.length - 1} onClick={() => setZoom(STEPS[at + 1])} className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#c7d5ea] bg-white text-[#1a3f7a] disabled:opacity-40">
          <Plus className="h-4 w-4" />
        </button>
      </div>
      <div ref={box} className="max-h-[68vh] overflow-auto rounded-xl border border-[#c7d5ea] bg-[#eef2f9] p-2">
        {!pages && <p className="py-16 text-center text-sm text-[#626978]">Opening your letter…</p>}
        <div ref={holder} className="flex flex-col gap-3" style={{ width: Math.round(Math.max(width - 16, 0) * zoom) || undefined }}>
          {Array.from({ length: pages }, (_, i) => (
            <canvas key={i} aria-label={`Offer letter, page ${i + 1} of ${pages}`} className="block bg-white shadow-sm" />
          ))}
        </div>
      </div>
    </div>
  )
}
