import { useEffect, useMemo, useRef, useState } from 'react'
import { IconChevronDown } from '@/components/icons'

// A drop-down you can type into to narrow the list: for long lists (ranks, cost centres, rigs ...) where a plain <select> means scrolling.
// options: [{ value, label }]. onChange gets the value as a string ('' when cleared by choosing the blank entry).
// Arrow keys move, Enter picks, Esc closes; typing filters on any part of the label.
const BOX = 'flex h-9 w-full items-center justify-between rounded-lg border border-input bg-background px-2.5 text-left text-sm text-foreground outline-none focus:border-ring focus:ring-3 focus:ring-ring/50 disabled:opacity-60'

export default function SearchSelect({ value, onChange, options, disabled, blank = 'Select…', className = '' }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [active, setActive] = useState(0)
  const ref = useRef(null)
  const input = useRef(null)

  useEffect(() => {
    function onDocClick(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const shown = useMemo(() => {
    const q = text.trim().toLowerCase()
    const hits = q ? options.filter((o) => String(o.label).toLowerCase().includes(q)) : options
    return [{ value: '', label: blank, blank: true }, ...hits]
  }, [options, text, blank])

  const current = options.find((o) => String(o.value) === String(value ?? ''))

  function openIt() {
    if (disabled) return
    setText('')
    setActive(0)
    setOpen(true)
    setTimeout(() => input.current?.focus(), 0)
  }

  function pick(o) {
    onChange(String(o.value))
    setOpen(false)
  }

  function onKey(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(a + 1, shown.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      // with something typed, Enter takes the first match rather than the blank entry
      const o = shown[text.trim() && active === 0 ? 1 : active]
      if (o) pick(o)
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <div className={`relative min-w-0 ${className}`} ref={ref}>
      <button type="button" onClick={() => (open ? setOpen(false) : openIt())} disabled={disabled} className={BOX}>
        <span className={current ? 'truncate' : 'truncate text-muted-foreground'}>{current ? current.label : blank}</span>
        <IconChevronDown className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute top-full left-0 z-40 mt-1 w-full min-w-[220px] rounded-lg border border-border bg-popover p-2 shadow-lg">
          <input
            ref={input}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setActive(0)
            }}
            onKeyDown={onKey}
            placeholder="Type to search…"
            className="mb-1.5 h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm outline-none focus:border-ring"
          />
          <div className="max-h-56 overflow-y-auto" role="listbox">
            {shown.length === 1 && text.trim() && <div className="px-2 py-1.5 text-xs text-muted-foreground">Nothing matches “{text.trim()}”.</div>}
            {shown.map((o, i) => (
              <button
                type="button"
                key={`${o.blank ? 'blank' : o.value}`}
                role="option"
                aria-selected={String(o.value) === String(value ?? '')}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(o)}
                className={`block w-full truncate rounded-md px-2 py-1.5 text-left text-sm ${i === active ? 'bg-accent text-accent-foreground' : ''} ${o.blank ? 'text-muted-foreground' : ''} ${String(o.value) === String(value ?? '') && !o.blank ? 'font-semibold text-primary' : ''}`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
