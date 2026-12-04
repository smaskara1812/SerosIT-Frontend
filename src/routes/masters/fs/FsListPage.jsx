import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import usePersistedState from '@/hooks/usePersistedState'
import { useListReturn } from '@/hooks/useListReturn'
import RowOpenIcon from '@/components/RowOpenIcon'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { can } from '@/lib/permissions'
import { usePageSubtitle } from '@/context/TopbarContext'
import { mastersSchemas } from '@/config/mastersSchemas'
import AccessDenied from '@/components/AccessDenied'
import { RemoteCombobox } from '@/routes/masters/MasterCrudPage'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { IconSearch, IconTrash, IconChevronDown } from '@/components/icons'
import { UserCheck, UserRound } from 'lucide-react'
import { FS_KINDS } from './fsKinds'
import { openEmployeeStatus } from './openStatus'
import RigLoading from '@/components/RigLoading'
import MediaLink from '@/components/MediaLink'

const ACTIVE_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'Y', label: 'Active' },
  { value: 'N', label: 'Inactive' },
]
const EMPTY_FILTERS = {}
// FS Employee opens on active people; choosing All keeps active: '' so the choice sticks
const EMPLOYEE_FILTERS = { active: 'Y' }

function DetailField({ label, value }) {
  return (
    <div>
      <div className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</div>
      <div className="mt-0.5 text-sm text-foreground">{value && String(value).trim() ? value : '—'}</div>
    </div>
  )
}

// The list page for FS Employee and FS Employee Status — same layout as the
// IT Asset list: a filter bar, a table whose rows expand, and per-row actions
// including a shortcut across to the other FS page when the user may open it.
export default function FsListPage({ kind: kindKey }) {
  const kind = FS_KINDS[kindKey]
  const other = kind.other ? FS_KINDS[kind.other] : null
  const schema = mastersSchemas[kind.schemaKey]
  const menuKey = kind.menuKey || schema.menuKey
  const apiBase = kind.apiBase || schema.apiBase
  const otherSchema = other ? mastersSchemas[other.schemaKey] : null
  const { user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const canAdd = !kind.noCreate && can(user, menuKey, 'add')
  const canEdit = can(user, menuKey, 'edit')
  const canDelete = !kind.noCreate && can(user, menuKey, 'delete')
  const canExport = can(user, menuKey, 'export')
  const canOpenOther = other ? can(user, other.menuKey || otherSchema.menuKey, 'view') : false
  const canAddStatus = can(user, FS_KINDS.status.menuKey, 'add')
  const remoteFilters = useMemo(() => schema.fields.filter((f) => f.filterable && f.remote), [schema])

  const memKey = `masters.fs-${kindKey}`
  const listRef = useRef(null)
  const ret = useListReturn(memKey, listRef)
  const [filters, setFilters] = usePersistedState(`${memKey}.filters`, kindKey === 'employee' ? EMPLOYEE_FILTERS : EMPTY_FILTERS)
  const [labels, setLabels] = usePersistedState(`${memKey}.labels`, {})
  const [query, setQuery] = usePersistedState(`${memKey}.query`, '')
  const [rows, setRows] = useState([])
  const [totalCount, setTotalCount] = useState(0)
  const colCount = kind.columns.length + (kind.noStatus ? 1 : 2) // the columns, the Status pill (when the page has one) and the row buttons
  const paged = Boolean(kind.paged) // numbered pages with Previous / Next, not a list that grows as you scroll
  const [page, setPage] = useState(() => (kind.paged ? (ret.restoredPage ?? 1) : 1))
  const [pageSize, setPageSize] = usePersistedState(`${memKey}.pageSize`, 50)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [expanded, setExpanded] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const firstLoadRef = useRef(true)
  const requestIdRef = useRef(0)
  const timerRef = useRef(null)

  usePageSubtitle(totalCount ? `${totalCount.toLocaleString()} records` : null)

  function buildParams() {
    const params = new URLSearchParams()
    if (query) params.set('search', query)
    Object.entries(filters).forEach(([k, v]) => v && params.set(k, v))
    return params
  }

  function loadPage(pageNum, append) {
    const thisRequest = ++requestIdRef.current
    if (append) setLoadingMore(true)
    else setLoading(true)
    const params = buildParams()
    params.set('page', String(pageNum))
    if (paged) params.set('page_size', String(pageSize))
    return apiFetch(`${apiBase}?${params}`)
      .then((r) => r.json())
      .then((data) => {
        if (thisRequest !== requestIdRef.current) return false
        const results = data.results || data
        setRows((prev) => (append ? [...prev, ...results] : results))
        setTotalCount(data.count ?? results.length)
        setHasMore(Boolean(data.next))
        setPage(pageNum)
        return Boolean(data.next)
      })
      .finally(() => {
        if (thisRequest !== requestIdRef.current) return
        setLoading(false)
        setLoadingMore(false)
      })
  }

  useEffect(() => {
    if (paged) return undefined // numbered pages load in the effect below
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      if (firstLoadRef.current) {
        firstLoadRef.current = false
        ret.load((n, append) => loadPage(n, append))
        return
      }
      if (listRef.current) listRef.current.scrollTop = 0
      loadPage(1, false)
    }, 300)
    return () => clearTimeout(timerRef.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, filters, paged])

  useEffect(() => {
    if (!paged) return undefined
    const timer = setTimeout(() => {
      if (listRef.current) listRef.current.scrollTop = 0
      loadPage(page, false)
    }, 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paged, query, filters, page, pageSize])

  function handleScroll(e) {
    const el = e.currentTarget
    if (paged || loadingMore || !hasMore) return
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 200) loadPage(page + 1, true)
  }

  function setFilter(name, value, label) {
    setFilters((prev) => ({ ...prev, [name]: value || '' }))
    setPage(1)
    setLabels((prev) => ({ ...prev, [name]: label || '' }))
  }

  // Opened from an employee (?employee=<id>&name=…): list only that person's rows, until the chip is cleared
  useEffect(() => {
    const employee = searchParams.get('employee')
    if (!kind.byEmployee || !employee) return
    const name = searchParams.get('name') || ''
    queueMicrotask(() => {
      setFilters((prev) => ({ ...prev, fs_emp: employee }))
      setLabels((prev) => ({ ...prev, fs_emp: name }))
      setPage(1)
      navigate(location.pathname, { replace: true })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleExport() {
    setExporting(true)
    try {
      const res = await apiFetch(`${apiBase}export/?${buildParams()}`)
      if (!res.ok) return toast.error("Couldn't export the list. Please try again.")
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = url
      a.download = `${kind.title}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } finally {
      setExporting(false)
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      const res = await apiFetch(`${apiBase}${kind.idOf(deleteTarget)}/`, { method: 'DELETE' })
      if (res.status === 204) {
        setRows((prev) => prev.filter((r) => kind.idOf(r) !== kind.idOf(deleteTarget)))
        setTotalCount((c) => Math.max(0, c - 1))
        toast.success(`${kind.nameOf(deleteTarget)} deleted`)
        setDeleteTarget(null)
      } else {
        const data = await res.json().catch(() => ({}))
        toast.error(data.detail || data.error || "Couldn't delete this record. Please try again.")
      }
    } finally {
      setDeleting(false)
    }
  }

  function goOther(r, e) {
    e.stopPropagation()
    if (kindKey === 'employee') openEmployeeStatus(navigate, kind.idOf(r), kind.nameOf(r), canAddStatus)
    else navigate(other.editPath(kind.idOf(r)))
  }

  if (!can(user, menuKey, 'view')) return <AccessDenied />

  const OtherIcon = kindKey === 'employee' ? UserCheck : UserRound
  const otherTitle = kindKey === 'employee' ? 'Open this employee’s status' : 'Open this employee’s record'

  return (
    <div className={`flex flex-col gap-3 ${paged ? '' : 'h-full'}`}>
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-card p-3">
        <label className="flex min-w-[220px] flex-1 flex-col gap-1">
          <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Search</span>
          <div className="relative">
            <IconSearch className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder={kind.searchPlaceholder} value={query} onChange={(e) => {
                setQuery(e.target.value)
                setPage(1)
              }}
              className="h-9 pl-8" />
          </div>
        </label>
        {remoteFilters.map((f) => (
          <div key={f.name} className="flex w-[170px] flex-col gap-1">
            <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{f.label}</span>
            <RemoteCombobox
              field={{ ...f, labelField: undefined, placeholder: 'All' }}
              value={filters[f.name] || null}
              labelValue={labels[f.name] || ''}
              onChange={(v, raw) => setFilter(f.name, v, raw?.[f.optionLabel])}
            />
          </div>
        ))}
        {(kind.extraFilters || []).map((f) => (
          <label key={f.name} className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{f.label}</span>
            <select
              value={filters[f.name] || ''}
              onChange={(e) => setFilter(f.name, e.target.value)}
              className="h-9 w-[150px] rounded-lg border border-input bg-transparent px-2.5 text-sm text-foreground outline-none focus:border-ring focus:ring-3 focus:ring-ring/50"
            >
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        ))}
        {filters.fs_emp && (
          <button
            type="button"
            onClick={() => setFilter('fs_emp', '')}
            title="Show everyone"
            className="h-9 rounded-lg border border-input px-3 text-sm text-foreground hover:bg-muted"
          >
            {labels.fs_emp || 'One employee'} ✕
          </button>
        )}
        {!kind.noStatus && (
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Status</span>
            <select
              value={filters.active || ''}
              onChange={(e) => setFilter('active', e.target.value)}
              className="h-9 w-[110px] rounded-lg border border-input bg-transparent px-2.5 text-sm text-foreground outline-none focus:border-ring focus:ring-3 focus:ring-ring/50"
            >
              {ACTIVE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {canExport && (
          <Button size="lg" variant="outline" onClick={handleExport} disabled={exporting}>
            {exporting ? 'Exporting…' : 'Export'}
          </Button>
        )}
        {canAdd && (
          <Button size="lg" onClick={() => navigate(kind.newPath)}>
            + {kind.newLabel}
          </Button>
        )}
      </div>

      {/* numbered pages: one card, the table and its Prev / Next together, the page itself scrolls (as on the Offer Letter page); otherwise the list scrolls inside */}
      <div className={paged ? 'overflow-hidden rounded-2xl border border-border bg-card' : 'flex min-h-0 flex-1 flex-col'}>
      <div ref={listRef} onScroll={handleScroll} className={paged ? 'overflow-x-auto' : 'min-h-0 flex-1 overflow-auto rounded-2xl border border-border bg-card'}>
        <table className="w-full border-collapse text-sm">
          <thead className={paged ? '' : 'sticky top-0 z-10 bg-card'}>
            <tr className="border-b border-border">
              {kind.columns.map((c) => (
                <th key={c.label} className="px-3 py-2.5 text-left text-[11px] font-bold tracking-wide text-muted-foreground uppercase">{c.label}</th>
              ))}
              {!kind.noStatus && <th className="px-3 py-2.5 text-left text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Status</th>}
              <th />
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={colCount} className="p-6 text-center text-sm text-muted-foreground"><RigLoading /></td>
              </tr>
            )}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={colCount} className="p-6 text-center text-sm text-muted-foreground">No records found.</td>
              </tr>
            )}
            {rows.map((r, idx) => {
              const id = kind.idOf(r)
              const open = expanded === id
              const zebra = idx % 2 === 0 ? 'bg-card' : 'bg-muted/30'
              return (
                <Fragment key={id}>
                  <tr onClick={() => setExpanded(open ? null : id)} className={`cursor-pointer border-b border-border/60 ${zebra} hover:bg-muted/50`}>
                    {kind.columns.map((c) => (
                      <td key={c.label} className={`px-3 py-2.5 ${c.bold ? 'font-medium' : ''}`}>{c.render(r)}</td>
                    ))}
                    {!kind.noStatus && (
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            kind.activeOf(r) ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400' : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {kind.activeOf(r) ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                    )}
                    <td className="px-2 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        {canOpenOther && (
                          <button type="button" title={otherTitle} onClick={(e) => goOther(r, e)} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">
                            <OtherIcon className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {(
                          <button
                            type="button"
                            title={canEdit ? 'Edit' : 'View'}
                            onClick={(e) => {
                              e.stopPropagation()
                              ret.open(navigate, kind.editPath(id), page)
                            }}
                            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                          >
                            <RowOpenIcon canEdit={canEdit} className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            title="Delete"
                            onClick={(e) => {
                              e.stopPropagation()
                              setDeleteTarget(r)
                            }}
                            className="rounded-md p-1.5 text-destructive hover:bg-destructive/10"
                          >
                            <IconTrash className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <IconChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
                      </div>
                    </td>
                  </tr>
                  {open && (
                    <tr className={`${zebra} border-b border-border/60`}>
                      <td colSpan={colCount} className="px-5 py-4">
                        <div className="mb-3 flex flex-wrap items-center gap-2">
                          {(
                            <Button size="sm" variant="outline" onClick={() => ret.open(navigate, kind.editPath(id), page)}>
                              <RowOpenIcon canEdit={canEdit} className="h-3.5 w-3.5" />
                              {canEdit ? 'Edit' : 'Open'}
                            </Button>
                          )}
                          {kind.fileOf?.(r) && (
                            <MediaLink url={kind.fileOf(r)}>
                              <span className="inline-flex h-8 items-center rounded-lg border border-input px-3 text-sm font-medium hover:bg-muted">Preview file</span>
                            </MediaLink>
                          )}
                          {canOpenOther && (
                            <Button size="sm" variant="outline" onClick={(e) => goOther(r, e)}>
                              <OtherIcon className="h-3.5 w-3.5" />
                              {kindKey === 'employee' ? 'FS Employee Status' : 'FS Employee'}
                            </Button>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-4">
                          {kind.details.map(([label, get]) => (
                            <DetailField key={label} label={label} value={get(r)} />
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
            {loadingMore && (
              <tr>
                <td colSpan={colCount} className="p-3 text-center text-xs text-muted-foreground"><RigLoading more /></td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {paged && (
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
          <div className="text-xs text-muted-foreground">
            {totalCount ? `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, totalCount)} of ${totalCount.toLocaleString()}` : ''}
          </div>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              ‹ Prev
            </Button>
            <span className="px-2 text-xs text-muted-foreground">
              Page {page} of {Math.max(1, Math.ceil(totalCount / pageSize))}
            </span>
            <Button size="sm" variant="outline" disabled={page >= Math.ceil(totalCount / pageSize)} onClick={() => setPage((p) => p + 1)}>
              Next ›
            </Button>
          </div>
        </div>
      )}
      </div>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {deleteTarget ? kind.nameOf(deleteTarget) : ''}?</DialogTitle>
            <DialogDescription>
              {kindKey === 'employee' ? 'This also deletes their status record. This can’t be undone.' : 'This can’t be undone.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
