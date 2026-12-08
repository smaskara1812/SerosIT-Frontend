import { Fragment, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, CalendarPlus, List } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { can } from '@/lib/permissions'
import { usePageSubtitle } from '@/context/TopbarContext'
import AccessDenied from '@/components/AccessDenied'
import RigLoading from '@/components/RigLoading'
import SearchSelect from '@/components/SearchSelect'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const MENU_KEY = 'hr.key_personnel'
const API = '/api/hr/key-personnel/'
const fmt = (iso) => (iso ? iso.split('-').reverse().join('/') : '')
const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const LABEL = 'text-[11px] font-bold tracking-widest text-[var(--seros-navy-600)] uppercase dark:text-muted-foreground'
const TEAL = 'bg-[var(--seros-teal-600)] text-white hover:bg-[var(--seros-teal-700)]'
const text = (d) => (d && typeof d === 'object' ? Object.values(d).flat().filter((v) => typeof v === 'string').join(' ') : '')

async function post(path, body) {
  const res = await apiFetch(API + path, { method: 'POST', body: JSON.stringify(body) })
  return { ok: res.ok, data: await res.json().catch(() => ({})) }
}

function Field({ label, children, error }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className={LABEL}>{label}</p>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

// Where a person is assigned today: this rig, another rig, or no crew group; plus key dates planned on any rig.
function AssignTags({ f, rig, className = 'justify-end' }) {
  if (f.group_rig_id === undefined) return null
  return (
    <span className={`flex shrink-0 flex-wrap gap-1 ${className}`}>
      {f.group_rig_id == null
        ? <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">Not in a crew group</span>
        : String(f.group_rig_id) === String(rig)
          ? <span className="rounded bg-[var(--seros-teal-100)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--seros-teal-700)]">This rig · group {f.group}</span>
          : <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">{f.group_rig} · group {f.group}</span>}
      {f.key_rigs?.length > 0 && <span className="rounded bg-[var(--seros-navy-100)] px-1.5 py-0.5 text-[11px] text-[var(--seros-navy-700)]">Key dates: {f.key_rigs.join(', ')}</span>}
    </span>
  )
}

// Search for an employee by name or staff code and pick one. Narrowed to the rig and to key positions (both can be switched off); the list loads more as it is scrolled.
function PersonPick({ rig, value, onChange, error, placeholder = 'Search by name or staff code…' }) {
  const [q, setQ] = useState('')
  const [rigOnly, setRigOnly] = useState(true)
  const [keyOnly, setKeyOnly] = useState(true)
  const [open, setOpen] = useState(false)
  const [list, setList] = useState({ items: [], more: false, loading: true })
  const url = (offset) => `${API}people/?${new URLSearchParams({ q, rig, rig_only: rigOnly ? '1' : '0', key_only: keyOnly ? '1' : '0', offset: String(offset) })}`
  useEffect(() => {
    if (!open) return undefined
    let live = true
    const t = setTimeout(() => apiFetch(url(0)).then(async (res) => { const j = res.ok ? await res.json() : { results: [], more: false }; if (live) setList({ items: j.results, more: j.more, loading: false }) }), 200)
    return () => { live = false; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, rigOnly, keyOnly, open, rig])
  async function more() {
    if (!list.more || list.loading) return
    setList((l) => ({ ...l, loading: true }))
    const res = await apiFetch(url(list.items.length))
    const j = res.ok ? await res.json() : { results: [], more: false }
    setList((l) => ({ items: [...l.items, ...j.results], more: j.more, loading: false }))
  }
  if (value) {
    return (
      <div className="flex items-start justify-between gap-3 rounded-lg border border-[var(--seros-teal-600)]/40 bg-[var(--seros-teal-50,#f0fbf9)] px-3 py-2 text-sm dark:bg-card">
        <div className="min-w-0">
          <p className="truncate font-semibold">{value.name} <span className="font-mono text-xs font-normal text-muted-foreground">{value.staff_id}</span></p>
          {value.rank_name && <p className="text-xs text-muted-foreground">{value.rank_name}</p>}
          <div className="mt-1"><AssignTags f={value} rig={rig} className="justify-start" /></div>
        </div>
        <button type="button" className="shrink-0 text-xs text-muted-foreground underline" onClick={() => { onChange(null); setQ('') }}>change</button>
      </div>
    )
  }
  const filter = (set, v) => { set(v); setList((l) => ({ ...l, loading: true })) }
  return (
    <div className="flex flex-col gap-1.5">
      <Input value={q} onChange={(e) => { setQ(e.target.value); setList((l) => ({ ...l, loading: true })); setOpen(true) }} onFocus={() => setOpen(true)} placeholder={placeholder} className="h-10 bg-background" aria-invalid={!!error} />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={rigOnly} onChange={(e) => filter(setRigOnly, e.target.checked)} className="size-3.5 accent-[var(--seros-teal-600)]" />Only people of this rig</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={keyOnly} onChange={(e) => filter(setKeyOnly, e.target.checked)} className="size-3.5 accent-[var(--seros-teal-600)]" />Only key positions (not the junior crew)</label>
      </div>
      {open && (
        <div className="max-h-72 overflow-y-auto rounded-lg border border-border bg-popover" onScroll={(e) => { const el = e.currentTarget; if (el.scrollTop + el.clientHeight >= el.scrollHeight - 60) more() }}>
          {!list.loading && list.items.length === 0 && <p className="p-3 text-sm text-muted-foreground">Nobody matches. Try switching a filter above off.</p>}
          {list.items.map((f) => (
            <button key={f.id} type="button" onClick={() => { onChange(f); setOpen(false) }} className="flex w-full items-center justify-between gap-3 border-b border-border/60 px-3 py-2.5 text-left text-sm last:border-b-0 hover:bg-accent">
              <span className="min-w-0"><span className="font-medium">{f.name}</span><span className="block text-xs text-muted-foreground">{f.staff_id} · {f.rank_name}</span></span>
              <AssignTags f={f} rig={rig} />
            </button>
          ))}
          {list.loading && <p className="p-2 text-center text-xs text-muted-foreground">Loading…</p>}
        </div>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

// Plan a person's dates (and, if wanted, the person who relieves them), look at them, save.
function PlanDialog({ options, rig, rigName, start, onClose, onDone }) {
  const [person, setPerson] = useState(start?.person || null)
  const [title, setTitle] = useState(start?.designation || '')
  const [firstOn, setFirstOn] = useState(start?.first_on || options.today)
  const [hitch, setHitch] = useState(String(start?.hitch || options.default_hitch))
  const [count, setCount] = useState('8')
  const [withRelief, setWithRelief] = useState(false)
  const [relief, setRelief] = useState(null)
  const [reliefTitle, setReliefTitle] = useState('')
  // The designation follows the person's rank until it is typed over by hand.
  const [typed, setTyped] = useState({ title: !!start?.designation, relief: false })
  const [plan, setPlan] = useState(null)
  const [err, setErr] = useState({})
  const [busy, setBusy] = useState(false)
  const body = () => ({ rig, fs_emp: person?.id, designation: title, first_on: firstOn, hitch, count, relief: withRelief ? { fs_emp: relief?.id, designation: reliefTitle || title } : null })
  const changed = (set) => (v) => { set(v); setPlan(null) }

  async function show() {
    setBusy(true)
    const { ok, data } = await post('preview/', body())
    setBusy(false)
    if (!ok) { setErr(data); return setPlan(null) }
    setErr({})
    setPlan(data)
  }
  async function save() {
    setBusy(true)
    const { ok, data } = await post('', body())
    setBusy(false)
    if (!ok) return setErr(data)
    toast.success(`Saved ${data.added} dates for ${data.people} ${data.people === 1 ? 'person' : 'people'}.`)
    onDone()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] gap-0 overflow-y-auto p-0 sm:max-w-[min(56rem,calc(100%-2rem))]">
        <DialogHeader className="border-b border-border bg-[var(--seros-navy-50)] px-6 py-4 dark:bg-card">
          <DialogTitle className="text-lg text-[var(--seros-navy-800)] dark:text-foreground">Plan on and off dates{rigName ? <span className="text-[var(--seros-teal-700)] dark:text-[var(--seros-teal-400)]">: {rigName}</span> : null}</DialogTitle>
          <DialogDescription>Say when the person first goes on the rig and for how many days. The dates after that follow on their own: on, off, on, off.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 px-6 py-5 sm:grid-cols-2">
          <Field label="Person" error={err.fs_emp}><PersonPick rig={rig} value={person} onChange={(v) => { setPerson(v); setPlan(null); if (v && !typed.title) setTitle(v.rank_name) }} /></Field>
          <Field label="Designation" error={err.fs_emp_designation}>
            <Input list="kp-titles" value={title} onChange={(e) => { setTitle(e.target.value); setTyped((t) => ({ ...t, title: true })); setPlan(null) }} placeholder="Fills in from the person's rank" className="h-10 bg-background" />
            <datalist id="kp-titles">{options.designations.map((d) => <option key={d} value={d} />)}</datalist>
          </Field>
          <Field label="First day on the rig" error={err.first_on}><Input type="date" value={firstOn} onChange={(e) => changed(setFirstOn)(e.target.value)} className="h-10 bg-background" /></Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Days on, then off" error={err.hitch}><Input type="number" min={1} max={120} value={hitch} onChange={(e) => changed(setHitch)(e.target.value)} className="h-10 bg-background" /></Field>
            <Field label="Times on the rig" error={err.count}><Input type="number" min={1} max={options.max_rotations} value={count} onChange={(e) => changed(setCount)(e.target.value)} className="h-10 bg-background" /></Field>
          </div>
          <div className="sm:col-span-2"><label className="-mx-2 inline-flex w-fit cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-accent">
            <input type="checkbox" checked={withRelief} onChange={(e) => changed(setWithRelief)(e.target.checked)} className="size-4 accent-[var(--seros-teal-600)]" />
            Someone relieves this person (goes on when they go off)
          </label></div>
          {withRelief && (
            <>
              <Field label="Relieved by" error={err.relief}><PersonPick rig={rig} value={relief} onChange={(v) => { setRelief(v); setPlan(null); if (v && !typed.relief) setReliefTitle(v.rank_name) }} /></Field>
              <Field label="Their designation" error={err.relief_designation}><Input value={reliefTitle} onChange={(e) => { setReliefTitle(e.target.value); setTyped((t) => ({ ...t, relief: true })); setPlan(null) }} placeholder={title || 'Fills in from their rank'} className="h-10 bg-background" /></Field>
            </>
          )}
        </div>
        {err._ && <p className="px-6 pb-3 text-sm text-destructive">{err._}</p>}
        {plan && (
          <div className="px-6 pb-5">
            {plan.warnings.map((w) => <p key={w} className="mb-2 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900"><AlertTriangle className="size-4" />{w}</p>)}
            <div className="grid gap-3 sm:grid-cols-2">
              {plan.plan.map((p) => (
                <div key={p.fs_emp} className="overflow-hidden rounded-lg border border-border">
                  <p className="bg-[var(--seros-navy-600)] px-3 py-1.5 text-sm font-semibold text-white">{p.name} · {p.designation}</p>
                  <div className="max-h-48 overflow-y-auto text-sm">
                    {p.rows.map((r, i) => <p key={r.on} className={`flex justify-between px-3 py-1 tabular-nums ${i % 2 ? 'bg-[var(--seros-blue-50)] dark:bg-muted/30' : ''}`}><span>On {fmt(r.on)}</span><span>Off {fmt(r.off)}</span></p>)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        <DialogFooter className="m-0 rounded-b-xl border-t border-border bg-muted/40 px-6 py-3">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          {plan
            ? <Button className={TEAL} disabled={busy} onClick={save}>Save these dates</Button>
            : <Button className={TEAL} disabled={busy || !person || !title.trim() || (withRelief && !relief)} onClick={show}>Show the dates</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// One person's dates, with delete from a date.
function DatesDialog({ rig, person, canDelete, onClose, onDone }) {
  const [rows, setRows] = useState(null)
  const [from, setFrom] = useState('')
  const [count, setCount] = useState(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => { apiFetch(`${API}rows/?rig=${rig}&fs_emp=${person.fs_emp}`).then(async (res) => setRows(res.ok ? await res.json() : [])) }, [rig, person.fs_emp])
  async function ask(v) {
    setFrom(v); setConfirming(false); setCount(null)
    if (!v) return
    const { ok, data } = await post('remove-preview/', { rig, fs_emp: person.fs_emp, from: v })
    if (ok) setCount(data.count)
  }
  async function remove() {
    setBusy(true)
    const { ok, data } = await post('remove-from/', { rig, fs_emp: person.fs_emp, from })
    setBusy(false)
    if (!ok) return toast.error(data._ || text(data) || 'Could not delete.')
    toast.success(`Deleted ${data.deleted} dates.`)
    onDone()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{person.name}: dates on the rig</DialogTitle>
          <DialogDescription>{person.designation} · {person.staff_id}</DialogDescription>
        </DialogHeader>
        {!rows ? <RigLoading /> : (
          <div className="max-h-72 overflow-y-auto rounded-lg border border-border text-sm">
            {rows.map((r, i) => (
              <p key={r.id} className={`flex items-center justify-between px-3 py-1.5 tabular-nums ${r.now ? 'bg-[var(--seros-teal-100)] font-semibold' : i % 2 ? 'bg-[var(--seros-blue-50)] dark:bg-muted/30' : ''}`}>
                <span>On {fmt(r.on)}</span><span>Off {fmt(r.off)}</span><span className="text-xs text-muted-foreground">{r.days} days{r.now ? ' · now' : ''}</span>
              </p>
            ))}
            {rows.length === 0 && <p className="p-3 text-muted-foreground">No dates from 30 days ago on.</p>}
          </div>
        )}
        {canDelete && (
          <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
            <p className="text-sm font-medium">Wrong dates? Delete from a day, then plan them again.</p>
            <div className="flex flex-wrap items-center gap-2">
              <Input type="date" value={from} onChange={(e) => ask(e.target.value)} className="h-9 w-44 bg-background" />
              {count !== null && !confirming && <Button variant="destructive" size="sm" disabled={count === 0} onClick={() => setConfirming(true)}>{count === 0 ? 'Nothing to delete' : `Delete ${count} dates`}</Button>}
              {confirming && <><span className="text-sm">Delete {count} dates from {fmt(from)}?</span><Button variant="destructive" size="sm" disabled={busy} onClick={remove}>Yes, delete</Button><Button variant="outline" size="sm" onClick={() => setConfirming(false)}>No</Button></>}
            </div>
          </div>
        )}
        <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Status({ p }) {
  if (p.on_now) return <span className="rounded-full bg-[var(--seros-teal-100)] px-2.5 py-0.5 text-xs font-semibold text-[var(--seros-teal-700)]">On the rig until {fmt(p.on_until)}</span>
  if (p.next_on) return <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">Off · back on {fmt(p.next_on)}</span>
  return <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900">No dates planned</span>
}

export default function KeyPersonnelPage() {
  const { user } = useAuth()
  const [options, setOptions] = useState(null)
  const [rig, setRig] = useState('')
  const [data, setData] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [reload, setReload] = useState(0)
  usePageSubtitle(data ? `${data.rig.name}: ${data.people.length} key people` : null)

  useEffect(() => { apiFetch(`${API}options/`).then(async (res) => res.ok && setOptions(await res.json())) }, [])
  useEffect(() => {
    if (!rig) return undefined
    let live = true
    apiFetch(`${API}?rig=${rig}`).then((res) => (res.ok ? res.json() : null)).then((j) => live && setData(j))
    return () => { live = false }
  }, [rig, reload])

  if (!can(user, MENU_KEY, 'view')) return <AccessDenied />
  if (!options) return <RigLoading />
  const canAdd = can(user, MENU_KEY, 'add')
  const canDelete = can(user, MENU_KEY, 'delete')
  const shown = rig && data && String(data.rig.id) === String(rig) ? data : null
  const done = () => { setDialog(null); setReload((n) => n + 1) }
  const groups = []
  for (const p of shown?.people || []) {
    const g = groups.find((x) => x.title === p.designation)
    if (g) g.people.push(p); else groups.push({ title: p.designation, people: [p] })
  }
  const runningOut = (shown?.people || []).filter((p) => p.running_out)

  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-xl border border-[var(--seros-blue-200)] bg-[var(--seros-blue-50)] px-4 py-3 text-sm leading-relaxed text-[var(--seros-navy-700)] dark:border-border dark:bg-card dark:text-muted-foreground">
        The on and off dates of the key people of a rig (superintendent, toolpusher, drillers, chief mechanic and so on). Each person has dates of their own, usually 21 days on and 21 days off, and the two people of a designation take turns.
      </p>
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[var(--seros-navy-200)] bg-[var(--seros-navy-50)] p-4 shadow-sm dark:border-border dark:bg-card">
        <Field label="Rig"><div className="w-64"><SearchSelect value={rig} onChange={setRig} options={options.rigs.map((r) => ({ value: r.id, label: r.name }))} blank="Select the rig…" /></div></Field>
        {canAdd && rig && <Button className={`ml-auto ${TEAL}`} onClick={() => setDialog({ type: 'plan' })}><CalendarPlus className="size-4" /> Plan dates</Button>}
      </div>
      {runningOut.length > 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span><b>{runningOut.length}</b> {runningOut.length === 1 ? 'person has' : 'people have'} dates that end within {shown.running_out_days} days: {runningOut.map((p) => p.name).join(', ')}. Use “Add more dates” on the row.</span>
        </div>
      )}
      {!rig ? <p className="py-12 text-center text-sm text-muted-foreground">Pick a rig to see its key people.</p>
        : !shown ? <RigLoading />
        : groups.length === 0 ? <p className="py-12 text-center text-sm text-muted-foreground">No key personnel dates on this rig yet.{canAdd ? ' Press Plan dates to add the first.' : ''}</p>
        : (
          <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[var(--seros-navy-600)] text-left text-[11px] tracking-widest text-white uppercase">
                  <th className="px-3 py-2.5">Person</th><th className="px-3 py-2.5">Staff code</th><th className="px-3 py-2.5">Now</th><th className="px-3 py-2.5">Next on → off</th><th className="px-3 py-2.5">Dates run to</th><th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <Fragment key={g.title}>
                    <tr><td colSpan={6} className="bg-[var(--seros-navy-100)] px-3 py-1.5 text-[11px] font-bold tracking-widest text-[var(--seros-navy-700)] uppercase dark:bg-muted">{g.title}</td></tr>
                    {g.people.map((p, i) => (
                      <tr key={p.fs_emp} className={`border-t border-border ${i % 2 ? 'bg-[var(--seros-blue-50)] dark:bg-muted/30' : ''}`}>
                        <td className="px-3 py-2 font-medium">{p.name}</td>
                        <td className="px-3 py-2 font-mono text-xs tabular-nums">{p.staff_id}</td>
                        <td className="px-3 py-2"><Status p={p} /></td>
                        <td className="px-3 py-2 tabular-nums">{p.next_on ? `${fmt(p.next_on)} → ${fmt(p.next_off)}` : '—'}</td>
                        <td className={`px-3 py-2 tabular-nums ${p.running_out ? 'font-semibold text-amber-700' : ''}`}>{fmt(p.last_off)}{p.running_out ? ' · ending' : ''}</td>
                        <td className="px-3 py-2">
                          <div className="flex justify-end gap-1.5">
                            <Button variant="outline" size="sm" onClick={() => setDialog({ type: 'dates', person: p })}><List className="size-3.5" /> Dates</Button>
                            {canAdd && <Button variant="outline" size="sm" onClick={() => setDialog({ type: 'plan', start: { person: { id: p.fs_emp, name: p.name, staff_id: p.staff_id }, designation: p.designation, hitch: p.hitch, first_on: addDays(p.last_off, p.hitch) } })}>Add more dates</Button>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      {dialog?.type === 'plan' && <PlanDialog options={options} rig={rig} rigName={options.rigs.find((r) => String(r.id) === String(rig))?.name} start={dialog.start} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.type === 'dates' && <DatesDialog rig={rig} person={dialog.person} canDelete={canDelete} onClose={() => setDialog(null)} onDone={done} />}
    </div>
  )
}
