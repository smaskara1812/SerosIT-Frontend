import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle } from 'lucide-react'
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

const MENU_KEY = 'hr.crew_mapping'
const API = '/api/hr/crew-mapping/'
const fmt = (iso) => (iso ? iso.split('-').reverse().join('/') : '')
const LABEL = 'text-[11px] font-bold tracking-widest text-[var(--seros-navy-600)] uppercase dark:text-muted-foreground'
const SELECT = 'h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus:border-ring focus:ring-3 focus:ring-ring/50 disabled:bg-muted disabled:opacity-70'
const TEAL = 'bg-[var(--seros-teal-600)] text-white hover:bg-[var(--seros-teal-700)]'
const NAVY = 'bg-[var(--seros-navy-600)] text-white hover:bg-[var(--seros-navy-700)]'

function Field({ label, children, error }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className={LABEL}>{label}</p>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

const msg = (data) => (typeof data?._ === 'string' ? data._ : '')
const list = (v) => (Array.isArray(v) ? v : v ? [v] : [])

// A rig picker and its crew group picker, side by side.
function GroupPick({ options, rig, group, onChange, anyGroup = false, error }) {
  const r = options.rigs.find((x) => String(x.id) === String(rig))
  return (
    <>
      <Field label="Rig"><SearchSelect value={rig} onChange={(v) => onChange(v, '')} options={options.rigs.map((x) => ({ value: x.id, label: x.name }))} blank="Select the rig…" /></Field>
      <Field label="Crew group" error={error}>
        <select value={group} disabled={!r} onChange={(e) => onChange(rig, e.target.value)} className={SELECT}>
          <option value="">{r ? (anyGroup ? 'All groups' : 'Select…') : 'Pick a rig first'}</option>
          {(r?.groups || []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      </Field>
    </>
  )
}

function Problems({ data }) {
  if (!data) return null
  const items = list(data.employees)
  return (
    <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
      {msg(data) && <p className="font-medium">{msg(data)}</p>}
      {items.length > 0 && <ul className="list-disc pl-5">{items.map((i) => <li key={i}>{i}</li>)}</ul>}
      {['crew_grp', 'from', 'to'].filter((k) => data[k]).map((k) => <p key={k}>{data[k]}</p>)}
    </div>
  )
}

async function post(path, body) {
  const res = await apiFetch(API + path, { method: 'POST', body: JSON.stringify(body) })
  return { ok: res.ok, data: await res.json().catch(() => ({})) }
}

// Shows "Moved ..." with an Undo button that takes the move back (the server refuses once the rows have changed).
async function movedToast(text, moves, onChange) {
  toast.success(text, {
    duration: 12000,
    action: {
      label: 'Undo',
      onClick: async () => {
        const { ok, data } = await post('undo-move/', { moves })
        if (!ok) return toast.error([msg(data), ...list(data.employees)].filter(Boolean).join(' ') || 'Could not undo.')
        toast.success('Move undone.')
        onChange()
      },
    },
  })
}

// Move a person to another crew group of their rig, from today: a letter button, then a confirmation.
export function MoveTo({ groups, current, employee, today, onMoved }) {
  const [busy, setBusy] = useState(false)
  const [target, setTarget] = useState(null)
  const from = groups.find((g) => String(g.id) === String(current))
  async function go() {
    setBusy(true)
    const { ok, data } = await post('move/', { crew_grp: target.id, from: today, employees: [employee.id] })
    setBusy(false)
    if (!ok) {
      toast.error([msg(data), ...list(data.employees), data.crew_grp, data.from].filter(Boolean).join(' ') || 'Could not move.')
      return setTarget(null)
    }
    movedToast(`${employee.name} moved to group ${target.name}.`, data.moves, onMoved)
    setTarget(null)
    onMoved()
  }
  const others = groups.filter((g) => String(g.id) !== String(current))
  if (!others.length) return null
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
      move to
      {others.map((g) => <button key={g.id} type="button" onClick={() => setTarget(g)} title={`Move ${employee.name} to group ${g.name} from today`} className="rounded border border-[var(--seros-navy-200)] px-1.5 py-0.5 font-semibold text-[var(--seros-navy-600)] hover:bg-[var(--seros-navy-600)] hover:text-white">{g.name}</button>)}
      {target && (
        <Dialog open onOpenChange={(o) => !o && !busy && setTarget(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Move {employee.name} to group {target.name}?</DialogTitle>
              <DialogDescription>
                {from ? `They leave group ${from.name} and join group ${target.name}` : `They join group ${target.name}`} from today, {fmt(today)}. Their present row ends yesterday. You can undo it right after.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" disabled={busy} onClick={() => setTarget(null)}>Cancel</Button>
              <Button className={TEAL} disabled={busy} onClick={go} autoFocus>Yes, move</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </span>
  )
}

// Add people to a crew group: pick the group and the date, then search for people and tick them in.
export function AddDialog({ options, start, canMove = false, onClose, onDone }) {
  const [rig, setRig] = useState(start?.rig ? String(start.rig) : '')
  const [group, setGroup] = useState(start?.crew_grp ? String(start.crew_grp) : '')
  const [from, setFrom] = useState(options.today)
  const [q, setQ] = useState('')
  const [found, setFound] = useState([])
  const [picked, setPicked] = useState([])
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const [pasting, setPasting] = useState(false)
  const [text, setText] = useState('')
  const [movers, setMovers] = useState([])
  const [unknown, setUnknown] = useState([])

  useEffect(() => {
    let live = true
    const t = setTimeout(() => apiFetch(`${API}candidates/?q=${encodeURIComponent(q)}`).then(async (res) => live && setFound(res.ok ? await res.json() : [])), 200)
    return () => { live = false; clearTimeout(t) }
  }, [q])

  async function readCodes() {
    const { ok, data } = await post('resolve/', { text })
    if (!ok) return toast.error('Could not read the staff codes.')
    setPicked((p) => [...p, ...data.free.filter((f) => !p.some((x) => x.id === f.id))])
    setMovers(canMove ? data.elsewhere.filter((e) => String(e.crew_grp) !== String(group)) : [])
    setUnknown(data.unknown)
    setPasting(false)
    setText('')
  }

  async function save() {
    setBusy(true)
    let added = 0
    let moved = 0
    if (picked.length) {
      const r = await post('', { crew_grp: group, from, employees: picked.map((p) => p.id) })
      if (!r.ok) { setBusy(false); return setErr(r.data) }
      added = r.data.added
    }
    if (movers.length) {
      const r = await post('move/', { crew_grp: group, from, employees: movers.map((p) => p.id) })
      if (!r.ok) { setBusy(false); toast.error(added ? `Added ${added}, but the moves failed.` : 'Nobody was moved.'); return setErr(r.data) }
      moved = r.data.moved
    }
    setBusy(false)
    toast.success([added && `Added ${added} ${added === 1 ? 'person' : 'people'}`, moved && `moved ${moved}`].filter(Boolean).join(', ') + '.')
    onDone()
  }
  const isPicked = (id) => picked.some((p) => p.id === id)
  const toggle = (f) => setPicked((p) => (p.some((x) => x.id === f.id) ? p.filter((x) => x.id !== f.id) : [...p, f]))
  // People already ticked stay at the top of the list, whatever is typed in the search box.
  const rows = [...picked, ...found.filter((f) => !isPicked(f.id))]
  const allShownTicked = found.length > 0 && found.every((f) => isPicked(f.id))
  const rigName = options.rigs.find((x) => String(x.id) === String(rig))?.name
  const groupName = options.rigs.find((x) => String(x.id) === String(rig))?.groups.find((g) => String(g.id) === String(group))?.name
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-0 p-0 sm:max-w-[min(48rem,calc(100%-2rem))]">
        <DialogHeader className="border-b border-border bg-[var(--seros-navy-50)] px-6 py-4 dark:bg-card">
          <DialogTitle className="text-lg text-[var(--seros-navy-800)] dark:text-foreground">Add people to a crew group</DialogTitle>
          <DialogDescription className="text-sm">Tick the people, choose the group, press Add. Only active employees who are in no crew group are listed.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 px-6 pt-5 sm:grid-cols-[1fr_1fr_1fr]">
          <GroupPick options={options} rig={rig} group={group} onChange={(r, g) => { setRig(r); setGroup(g) }} />
          <Field label="In the group from" error={err?.from}><Input type="date" value={from} max={options.today} onChange={(e) => setFrom(e.target.value)} className="h-9 bg-background" /></Field>
        </div>
        <div className="flex flex-col gap-2 px-6 py-5">
          <div className="flex items-center gap-3">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or staff code…" className="h-10 flex-1 bg-background" autoFocus />
            <Button variant="outline" onClick={() => setPasting((v) => !v)}>Paste staff codes</Button>
            <Button variant="outline" disabled={found.length === 0} onClick={() => setPicked((p) => (allShownTicked ? p.filter((x) => !found.some((f) => f.id === x.id)) : [...p, ...found.filter((f) => !p.some((x) => x.id === f.id))]))}>
              {allShownTicked ? 'Untick all shown' : `Tick all shown (${found.length})`}
            </Button>
          </div>
          {pasting && (
            <div className="flex flex-col gap-2 rounded-lg border border-[var(--seros-teal-300,#5eead4)] bg-[var(--seros-blue-50)] p-3 dark:bg-card">
              <p className="text-xs text-muted-foreground">Paste a column of staff codes from Excel (one per line, or separated by spaces or commas). Names next to them are ignored.</p>
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} autoFocus placeholder={'50009918\n50010034\n…'} className="w-full rounded-lg border border-input bg-background p-2 font-mono text-sm outline-none focus:border-ring focus:ring-3 focus:ring-ring/50" />
              <div className="flex justify-end gap-2"><Button variant="outline" size="sm" onClick={() => setPasting(false)}>Cancel</Button><Button size="sm" className={TEAL} disabled={!text.trim()} onClick={readCodes}>Find these people</Button></div>
            </div>
          )}
          {(movers.length > 0 || unknown.length > 0) && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              {movers.length > 0 && (
                <div>
                  <p><b>{movers.length}</b> pasted {movers.length === 1 ? 'person is' : 'people are'} already in another crew group and will be <b>moved</b> to the group above:</p>
                  <p className="mt-1 text-xs">{movers.map((m) => `${m.name} (${m.rig_name} ${m.crew_grp_name})`).join(', ')}</p>
                  <button type="button" className="mt-1 text-xs underline" onClick={() => setMovers([])}>Do not move them</button>
                </div>
              )}
              {unknown.length > 0 && <p className={movers.length ? 'mt-2' : ''}>Not found among active employees you can see: <span className="font-mono">{unknown.join(', ')}</span></p>}
            </div>
          )}
          <div className="max-h-[40vh] min-h-48 overflow-y-auto rounded-lg border border-border">
            {rows.length === 0 && <p className="p-4 text-sm text-muted-foreground">Nobody matches. Everyone active is already in a crew group, or the search is too narrow.</p>}
            {rows.map((f) => (
              <label key={f.id} className={`flex cursor-pointer items-center gap-3 border-b border-border/60 px-4 py-2.5 text-sm last:border-b-0 hover:bg-accent ${isPicked(f.id) ? 'bg-[var(--seros-teal-50,#e6f6f4)] dark:bg-accent' : ''}`}>
                <input type="checkbox" checked={isPicked(f.id)} onChange={() => toggle(f)} className="size-4 accent-[var(--seros-teal-600)]" />
                <span className="flex-1 truncate font-medium">{f.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{f.rank_name}</span>
                <span className="w-20 shrink-0 text-right font-mono text-xs text-muted-foreground">{f.staff_id}</span>
              </label>
            ))}
          </div>
          {err?.employees && !Array.isArray(err.employees) && <p className="text-xs text-destructive">{err.employees}</p>}
          <Problems data={err} />
        </div>
        <DialogFooter className="m-0 items-center rounded-b-xl border-t border-border bg-muted/40 px-6 py-3 sm:justify-between">
          <p className="text-sm text-muted-foreground">{picked.length + movers.length === 0 ? 'Nobody ticked yet.' : `${picked.length + movers.length} ticked${movers.length ? ` (${movers.length} to move)` : ''}${groupName ? ` · going to ${rigName} group ${groupName}` : ' · now choose the rig and group above'}`}</p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button className={TEAL} disabled={busy || !group || !from || picked.length + movers.length === 0} onClick={save}>{picked.length + movers.length > 0 ? `Add ${picked.length + movers.length}` : 'Add'} {picked.length + movers.length === 1 ? 'person' : 'people'}</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function MoveDialog({ options, rows, onClose, onDone, onUndone }) {
  const [rig, setRig] = useState('')
  const [group, setGroup] = useState('')
  const [from, setFrom] = useState(options.today)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true)
    const { ok, data } = await post('move/', { crew_grp: group, from, employees: rows.map((r) => r.fs_emp) })
    setBusy(false)
    if (!ok) return setErr(data)
    movedToast(`Moved ${data.moved} ${data.moved === 1 ? 'person' : 'people'}.`, data.moves, onUndone)
    onDone()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Move {rows.length} {rows.length === 1 ? 'person' : 'people'} to another crew group</DialogTitle>
          <DialogDescription>{rows.slice(0, 4).map((r) => r.name).join(', ')}{rows.length > 4 ? ` and ${rows.length - 4} more` : ''}. Their present row ends the day before the date below.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <GroupPick options={options} rig={rig} group={group} onChange={(r, g) => { setRig(r); setGroup(g) }} error={err?.crew_grp} />
        </div>
        <Field label="In the new group from" error={err?.from}><Input type="date" value={from} max={options.today} onChange={(e) => setFrom(e.target.value)} className="h-9 w-44 bg-background" /></Field>
        <Problems data={err && { ...err, crew_grp: undefined, from: undefined }} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button className={NAVY} disabled={busy || !group || !from} onClick={save}>Move</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function CloseDialog({ options, rows, onClose, onDone }) {
  const [to, setTo] = useState(options.today)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true)
    const { ok, data } = await post('close/', { ids: rows.map((r) => r.id), to })
    setBusy(false)
    if (!ok) return setErr(data)
    toast.success(`Removed ${data.closed} from their group.`)
    onDone()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Take {rows.length} {rows.length === 1 ? 'person' : 'people'} out of their crew group</DialogTitle>
          <DialogDescription>{rows.slice(0, 4).map((r) => r.name).join(', ')}{rows.length > 4 ? ` and ${rows.length - 4} more` : ''}. Their history stays; the row gets an end date.</DialogDescription>
        </DialogHeader>
        <Field label="Last day in the group" error={err?.to}><Input type="date" value={to} max={options.today} onChange={(e) => setTo(e.target.value)} className="h-9 w-44 bg-background" /></Field>
        <Problems data={err && { ...err, to: undefined }} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="destructive" disabled={busy || !to} onClick={save}>Take out of the group</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// People who have left but are still counted in a crew group.
function CleanupDialog({ onClose, onDone }) {
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { apiFetch(`${API}cleanup/`).then(async (res) => setData(res.ok ? await res.json() : { count: 0, results: [] })) }, [])
  async function closeAll() {
    setBusy(true)
    const { ok, data: d } = await post('cleanup-close/', {})
    setBusy(false)
    if (!ok) return toast.error(msg(d) || 'Could not close them.')
    toast.success(`Closed ${d.closed} memberships.`)
    onDone()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>People who have left but are still in a crew group</DialogTitle>
          <DialogDescription>Closing sets each row's last day to the person's leaving date. Nothing is deleted.</DialogDescription>
        </DialogHeader>
        {!data ? <RigLoading /> : (
          <div className="max-h-80 overflow-y-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead><tr className="bg-[var(--seros-navy-600)] text-left text-[11px] tracking-widest text-white uppercase"><th className="px-3 py-1.5">Person</th><th className="px-3 py-1.5">Rig · group</th><th className="px-3 py-1.5">Left on</th></tr></thead>
              <tbody>
                {data.results.map((r, i) => (
                  <tr key={r.id} className={`border-t border-border ${i % 2 ? 'bg-[var(--seros-blue-50)] dark:bg-muted/30' : ''}`}>
                    <td className="px-3 py-1.5">{r.name}</td><td className="px-3 py-1.5">{r.rig_name} · {r.crew_grp_name}</td><td className="px-3 py-1.5 tabular-nums">{r.left_on ? fmt(r.left_on) : 'not recorded (today is used)'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button className={NAVY} disabled={busy || !data?.count} onClick={closeAll}>Close all {data?.count || ''}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function CrewMappingPage() {
  const { user } = useAuth()
  const [options, setOptions] = useState(null)
  const [filters, setFilters] = useState({ rig: '', crew_grp: '', state: 'open', q: '' })
  const [offset, setOffset] = useState(0)
  const [data, setData] = useState(null)
  const [pick, setPick] = useState([])
  const [dialog, setDialog] = useState(null)
  const [reload, setReload] = useState(0)
  const [leftCount, setLeftCount] = useState(0)
  usePageSubtitle(data ? `${data.count.toLocaleString()} row(s)` : null)

  useEffect(() => { apiFetch(`${API}options/`).then(async (res) => res.ok && setOptions(await res.json())) }, [])
  useEffect(() => {
    let live = true
    const qs = new URLSearchParams({ offset: String(offset), state: filters.state })
    for (const k of ['rig', 'crew_grp', 'q']) if (filters[k]) qs.set(k, filters[k])
    apiFetch(`${API}?${qs}`).then((res) => (res.ok ? res.json() : { count: 0, results: [], page_size: 50 })).then((j) => live && setData(j))
    apiFetch(`${API}cleanup/`).then((res) => (res.ok ? res.json() : { count: 0 })).then((j) => live && setLeftCount(j.count))
    return () => { live = false }
  }, [filters, offset, reload])

  if (!can(user, MENU_KEY, 'view')) return <AccessDenied />
  if (!options) return <RigLoading />
  const canAdd = can(user, MENU_KEY, 'add')
  const canEdit = can(user, MENU_KEY, 'edit')
  const set = (patch) => { setFilters((p) => ({ ...p, ...patch })); setOffset(0); setPick([]) }
  const done = () => { setDialog(null); setPick([]); setReload((n) => n + 1) }
  const rows = data?.results || []
  const chosen = rows.filter((r) => pick.includes(r.id))
  const chosenOpen = chosen.filter((r) => !r.to)
  const size = data?.page_size || 50
  const allOn = rows.length > 0 && rows.every((r) => pick.includes(r.id))
  const rig = options.rigs.find((r) => String(r.id) === String(filters.rig))

  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-xl border border-[var(--seros-blue-200)] bg-[var(--seros-blue-50)] px-4 py-3 text-sm leading-relaxed text-[var(--seros-navy-700)] dark:border-border dark:bg-card dark:text-muted-foreground">
        This shows who works in which crew group of a rig. Add people to a group, move someone to another group, or take them out when they leave the group. The crew roster is built from this.
      </p>
      {leftCount > 0 && canEdit && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="size-4 shrink-0" />
          <span><b>{leftCount}</b> {leftCount === 1 ? 'person who has' : 'people who have'} left {leftCount === 1 ? 'is' : 'are'} still counted in a crew group.</span>
          <Button size="sm" variant="outline" className="ml-auto bg-white" onClick={() => setDialog({ type: 'cleanup' })}>Review and close</Button>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[var(--seros-navy-200)] bg-[var(--seros-navy-50)] p-4 shadow-sm dark:border-border dark:bg-card">
        <Field label="Rig"><div className="w-56"><SearchSelect value={filters.rig} onChange={(v) => set({ rig: v, crew_grp: '' })} options={options.rigs.map((r) => ({ value: r.id, label: r.name }))} blank="All rigs" /></div></Field>
        <Field label="Crew group">
          <select value={filters.crew_grp} disabled={!rig} onChange={(e) => set({ crew_grp: e.target.value })} className={`${SELECT} w-32`}>
            <option value="">All</option>
            {(rig?.groups || []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </Field>
        <Field label="Show">
          <select value={filters.state} onChange={(e) => set({ state: e.target.value })} className={`${SELECT} w-52`}>
            <option value="open">People in a group now</option>
            <option value="all">Everyone, including past rows</option>
          </select>
        </Field>
        <Field label="Search"><Input value={filters.q} onChange={(e) => set({ q: e.target.value })} placeholder="Name or staff code…" className="h-9 w-52 bg-background" /></Field>
        <div className="ml-auto flex flex-wrap gap-2">
          {canEdit && <Button variant="outline" disabled={chosenOpen.length === 0} onClick={() => setDialog({ type: 'move' })}>Move{chosenOpen.length ? ` ${chosenOpen.length}` : ''}…</Button>}
          {canEdit && <Button variant="outline" disabled={chosenOpen.length === 0} onClick={() => setDialog({ type: 'close' })}>Take out of group…</Button>}
          {canAdd && <Button className={TEAL} onClick={() => setDialog({ type: 'add' })}>Add people</Button>}
        </div>
      </div>

      {!data ? <RigLoading /> : rows.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">Nobody matches.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[var(--seros-navy-600)] text-left text-[11px] tracking-widest text-white uppercase">
                <th className="w-10 px-3 py-2.5"><input type="checkbox" aria-label="Select all on this page" checked={allOn} onChange={(e) => setPick(e.target.checked ? rows.map((r) => r.id) : [])} className="size-4" /></th>
                <th className="px-3 py-2.5">Person</th><th className="px-3 py-2.5">Staff code</th><th className="px-3 py-2.5">Position</th><th className="px-3 py-2.5">Rig</th><th className="px-3 py-2.5">Group</th><th className="px-3 py-2.5">From</th><th className="px-3 py-2.5">To</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id} className={`border-t border-border ${pick.includes(r.id) ? 'bg-accent' : i % 2 ? 'bg-[var(--seros-blue-50)] dark:bg-muted/30' : ''}`}>
                  <td className="px-3 py-2"><input type="checkbox" aria-label={`Select ${r.name}`} checked={pick.includes(r.id)} onChange={() => setPick((p) => (p.includes(r.id) ? p.filter((x) => x !== r.id) : [...p, r.id]))} className="size-4" /></td>
                  <td className="px-3 py-2 font-medium">{r.name}{!r.emp_active && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">left</span>}</td>
                  <td className="px-3 py-2 tabular-nums">{r.staff_id}</td><td className="px-3 py-2">{r.rank_name}</td><td className="px-3 py-2">{r.rig_name}</td>
                  <td className="px-3 py-2"><div className="flex flex-wrap items-center gap-2"><span className="rounded-md bg-[var(--seros-navy-600)] px-2 py-0.5 text-xs font-semibold text-white">{r.crew_grp_name}</span>{canEdit && !r.to && <MoveTo groups={options.rigs.find((x) => x.id === r.rig)?.groups || []} current={r.crew_grp} employee={{ id: r.fs_emp, name: r.name }} today={options.today} onMoved={done} />}</div></td>
                  <td className="px-3 py-2 tabular-nums">{fmt(r.from)}</td>
                  <td className="px-3 py-2 tabular-nums">{r.to ? fmt(r.to) : <span className="rounded bg-[var(--seros-teal-100)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--seros-teal-700)]">in the group</span>}</td>
                </tr>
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
      {dialog?.type === 'add' && <AddDialog options={options} canMove={canEdit} start={filters.crew_grp ? { rig: filters.rig, crew_grp: filters.crew_grp } : null} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.type === 'move' && <MoveDialog options={options} rows={chosenOpen} onClose={() => setDialog(null)} onDone={done} onUndone={() => setReload((n) => n + 1)} />}
      {dialog?.type === 'close' && <CloseDialog options={options} rows={chosenOpen} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.type === 'cleanup' && <CleanupDialog onClose={() => setDialog(null)} onDone={done} />}
    </div>
  )
}
