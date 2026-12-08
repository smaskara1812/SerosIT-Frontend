import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Download, Plus, Printer } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { can } from '@/lib/permissions'
import { usePageSubtitle } from '@/context/TopbarContext'
import AccessDenied from '@/components/AccessDenied'
import RigLoading from '@/components/RigLoading'
import SearchSelect from '@/components/SearchSelect'
import { Button } from '@/components/ui/button'
import { AddDialog, MoveTo } from './CrewMappingPage'

const MENU_KEY = 'hr.crew_roster'
const API = '/api/hr/crew-roster/'
const fmt = (iso) => (iso ? iso.split('-').reverse().join('/') : '')

function Person({ p, edit, crewId }) {
  if (!p) return <span className="text-muted-foreground">—</span>
  return (
    <div className="leading-tight">
      <p className="font-medium">{p.name}</p>
      <p className="text-[11px] text-muted-foreground tabular-nums">{p.staff_id}{p.phone ? ` · ${p.phone}` : ''}</p>
      {edit && <div className="mt-0.5 print:hidden"><MoveTo groups={edit.groups} current={crewId} employee={{ id: p.id, name: p.name }} today={edit.today} onMoved={edit.reload} /></div>}
    </div>
  )
}

function Block({ title, positions, crews, edit }) {
  if (!positions.length) return null
  const flat = positions.flatMap((pos) => pos.slots.map((slot, i) => ({ pos, slot, i })))
  return (
    <>
      {title && <tr><td colSpan={2 + crews.length} className="bg-[var(--seros-navy-100)] px-3 py-1.5 text-[11px] font-bold tracking-widest text-[var(--seros-navy-700)] uppercase dark:bg-muted">{title}</td></tr>}
      {flat.map(({ pos, slot, i }, k) => (
        <tr key={`${pos.position}-${i}`} className={`border-t border-border ${k % 2 === 1 ? 'bg-[var(--seros-blue-50)] dark:bg-muted/30' : ''}`}>
          <td className="px-3 py-2 font-medium text-[var(--seros-navy-700)] dark:text-foreground">{i === 0 ? pos.position : ''}</td>
          <td className="w-0" />
          {crews.map((c) => <td key={c.id} className="px-3 py-2"><Person p={slot[String(c.id)]} edit={edit} crewId={c.id} /></td>)}
        </tr>
      ))}
    </>
  )
}

export default function CrewRosterPage() {
  const { user } = useAuth()
  const [rigs, setRigs] = useState(null)
  const [rig, setRig] = useState('')
  const [data, setData] = useState(null)
  const [options, setOptions] = useState(null)
  const [reload, setReload] = useState(0)
  const [adding, setAdding] = useState(null)
  usePageSubtitle(data ? `${data.rig.name}: ${data.crews.reduce((a, c) => a + c.count, 0)} people in ${data.crews.length} crews` : null)

  useEffect(() => { apiFetch(API).then(async (res) => setRigs(res.ok ? (await res.json()).rigs : [])) }, [])
  const canEdit = can(user, 'hr.crew_mapping', 'edit')
  const canAdd = can(user, 'hr.crew_mapping', 'add')
  const editing = canEdit || canAdd
  useEffect(() => {
    if (!editing) return
    apiFetch('/api/hr/crew-mapping/options/').then(async (res) => res.ok && setOptions(await res.json()))
  }, [editing])
  useEffect(() => {
    if (!rig) return undefined
    let live = true
    apiFetch(`${API}?rig=${rig}`).then((res) => (res.ok ? res.json() : null)).then((j) => live && setData(j))
    return () => { live = false }
  }, [rig, reload])

  if (!can(user, MENU_KEY, 'view')) return <AccessDenied />
  if (!rigs) return <RigLoading />

  async function download() {
    const res = await apiFetch(`${API}export/?rig=${rig}`)
    if (!res.ok) return toast.error('Could not download the roster.')
    const url = URL.createObjectURL(await res.blob())
    const a = document.createElement('a')
    a.href = url
    a.download = `crew-roster-${data.rig.name.replace(/\s+/g, '-')}.xlsx`
    a.click()
    URL.revokeObjectURL(url)
  }
  const rigOpt = options?.rigs.find((r) => String(r.id) === String(rig))
  const edit = canEdit && rigOpt ? { groups: rigOpt.groups, today: options.today, reload: () => setReload((n) => n + 1) } : null
  const shown = rig && data && String(data.rig.id) === String(rig) ? data : null
  const maxDates = shown ? Math.max(0, ...shown.crews.map((c) => c.dates.length)) : 0
  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-xl border border-[var(--seros-blue-200)] bg-[var(--seros-blue-50)] px-4 py-3 text-sm leading-relaxed text-[var(--seros-navy-700)] print:hidden dark:border-border dark:bg-card dark:text-muted-foreground">
        The crew sheet of a rig, made from the system: who is in each crew, and when each crew goes on and off the rig. {editing ? 'Click Add above a crew to put people in it, or a letter under a name to move that person to another crew from today. The dates are changed on Crew Group Rotation.' : 'Change the people on Crew Group Mapping and the dates on Crew Group Rotation.'}
      </p>
      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <div className="flex w-64 flex-col gap-1.5">
          <p className="text-[11px] font-bold tracking-widest text-[var(--seros-navy-600)] uppercase dark:text-muted-foreground">Rig</p>
          <SearchSelect value={rig} onChange={setRig} options={rigs.map((r) => ({ value: r.id, label: r.name }))} blank="Select the rig…" />
        </div>
        {shown && (
          <div className="ml-auto flex gap-2">
            {can(user, MENU_KEY, 'export') && <Button variant="outline" onClick={download}><Download className="size-4" /> Excel</Button>}
            <Button variant="outline" onClick={() => window.print()}><Printer className="size-4" /> Print</Button>
          </div>
        )}
      </div>

      {!rig ? <p className="py-12 text-center text-sm text-muted-foreground">Pick a rig to see its crew sheet.</p>
        : !shown ? <RigLoading />
        : shown.crews.length === 0 ? <p className="py-12 text-center text-sm text-muted-foreground">Nobody is in a crew group on this rig.</p>
        : (
          <div className="roster-sheet overflow-x-auto rounded-2xl border border-border bg-card shadow-sm print:overflow-visible print:rounded-none print:shadow-none">
            <p className="bg-[var(--seros-navy-700)] px-4 py-2.5 text-sm font-semibold text-white">Crew roster · {shown.rig.name} · as on {fmt(shown.today)}</p>
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[var(--seros-navy-600)] text-left text-white">
                  <th className="px-3 py-2.5 text-[11px] tracking-widest uppercase" colSpan={2}>Position</th>
                  {shown.crews.map((c) => (
                    <th key={c.id} className="px-3 py-2.5">
                      Crew {c.name}
                      {canAdd && rigOpt && <button type="button" onClick={() => setAdding({ rig, crew_grp: c.id })} title={`Add people to crew ${c.name}`} className="ml-2 inline-flex items-center gap-0.5 rounded bg-white/15 px-1.5 py-0.5 text-[11px] font-semibold hover:bg-white/30 print:hidden"><Plus className="size-3" />Add</button>}
                      {c.on_rig_now && <span className="ml-2 rounded bg-[var(--seros-teal-400)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--seros-teal-800)] uppercase">on the rig now</span>}
                      <span className="block text-[11px] font-normal opacity-80">{c.count} people · {c.hitch} day hitch</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <Block positions={shown.crew_positions} crews={shown.crews} edit={edit} />
                <Block title="Other staff" positions={shown.other_positions} crews={shown.crews} edit={edit} />
                {maxDates > 0 && (
                  <tr><td colSpan={2 + shown.crews.length} className="bg-[var(--seros-navy-100)] px-3 py-1.5 text-[11px] font-bold tracking-widest text-[var(--seros-navy-700)] uppercase dark:bg-muted">On sign and off sign dates</td></tr>
                )}
                {Array.from({ length: maxDates }, (_, k) => (
                  <tr key={k} className={`border-t border-border ${k % 2 ? 'bg-[var(--seros-blue-50)] dark:bg-muted/30' : ''}`}>
                    <td colSpan={2} className="px-3 py-1.5 text-xs text-muted-foreground">{k === 0 ? 'On → Off' : ''}</td>
                    {shown.crews.map((c) => (
                      <td key={c.id} className="px-3 py-1.5 tabular-nums">{c.dates[k] ? <><span className="font-medium text-[var(--seros-navy-600)] dark:text-foreground">{fmt(c.dates[k].on)}</span> → {fmt(c.dates[k].off)}</> : ''}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      {adding && options && <AddDialog options={options} canMove={canEdit} start={adding} onClose={() => setAdding(null)} onDone={() => { setAdding(null); setReload((n) => n + 1) }} />}
    </div>
  )
}
