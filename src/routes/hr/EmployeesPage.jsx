import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import usePersistedState from '@/hooks/usePersistedState'
import { useListReturn } from '@/hooks/useListReturn'
import RowOpenIcon from '@/components/RowOpenIcon'
import { apiFetch } from '@/lib/api'
import { usePageSubtitle } from '@/context/TopbarContext'
import { useAuth } from '@/context/AuthContext'
import { can } from '@/lib/permissions'
import AccessDenied from '@/components/AccessDenied'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { IconSearch, IconChevronDown } from '@/components/icons'

// Rig Personnel > New Joinee Workflow > Employee: applicants who accepted the offer and are waiting to be made employees (and, with the filter, the ones already made).
// A row opens the Employee form (backend hr/employee_transfer.py does the transfer).

const MENU_KEY = 'hr.fs_employees'
const BASE = '/api/hr/fs-employees/'
const FORM = '/rig-personnel/employees'
const STATUS_STYLE = {
  A: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  J: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400',
}
const EMPTY_FILTERS = { rig: '' }
const TH = 'px-3 py-2.5 text-left text-[11px] font-bold tracking-wide whitespace-nowrap text-muted-foreground uppercase'
const dmy = (s) => (s ? String(s).split('-').reverse().join('/') : '—')

function SelectField({ label, value, onChange, options, width = 'w-[140px]' }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`h-9 truncate rounded-lg border border-input bg-transparent px-2.5 text-sm text-foreground outline-none focus:border-ring focus:ring-3 focus:ring-ring/50 ${width}`}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

function SortHeader({ label, name, ordering, onClick }) {
  const active = ordering === name || ordering === `-${name}`
  const desc = ordering === `-${name}`
  return (
    <th onClick={onClick} className={`cursor-pointer px-3 py-2.5 text-left text-[11px] font-bold tracking-wide whitespace-nowrap uppercase select-none ${active ? 'text-[#1a3f7a] dark:text-sky-300' : 'text-muted-foreground'}`}>
      <span className="inline-flex items-center gap-1">
        {label}
        <IconChevronDown className={`h-3 w-3 transition-transform ${active ? 'opacity-100' : 'opacity-30'} ${active && !desc ? 'rotate-180' : ''}`} />
      </span>
    </th>
  )
}

export default function EmployeesPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const ret = useListReturn('hr.fs-employees')

  const [filters, setFilters] = usePersistedState('hr.employees.waiting.filters', EMPTY_FILTERS)
  const [search, setSearch] = usePersistedState('hr.employees.search', '')
  const [ordering, setOrdering] = usePersistedState('hr.employees.ordering', 'doj')
  const [page, setPage] = useState(ret.restoredPage ?? 1)
  const [pageSize, setPageSize] = usePersistedState('hr.employees.pageSize', 50)

  const [rows, setRows] = useState([])
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const requestIdRef = useRef(0)
  const [rigs, setRigs] = useState([])

  useEffect(() => {
    apiFetch(`${BASE}meta/`)
      .then((r) => r.json())
      .then((m) => setRigs(m.rigs || []))
      .catch(() => {})
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      const thisRequest = ++requestIdRef.current
      setLoading(true)
      const params = new URLSearchParams({ status: 'A' })
      Object.entries(filters).forEach(([k, v]) => v && params.set(k, v))
      if (search) params.set('search', search)
      params.set('ordering', ordering)
      params.set('page', page)
      params.set('page_size', pageSize)
      apiFetch(`${BASE}?${params.toString()}`)
        .then((r) => r.json())
        .then((data) => {
          if (thisRequest !== requestIdRef.current) return
          setRows(data.results || [])
          setCount(data.count || 0)
        })
        .finally(() => {
          if (thisRequest === requestIdRef.current) setLoading(false)
        })
    }, 300)
    return () => clearTimeout(timer)
  }, [filters, search, ordering, page, pageSize])

  function setFilter(key, value) {
    setFilters((prev) => ({ ...prev, [key]: value }))
    setPage(1)
  }

  function toggleSort(key) {
    setOrdering((prev) => (prev === `-${key}` ? key : `-${key}`))
    setPage(1)
  }

  const totalPages = Math.max(1, Math.ceil(count / pageSize))
  const start = count ? (page - 1) * pageSize + 1 : 0
  const end = Math.min(page * pageSize, count)

  usePageSubtitle(`${count.toLocaleString()} waiting to join`)

  if (!can(user, MENU_KEY, 'view')) return <AccessDenied />

  const rigOptions = [{ value: '', label: 'All' }, ...rigs.map((r) => ({ value: String(r.value), label: r.label }))]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-card p-4">
        <label className="flex min-w-[220px] flex-1 flex-col gap-1">
          <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Search</span>
          <div className="relative">
            <IconSearch className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Name, mobile, e-mail…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              className="h-9 pl-8"
            />
          </div>
        </label>
        <SelectField label="Rig" value={filters.rig} onChange={(v) => setFilter('rig', v)} options={rigOptions} width="w-[160px]" />
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border">
                <SortHeader label="Applicant" name="name" ordering={ordering} onClick={() => toggleSort('name')} />
                <th className={TH}>Designation</th>
                <th className={TH}>Rig</th>
                <SortHeader label="Date of Joining" name="doj" ordering={ordering} onClick={() => toggleSort('doj')} />
                <th className={TH}>Category</th>
                <th className={TH}>Type</th>
                <th className={`${TH} text-right`}>Total Salary</th>
                <th className={TH}>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => {
                const zebra = idx % 2 === 0 ? 'bg-card' : 'bg-muted/30'
                const openRecord = () => ret.open(navigate, `${FORM}/${r.fs_new_appl_id}`, page)
                return (
                  <tr key={r.fs_new_appl_id} className={`${zebra} cursor-pointer border-b border-border/60 hover:bg-accent`} onClick={openRecord}>
                    <td className="px-3 py-2.5 font-medium">
                      {r.full_name}
                      {r.prv_fs_emp && <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:bg-sky-950/40 dark:text-sky-300">Re-hire</span>}
                    </td>
                    <td className="px-3 py-2.5">{r.rank_name || '—'}</td>
                    <td className="px-3 py-2.5">{r.rig_name || '—'}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">{dmy(r.date_of_joining)}</td>
                    <td className="px-3 py-2.5">{r.category_name || '—'}</td>
                    <td className="px-3 py-2.5">{r.emp_type_name || '—'}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">{r.salary_amt != null ? Number(r.salary_amt).toLocaleString() : '—'}</td>
                    <td className="px-3 py-2.5">
                      <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${STATUS_STYLE[r.status_label === 'Joined' ? 'J' : 'A'] || 'bg-muted'}`}>{r.status_label}</span>
                    </td>
                    <td className="px-2 py-2.5">
                      <button
                        type="button"
                        title="Open"
                        aria-label="Open employee form"
                        onClick={(e) => {
                          e.stopPropagation()
                          openRecord()
                        }}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <RowOpenIcon canEdit={false} className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!loading && rows.length === 0 && (
            <div className="py-16 text-center text-sm text-muted-foreground">
              Nobody is waiting to join. An applicant appears here once the offer letter is accepted.
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            Rows per page
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value))
                setPage(1)
              }}
              className="h-8 rounded-lg border border-input bg-transparent px-2 text-xs text-foreground outline-none focus:border-ring"
            >
              {[25, 50, 75, 100].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div className="text-xs text-muted-foreground">{count ? `Showing ${start}–${end} of ${count.toLocaleString()}` : ''}</div>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              ‹ Prev
            </Button>
            <span className="px-2 text-xs text-muted-foreground">
              Page {page} of {totalPages}
            </span>
            <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next ›
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
