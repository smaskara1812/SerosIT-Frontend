import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Download } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { can } from '@/lib/permissions'
import { usePageSubtitle } from '@/context/TopbarContext'
import AccessDenied from '@/components/AccessDenied'
import RigLoading from '@/components/RigLoading'
import SearchSelect from '@/components/SearchSelect'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const MENU_KEY = 'hr.manpower_approval'
const API = '/api/hr/manpower-approval/'
const fmt = (iso) => (iso ? iso.split('-').reverse().join('/') : '')

const STATUS = {
  N: { text: 'Not submitted', tone: 'bg-muted text-muted-foreground' },
  W: { text: 'Awaiting client', tone: 'bg-[var(--seros-amber-100,#fef3c7)] text-[var(--seros-amber-800,#92400e)]' },
  A: { text: 'Approved', tone: 'bg-[var(--seros-teal-400)]/40 text-[var(--seros-teal-800)]' },
}

function Label({ children }) {
  return <p className="text-[11px] font-bold tracking-widest text-[var(--seros-navy-600)] uppercase dark:text-muted-foreground">{children}</p>
}

// the state a row is in as typed: the same rule the server uses
function statusOf(p, today) {
  if (p.doc_submitted !== 'Y') return { code: 'N', days: null }
  if (p.client_approval_dt) return { code: 'A', days: null }
  return { code: 'W', days: p.doc_submitted_dt ? Math.round((new Date(today) - new Date(p.doc_submitted_dt)) / 86400000) : null }
}

export default function ManpowerApprovalPage() {
  const { user } = useAuth()
  const [ended, setEnded] = useState(false)
  const [setup, setSetup] = useState(null)
  const [contract, setContract] = useState('')
  const [rig, setRig] = useState('')
  const [grid, setGrid] = useState(null)
  const [edits, setEdits] = useState({}) // fs_emp -> changed fields
  const [errors, setErrors] = useState({})
  const [filter, setFilter] = useState('')
  const [only, setOnly] = useState('')
  const [saving, setSaving] = useState(false)
  const canEdit = can(user, MENU_KEY, 'edit')
  const canAdd = can(user, MENU_KEY, 'add')
  const dirty = Object.keys(edits).length
  usePageSubtitle(grid ? `${grid.rig.name} · ${grid.people.length} people` : null)

  useEffect(() => {
    apiFetch(`${API}${ended ? '?ended=1' : ''}`).then(async (res) => {
      setSetup(res.ok ? await res.json() : { contracts: [], today: '' })
    })
  }, [ended])

  const current = useMemo(() => setup?.contracts.find((c) => String(c.id) === String(contract)), [setup, contract])

  async function load(c = contract, r = rig) {
    if (!c || !r) return setGrid(null)
    const res = await apiFetch(`${API}?contract=${c}&rig=${r}`)
    const j = await res.json().catch(() => ({}))
    if (!res.ok) return toast.error(j.detail || 'Could not load the people.')
    setGrid(j)
    setEdits({})
    setErrors({})
  }
  function pickContract(v) {
    setContract(v)
    setGrid(null)
    const c = setup.contracts.find((x) => String(x.id) === String(v))
    const one = c && c.rigs.length === 1 ? String(c.rigs[0].id) : ''
    setRig(one)
    if (one) load(v, one)
  }
  function pickRig(v) {
    setRig(v)
    load(contract, v)
  }

  const rows = useMemo(() => {
    if (!grid) return []
    return grid.people.map((p) => ({ ...p, ...(edits[p.fs_emp] || {}) }))
  }, [grid, edits])

  const counts = useMemo(() => {
    const c = { N: 0, W: 0, A: 0 }
    rows.forEach((p) => { c[statusOf(p, grid.today).code] += 1 })
    return c
  }, [rows, grid])

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return rows.filter((p) => (!only || statusOf(p, grid.today).code === only) && (!q || p.name.toLowerCase().includes(q) || String(p.staff_id || '').includes(q) || p.rank.toLowerCase().includes(q)))
  }, [rows, only, filter, grid])

  if (!can(user, MENU_KEY, 'view')) return <AccessDenied />
  if (!setup) return <RigLoading />

  function change(p, patch) {
    setEdits((e) => {
      const base = grid.people.find((x) => x.fs_emp === p.fs_emp)
      const next = { ...(e[p.fs_emp] || {}), ...patch }
      // Y puts today's date in when it is empty; N clears the dates (the rule: N has no dates)
      if (patch.doc_submitted === 'Y' && !(next.doc_submitted_dt ?? base.doc_submitted_dt)) next.doc_submitted_dt = grid.today
      if (patch.doc_submitted === 'N') { next.doc_submitted_dt = null; next.client_approval_dt = null }
      const same = ['doc_submitted', 'doc_submitted_dt', 'client_approval_dt', 'remarks'].every((k) => (next[k] ?? base[k] ?? '') === (base[k] ?? ''))
      const copy = { ...e }
      if (same) delete copy[p.fs_emp]
      else copy[p.fs_emp] = next
      return copy
    })
    setErrors((e) => { const c = { ...e }; delete c[p.fs_emp]; return c })
  }

  async function save() {
    setSaving(true)
    try {
      const payload = Object.entries(edits).map(([id, v]) => {
        const base = grid.people.find((x) => String(x.fs_emp) === id)
        const m = { ...base, ...v }
        return { fs_emp: Number(id), doc_submitted: m.doc_submitted, doc_submitted_dt: m.doc_submitted_dt || '', client_approval_dt: m.client_approval_dt || '', remarks: m.remarks || '' }
      })
      const res = await apiFetch(`${API}save/`, { method: 'POST', body: JSON.stringify({ contract: Number(contract), rig: Number(rig), rows: payload }) })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) {
        setErrors(Object.fromEntries(Object.entries(j.rows || {}).map(([k, v]) => [k, v])))
        return toast.error(j.detail || 'Could not save.')
      }
      toast.success(`Saved: ${j.created} new, ${j.updated} changed.`)
      await load()
    } finally {
      setSaving(false)
    }
  }
  async function download() {
    const res = await apiFetch(`${API}export/?contract=${contract}&rig=${rig}`)
    if (!res.ok) return toast.error('Could not download the file.')
    const url = URL.createObjectURL(await res.blob())
    const a = document.createElement('a')
    a.href = url
    a.download = `manpower-approval-${grid.rig.name.replace(/\s+/g, '-')}.xlsx`
    a.click()
    URL.revokeObjectURL(url)
  }

  const inputCls = 'h-8 bg-background px-2 text-sm'
  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-xl border border-[var(--seros-blue-200)] bg-[var(--seros-blue-50)] px-4 py-3 text-sm leading-relaxed text-[var(--seros-navy-700)] dark:border-border dark:bg-card dark:text-muted-foreground">
        Track the client&apos;s approval of each person on a rig. Mark Document Submitted Y when the documents go to the client and enter the date; enter the client&apos;s approval date when it arrives. People nobody has entered anything for show as Not submitted and get a record only when you save a change for them.
      </p>

      <div className="grid gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm lg:grid-cols-[1fr_16rem_auto]">
        <div className="flex flex-col gap-1.5">
          <Label>Project</Label>
          <SearchSelect value={contract} onChange={pickContract} options={setup.contracts.map((c) => ({ value: String(c.id), label: c.label }))} blank="Select the project…" />
          <label className="-mx-2 inline-flex w-fit cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent">
            <input type="checkbox" checked={ended} onChange={(e) => { setEnded(e.target.checked); setContract(''); setRig(''); setGrid(null) }} className="size-3.5 accent-[var(--seros-teal-600)]" />
            Include ended projects
          </label>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>Rig</Label>
          <SearchSelect value={rig} onChange={pickRig} options={(current?.rigs || []).map((r) => ({ value: String(r.id), label: r.active ? r.name : `${r.name} (left the project)` }))} blank={contract ? 'Select the rig…' : 'Select the project first'} />
        </div>
        <div className="flex items-end gap-2">
          {grid && can(user, MENU_KEY, 'export') && <Button variant="outline" onClick={download}><Download className="size-4" /> Excel</Button>}
        </div>
      </div>

      {grid && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {[['', 'All', grid.people.length, 'bg-card'], ['N', 'Not submitted', counts.N], ['W', 'Awaiting client', counts.W], ['A', 'Approved', counts.A]].map(([code, text, n]) => (
              <button key={text} type="button" onClick={() => setOnly(only === code ? '' : code)} className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${only === code ? 'border-[var(--seros-navy-700)] bg-[var(--seros-navy-700)] text-white' : 'border-border bg-card hover:bg-accent'}`}>
                {text} <span className="tabular-nums opacity-80">{code === '' ? rows.length : n}</span>
              </button>
            ))}
            <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a name, staff code or designation…" className="ml-auto h-9 w-72 bg-card" />
          </div>

          <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[var(--seros-navy-700)] text-left text-white">
                  {['Staff code', 'Employee', 'Designation', 'Joined', 'Docs submitted', 'Date submitted', 'Client approval', 'Remark', 'Status'].map((h) => <th key={h} className="px-3 py-2.5 text-[11px] font-semibold tracking-wider whitespace-nowrap uppercase">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {shown.map((p, k) => {
                  const st = statusOf(p, grid.today)
                  const err = errors[p.fs_emp] || {}
                  const locked = !(p.row ? canEdit : canAdd && canEdit)
                  const changed = !!edits[p.fs_emp]
                  return (
                    <tr key={p.fs_emp} className={`border-t border-border align-top ${changed ? 'bg-[var(--seros-blue-100)]/60 dark:bg-muted' : k % 2 ? 'bg-[var(--seros-blue-50)] dark:bg-muted/30' : ''}`}>
                      <td className="px-3 py-2 tabular-nums">{p.staff_id}</td>
                      <td className="px-3 py-2 font-medium text-[var(--seros-navy-700)] dark:text-foreground">{p.name}{!p.active && <span className="ml-2 text-xs text-muted-foreground">(left)</span>}</td>
                      <td className="px-3 py-2">{p.rank}</td>
                      <td className="px-3 py-2 tabular-nums whitespace-nowrap">{fmt(p.doj)}</td>
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={p.doc_submitted === 'Y'}
                          aria-label={`Documents submitted for ${p.name}`}
                          title={locked ? 'You cannot change this row' : p.doc_submitted === 'Y' ? 'Click to mark as not submitted' : 'Click to mark as submitted'}
                          disabled={locked}
                          onClick={() => change(p, { doc_submitted: p.doc_submitted === 'Y' ? 'N' : 'Y' })}
                          className="group inline-flex cursor-pointer items-center gap-2 rounded-full py-0.5 pr-1 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <span className={`relative h-6 w-11 rounded-full border transition-colors group-hover:brightness-95 group-focus-visible:ring-2 group-focus-visible:ring-ring ${p.doc_submitted === 'Y' ? 'border-[var(--seros-teal-600)] bg-[var(--seros-teal-600)]' : 'border-border bg-muted'}`}>
                            <span className={`absolute top-0.5 left-0.5 size-4.5 rounded-full bg-white shadow transition-transform ${p.doc_submitted === 'Y' ? 'translate-x-5' : ''}`} />
                          </span>
                          <span className={`w-7 text-sm font-semibold ${p.doc_submitted === 'Y' ? 'text-[var(--seros-teal-800)] dark:text-[var(--seros-teal-400)]' : 'text-muted-foreground'}`}>{p.doc_submitted === 'Y' ? 'Yes' : 'No'}</span>
                        </button>
                        {err.doc_submitted && <p className="mt-1 max-w-48 text-xs text-destructive">{err.doc_submitted}</p>}
                      </td>
                      <td className="px-3 py-2">
                        <Input type="date" value={p.doc_submitted_dt || ''} max={grid.today} disabled={locked || p.doc_submitted !== 'Y'} onChange={(e) => change(p, { doc_submitted_dt: e.target.value || null })} className={`${inputCls} w-36`} />
                        {err.doc_submitted_dt && <p className="mt-1 max-w-40 text-xs text-destructive">{err.doc_submitted_dt}</p>}
                      </td>
                      <td className="px-3 py-2">
                        <Input type="date" value={p.client_approval_dt || ''} min={p.doc_submitted_dt || undefined} max={grid.today} disabled={locked || p.doc_submitted !== 'Y'} onChange={(e) => change(p, { client_approval_dt: e.target.value || null })} className={`${inputCls} w-36`} />
                        {err.client_approval_dt && <p className="mt-1 max-w-40 text-xs text-destructive">{err.client_approval_dt}</p>}
                      </td>
                      <td className="px-3 py-2">
                        <Input value={p.remarks || ''} maxLength={grid.remark_max} disabled={locked} onChange={(e) => change(p, { remarks: e.target.value })} className={`${inputCls} w-56`} />
                        {(err.remarks || err._) && <p className="mt-1 max-w-56 text-xs text-destructive">{err.remarks || err._}</p>}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS[st.code].tone}`}>{STATUS[st.code].text}</span>
                        {st.code === 'W' && st.days != null && <span className="ml-2 text-xs text-muted-foreground tabular-nums">{st.days} day{st.days === 1 ? '' : 's'}</span>}
                      </td>
                    </tr>
                  )
                })}
                {!shown.length && <tr><td colSpan={9} className="px-3 py-10 text-center text-muted-foreground">{rows.length ? 'No one matches.' : 'No active employees on this rig and nobody tracked for this project.'}</td></tr>}
              </tbody>
            </table>
          </div>

          {(canEdit || canAdd) && (
            <div className="sticky bottom-3 z-10 flex items-center gap-3 rounded-xl border border-border bg-card/95 px-4 py-3 shadow-lg backdrop-blur">
              <Button onClick={save} disabled={!dirty || saving}>{saving ? 'Saving…' : dirty ? `Save ${dirty} change${dirty === 1 ? '' : 's'}` : 'Save changes'}</Button>
              <Button variant="outline" onClick={() => { setEdits({}); setErrors({}) }} disabled={!dirty || saving}>Discard</Button>
              <span className="text-xs text-muted-foreground">{dirty ? `${dirty} row${dirty === 1 ? '' : 's'} changed, not saved yet.` : 'Change a row and it is saved here.'}</span>
            </div>
          )}
        </>
      )}
      {!grid && <p className="py-10 text-center text-sm text-muted-foreground">Choose the project and the rig to see its people.</p>}
    </div>
  )
}
