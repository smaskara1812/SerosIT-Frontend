import { lazy, Suspense, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { call, letterPdf } from '@/lib/offerApi'
import { AlertCircle, ArrowLeft, ArrowRight, Check, Clock, Download, FileText, Lock, Mail, PenLine, ShieldCheck } from 'lucide-react'
import { BrandPanel, Card, FIELD, MobileHero, PRIMARY, SECONDARY, VerifyPanel } from './publicKit'
import SignaturePad from './SignaturePad'

const PdfPages = lazy(() => import('./PdfPages'))

// The public offer letter page: a link in the e-mail, a code sent to the same address, then the applicant reads his letter, reads the Most Important Terms and Conditions,
// signs in a box, ticks that he accepts and presses "Acknowledge and accept offer". Or he declines. Built for phones first. See backend hr/offer_acceptance.py.

const dmy = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '')

const CLOSED = {
  accepted: ['You have already accepted this offer', 'Your acceptance was recorded, and a copy was emailed to you. There is nothing more to do here.'],
  declined: ['You have already replied to this offer', 'Your reply was recorded. If you changed your mind, please contact our HR team.'],
  expired: ['This link has expired', 'Please ask our HR team to send you a new link.'],
  cancelled: ['This link is not active any more', 'Our HR team may have sent you a newer mail, or the offer has changed. Please ask them to send you a new link.'],
}

function Notice({ icon: Icon, tone = 'blue', title, children }) {
  const tones = { blue: 'bg-[#f3f6fc] text-[#1a3f7a]', red: 'bg-red-50 text-red-600', green: 'bg-[#ebfaf9] text-[#008077]' }
  return (
    <div className="py-6 text-center">
      <div className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl ${tones[tone]}`}>
        <Icon className="h-7 w-7" />
      </div>
      <h1 className="mb-2 text-xl font-extrabold text-[#091535]">{title}</h1>
      <p className="mx-auto max-w-sm text-sm text-[#626978]">{children}</p>
    </div>
  )
}

function Steps({ at }) {
  return (
    <ol className="mb-4 flex items-center gap-2 text-xs font-semibold sm:mb-6">
      {['Read your letter', 'Sign and accept'].map((t, i) => (
        <li key={t} className="flex flex-1 items-center gap-2">
          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${i < at ? 'bg-[#00988a] text-white' : i === at ? 'bg-[#1a3f7a] text-white' : 'bg-[#e4ebf6] text-[#626978]'}`}>
            {i < at ? <Check className="h-4 w-4" /> : i + 1}
          </span>
          <span className={i === at ? 'text-[#091535]' : 'text-[#626978]'}>{t}</span>
          {i === 0 && <span className="h-px flex-1 bg-[#d5dfef]" />}
        </li>
      ))}
    </ol>
  )
}

export default function OfferPage({ preview = false }) {
  const { token } = useParams()
  const [phase, setPhase] = useState(preview ? 'read' : 'loading') // loading | error | invalid | closed | locked | verify | read | accepted | declined
  const [closed, setClosed] = useState('cancelled')
  const [info, setInfo] = useState(preview ? { name: 'Applicant', email_masked: '' } : null)
  const [session, setSession] = useState('')
  const [data, setData] = useState(null) // what the page shows after the code: name, designation, terms
  const [blob, setBlob] = useState(null)
  const [pdfUrl, setPdfUrl] = useState('')
  const [step, setStep] = useState(0)
  const [agree, setAgree] = useState(false)
  const [name, setName] = useState('')
  const [sig, setSig] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [declining, setDeclining] = useState(false)
  const [reason, setReason] = useState('')
  const [mailed, setMailed] = useState(false) // the confirmation mail went out
  const [reverify, setReverify] = useState(false) // the session ended while the person was reading: ask for the code again, keep what was typed

  useEffect(() => {
    document.title = 'Your offer letter · Seros'
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex'
    document.head.appendChild(meta)
    if (preview) {
      call('terms').then((r) => r.ok && setData({ name: 'Applicant', designation: 'Drilling Supervisor', date_of_joining: '2026-12-15', ...r.data }))
      return () => meta.remove()
    }
    let alive = true
    call('start', { token }).then((r) => {
      if (!alive) return
      if (!r.ok) return setPhase(r.status === 404 ? 'invalid' : 'error')
      if (r.data.closed) {
        setClosed(r.data.closed)
        return setPhase('closed')
      }
      setInfo(r.data)
      setPhase(r.data.locked ? 'locked' : 'verify')
    })
    return () => {
      alive = false
      meta.remove()
    }
  }, [token, preview])

  useEffect(() => () => pdfUrl && URL.revokeObjectURL(pdfUrl), [pdfUrl])

  async function enter(s) {
    setSession(s)
    setReverify(false)
    if (data) return // came back after the session ended: the letter and the form stay as they were
    const [load, pdf] = await Promise.all([call('load', { token, session: s }), letterPdf(token, s)])
    if (!load.ok) return setPhase(load.status === 404 ? 'invalid' : 'error')
    setData(load.data)
    if (pdf.ok) {
      setBlob(pdf.blob)
      setPdfUrl(URL.createObjectURL(pdf.blob))
    }
    setPhase('read')
  }

  async function answer(endpoint, body) {
    setBusy(true)
    setErr('')
    const r = await call(endpoint, { token, session, ...body })
    setBusy(false)
    if (r.ok) {
      setMailed(Boolean(r.data.confirmation_sent))
      return setPhase(endpoint === 'accept' ? 'accepted' : 'declined')
    }
    if (r.status === 401) return setReverify(true)
    if (r.status === 404) {
      setClosed('cancelled')
      return setPhase('closed')
    }
    setErr(r.data.message || r.data.error || "That didn't work. Please try again.")
  }

  const accept = () => (preview ? setPhase('accepted') : answer('accept', { typed_name: name.trim(), signature: sig, agree: true }))
  const decline = () => (preview ? setPhase('declined') : answer('decline', { reason: reason.trim() }))
  const ready = agree && /^[A-Za-z .'-]{3,100}$/.test(name.trim()) && Boolean(sig)
  const first = (data?.name || info?.name || '').split(' ')[0]

  const hero = { title: 'Your offer letter', sub: 'Read it, sign it and accept it online. It takes about two minutes.' }
  const points = [
    [FileText, 'Read your letter', 'The same letter we emailed you, page by page.'],
    [PenLine, 'Sign on screen', 'Use your finger or mouse. No printing, no scanning.'],
    [Lock, 'Private', 'Only you and our HR team can open this page.'],
  ]

  return (
    <div className="min-h-screen bg-[#e9eef7] font-sans text-[#0e224e] lg:grid lg:grid-cols-[minmax(380px,34%)_1fr]" style={{ colorScheme: 'light' }}>
      <BrandPanel eyebrow="Offer of employment" title={hero.title} sub={hero.sub} points={points} />
      <div className="flex min-h-screen flex-col">
        {preview && <div className="bg-amber-100 px-4 py-2 text-center text-sm font-semibold text-amber-900">Preview for HR. Nothing is checked, saved or sent.</div>}
        <MobileHero eyebrow="Offer of employment" title={hero.title} sub={phase === 'read' || phase === 'accepted' || phase === 'declined' ? '' : hero.sub} small={phase === 'read'} />
        <main className={`relative z-10 mx-auto mt-3 w-full max-w-xl px-3 pb-8 sm:mt-6 sm:px-4 lg:my-auto lg:mt-0 lg:px-10 lg:py-8 ${phase === 'read' ? 'lg:max-w-3xl' : 'lg:max-w-lg'}`}>
          <Card>
            {phase === 'loading' && <p className="py-14 text-center text-sm text-[#626978]">Opening your letter…</p>}
            {phase === 'error' && <p className="py-8 text-center text-sm text-red-600">Couldn't reach the server. Check your connection and reload this page.</p>}
            {phase === 'invalid' && <Notice icon={Lock} title="This link isn't valid any more">It may have expired or been replaced. Please ask our HR team to send you a new one.</Notice>}
            {phase === 'closed' && <Notice icon={Lock} tone={closed === 'accepted' ? 'green' : 'blue'} title={CLOSED[closed][0]}>{CLOSED[closed][1]}</Notice>}
            {phase === 'locked' && <Notice icon={Lock} tone="red" title="Too many wrong codes">For your safety this link is paused. Please ask our HR team to send you a new link.</Notice>}
            {phase === 'verify' && <VerifyPanel call={call} token={token} masked={info.email_masked} onSession={enter} intro="Let's make sure it's you" />}

            {phase === 'read' && step === 0 && (
              <div>
                <Steps at={0} />
                <h1 className="text-xl font-extrabold tracking-tight text-[#091535] sm:text-2xl">{first ? `Hello, ${first}` : 'Your offer letter'}</h1>
                {data && (
                  <p className="mt-1 text-sm text-[#626978]">
                    Offer as <b className="text-[#143167]">{data.designation}</b>
                    {data.date_of_joining ? <>, joining on <b className="text-[#143167]">{dmy(data.date_of_joining)}</b></> : null}. Please read the whole letter first.
                  </p>
                )}
                <div className="mt-5">
                  {preview ? (
                    <div className="flex h-56 items-center justify-center rounded-xl border border-[#c7d5ea] bg-[#eef2f9] px-6 text-center text-sm text-[#626978]">In the real page, the applicant's offer letter appears here, page by page.</div>
                  ) : blob ? (
                    <Suspense fallback={<p className="py-12 text-center text-sm text-[#626978]">Opening your letter…</p>}>
                      <PdfPages blob={blob} />
                    </Suspense>
                  ) : (
                    <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">The letter could not be opened here. Please contact HR, or use the copy attached to the e-mail.</p>
                  )}
                  {pdfUrl && (
                    <a href={pdfUrl} download="Offer letter.pdf" className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-[#1a3f7a] underline underline-offset-4">
                      <Download className="h-4 w-4" /> Download the letter (PDF)
                    </a>
                  )}
                </div>
                <button type="button" className={`${PRIMARY} mt-6 w-full`} onClick={() => { setStep(1); window.scrollTo({ top: 0 }) }}>
                  I have read the letter <ArrowRight className="h-5 w-5" />
                </button>
              </div>
            )}

            {phase === 'read' && step === 1 && !declining && (
              <div>
                <Steps at={1} />
                <h1 className="text-xl font-extrabold tracking-tight text-[#091535] sm:text-2xl">{data?.mitc_title || 'Terms and conditions'}</h1>
                <p className="mt-1 text-sm text-[#626978]">Please read these before you accept.</p>
                <ol className="mt-4 list-decimal space-y-2.5 rounded-xl border border-[#e4ebf6] bg-[#f8fafd] py-3 pr-3 pl-8 text-sm leading-relaxed text-[#143167]">
                  {(data?.mitc_points || []).map((p) => <li key={p}>{p}</li>)}
                </ol>

                <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border-2 border-[#c7d5ea] bg-[#f3f6fc] p-4 text-sm font-medium text-[#143167] transition has-[:checked]:border-[#00988a] has-[:checked]:bg-[#ebfaf9]">
                  <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-6 w-6 shrink-0 cursor-pointer accent-[#00988a]" />
                  <span>I have read my offer letter and the terms and conditions above, and I accept them.</span>
                </label>

                <div className="mt-6">
                  <label htmlFor="typed-name" className="mb-1.5 block text-sm font-semibold text-[#143167]">Type your full name</label>
                  <input id="typed-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="name" placeholder="As you would sign" className={`${FIELD} h-[52px]`} />
                </div>
                <div className="mt-5">
                  <p className="mb-1.5 text-sm font-semibold text-[#143167]">Your signature</p>
                  <SignaturePad onChange={setSig} disabled={busy} />
                </div>

                {err && (
                  <p role="alert" className="mt-4 flex items-center gap-2 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">
                    <AlertCircle className="h-4 w-4 shrink-0" /> {err}
                  </p>
                )}
                <button type="button" className={`${PRIMARY} mt-6 w-full`} disabled={!ready || busy} onClick={accept}>
                  {busy ? 'Saving…' : <><ShieldCheck className="h-5 w-5 shrink-0" /> <span>Acknowledge and accept offer</span></>}
                </button>
                {!ready && <p className="mt-2 text-center text-xs text-[#858c9a]">Tick the box, type your name and sign to continue.</p>}
                <div className="mt-5 flex items-center justify-between gap-3 text-sm">
                  <button type="button" className="inline-flex items-center gap-1.5 font-medium text-[#1a3f7a]" onClick={() => setStep(0)}>
                    <ArrowLeft className="h-4 w-4" /> Back to the letter
                  </button>
                  <button type="button" className="font-medium text-[#626978] underline underline-offset-4" onClick={() => setDeclining(true)}>
                    I do not want to accept
                  </button>
                </div>
              </div>
            )}

            {phase === 'read' && step === 1 && declining && (
              <div>
                <h1 className="text-xl font-extrabold tracking-tight text-[#091535] sm:text-2xl">Decline this offer?</h1>
                <p className="mt-2 text-sm text-[#626978]">Our HR team will be told that you do not want to take up the offer. You can tell us why, if you like.</p>
                <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={4} placeholder="Reason (optional)" className={`${FIELD} mt-4 py-3`} />
                {err && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">{err}</p>}
                <div className="mt-5 flex flex-col gap-3 sm:flex-row-reverse">
                  <button type="button" className={`${PRIMARY} flex-1 !from-[#b42318] !to-[#912018]`} disabled={busy} onClick={decline}>{busy ? 'Saving…' : 'Yes, decline the offer'}</button>
                  <button type="button" className={`${SECONDARY} flex-1`} disabled={busy} onClick={() => setDeclining(false)}>Go back</button>
                </div>
              </div>
            )}

            {phase === 'accepted' && (
              <div className="py-4 text-center">
                <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-[#00988a] to-[#2b7cb8] text-white shadow-[0_16px_36px_-12px_rgba(0,152,138,0.8)]">
                  <Check className="h-10 w-10" />
                </div>
                <h1 className="mb-2 text-2xl font-extrabold tracking-tight text-[#091535]">{preview ? 'End of the preview' : `Thank you${first ? `, ${first}` : ''}`}</h1>
                <p className="mx-auto max-w-sm text-sm text-[#626978]">{preview ? 'In the real page your acceptance would now be recorded. Nothing was saved or sent.' : 'Your acceptance is recorded. You can close this page now.'}</p>
                {!preview && (
                  <>
                    {mailed && (
                      <p className="mx-auto mt-4 flex max-w-sm items-center justify-center gap-2 rounded-xl bg-[#ebfaf9] px-4 py-2.5 text-xs font-medium text-[#006661] ring-1 ring-[#a2e2dc]">
                        <Mail className="h-4 w-4 shrink-0" /> A copy of your letter and your acceptance certificate were emailed to {info?.email_masked}
                      </p>
                    )}
                    <p className="mx-auto mt-5 flex max-w-sm items-center justify-center gap-2 text-sm text-[#626978]"><Clock className="h-4 w-4 shrink-0 text-[#2a93ad]" /> Our HR team will be in touch about your joining.</p>
                  </>
                )}
              </div>
            )}

            {phase === 'declined' && <Notice icon={Check} tone="blue" title={preview ? 'End of the preview' : 'We have noted your reply'}>{preview ? 'In the real page the reply would now be recorded.' : 'Thank you for letting us know. You can close this page now.'}</Notice>}
          </Card>

          <p className="mt-6 flex items-center justify-center gap-2 text-center text-xs text-[#626978] lg:hidden">
            <Lock className="h-3.5 w-3.5 text-[#00988a]" /> Secure and confidential. Only you and our HR team can see this.
          </p>
          <p className="mt-2 text-center text-[11px] tracking-wide text-[#858c9a] lg:hidden">© Seros · All rights reserved</p>
        </main>
      </div>

      {reverify && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#091535]/70 p-4 sm:items-center" role="dialog" aria-modal="true">
          <div className="max-h-[92vh] w-full max-w-md overflow-auto rounded-3xl bg-white p-6 shadow-2xl">
            <VerifyPanel call={call} token={token} masked={info?.email_masked || ''} compact onSession={enter} />
            <p className="mt-4 text-center text-xs text-[#626978]">Your signature and answers are kept while you do this.</p>
          </div>
        </div>
      )}
    </div>
  )
}
