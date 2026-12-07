import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Download, UserMinus, UserPlus } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { can } from '@/lib/permissions'
import { usePageSubtitle } from '@/context/TopbarContext'
import AccessDenied from '@/components/AccessDenied'
import RigLoading from '@/components/RigLoading'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ChartCard, DashboardToolbar, EmptyChartState } from './DashboardUI'

const MENU_KEY = 'dashboards.employee'
const ROW_ALL = '__all__'
const COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)']

function Select({ label, value, onChange, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[11px] font-bold tracking-widest text-muted-foreground uppercase">{label}</p>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="h-9 min-w-36 rounded-lg border border-input bg-transparent px-2.5 text-sm text-foreground outline-none focus:border-ring">
        {children}
      </select>
    </div>
  )
}

// A row of choices where exactly one is picked: quicker to scan and to click than a drop-down.
function Seg({ label, value, onChange, options, wrap = false }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[11px] font-bold tracking-widest text-muted-foreground uppercase">{label}</p>
      <div role="radiogroup" aria-label={label} className={`inline-flex gap-0.5 rounded-xl border border-border bg-muted/50 p-0.5 ${wrap ? 'flex-wrap' : ''}`}>
        {options.map((o) => {
          const on = String(o.value) === String(value)
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(String(o.value))}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? 'bg-[#1a3f7a] text-white shadow-sm' : 'text-muted-foreground hover:bg-background hover:text-foreground'}`}
            >
              {o.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// Heat shading for a count: the busiest cell is the strongest, so the shape of the table shows at a glance.
const heat = (v, max) => (v && max ? { background: `color-mix(in oklab, var(--chart-1) ${Math.round(8 + 34 * (v / max))}%, transparent)` } : undefined)

const SECTION_OF = { age: 'employee', tenure: 'employee', emp_type: 'employee', rank: 'employee', cost: 'employee', exit: 'exit', flags: 'employee', trend: 'attrition' }

// "+12 vs 2025-26": the change against the year before, so a number is never read in isolation.
function Delta({ now, before, label, goodWhenUp = true }) {
  if (before == null) return null
  const d = now - before
  if (d === 0) return <span className="text-xs text-white/60">same as {label}</span>
  const up = d > 0
  const good = up === goodWhenUp
  const Icon = up ? ArrowUpRight : ArrowDownRight
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-semibold ${good ? 'text-emerald-300' : 'text-amber-300'}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {Math.abs(d).toLocaleString()} {up ? 'more' : 'fewer'} than {label}
    </span>
  )
}

function HeroStat({ icon: Icon, label, value, children, onClick }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} className={`flex flex-col gap-1 rounded-xl bg-white/10 p-4 text-left ring-1 ring-white/15 ${onClick ? 'transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white' : ''}`}>
      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-widest text-white/70 uppercase"><Icon className="h-3.5 w-3.5" aria-hidden />{label}</span>
      <span className="text-3xl font-bold tabular-nums">{value}</span>
      {children}
    </Tag>
  )
}

// One horizontal bar per item, each a button that opens the people behind it. Reads faster than a chart for ranked lists.
function BarList({ items, onPick, color = 'var(--chart-1)', empty = 'Nothing to show.' }) {
  const max = Math.max(1, ...items.map((i) => i.value))
  if (!items.some((i) => i.value)) return <EmptyChartState>{empty}</EmptyChartState>
  return (
    <ul className="flex flex-col gap-1">
      {items.map((i) => (
        <li key={i.key}>
          <button type="button" disabled={!i.value} onClick={() => onPick(i)} className="group grid w-full grid-cols-[minmax(0,9rem)_1fr_3rem] items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
            <span className="truncate" title={i.label}>{i.label}</span>
            <span className="h-2.5 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full transition-all" style={{ width: `${(i.value / max) * 100}%`, background: color }} /></span>
            <span className="text-right font-semibold tabular-nums">{i.value.toLocaleString()}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function Tabs({ value, onChange, items }) {
  return (
    <div role="tablist" className="inline-flex gap-1 rounded-xl border border-border bg-muted/50 p-1">
      {items.map((t) => (
        <button key={t.key} type="button" role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)} className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${value === t.key ? 'bg-[#1a3f7a] text-white shadow-sm' : 'text-muted-foreground hover:bg-background hover:text-foreground'}`}>{t.label}</button>
      ))}
    </div>
  )
}

async function saveXlsx(query, name) {
  const res = await apiFetch(`/api/hr/employee-dashboard/export/?${query}`)
  if (!res.ok) throw new Error('export failed')
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = `${name}-${new Date().toISOString().slice(0, 10)}.xlsx`
  a.click()
  URL.revokeObjectURL(url)
}

export default function EmployeeDashboardPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const [options, setOptions] = useState(null)
  const [data, setData] = useState(null)
  const [overview, setOverview] = useState(null)
  const [loadedFor, setLoadedFor] = useState(null)
  const [ovFor, setOvFor] = useState(null)
  const [error, setError] = useState('')
  const [drill, setDrill] = useState(null) // { label, title, query }
  const [people, setPeople] = useState(null)
  const [busy, setBusy] = useState(false)
  const [find, setFind] = useState('')

  useEffect(() => {
    apiFetch('/api/hr/employee-dashboard/options/')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setOptions)
      .catch(() => setError('Failed to load the dashboard.'))
  }, [])

  const tab = params.get('tab') === 'reports' ? 'reports' : 'overview'
  const section = params.get('section') || 'employee'
  const sectionDef = options?.sections.find((s) => s.key === section) || options?.sections[0]
  const report = params.get('report') && sectionDef?.reports.some((r) => r.key === params.get('report')) ? params.get('report') : sectionDef?.reports[0].key
  const category = params.get('category') || 'all'
  const needsYear = section !== 'employee'
  const year = params.get('year') || (options?.current_year ? String(options.current_year) : '')

  const query = useMemo(() => {
    const q = new URLSearchParams({ section, report: report || '', category })
    if (year) q.set('year', year)
    return q
  }, [section, report, category, year])

  const ovQuery = useMemo(() => {
    const q = new URLSearchParams({ category })
    if (year) q.set('year', year)
    return q.toString()
  }, [category, year])

  const set = (patch) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      for (const [k, v] of Object.entries(patch)) (v == null ? next.delete(k) : next.set(k, v))
      return next
    }, { replace: true })

  useEffect(() => {
    if (!options || tab !== 'overview') return
    let live = true
    apiFetch(`/api/hr/employee-dashboard/overview/?${ovQuery}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error || 'Failed')
        return d
      })
      .then((d) => live && (setOverview(d), setError('')))
      .catch((e) => live && setError(e.message === 'Failed' ? 'Failed to load the overview.' : e.message))
      .finally(() => live && setOvFor(ovQuery))
    return () => {
      live = false
    }
  }, [options, tab, ovQuery])

  useEffect(() => {
    if (!options || tab !== 'reports' || !report || (needsYear && !year)) return
    let live = true
    const key = query.toString()
    apiFetch(`/api/hr/employee-dashboard/report/?${query}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error || 'Failed')
        return d
      })
      .then((d) => live && (setData(d), setError('')))
      .catch((e) => live && setError(e.message === 'Failed' ? 'Failed to load the report.' : e.message))
      .finally(() => live && setLoadedFor(key))
    return () => {
      live = false
    }
  }, [options, tab, report, query, needsYear, year])

  const loading = loadedFor !== query.toString()
  const ovLoading = ovFor !== ovQuery

  // Opens the people behind any number. `rep` is the report the number belongs to; the rest is what was clicked.
  const openDrill = useCallback(
    (rep, row, col, label, title) => {
      const q = new URLSearchParams({ section: SECTION_OF[rep] || section, report: rep, category, row, col })
      if (year) q.set('year', year)
      setDrill({ label, title, query: `&row=${encodeURIComponent(row)}&col=${encodeURIComponent(col)}`, base: q.toString() })
      setPeople(null)
      setFind('')
      apiFetch(`/api/hr/employee-dashboard/people/?${q}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then(setPeople)
        .catch(() => {
          toast.error("Couldn't load the list. Please try again.")
          setDrill(null)
        })
    },
    [category, year, section],
  )

  async function exportQuery(q, name) {
    setBusy(true)
    try {
      await saveXlsx(q, name)
    } catch {
      toast.error("Couldn't download the file. Please try again.")
    } finally {
      setBusy(false)
    }
  }
  const download = () => exportQuery(String(query), `employee-dashboard-${report}`)
  const downloadDrill = () => exportQuery(drill.base, 'employee-list')

  usePageSubtitle(tab === 'overview' ? (overview ? `${overview.headcount.toLocaleString()} active employee(s)` : null) : data ? `${data.grand_total.toLocaleString()} employee(s)` : null)

  if (!can(user, MENU_KEY, 'view')) return <AccessDenied />
  if (error && !options) return <p className="py-16 text-center text-sm text-muted-foreground">{error}</p>
  if (!options) return <RigLoading />

  const canExport = can(user, MENU_KEY, 'export')
  const chart = data
    ? data.columns.length > 1
      ? data.columns.map((c) => ({ name: c.label, value: data.totals[c.key] || 0 }))
      : data.rows.slice(0, 14).map((r) => ({ name: r.label, value: r.total }))
    : []
  const cell = 'px-3 py-1.5 text-right tabular-nums'
  const maxCell = data ? Math.max(0, ...data.rows.flatMap((r) => data.columns.map((c) => r.cells[c.key] || 0))) : 0
  const maxRow = data ? Math.max(0, ...data.rows.map((r) => r.total)) : 0
  const linkBtn = 'rounded px-1 text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring'
  const ov = overview
  const yearText = ov?.year.text
  const openRows = (rep, items, noun) => (i) => openDrill(rep, rep === 'rank' || rep === 'cost' ? i.key : '__all__', rep === 'rank' || rep === 'cost' ? 'total' : i.key, i.label, `${noun}: ${i.label}`)
  const monthData = ov ? ov.months : []
  const exitTotal = ov ? ov.exits.reduce((a, b) => a + b.value, 0) : 0
  const onshore = ov?.emp_type.find((e) => /on/i.test(e.label) && !/off/i.test(e.label))
  const offshore = ov?.emp_type.find((e) => /off/i.test(e.label))

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto pb-6">
      <div className="flex flex-wrap items-end gap-3">
        <Tabs value={tab} onChange={(v) => set({ tab: v === 'overview' ? null : v })} items={[{ key: 'overview', label: 'Overview' }, { key: 'reports', label: 'Reports' }]} />
        {options.categories.length > 0 && (
          <Seg label="Category" value={category} onChange={(v) => set({ category: v })} options={[...(options.categories.length > 1 ? [{ value: 'all', label: 'All' }] : []), ...options.categories.map((c) => ({ value: c.id, label: c.name }))]} />
        )}
        {(tab === 'overview' || needsYear) && (
          <Select label="Financial year" value={year} onChange={(v) => set({ year: v })}>
            {options.years.map((y) => <option key={y.id} value={y.id}>{y.text}</option>)}
          </Select>
        )}
      </div>

      {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

      {tab === 'overview' && (
        !ov ? (
          <RigLoading />
        ) : (
          <div className={`flex flex-col gap-4 ${ovLoading ? 'opacity-60' : ''}`}>
            <section className="overflow-hidden rounded-2xl p-5 text-white shadow-sm" style={{ background: 'linear-gradient(118deg,#1c448a 0%,#17356f 48%,#0f2650 100%)' }}>
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)]">
                <div className="flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold tracking-widest text-white/70 uppercase">On the rolls today</p>
                    <p className="text-6xl leading-none font-bold tabular-nums">{ov.headcount.toLocaleString()}</p>
                    <p className="mt-1 text-sm text-white/70">{ov.by_category.map((c) => `${c.name} ${c.count.toLocaleString()}`).join(' · ')}</p>
                  </div>
                  {onshore && offshore && (ov.headcount > 0) && (
                    <div>
                      <div className="flex h-2.5 overflow-hidden rounded-full bg-white/15" role="img" aria-label={`Onshore ${onshore.value}, offshore ${offshore.value}`}>
                        <span style={{ width: `${(onshore.value / ov.headcount) * 100}%` }} className="bg-sky-300" />
                        <span style={{ width: `${(offshore.value / ov.headcount) * 100}%` }} className="bg-amber-300" />
                      </div>
                      <p className="mt-1 flex justify-between text-xs text-white/80"><span>{onshore.label} {onshore.value.toLocaleString()}</span><span>{offshore.label} {offshore.value.toLocaleString()}</span></p>
                    </div>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <HeroStat icon={UserPlus} label={`Joined ${yearText}`} value={ov.moved.joined.toLocaleString()} onClick={ov.moved.joined ? () => openDrill('trend', '__all__', 'joined', `Joined in ${yearText}`, 'Joined') : undefined}>
                    <Delta now={ov.moved.joined} before={ov.moved_previous?.joined} label={ov.previous_year} />
                  </HeroStat>
                  <HeroStat icon={UserMinus} label={`Left ${yearText}`} value={ov.moved.left.toLocaleString()} onClick={ov.moved.left ? () => openDrill('trend', '__all__', 'left', `Left in ${yearText}`, 'Left') : undefined}>
                    <Delta now={ov.moved.left} before={ov.moved_previous?.left} label={ov.previous_year} goodWhenUp={false} />
                  </HeroStat>
                  <HeroStat icon={ov.moved.joined - ov.moved.left >= 0 ? ArrowUpRight : ArrowDownRight} label="Net change" value={`${ov.moved.joined - ov.moved.left > 0 ? '+' : ''}${(ov.moved.joined - ov.moved.left).toLocaleString()}`}>
                    <span className="text-xs text-white/70">{ov.exit_rate != null ? `${ov.exit_rate}% of today's headcount left this year` : ''}</span>
                  </HeroStat>
                </div>
              </div>
            </section>

            <ChartCard title="Joined and left, month by month" subtitle={`Financial year ${yearText} · click a bar to see the people`}>
              {monthData.some((m) => m.joined || m.left) ? (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthData} margin={{ left: 0, right: 8 }} barGap={2}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={32} />
                      <Tooltip cursor={{ fill: 'var(--muted)' }} />
                      <Bar dataKey="joined" name="Joined" fill="var(--chart-2)" radius={[4, 4, 0, 0]} cursor="pointer" onClick={(d) => d?.joined && openDrill('trend', '__all__', `${d.key}:joined`, `Joined · ${d.label}`, 'Joined')} />
                      <Bar dataKey="left" name="Left" fill="var(--chart-4)" radius={[4, 4, 0, 0]} cursor="pointer" onClick={(d) => d?.left && openDrill('trend', '__all__', `${d.key}:left`, `Left · ${d.label}`, 'Left')} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyChartState>Nobody joined or left in this year.</EmptyChartState>
              )}
            </ChartCard>

            <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
              <ChartCard title="Why people leave" subtitle={`${yearText} · ${exitTotal.toLocaleString()} with a reason on file`}>
                <BarList items={[...ov.exits].sort((a, b) => b.value - a.value)} color="var(--chart-4)" empty="Nobody left in this year." onPick={(i) => openDrill('exit', '__all__', i.key, i.label, 'Left because')} />
              </ChartCard>
              <ChartCard title="Age profile" subtitle="Active employees today">
                <BarList items={ov.age} onPick={openRows('age', ov.age, 'Age')} />
              </ChartCard>
              <ChartCard title="Years of service" subtitle="Active employees today">
                <BarList items={ov.tenure} color="var(--chart-2)" onPick={openRows('tenure', ov.tenure, 'Service')} />
              </ChartCard>
              <ChartCard title="Employment type" subtitle="Active employees today">
                <BarList items={ov.emp_type} color="var(--chart-3)" onPick={openRows('emp_type', ov.emp_type, 'Type')} />
              </ChartCard>
              <ChartCard title="Biggest ranks" subtitle={ov.rank_count > ov.ranks.length ? `Top ${ov.ranks.length} of ${ov.rank_count}` : `${ov.rank_count} ranks`}>
                <BarList items={ov.ranks} color="var(--chart-5)" onPick={openRows('rank', ov.ranks, 'Rank')} />
              </ChartCard>
              <ChartCard title="Biggest cost centres" subtitle={ov.cost_count > ov.costs.length ? `Top ${ov.costs.length} of ${ov.cost_count}` : `${ov.cost_count} cost centres`}>
                <BarList items={ov.costs} color="var(--chart-1)" onPick={openRows('cost', ov.costs, 'Cost centre')} />
              </ChartCard>
            </div>

            <ChartCard icon={AlertTriangle} title="Worth a look" subtitle="Records that may need attention · click to see who" accent="var(--chart-4)">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {ov.flags.map((f) => (
                  <button key={f.key} type="button" disabled={!f.value} onClick={() => openDrill('flags', '__all__', f.key, f.label, 'Worth a look')} className={`flex flex-col gap-0.5 rounded-xl border p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring ${f.value ? (f.key === 'noreason' || f.key === 'nocc' ? 'border-amber-300/70 bg-amber-50 hover:bg-amber-100/70 dark:bg-amber-500/10' : 'border-border bg-muted/30 hover:bg-muted/60') : 'border-border opacity-60'}`}>
                    <span className="text-2xl font-bold tabular-nums">{f.value.toLocaleString()}</span>
                    <span className="text-sm text-muted-foreground">{f.label}</span>
                  </button>
                ))}
              </div>
            </ChartCard>
          </div>
        )
      )}

      {tab === 'reports' && (
        <>
          <DashboardToolbar note="Employee reports count active employees only. Attrition counts Joined as people who joined in the year and are still here (as the old report did) and Left as people who left in the year. Click any number to see the people behind it.">
            <Seg label="Section" value={section} onChange={(v) => set({ section: v, report: null })} options={options.sections.map((x) => ({ value: x.key, label: x.label }))} />
            {sectionDef.reports.length > 1 && <Seg label="Report" value={report} onChange={(v) => set({ report: v })} wrap options={sectionDef.reports.map((r) => ({ value: r.key, label: r.label }))} />}
            {canExport && (
              <Button variant="outline" className="ml-auto" disabled={busy || !data || loading} onClick={download}>
                <Download className="h-4 w-4" />
                {busy ? 'Preparing…' : 'Export Excel'}
              </Button>
            )}
          </DashboardToolbar>

          {loading && !data ? (
            <RigLoading />
          ) : data ? (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <ChartCard title={data.title} subtitle={data.year ? `Financial year ${data.year}` : `As of ${new Date(data.as_of).toLocaleDateString('en-GB')}`} bodyClassName="p-0">
            {data.rows.length === 0 ? (
              <div className="p-4"><EmptyChartState>Nobody matches this report.</EmptyChartState></div>
            ) : (
              <div className={`max-h-[34rem] overflow-auto ${loading ? 'opacity-60' : ''}`}>
                <table className="w-full min-w-max border-collapse text-sm">
                  <thead className="sticky top-0 z-20 bg-muted">
                    <tr>
                      <th className="sticky left-0 z-20 bg-muted px-3 py-2 text-left font-semibold">{data.row_header}</th>
                      {data.columns.map((c) => <th key={c.key} className="px-3 py-2 text-right font-semibold whitespace-nowrap">{c.label}</th>)}
                      {data.show_total && <th className="px-3 py-2 text-right font-semibold">Total</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r) => (
                      <tr key={r.key} className="group border-b border-border/40 hover:bg-muted/40">
                        <td className="sticky left-0 z-10 bg-card px-3 py-1.5 font-medium group-hover:bg-muted">{r.label}</td>
                        {data.columns.map((c) => (
                          <td key={c.key} className={cell} style={heat(r.cells[c.key], maxCell)}>
                            {r.cells[c.key] ? <button type="button" className={linkBtn} onClick={() => openDrill(report, r.key, c.key, `${r.label} · ${c.label}`, data.title)}>{r.cells[c.key]}</button> : ''}
                          </td>
                        ))}
                        {data.show_total && (
                          <td className={`${cell} font-semibold`}>
                            <span className="inline-flex items-center justify-end gap-2">
                              <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-muted sm:inline-block" aria-hidden><span className="block h-full rounded-full bg-[#1a3f7a]" style={{ width: `${maxRow ? (r.total / maxRow) * 100 : 0}%` }} /></span>
                              <button type="button" className={linkBtn} onClick={() => openDrill(report, r.key, 'total', r.label, data.title)}>{r.total}</button>
                            </span>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="sticky bottom-0 z-20 bg-[#1a3f7a] text-white">
                    <tr>
                      <td className="sticky left-0 bg-[#1a3f7a] px-3 py-2 font-semibold">Total</td>
                      {data.columns.map((c) => (
                        <td key={c.key} className={`${cell} font-semibold`}>
                          <button type="button" className="rounded px-1 underline decoration-white/40 underline-offset-2 hover:decoration-white focus-visible:ring-2 focus-visible:ring-white" onClick={() => openDrill(report, ROW_ALL, c.key, `All · ${c.label}`, data.title)}>{data.totals[c.key] || 0}</button>
                        </td>
                      ))}
                      {data.show_total && <td className={`${cell} font-semibold`}><button type="button" className="rounded px-1 underline decoration-white/40 underline-offset-2 hover:decoration-white" onClick={() => openDrill(report, ROW_ALL, 'total', 'Everyone in this report', data.title)}>{data.grand_total}</button></td>}
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </ChartCard>

              <ChartCard title={data.columns.length > 1 ? 'By column' : `Top ${chart.length} ${data.row_header.toLowerCase()}s`} subtitle="Same numbers as the table">
            {chart.length === 0 ? (
              <EmptyChartState />
            ) : (
              <div style={{ height: Math.max(220, data.columns.length > 1 ? 260 : chart.length * 26) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chart} layout={data.columns.length > 1 ? 'horizontal' : 'vertical'} margin={{ left: 8, right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    {data.columns.length > 1 ? (
                      <>
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      </>
                    ) : (
                      <>
                        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                        <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 11 }} interval={0} />
                      </>
                    )}
                    <Tooltip cursor={{ fill: 'var(--muted)' }} />
                    <Bar dataKey="value" radius={4}>
                      {chart.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>
            </div>
          ) : null}
        </>
      )}

      <Dialog open={Boolean(drill)} onOpenChange={(o) => !o && setDrill(null)}>
        <DialogContent className="max-h-[90vh] overflow-hidden sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{drill?.label}</DialogTitle>
            <DialogDescription>{drill?.title}{people ? ` · ${people.count} people` : ''}</DialogDescription>
          </DialogHeader>
          {people && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                value={find}
                onChange={(e) => setFind(e.target.value)}
                placeholder="Find a person, staff id or rank…"
                aria-label="Find in this list"
                className="h-9 w-full max-w-xs rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring"
              />
              {canExport && <Button variant="outline" size="sm" disabled={busy} onClick={() => downloadDrill()}>
                <Download className="h-4 w-4" />
                Export Excel
              </Button>}
            </div>
          )}
          <div className="max-h-[60vh] overflow-auto rounded-lg border border-border">
            {!people ? (
              <RigLoading />
            ) : (
              <table className="w-full min-w-max border-collapse text-sm">
                <thead className="sticky top-0 bg-muted">
                  <tr>{people.columns.map((c) => <th key={c} className="px-3 py-2 text-left font-semibold whitespace-nowrap">{c}</th>)}</tr>
                </thead>
                <tbody>
                  {people.rows.filter((r) => !find.trim() || Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(find.trim().toLowerCase()))).map((r, i) => (
                    <tr key={r._id} className={i % 2 ? 'bg-muted/30' : ''}>
                      {people.columns.map((c) => (
                        <td key={c} className="px-3 py-1.5 whitespace-nowrap">
                          {c === 'Name' && people.can_open_employee ? <Link className="text-primary underline underline-offset-2" to={`/rig-personnel/fs-employee/${r._id}`}>{r[c]}</Link> : r[c] ?? ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
