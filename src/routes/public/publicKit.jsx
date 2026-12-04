import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Mail, ShieldCheck } from 'lucide-react'

// The building blocks the public pages share: the Seros hero (phones) and brand panel (laptops), the raised card, the code check, and the button styles. Colours are written
// out here on purpose, not taken from the app's theme tokens: these pages look the same whatever the visitor's own theme. (The candidate data-request page keeps its own copy.)

export const PRIMARY =
  'inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#2a5ca3] to-[#1a3f7a] px-6 text-base font-semibold text-white shadow-[0_10px_24px_-8px_rgba(26,63,122,0.75),inset_0_1px_0_rgba(255,255,255,0.18)] transition hover:brightness-110 focus-visible:ring-4 focus-visible:ring-[#2a93ad]/40 focus-visible:outline-none active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50'
export const SECONDARY =
  'inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-[#c7d5ea] bg-white px-5 text-base font-semibold text-[#1a3f7a] transition hover:bg-[#f3f6fc] focus-visible:ring-4 focus-visible:ring-[#2a93ad]/30 focus-visible:outline-none disabled:opacity-60'
export const FIELD =
  'w-full rounded-xl border border-[#c7d5ea] bg-white px-4 text-base text-[#0e224e] placeholder:text-[#98b0d7] shadow-[inset_0_1px_2px_rgba(14,34,78,0.05)] outline-none transition focus:border-[#2a93ad] focus:ring-4 focus:ring-[#2a93ad]/20 aria-[invalid=true]:border-red-400 aria-[invalid=true]:focus:ring-red-400/20'

// Phones: one slim navy bar (small logo mark and the page name). No photo, no gradient and no big heading, so the first screen is the letter, and a low-end phone has almost
// nothing to download (the mark is 16 KB). `title` / `sub` / `small` are kept as props so callers do not change; the laptop panel shows them.
export function MobileHero({ eyebrow = 'Seros HR' }) {
  return (
    <header className="flex items-center gap-3 bg-[#0f2a5c] px-4 py-2.5 lg:hidden">
      <img src="/branding/seros-mark.png" alt="" width="28" height="28" className="h-7 w-7 rounded-md bg-white p-0.5" />
      <span className="text-sm font-bold tracking-wide text-white">Seros</span>
      <span className="ml-auto text-xs font-medium text-white/75">{eyebrow}</span>
    </header>
  )
}

export function BrandPanel({ eyebrow = 'Seros HR', title, sub, points = [] }) {
  return (
    <aside className="relative isolate hidden overflow-hidden bg-[#091535] lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:justify-between lg:px-12 lg:py-10 xl:px-16">
      <img src="/branding/login-bg.jpg" alt="" className="absolute inset-0 -z-10 h-full w-full object-cover object-[60%_50%]" />
      <div className="absolute inset-0 -z-10" style={{ background: 'linear-gradient(180deg, rgba(9,21,53,0.55) 0%, rgba(9,21,53,0.72) 45%, rgba(9,21,53,0.95) 100%)' }} />
      <div className="self-start rounded-2xl bg-white px-6 py-3 shadow-[0_14px_40px_-12px_rgba(0,0,0,0.6)]">
        <img src="/branding/seros-logo.png" alt="Seros" className="h-11 w-auto xl:h-12" style={{ clipPath: 'inset(0 1.2% 0 0)' }} />
      </div>
      <div>
        <p className="text-[11px] font-bold tracking-[0.3em] text-[#8fd3e4] uppercase">{eyebrow}</p>
        <h2 className="mt-3 text-3xl leading-tight font-extrabold tracking-tight text-white xl:text-4xl">{title}</h2>
        {sub && <p className="mt-3 max-w-sm text-base text-white/75">{sub}</p>}
        <ul className="mt-9 flex max-w-sm flex-col gap-4">
          {points.map(([Icon, t, s]) => (
            <li key={t} className="flex items-start gap-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#8fd3e4] ring-1 ring-white/15 backdrop-blur">
                <Icon className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-semibold text-white">{t}</span>
                <span className="block text-xs text-white/65">{s}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-[11px] tracking-wide text-white/45">© Seros · All rights reserved</p>
    </aside>
  )
}

export function Card({ children }) {
  return (
    <div className="relative overflow-hidden rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#c7d5ea]/70 sm:p-8 sm:shadow-[0_30px_70px_-20px_rgba(9,21,53,0.45)] lg:rounded-3xl lg:p-10">
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#00988a] via-[#2a93ad] to-[#1a3f7a]" />
      {children}
    </div>
  )
}

const CODE_MINUTES = 10

// The e-mailed code check. `call` is the public page's own API function (endpoints send-code and verify); `onSession(session)` gets the signed form session.
export function VerifyPanel({ call, token, masked, onSession, compact, intro = 'Let\'s make sure it\'s you' }) {
  const [sent, setSent] = useState(false)
  const [digits, setDigits] = useState(Array(6).fill(''))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [wait, setWait] = useState(0)
  const [left, setLeft] = useState(0)
  const boxes = useRef([])
  const digitsRef = useRef(Array(6).fill(''))
  const putDigits = (list) => {
    digitsRef.current = list
    setDigits(list)
  }

  useEffect(() => {
    if (!sent) return undefined
    const t = setInterval(() => {
      setLeft((s) => Math.max(0, s - 1))
      setWait((w) => Math.max(0, w - 1))
    }, 1000)
    return () => clearInterval(t)
  }, [sent])

  async function send() {
    setBusy(true)
    setMsg('')
    const r = await call('send-code', { token })
    setBusy(false)
    if (r.ok) {
      setSent(true)
      putDigits(Array(6).fill(''))
      setLeft(CODE_MINUTES * 60)
      setWait(30)
      setTimeout(() => boxes.current[0]?.focus(), 50)
    } else setMsg(r.data.message || r.data.error || "Couldn't send the code.")
  }

  async function verify(list) {
    const code = list.join('')
    if (code.length < 6) return setMsg('Enter all 6 digits.')
    setBusy(true)
    setMsg('')
    const r = await call('verify', { token, code })
    setBusy(false)
    if (r.ok) return onSession(r.data.session)
    setMsg(r.data.message || "That didn't work. Try again.")
    if (r.data.error === 'wrong') setTimeout(() => boxes.current[5]?.focus(), 50) // a wrong code stays valid: the digits stay so one can be fixed
  }

  function type(i, raw) {
    const ch = raw.replace(/\D/g, '').slice(-1)
    const next = digitsRef.current.slice()
    next[i] = ch
    putDigits(next)
    setMsg('')
    if (ch && i < 5) boxes.current[i + 1]?.focus()
    if (ch && next.every(Boolean)) verify(next)
  }

  function key(i, e) {
    if (e.key === 'Backspace' && !digitsRef.current[i] && i > 0) {
      const next = digitsRef.current.slice()
      next[i - 1] = ''
      putDigits(next)
      boxes.current[i - 1]?.focus()
    } else if (e.key === 'ArrowLeft' && i > 0) boxes.current[i - 1]?.focus()
    else if (e.key === 'ArrowRight' && i < 5) boxes.current[i + 1]?.focus()
  }

  function paste(e) {
    const text = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    if (!text) return
    e.preventDefault()
    const next = Array(6).fill('')
    text.split('').forEach((c, i) => (next[i] = c))
    putDigits(next)
    boxes.current[Math.min(text.length, 5)]?.focus()
    if (text.length === 6) verify(next)
  }

  const mm = String(Math.floor(left / 60))
  const ss = String(left % 60).padStart(2, '0')

  return (
    <div className="flex flex-col items-center gap-5 text-center">
      {!compact && (
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#00988a] to-[#1a3f7a] text-white shadow-[0_12px_28px_-10px_rgba(0,152,138,0.7)]">
          <ShieldCheck className="h-8 w-8" />
        </div>
      )}
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#091535]">{compact ? "Confirm it's you again" : intro}</h1>
        <p className="mt-2 text-sm text-[#626978]">{sent ? 'We emailed a 6-digit code to' : 'For your security we will email you a 6-digit code at'}</p>
        <p className="mt-2 inline-flex items-center gap-2 rounded-full border border-[#c7d5ea] bg-[#f3f6fc] px-4 py-1.5 text-sm font-semibold text-[#143167]">
          <Mail className="h-4 w-4 text-[#2a93ad]" /> {masked}
        </p>
      </div>

      {!sent ? (
        <button type="button" className={`${PRIMARY} w-full`} onClick={send} disabled={busy}>
          {busy ? 'Sending…' : 'Send me the code'}
        </button>
      ) : (
        <div className="flex w-full flex-col items-center gap-4">
          <div className="flex justify-center gap-2 sm:gap-3" onPaste={paste}>
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => (boxes.current[i] = el)}
                value={d}
                onChange={(e) => type(i, e.target.value)}
                onKeyDown={(e) => key(i, e)}
                onFocus={(e) => e.target.select()}
                inputMode="numeric"
                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                aria-label={`Digit ${i + 1}`}
                disabled={busy}
                aria-invalid={Boolean(msg)}
                className={`h-[60px] w-11 rounded-xl border-2 text-center text-2xl font-bold text-[#091535] outline-none transition sm:h-16 sm:w-[52px] ${
                  msg ? 'border-red-300 bg-red-50' : d ? 'border-[#1a3f7a] bg-[#f3f6fc]' : 'border-[#c7d5ea] bg-white'
                } focus:border-[#2a93ad] focus:ring-4 focus:ring-[#2a93ad]/20`}
              />
            ))}
          </div>
          <p className="text-xs text-[#626978]">{left > 0 ? `The same code works for ${mm}:${ss} more. A wrong digit can be corrected.` : 'This code has expired. Ask for a new one.'}</p>
          <button type="button" className={`${PRIMARY} w-full`} disabled={busy || digits.some((d) => !d)} onClick={() => verify(digits)}>
            {busy ? 'Checking…' : 'Continue'}
          </button>
          <button type="button" onClick={send} disabled={busy || wait > 0} className="text-sm font-medium text-[#1a3f7a] underline underline-offset-4 disabled:no-underline disabled:opacity-50">
            {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
          </button>
          <p className="text-xs text-[#858c9a]">Not in your inbox? Look in your spam folder.</p>
        </div>
      )}
      {msg && (
        <p role="alert" className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" /> {msg}
        </p>
      )}
    </div>
  )
}
