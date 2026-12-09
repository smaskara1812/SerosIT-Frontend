import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, BellRing, Check, CirclePlay, Clock, MailCheck, Pencil, Plus, Power, Trash2, Wrench, X } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { fmtWhen } from '@/lib/downtime'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const PILL = {
  draft: 'bg-slate-100 text-slate-700 ring-slate-300',
  planned: 'bg-amber-100 text-amber-800 ring-amber-300',
  active: 'bg-red-600 text-white ring-red-700',
  ended: 'bg-emerald-100 text-emerald-800 ring-emerald-300',
  cancelled: 'bg-slate-100 text-slate-500 ring-slate-300 line-through',
}
const LABEL = { draft: 'Draft', planned: 'Planned', active: 'Running', ended: 'Ended', cancelled: 'Cancelled' }

const local = (iso) => (iso ? iso.slice(0, 16) : '')
const blank = () => {
  const d = new Date(Date.now() + 86400000)
  d.setMinutes(0, 0, 0)
  const e = new Date(d.getTime() + 2 * 3600000)
  const f = (x) => new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  return { title: '', reason: '', message: '', start_at: f(d), end_at: f(e), notice_hours: '24,1', auto_start: true, auto_end: false, audience_all: true, audience_emails: '', pause_mail: true }
}

function Pill({ status }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${PILL[status]}`}>{LABEL[status]}</span>
}

function Toggle({ on, onChange, label, hint }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className={`mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full px-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--seros-teal-500)] ${on ? 'bg-[var(--seros-teal-500)]' : 'bg-slate-300'}`}>
        <span className={`size-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
      </button>
      <span><span className="block text-sm font-medium">{label}</span>{hint && <span className="block text-xs text-muted-foreground">{hint}</span>}</span>
    </label>
  )
}

// The five stages in a row: where this downtime is now.
function Stages({ d }) {
  const notified = d.notices_sent.split(',').filter(Boolean).length > 0
  const at = d.status === 'draft' ? 0 : d.status === 'planned' ? (notified ? 2 : 1) : d.status === 'active' ? 3 : d.status === 'ended' ? 4 : -1
  const steps = ['Draft', 'Planned', 'Notified', 'Running', 'Ended']
  if (at < 0) return <p className="text-sm text-muted-foreground">Cancelled. The system stayed available.</p>
  return (
    <ol className="flex items-center gap-1 text-xs font-medium">
      {steps.map((s, i) => (
        <li key={s} className="flex items-center gap-1">
          <span className={`flex h-6 items-center gap-1 rounded-full px-2.5 ${i < at ? 'bg-emerald-100 text-emerald-800' : i === at ? (d.status === 'active' ? 'bg-red-600 text-white' : 'bg-[var(--seros-navy-700)] text-white') : 'bg-slate-100 text-slate-500'}`}>{i < at && <Check className="h-3 w-3" />}{s}</span>
          {i < steps.length - 1 && <span className="h-px w-3 bg-slate-300" />}
        </li>
      ))}
    </ol>
  )
}

// What will happen, in words, for the settings on the form or the record.
function summary(d) {
  const hrs = (d.notice_hours || '').split(',').map((x) => x.trim()).filter(Boolean)
  const lines = []
  lines.push(hrs.length ? `An advance notice goes out ${hrs.map((h) => `${h} h`).join(' and ')} before the start${d.audience_all ? ' to every active user with an e-mail address' : ' to the addresses you listed'}.` : 'No advance notice is sent.')
  lines.push('The Home banner shows a countdown to everyone signed in, from a week before.')
  lines.push(d.auto_start ? `At ${fmtWhen(d.start_at)} the system closes by itself.` : `Nothing closes by itself: you press Start now when you are ready.`)
  lines.push('When it is closed, everyone except App Admins sees the maintenance screen and cannot sign in. People who were signed in stay signed in and carry on when it opens.')
  lines.push(d.pause_mail ? 'Automatic mails (birthdays, reports, alerts) are held and go at the first run after it ends.' : 'Automatic mails keep going out while it is closed.')
  lines.push(d.auto_end ? `At ${fmtWhen(d.end_at)} it opens by itself and a "back online" mail goes out.` : 'It stays closed until you press End downtime. A "back online" mail then goes out.')
  return lines
}

function Form({ open, initial, onClose, onSaved }) {
  const [f, setF] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  async function save() {
    setSaving(true)
    setError('')
    const res = await apiFetch(f.id ? `/api/admin/downtime/${f.id}/` : '/api/admin/downtime/', { method: f.id ? 'PUT' : 'POST', body: JSON.stringify(f) })
    const d = await res.json().catch(() => ({}))
    setSaving(false)
    if (!res.ok) return setError(d.detail || 'Could not save.')
    toast.success(f.id ? 'Saved' : 'Draft created')
    onSaved(d)
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{f.id ? 'Edit downtime' : 'New downtime'}</DialogTitle>
          <DialogDescription>Saved as a draft first: nobody is told and nothing changes until you plan it.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <label className="grid gap-1 text-sm font-medium">Title<Input value={f.title} maxLength={120} onChange={(e) => set('title', e.target.value)} placeholder="Server patching" /></label>
          <label className="grid gap-1 text-sm font-medium">Message people will see<Textarea value={f.message} maxLength={600} onChange={(e) => set('message', e.target.value)} placeholder="The system will be unavailable while we apply updates. Please save your work before 22:00." />
            <span className="text-xs font-normal text-muted-foreground">Shown on the banner, the maintenance screen, the sign-in page and in the mails. {f.message.length}/600</span></label>
          <label className="grid gap-1 text-sm font-medium">Reason (only admins see this)<Input value={f.reason} onChange={(e) => set('reason', e.target.value)} placeholder="OS patches on the database server" /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-medium">System closes<Input type="datetime-local" value={f.start_at} onChange={(e) => set('start_at', e.target.value)} /></label>
            <label className="grid gap-1 text-sm font-medium">Expected back<Input type="datetime-local" value={f.end_at} onChange={(e) => set('end_at', e.target.value)} /></label>
          </div>
          <label className="grid gap-1 text-sm font-medium">Advance notices (hours before the start, comma separated)<Input value={f.notice_hours} onChange={(e) => set('notice_hours', e.target.value)} placeholder="24,1" className="max-w-xs font-mono" /></label>
          <div className="grid gap-3 rounded-xl bg-slate-50 p-4">
            <Toggle on={f.auto_start} onChange={(v) => set('auto_start', v)} label="Close the system by itself at the start time" hint="Off: it stays open until you press Start now." />
            <Toggle on={f.auto_end} onChange={(v) => set('auto_end', v)} label="Open it by itself at the expected end" hint="Off (recommended): you press End downtime when the work is really finished, so it never opens too early." />
            <Toggle on={f.pause_mail} onChange={(v) => set('pause_mail', v)} label="Hold automatic mails while it is closed" hint="They are sent at the first scheduler run after it ends." />
            <Toggle on={f.audience_all} onChange={(v) => set('audience_all', v)} label="Tell every active user with an e-mail address" hint="Off: tell only the addresses you list." />
            {!f.audience_all && <Textarea value={f.audience_emails} onChange={(e) => set('audience_emails', e.target.value)} placeholder="name@company.com, other@company.com" aria-label="Addresses" />}
          </div>
          <div className="rounded-xl border border-dashed p-4 text-sm"><p className="mb-1 font-semibold">What will happen</p><ul className="list-disc space-y-1 pl-5 text-muted-foreground">{summary(f).map((l) => <li key={l}>{l}</li>)}</ul></div>
          {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={saving} onClick={onClose}>Cancel</Button>
          <Button type="button" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save draft'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function DowntimePage() {
  const [data, setData] = useState(null)
  const [sel, setSel] = useState(null)
  const [form, setForm] = useState(null)
  const [ask, setAsk] = useState(null) // { kind, d }
  const [typed, setTyped] = useState('')
  const [newEnd, setNewEnd] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    const load = () => apiFetch('/api/admin/downtime/').then(async (res) => { if (res.ok) { const j = await res.json(); if (live) setData(j) } })
    load()
    const id = setInterval(load, 30000)
    return () => { live = false; clearInterval(id) }
  }, [])

  const items = useMemo(() => data?.items || [], [data])
  const current = items.find((i) => i.id === sel) || items.find((i) => i.status === 'active') || items.find((i) => i.status === 'planned') || items[0]

  async function act(d, action, body) {
    setBusy(true)
    setError('')
    const res = await apiFetch(`/api/admin/downtime/${d.id}/${action}/`, { method: 'POST', body: JSON.stringify(body || {}) })
    const out = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return setError(out.detail || 'Could not do that.')
    setData(out)
    setAsk(null)
    setTyped('')
    toast.success({ plan: 'Planned', start: 'Downtime started', end: 'Downtime ended: the system is open', extend: 'Extended', cancel: 'Cancelled', notify: 'Notice is on its way' }[action])
  }
  async function remove(d) {
    setBusy(true)
    const res = await apiFetch(`/api/admin/downtime/${d.id}/`, { method: 'DELETE' })
    const out = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return setError(out.detail || 'Could not delete.')
    setData(out)
    setAsk(null)
    setSel(null)
  }
  const openAsk = (kind, d) => { setError(''); setTyped(''); setNewEnd(local(d.end_at)); setAsk({ kind, d }) }

  if (!data) return <p className="p-6 text-sm text-muted-foreground">Loading…</p>
  const running = items.find((i) => i.status === 'active')

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-4 p-5">
      <header className={`relative overflow-hidden rounded-2xl p-5 text-white shadow-[var(--elev-2)] ${running ? 'bg-gradient-to-br from-red-700 via-red-600 to-red-500' : 'bg-gradient-to-br from-[var(--seros-navy-800)] via-[var(--seros-navy-700)] to-[var(--seros-navy-600)]'}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-semibold"><Wrench className="h-5 w-5" /> Planned Downtime</h1>
            <p className="mt-1 max-w-3xl text-sm text-white/85">Close the system for maintenance, tell people before and after, and open it again. Only App Admins can see this page, and App Admins can always sign in and work while the system is closed.</p>
            {running && <p className="mt-2 text-sm font-semibold">The system is closed now: {running.title}. Expected back {fmtWhen(running.end_at)}.</p>}
          </div>
          <Button type="button" variant="secondary" onClick={() => setForm(blank())}><Plus className="h-4 w-4" /> New downtime</Button>
        </div>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-12">
        <section className="lg:col-span-4">
          <div className="rounded-2xl border bg-card shadow-sm">
            <p className="border-b px-4 py-3 text-sm font-semibold">All downtimes</p>
            {items.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">None yet. Create one to start.</p>}
            <ul className="divide-y">
              {items.map((i) => (
                <li key={i.id}>
                  <button type="button" onClick={() => setSel(i.id)} className={`flex w-full items-start justify-between gap-2 px-4 py-3 text-left hover:bg-slate-50 ${current?.id === i.id ? 'bg-slate-50' : ''}`}>
                    <span className="min-w-0"><span className="block truncate text-sm font-medium">{i.title}</span><span className="block text-xs text-muted-foreground">{fmtWhen(i.start_at)}</span></span>
                    <Pill status={i.status} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="lg:col-span-8">
          {!current ? null : (
            <div className="grid gap-4 rounded-2xl border bg-card p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="text-lg font-semibold">{current.title}</h2><p className="text-sm text-muted-foreground">{fmtWhen(current.start_at)} to {fmtWhen(current.end_at)}</p></div>
                <Pill status={current.status} />
              </div>
              <Stages d={current} />

              <div className="flex flex-wrap gap-2">
                {current.status === 'draft' && <><Button type="button" onClick={() => openAsk('plan', current)}><Clock className="h-4 w-4" /> Plan it</Button><Button type="button" variant="outline" onClick={() => openAsk('start', current)}><CirclePlay className="h-4 w-4" /> Start now</Button></>}
                {current.status === 'planned' && <><Button type="button" variant="outline" onClick={() => act(current, 'notify')} disabled={busy}><BellRing className="h-4 w-4" /> Send a notice now</Button><Button type="button" variant="outline" onClick={() => openAsk('start', current)}><CirclePlay className="h-4 w-4" /> Start now</Button></>}
                {current.status === 'active' && <><Button type="button" variant="destructive" onClick={() => openAsk('end', current)}><Power className="h-4 w-4" /> End downtime</Button><Button type="button" variant="outline" onClick={() => openAsk('extend', current)}><Clock className="h-4 w-4" /> Extend</Button></>}
                {['draft', 'planned'].includes(current.status) && <Button type="button" variant="outline" onClick={() => setForm({ ...current, start_at: local(current.start_at), end_at: local(current.end_at) })}><Pencil className="h-4 w-4" /> Edit</Button>}
                {['planned', 'active'].includes(current.status) && <Button type="button" variant="ghost" onClick={() => openAsk('cancel', current)}><X className="h-4 w-4" /> Cancel downtime</Button>}
                {['draft', 'cancelled', 'ended'].includes(current.status) && <Button type="button" variant="ghost" onClick={() => openAsk('delete', current)}><Trash2 className="h-4 w-4" /> Delete</Button>}
              </div>
              {error && !ask && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

              {current.message && <div className="rounded-xl bg-slate-50 p-4 text-sm"><p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Message people see</p>{current.message}</div>}
              {current.reason && <p className="text-sm"><span className="font-medium">Reason:</span> {current.reason}</p>}

              <div className="rounded-xl border border-dashed p-4 text-sm">
                <p className="mb-1 flex items-center gap-2 font-semibold"><MailCheck className="h-4 w-4" /> {['ended', 'cancelled'].includes(current.status) ? 'What was set' : 'What will happen'}</p>
                <ul className="list-disc space-y-1 pl-5 text-muted-foreground">{summary(current).map((l) => <li key={l}>{l}</li>)}</ul>
                <p className="mt-2 text-xs text-muted-foreground">Mail audience now: {current.recipient_count} {current.recipient_count === 1 ? 'address' : 'addresses'}.</p>
              </div>

              {current.log.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-semibold">History</p>
                  <ul className="space-y-1 text-sm">{[...current.log].reverse().map((l, i) => <li key={i} className="flex gap-3"><span className="w-40 shrink-0 text-muted-foreground">{fmtWhen(l.at)}</span><span>{l.what} <span className="text-muted-foreground">· {l.by}</span></span></li>)}</ul>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {form && <Form key={form.id || 'new'} open initial={form} onClose={() => setForm(null)} onSaved={(d) => { setData(d); if (d.id) setSel(d.id); setForm(null) }} />}

      <Dialog open={!!ask} onOpenChange={(o) => !o && !busy && setAsk(null)}>
        <DialogContent className="sm:max-w-md">
          {ask && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-amber-600" />
                  {{ plan: 'Plan this downtime?', start: 'Close the system now?', end: 'End the downtime?', extend: 'Extend the downtime', cancel: 'Cancel this downtime?', delete: 'Delete this downtime?' }[ask.kind]}</DialogTitle>
                <DialogDescription>
                  {ask.kind === 'plan' && 'It becomes locked in. Advance notices go out at the times you set, and the Home banner starts counting down.'}
                  {ask.kind === 'start' && <>Everyone except App Admins is shut out at once and a "downtime started" mail goes out. Type <b className="font-mono">{data.start_phrase}</b> to confirm.</>}
                  {ask.kind === 'end' && 'The system opens for everyone at once and a "back online" mail goes out.'}
                  {ask.kind === 'extend' && 'Choose the new expected end. People are told in the banner, on the maintenance screen and by mail.'}
                  {ask.kind === 'cancel' && (ask.d.status === 'active' ? 'The system opens at once. A "cancelled" mail goes out.' : ask.d.notices_sent ? 'A notice was already sent, so a "cancelled" mail goes out.' : 'Nobody has been told yet, so no mail goes out.')}
                  {ask.kind === 'delete' && 'It is removed from this list. The history stays in the audit trail.'}
                </DialogDescription>
              </DialogHeader>
              {ask.kind === 'start' && <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={data.start_phrase} autoFocus aria-label="Confirmation" />}
              {ask.kind === 'extend' && <Input type="datetime-local" value={newEnd} onChange={(e) => setNewEnd(e.target.value)} aria-label="New expected end" />}
              {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
              <DialogFooter>
                <Button type="button" variant="secondary" disabled={busy} onClick={() => setAsk(null)}>Back</Button>
                <Button type="button" variant={['start', 'end', 'cancel', 'delete'].includes(ask.kind) ? 'destructive' : 'default'} disabled={busy || (ask.kind === 'start' && typed.trim() !== data.start_phrase)}
                  onClick={() => (ask.kind === 'delete' ? remove(ask.d) : act(ask.d, ask.kind, ask.kind === 'start' ? { confirm: typed } : ask.kind === 'extend' ? { end_at: newEnd } : {}))}>
                  {busy ? 'Working…' : { plan: 'Plan it', start: 'Close the system', end: 'End downtime', extend: 'Extend', cancel: 'Cancel downtime', delete: 'Delete' }[ask.kind]}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
