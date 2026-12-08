import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Download, Printer } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { can } from '@/lib/permissions'
import { usePageSubtitle } from '@/context/TopbarContext'
import AccessDenied from '@/components/AccessDenied'
import RigLoading from '@/components/RigLoading'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const MENU_KEY = 'hr.crew_shift_schedule'
const API = '/api/hr/crew-shift-schedule/'
const fmt = (iso) => (iso ? iso.split('-').reverse().join('/') : '')

// Shift colours: on the rig = teal family, off the rig = blue family, so a glance tells who is where.
const SHIFT_TONE = {
  DON: 'bg-[var(--seros-teal-400)] text-[var(--seros-teal-800)]',
  NON: 'bg-[var(--seros-teal-400)]/60 text-[var(--seros-teal-800)]',
  DOF: 'bg-[var(--seros-blue-200)] text-[var(--seros-navy-700)]',
  NOF: 'bg-[var(--seros-blue-200)]/70 text-[var(--seros-navy-700)]',
  NONE: 'bg-muted text-muted-foreground',
}
const SHIFT_HELP = 'DON day on the rig · NON night on the rig · DOF day off · NOF night off'

function Label({ children }) {
  return <p className="text-[11px] font-bold tracking-widest text-[var(--seros-navy-600)] uppercase dark:text-muted-foreground">{children}</p>
}

function RigBlock({ rig, names }) {
  if (!rig.columns.length) {
    return (
      <div className="rounded-2xl border border-border bg-card shadow-sm">
        <p className="bg-[var(--seros-navy-700)] px-4 py-2.5 text-sm font-semibold text-white">{rig.name}</p>
        <p className="px-4 py-6 text-sm text-muted-foreground">Nobody is in a crew group on this rig on this date.</p>
      </div>
    )
  }
  return (
    <div className="roster-sheet overflow-x-auto rounded-2xl border border-border bg-card shadow-sm print:overflow-visible print:rounded-none print:shadow-none">
      <p className="flex items-center justify-between bg-[var(--seros-navy-700)] px-4 py-2.5 text-sm font-semibold text-white">
        <span>{rig.name}</span>
        <span className="text-xs font-normal opacity-80">{rig.people} people in crews{!rig.has_rotation && ' · no rotation dates on this rig'}</span>
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left">
            <th className="bg-[var(--seros-navy-100)] px-3 py-2.5 text-[11px] tracking-widest text-[var(--seros-navy-700)] uppercase dark:bg-muted">Rank</th>
            {rig.columns.map((c) => (
              <th key={c.code} className={`px-3 py-2.5 text-center ${SHIFT_TONE[c.code]}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rig.rows.map((row, k) => (
            <tr key={row.rank} className={`border-t border-border ${k % 2 ? 'bg-[var(--seros-blue-50)] dark:bg-muted/30' : ''}`}>
              <td className="px-3 py-2 font-medium text-[var(--seros-navy-700)] dark:text-foreground">{row.rank}</td>
              {rig.columns.map((c) => {
                const cell = row.cells[c.code]
                return (
                  <td key={c.code} className="px-3 py-2 text-center align-top">
                    {cell.count === 0 ? <span className="text-muted-foreground">—</span>
                      : names ? <div className="leading-snug">{cell.names.map((n) => <p key={n}>{n}</p>)}</div>
                      : <span className="font-semibold tabular-nums">{cell.count}</span>}
                  </td>
                )
              })}
            </tr>
          ))}
          {!names && (
            <tr className="border-t-2 border-[var(--seros-navy-600)] bg-[var(--seros-navy-100)] font-semibold dark:bg-muted">
              <td className="px-3 py-2">Total</td>
              {rig.columns.map((c) => <td key={c.code} className="px-3 py-2 text-center tabular-nums">{rig.totals[c.code] || 0}</td>)}
            </tr>
          )}
        </tbody>
      </table>
      {rig.key.length > 0 && (
        <div className="border-t border-border px-4 py-3">
          <p className="mb-1.5 text-[11px] font-bold tracking-widest text-[var(--seros-navy-600)] uppercase dark:text-muted-foreground">Key personnel on the rig on this date</p>
          <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {rig.key.map((k) => (
              <li key={`${k.staff_id}-${k.on}`}>
                <span className="font-medium">{k.designation}</span>: {k.name} <span className="text-xs text-muted-foreground tabular-nums">({k.staff_id}) · on {fmt(k.on)}, off {fmt(k.off)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export default function CrewShiftSchedulePage() {
  const { user } = useAuth()
  const [setup, setSetup] = useState(null)
  const [date, setDate] = useState('')
  const [picked, setPicked] = useState([])
  const [find, setFind] = useState('')
  const [names, setNames] = useState(false)
  const [empty, setEmpty] = useState(false)
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(false)
  usePageSubtitle(report ? `As on ${fmt(report.date)} · ${report.rigs.length} rig${report.rigs.length === 1 ? '' : 's'}` : null)

  useEffect(() => {
    apiFetch(API).then(async (res) => {
      if (!res.ok) return setSetup({ rigs: [], today: '' })
      const j = await res.json()
      setSetup(j)
      setDate((d) => d || j.today)
    })
  }, [])

  const shownRigs = useMemo(() => (setup ? setup.rigs.filter((r) => r.name.toLowerCase().includes(find.trim().toLowerCase())) : []), [setup, find])
  if (!can(user, MENU_KEY, 'view')) return <AccessDenied />
  if (!setup) return <RigLoading />

  const query = () => `date=${date}&rigs=${picked.join(',')}${empty ? '&empty=1' : ''}`
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const ready = date && picked.length > 0

  async function show() {
    setLoading(true)
    try {
      const res = await apiFetch(`${API}?${query()}`)
      const j = await res.json().catch(() => ({}))
      if (!res.ok) return toast.error(j.detail || 'Could not make the report.')
      setReport(j)
    } finally {
      setLoading(false)
    }
  }
  async function download() {
    const res = await apiFetch(`${API}export/?${query()}&type=${names ? 'name' : 'count'}`)
    if (!res.ok) return toast.error('Could not download the report.')
    const url = URL.createObjectURL(await res.blob())
    const a = document.createElement('a')
    a.href = url
    a.download = `crew-shift-details-${date}.xlsx`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-xl border border-[var(--seros-blue-200)] bg-[var(--seros-blue-50)] px-4 py-3 text-sm leading-relaxed text-[var(--seros-navy-700)] print:hidden dark:border-border dark:bg-card dark:text-muted-foreground">
        Which crew is in which shift on a rig on the day you choose. {SHIFT_HELP}. The shift comes from the crew&apos;s on and off dates on Crew Group Rotation; people are placed by the crew they were in on that day.
      </p>

      <div className="grid gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm lg:grid-cols-[16rem_1fr] print:hidden">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label>As on date</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10 bg-background" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Show</Label>
            <div className="inline-flex w-fit overflow-hidden rounded-lg border border-border text-sm">
              {[[false, 'Number of people'], [true, 'Names']].map(([v, text]) => (
                <button key={text} type="button" onClick={() => setNames(v)} className={`px-3 py-2 font-medium transition-colors ${names === v ? 'bg-[var(--seros-navy-700)] text-white' : 'bg-background hover:bg-accent'}`}>{text}</button>
              ))}
            </div>
          </div>
          <label className="-mx-2 inline-flex w-fit cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-accent">
            <input type="checkbox" checked={empty} onChange={(e) => setEmpty(e.target.checked)} className="size-4 accent-[var(--seros-teal-600)]" />
            Also list ranks with nobody
          </label>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Label>Rigs ({picked.length} of {setup.rigs.length} chosen)</Label>
            <Input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a rig…" className="ml-auto h-8 w-44 bg-background" />
            <Button type="button" variant="outline" size="sm" onClick={() => setPicked((p) => [...new Set([...p, ...shownRigs.map((r) => r.id)])])}>Select all{find ? ' shown' : ''}</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setPicked([])} disabled={!picked.length}>Clear</Button>
          </div>
          <div className="grid max-h-56 gap-1 overflow-y-auto rounded-lg border border-border p-2 sm:grid-cols-2 xl:grid-cols-3">
            {shownRigs.map((r) => (
              <label key={r.id} className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-accent ${picked.includes(r.id) ? 'bg-[var(--seros-blue-50)] font-medium dark:bg-muted' : ''}`}>
                <input type="checkbox" checked={picked.includes(r.id)} onChange={() => toggle(r.id)} className="size-4 accent-[var(--seros-teal-600)]" />
                {r.name}
              </label>
            ))}
            {!shownRigs.length && <p className="px-2 py-3 text-sm text-muted-foreground">{setup.rigs.length ? 'No rig matches.' : 'No rig has people in a crew group.'}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:col-span-2">
          <Button onClick={show} disabled={!ready || loading}>{loading ? 'Making the report…' : 'Show report'}</Button>
          {!ready && <span className="text-xs text-muted-foreground">{!date ? 'Enter the date.' : 'Choose at least one rig.'}</span>}
          {report && (
            <div className="ml-auto flex gap-2">
              {can(user, MENU_KEY, 'export') && <Button variant="outline" onClick={download}><Download className="size-4" /> Excel</Button>}
              <Button variant="outline" onClick={() => window.print()}><Printer className="size-4" /> Print</Button>
            </div>
          )}
        </div>
      </div>

      {report && (
        <>
          <p className="hidden text-sm font-semibold print:block">Crew Shift Details · as on {fmt(report.date)}</p>
          <div className="flex flex-col gap-5">
            {report.rigs.map((rig) => <RigBlock key={rig.id} rig={rig} names={names} />)}
          </div>
        </>
      )}
      {!report && <p className="py-10 text-center text-sm text-muted-foreground print:hidden">Choose the date and the rigs, then press Show report.</p>}
    </div>
  )
}
