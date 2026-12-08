import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, Trash2 } from 'lucide-react'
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

const MENU_KEY = 'hr.crew_rotation'
const API = '/api/hr/crew-rotations/'
const SHIFT_NAMES = { DON: 'Day on', NON: 'Night on', DOF: 'Day off', NOF: 'Night off' }
// On the rig reads blue (navy family), off reads teal; the night half is the deeper of the two.
const SHIFT_TONE = {
  DON: 'bg-[var(--seros-blue-100)] text-[var(--seros-blue-700)] dark:bg-[var(--seros-blue-700)]/40 dark:text-[var(--seros-blue-100)]',
  NON: 'bg-[var(--seros-navy-600)] text-white',
  DOF: 'bg-[var(--seros-teal-100)] text-[var(--seros-teal-700)] dark:bg-[var(--seros-teal-700)]/40 dark:text-[var(--seros-teal-100)]',
  NOF: 'bg-[var(--seros-teal-600)] text-white',
}
const SELECT = 'h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus:border-ring focus:ring-3 focus:ring-ring/50 disabled:bg-muted disabled:opacity-70'
const CARD = 'rounded-2xl border border-[var(--seros-navy-200)] bg-[var(--seros-navy-50)] shadow-sm dark:border-border dark:bg-card'

const fmt = (iso) => (iso ? iso.split('-').reverse().join('/') : '')
const today = () => new Date().toISOString().slice(0, 10)

function Help({ children }) {
  return <p className="rounded-xl border border-[var(--seros-blue-200)] bg-[var(--seros-blue-50)] px-4 py-3 text-sm leading-relaxed text-[var(--seros-navy-700)] dark:border-border dark:bg-card dark:text-muted-foreground">{children}</p>
}

function Field({ label, error, children, hint }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[11px] font-bold tracking-widest text-[var(--seros-navy-600)] uppercase dark:text-muted-foreground">{label}</p>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

function Shifts({ shifts }) {
  return (
    <div className="flex flex-wrap gap-1.5 py-1.5">
      {shifts.map((s) => (
        <span key={s.code} className={`rounded-md px-2 py-0.5 text-[11px] font-medium tabular-nums ${SHIFT_TONE[s.code]}`}>
          <b>{s.code}</b> {SHIFT_NAMES[s.code]} · {fmt(s.from)} – {fmt(s.to)}
        </span>
      ))}
    </div>
  )
}

function ShiftToggle({ on, set }) {
  return (
    <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-muted-foreground">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="size-4 accent-[var(--seros-navy-600)]" /> Also show the day and night shifts
    </label>
  )
}

// One group's rotations: on and off dates, with the shift split under each. The group is navy, its reliever teal.
function Schedule({ title, rows, tone, shifts }) {
  const head = tone === 'relieving' ? 'bg-[var(--seros-teal-600)]' : 'bg-[var(--seros-navy-600)]'
  return (
    <div className="min-w-0 flex-1 overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <p className={`${head} px-4 py-2.5 text-sm font-semibold text-white`}>{title}</p>
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-[var(--seros-navy-100)] text-left text-[11px] tracking-widest text-[var(--seros-navy-700)] uppercase dark:bg-muted dark:text-muted-foreground">
            <th className="px-3 py-1.5">On</th>
            <th className="px-3 py-1.5">Off</th>
            <th className="px-3 py-1.5 text-right">Days</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <RotationRow key={r.on} r={r} stripe={i % 2 === 1} shifts={shifts} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function RotationRow({ r, extra, stripe, shifts }) {
  const bg = stripe ? 'bg-[var(--seros-blue-50)] dark:bg-muted/30' : ''
  return (
    <>
      <tr className={`border-t border-border ${bg}`}>
        <td className="px-3 pt-2 font-medium tabular-nums">{fmt(r.on)}</td>
        <td className="px-3 pt-2 font-medium tabular-nums">{fmt(r.off)}</td>
        <td className="px-3 pt-2 text-right tabular-nums text-muted-foreground">{r.days}</td>
        {extra}
      </tr>
      {shifts ? (
        <tr className={bg}>
          <td colSpan={extra ? 6 : 3} className="px-3 pb-2">
            <Shifts shifts={r.shifts} />
          </td>
        </tr>
      ) : (
        <tr className={bg}><td colSpan={extra ? 6 : 3} className="h-2" /></tr>
      )}
    </>
  )
}

function PlanTab({ options, canAdd, onSaved, prefill }) {
  const [f, setF] = useState({ rig: prefill ? String(prefill.rig) : '', crew_grp: prefill ? String(prefill.crew_grp) : '', relieving_crew_grp: '', on: '', rotations: '3' })
  const [locked, setLocked] = useState(false)
  const [errors, setErrors] = useState({})
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [shifts, setShifts] = useState(false)
  const rig = options.rigs.find((r) => String(r.id) === String(f.rig))
  const groups = useMemo(() => rig?.groups || [], [rig])
  const group = groups.find((g) => String(g.id) === String(f.crew_grp))
  const set = (patch) => {
    setF((p) => ({ ...p, ...patch }))
    setPreview(null)
  }

  async function pickGroup(id) {
    setErrors({})
    setLocked(false)
    set({ crew_grp: id, relieving_crew_grp: '', on: '' })
    if (!id) return
    const res = await apiFetch(`${API}next-date/?crew_grp=${id}`)
    if (!res.ok) return
    const d = await res.json()
    setF((p) => (String(p.crew_grp) !== String(id) ? p : { ...p, on: d.next_on || '', relieving_crew_grp: d.relieving_crew_grp ? String(d.relieving_crew_grp) : '' }))
    setLocked(Boolean(d.relieving_crew_grp))
  }

  async function send(path, method = 'POST') {
    setBusy(true)
    setErrors({})
    try {
      const res = await apiFetch(path, { method, body: JSON.stringify({ ...f, rotations: Number(f.rotations) || 0 }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setPreview(null)
        setErrors(data)
        return null
      }
      return data
    } finally {
      setBusy(false)
    }
  }

  async function show() {
    const data = await send(`${API}preview/`)
    if (data) setPreview(data)
  }

  async function save() {
    const data = await send(API)
    if (!data) return
    toast.success(`Saved ${data.created} rotations for ${data.rig_name}.`)
    setPreview(null)
    onSaved()
    pickGroup(f.crew_grp)
  }

  useEffect(() => {
    if (!prefill) return
    apiFetch(`${API}next-date/?crew_grp=${prefill.crew_grp}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => {
        if (!d) return
        setF((p) => ({ ...p, on: d.next_on || '', relieving_crew_grp: d.relieving_crew_grp ? String(d.relieving_crew_grp) : '' }))
        setLocked(Boolean(d.relieving_crew_grp))
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const others = groups.filter((g) => String(g.id) !== String(f.crew_grp))
  const conflicts = errors.conflicts || []
  return (
    <div className="flex flex-col gap-5">
      <Help>Add on and off dates for a pair of crew groups. Fill in the form, press <b>Show schedule</b> to preview (nothing is saved), then <b>Save schedule</b>.</Help>
      <div className={`${CARD} grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3`}>
        <Field label="Rig">
          <SearchSelect value={f.rig} onChange={(v) => { setLocked(false); set({ rig: v, crew_grp: '', relieving_crew_grp: '', on: '' }) }} options={options.rigs.map((r) => ({ value: r.id, label: r.active ? r.name : `${r.name} (inactive)` }))} blank="Select the rig…" />
        </Field>
        <Field label="Crew group" error={errors.crew_grp}>
          <select value={f.crew_grp} disabled={!rig} onChange={(e) => pickGroup(e.target.value)} className={SELECT}>
            <option value="">{rig ? 'Select…' : 'Pick a rig first'}</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </Field>
        <Field label="Relieving crew group" error={errors.relieving_crew_grp} hint={locked ? 'These two groups are already paired, so this cannot change.' : 'The group that takes over when this group comes off the rig. Saving pairs the two groups.'}>
          <select value={f.relieving_crew_grp} disabled={!group || locked} onChange={(e) => set({ relieving_crew_grp: e.target.value })} className={SELECT}>
            <option value="">Select…</option>
            {others.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </Field>
        <Field label="Hitch (days)" hint="Set on the Rig Crew Groups page.">
          <Input value={group ? group.hitch : ''} readOnly disabled className="w-28 h-9 bg-background" />
        </Field>
        <Field label="First crew change on" error={errors.on} hint={group && f.on ? 'Filled in from where this group\'s dates end.' : 'The day this group goes on the rig.'}>
          <Input type="date" value={f.on} onChange={(e) => set({ on: e.target.value })} className="w-44 h-9 bg-background" />
        </Field>
        <Field label={`How many rotations (1 to ${options.max_rotations})`} hint="One rotation = this group on the rig and then off, with the other group covering." error={errors.rotations}>
          <Input type="number" min={1} max={options.max_rotations} value={f.rotations} onChange={(e) => set({ rotations: e.target.value })} className="w-28 h-9 bg-background" />
        </Field>
      </div>

      {errors._ && (
        <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          <p className="font-medium">{errors._}</p>
          <ul className="mt-1 list-disc pl-5">{conflicts.map((c) => <li key={c}>{c}</li>)}</ul>
          {errors.conflict_count > conflicts.length && <p className="mt-1">…and {errors.conflict_count - conflicts.length} more.</p>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={show} disabled={busy || !canAdd} className="bg-[var(--seros-navy-600)] text-white hover:bg-[var(--seros-navy-700)]">Show schedule</Button>
        <Button onClick={save} disabled={busy || !preview || !canAdd} className="bg-[var(--seros-teal-600)] text-white hover:bg-[var(--seros-teal-700)]">Save schedule</Button>
        {!preview && <p className="text-xs text-muted-foreground">Show the schedule first. Nothing is saved until you save it.</p>}
      </div>

      {preview?.warnings?.map((w) => (
        <p key={w} className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-300"><AlertTriangle className="size-4" /> {w}</p>
      ))}
      {preview && <ShiftToggle on={shifts} set={setShifts} />}
      {preview && (
        <div className="flex flex-col gap-4 lg:flex-row">
          <Schedule title={`Crew group ${preview.group.name} · on the rig first`} rows={preview.group.rotations} shifts={shifts} />
          <Schedule tone="relieving" title={`Relieving crew group ${preview.relieving.name}`} rows={preview.relieving.rotations} shifts={shifts} />
        </div>
      )}
    </div>
  )
}

function ListTab({ options, canDelete, refresh, start }) {
  const [filters, setFilters] = useState({ rig: start ? String(start.rig) : '', crew_grp: start ? String(start.crew_grp) : '', date_from: '', date_to: '' })
  const [offset, setOffset] = useState(0)
  const [data, setData] = useState(null)
  const [del, setDel] = useState(null)
  const [shifts, setShifts] = useState(false)
  const rig = options.rigs.find((r) => String(r.id) === String(filters.rig))

  const [reload, setReload] = useState(0)
  useEffect(() => {
    let live = true
    const qs = new URLSearchParams({ offset: String(offset) })
    for (const [k, v] of Object.entries(filters)) if (v) qs.set(k, v)
    apiFetch(`${API}?${qs}`)
      .then((res) => (res.ok ? res.json() : { count: 0, results: [], page_size: 50 }))
      .then((j) => live && setData(j))
    return () => { live = false }
  }, [filters, offset, refresh, reload])

  const set = (patch) => {
    setFilters((p) => ({ ...p, ...patch }))
    setOffset(0)
  }
  const size = data?.page_size || 50
  return (
    <div className="flex flex-col gap-4">
      <Help>Every date a crew group goes on and off a rig, past and planned. Pick a rig and a group to narrow it down.</Help>
      <div className={`${CARD} flex flex-wrap items-end gap-3 p-4`}>
        <Field label="Rig">
          <div className="w-56"><SearchSelect value={filters.rig} onChange={(v) => set({ rig: v, crew_grp: '' })} options={options.rigs.map((r) => ({ value: r.id, label: r.name }))} blank="All rigs" /></div>
        </Field>
        <Field label="Crew group">
          <select value={filters.crew_grp} disabled={!rig} onChange={(e) => set({ crew_grp: e.target.value })} className={`${SELECT} w-32`}>
            <option value="">All</option>
            {(rig?.groups || []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </Field>
        <Field label="On the rig between"><Input type="date" value={filters.date_from} onChange={(e) => set({ date_from: e.target.value })} className="w-40 h-9 bg-background" /></Field>
        <Field label="to"><Input type="date" value={filters.date_to} onChange={(e) => set({ date_to: e.target.value })} className="w-40 h-9 bg-background" /></Field>
        {canDelete && (
          <Button variant="outline" disabled={!filters.crew_grp} title={filters.crew_grp ? '' : 'Pick a rig and a crew group first'} onClick={() => setDel({ crew_grp: filters.crew_grp, from: today(), info: null, error: '' })} className="ml-auto">
            <Trash2 className="size-4" /> Delete from a date…
          </Button>
        )}
      </div>

      <ShiftToggle on={shifts} set={setShifts} />
      {!data ? <RigLoading /> : data.results.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">No rotations match.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[var(--seros-navy-600)] text-left text-[11px] tracking-widest text-white uppercase">
                <th className="px-3 py-2">On</th><th className="px-3 py-2">Off</th><th className="px-3 py-2 text-right">Days</th>
                <th className="px-3 py-2">Rig</th><th className="px-3 py-2">Crew group</th><th className="px-3 py-2">Relieving group</th>
              </tr>
            </thead>
            <tbody>
              {data.results.map((r) => (
                <RotationRow key={r.id} r={r} shifts={shifts} extra={<><td className="px-3 pt-2">{r.rig_name}</td><td className="px-3 pt-2 font-medium">{r.crew_grp_name}</td><td className="px-3 pt-2">{r.relieving_crew_grp_name}</td></>} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.count > size && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>{offset + 1} to {Math.min(offset + size, data.count)} of {data.count.toLocaleString()}</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - size))}>Previous</Button>
            <Button variant="outline" size="sm" disabled={offset + size >= data.count} onClick={() => setOffset(offset + size)}>Next</Button>
          </div>
        </div>
      )}
      {del && <DeleteDialog del={del} setDel={setDel} onDone={() => { setDel(null); setReload((n) => n + 1) }} />}
    </div>
  )
}

function DeleteDialog({ del, setDel, onDone }) {
  const [busy, setBusy] = useState(false)
  const post = (path) => apiFetch(path, { method: 'POST', body: JSON.stringify({ crew_grp: del.crew_grp, from: del.from }) })

  useEffect(() => {
    let live = true
    if (!del.from) return undefined
    post(`${API}remove-preview/`).then(async (res) => {
      const j = await res.json().catch(() => ({}))
      if (live) setDel((d) => ({ ...d, info: res.ok ? j : null, error: res.ok ? '' : Object.values(j).join(' ') }))
    })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [del.from, del.crew_grp])

  async function confirm() {
    setBusy(true)
    const res = await post(`${API}remove-from/`)
    const j = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return setDel((d) => ({ ...d, error: j.error || Object.values(j).join(' ') }))
    toast.success(`Deleted ${j.deleted} rotations.`)
    onDone()
  }
  const info = del.info
  return (
    <Dialog open onOpenChange={(o) => !o && setDel(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete rotations from a date</DialogTitle>
          <DialogDescription>Removes the rotations of this crew group and its relieving group that end on or after the date. This cannot be undone from this page; it is recorded in the history.</DialogDescription>
        </DialogHeader>
        <Field label="Delete from"><Input type="date" value={del.from} onChange={(e) => setDel((d) => ({ ...d, from: e.target.value }))} className="w-44 h-9 bg-background" /></Field>
        {del.error && <p className="text-sm text-destructive">{del.error}</p>}
        {info && (
          <div className="rounded-lg border border-border p-3 text-sm">
            <p><b>{info.count}</b> rotation(s) of group {info.groups.join(' and ')} will be deleted.</p>
            {info.service_lines > 0 && <p className="mt-1 flex items-center gap-2 text-amber-700 dark:text-amber-300"><AlertTriangle className="size-4 shrink-0" /> {info.service_lines} service line(s) of this rig sit on these dates. They are not changed.</p>}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setDel(null)}>Cancel</Button>
          <Button variant="destructive" disabled={busy || !info || info.count === 0} onClick={confirm}>Delete {info ? info.count : ''} rotation(s)</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const STATE = {
  ok: { label: 'Planned', tone: 'bg-[var(--seros-teal-100)] text-[var(--seros-teal-700)]' },
  soon: { label: 'Running out', tone: 'bg-amber-100 text-amber-800' },
  ended: { label: 'No dates ahead', tone: 'bg-muted text-muted-foreground' },
}

// The main view: one line per rig pair, answering "who is on the rig today and when does it change?".
function PairsTab({ canAdd, onPlan, onList, refresh }) {
  const [data, setData] = useState(null)
  const [q, setQ] = useState('')
  const [all, setAll] = useState(false)
  useEffect(() => {
    let live = true
    apiFetch(`${API}pairs/`).then(async (res) => live && setData(res.ok ? await res.json() : { pairs: [] }))
    return () => { live = false }
  }, [refresh])
  if (!data) return <RigLoading />
  const live = data.pairs.filter((p) => p.on_now || p.next)
  const rows = (all ? data.pairs : live)
    .filter((p) => p.rig_name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((x, y) => (x.next?.on || '9999').localeCompare(y.next?.on || '9999') || x.rig_name.localeCompare(y.rig_name))
  const th = 'px-4 py-2.5 text-left'
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a rig…" className="h-9 w-56 bg-background" />
        <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} className="size-4 accent-[var(--seros-navy-600)]" />
          Also show {data.pairs.length - live.length} old pairs with no dates ahead
        </label>
        <p className="ml-auto text-sm text-muted-foreground">Today is {fmt(data.today)}</p>
      </div>
      {rows.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">Nothing to show.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[var(--seros-navy-600)] text-[11px] tracking-widest text-white uppercase">
                <th className={th}>Rig</th>
                <th className={th}>On the rig now</th>
                <th className={th}>Off the rig now</th>
                <th className={th}>Next crew change</th>
                <th className={th}>Dates planned</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {rows.map((p, i) => {
                const st = STATE[p.state]
                const off = p.on_now ? p.groups.find((g) => g.id !== p.on_now.group_id)?.name : null
                return (
                  <tr key={`${p.rig}-${p.groups.map((g) => g.id).join('-')}`} className={`border-t border-border ${i % 2 ? 'bg-[var(--seros-blue-50)] dark:bg-muted/30' : ''}`}>
                    <td className="px-4 py-3 font-semibold text-[var(--seros-navy-700)] dark:text-foreground">{p.rig_name}</td>
                    <td className="px-4 py-3">{p.on_now ? <span className="rounded-md bg-[var(--seros-navy-600)] px-2.5 py-1 font-semibold text-white">Group {p.on_now.group}</span> : <span className="text-muted-foreground">—</span>}</td>
                    <td className="px-4 py-3">{off ? <span className="rounded-md bg-[var(--seros-teal-100)] px-2.5 py-1 font-semibold text-[var(--seros-teal-700)]">Group {off}</span> : <span className="text-muted-foreground">—</span>}</td>
                    <td className="px-4 py-3">{p.next ? <><b>{fmt(p.next.on)}</b> <span className="text-muted-foreground">· Group {p.next.group} comes on ({p.next.days === 1 ? 'tomorrow' : `in ${p.next.days} days`})</span></> : <span className="text-muted-foreground">—</span>}</td>
                    <td className="px-4 py-3"><span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${st.tone}`}>{st.label}</span> <span className="text-muted-foreground">to {fmt(p.planned_until)}</span></td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {canAdd && p.state !== 'ok' && <Button size="sm" onClick={() => onPlan({ rig: p.rig, crew_grp: p.groups[0].id })} className="mr-1 bg-[var(--seros-teal-600)] text-white hover:bg-[var(--seros-teal-700)]">Add dates</Button>}
                      <Button size="sm" variant="ghost" onClick={() => onList({ rig: p.rig, crew_grp: p.groups[0].id })}>All dates</Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default function CrewRotationPage() {
  const { user } = useAuth()
  const [options, setOptions] = useState(null)
  const [tab, setTab] = useState('pairs')
  const [start, setStart] = useState(null)
  const [refresh, setRefresh] = useState(0)
  usePageSubtitle(options ? `${options.rigs.length} rig(s) with crew groups` : null)

  useEffect(() => {
    apiFetch(`${API}options/`).then(async (res) => res.ok && setOptions(await res.json()))
  }, [])

  if (!can(user, MENU_KEY, 'view')) return <AccessDenied />
  if (!options) return <RigLoading />
  const canAdd = can(user, MENU_KEY, 'add')
  const shown = tab === 'plan' && !canAdd ? 'pairs' : tab
  const go = (k, patch) => {
    setStart({ ...patch, n: (start?.n || 0) + 1 })
    setTab(k)
  }
  const TITLES = { pairs: 'Who is on each rig now', plan: 'Add dates for a pair of crew groups', list: 'All on and off dates' }
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        {shown !== 'pairs' && <Button variant="outline" size="sm" onClick={() => setTab('pairs')}>← Back</Button>}
        <h2 className="text-lg font-semibold text-[var(--seros-navy-700)] dark:text-foreground">{TITLES[shown]}</h2>
        {shown === 'pairs' && (
          <div className="ml-auto flex gap-2">
            {canAdd && <Button size="sm" onClick={() => go('plan', null)} className="bg-[var(--seros-teal-600)] text-white hover:bg-[var(--seros-teal-700)]">Add dates</Button>}
            <Button size="sm" variant="outline" onClick={() => go('list', null)}>All dates</Button>
          </div>
        )}
      </div>
      {shown === 'pairs' && <PairsTab canAdd={canAdd} refresh={refresh} onPlan={(p) => go('plan', p)} onList={(p) => go('list', p)} />}
      {shown === 'plan' && <PlanTab key={`plan-${start?.n || 0}`} options={options} canAdd={canAdd} prefill={start?.rig ? start : null} onSaved={() => setRefresh((n) => n + 1)} />}
      {shown === 'list' && <ListTab key={`list-${start?.n || 0}`} options={options} canDelete={can(user, MENU_KEY, 'delete')} refresh={refresh} start={start?.rig ? start : null} />}
    </div>
  )
}
