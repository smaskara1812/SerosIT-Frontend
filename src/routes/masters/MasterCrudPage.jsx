import { useEffect, useMemo, useRef, useState } from 'react'
import { MonthYearSelect } from '@/components/PeriodSelects'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { apiFetch, cachedGet } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { can } from '@/lib/permissions'
import { mastersSchemas } from '@/config/mastersSchemas'
import AccessDenied from '@/components/AccessDenied'
import NotFound from '@/routes/NotFound'
import { buildFieldErrors, formatApiError, scrollToFirstFieldError, showFormError } from '@/lib/errors'
import { FieldFrame } from '@/components/FieldFrame'
import { singularize } from '@/lib/text'
import { useUnsavedChanges } from '@/lib/useUnsavedChanges'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import RecordHistory from '@/components/audit/RecordHistory'
import { useCanViewHistory } from '@/lib/revertible'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import {
  IconSearch,
  IconTrash,
  IconHistory,
  IconChevronLeft,
  IconCheck,
  IconAlertCircle,
} from '@/components/icons'
import { ArrowDownAZ, ArrowUpZA, Download, ExternalLink, Info, Users, X } from 'lucide-react'
import { localDateStr } from '@/lib/naiveDateTime'
import { checkCommon, nextDay } from '@/lib/mastersChecks'
import RigLoading from '@/components/RigLoading'
import PhotoBadge from '@/components/PhotoBadge'
import FilePreview from '@/components/FilePreview'
import MediaLink from '@/components/MediaLink'

// For masters with no explicit active flag, "active" is implicit: a blank
// end date means ongoing, a past end date means it's over. today() is
// computed once per render rather than per row.
export function isDateActive(toValue) {
  if (!toValue) return true
  const today = localDateStr()
  return toValue >= today
}

export function emptyForm(schema) {
  const form = {}
  for (const f of schema.fields) {
    if (f.type === 'active-select') form[f.name] = 'Y'
    else if (f.type === 'flag-id') form[f.name] = f.default ?? null
    else form[f.name] = f.default ?? ''
  }
  return form
}

// A lookup this small is cheap to preload in full and filter instantly in
// the browser — no debounce lag. Above it, the same combobox switches to
// server-side search instead, so a table that grows past this line degrades
// gracefully (still correct, just a network round-trip per keystroke)
// rather than silently truncating a preloaded option list at some fixed
// page size.
const INSTANT_LIST_THRESHOLD = 200

// A stable reference for the "no extra filters" state — `setExtraFilters({})`
// with a fresh object literal looks like a no-op but isn't: {} !== {}, so
// React never bails out on it, and the effect keyed on `extraFilters` fires
// again even though nothing actually changed. Reusing the same object each
// time restores the bail-out.
const EMPTY_EXTRA_FILTERS = {}

// One combobox for every FK/lookup field, small or huge. `type: 'select-remote'`
// probes the endpoint once on mount and picks local-instant vs. server-search
// based on the real row count the backend reports; `type: 'search-remote'`
// skips the probe and goes straight to server-search for lookups already
// known to be large (e.g. the ~28k-row employee roster). Either way,
// `labelField` (a sibling display column already carried in the record,
// e.g. `rig_name` alongside a `rig` id) is the fallback that always shows the
// current selection's label even when it isn't in whatever page/search
// results happen to be loaded.
export function RemoteCombobox({ field, value, onChange, disabled, filterValue, filterValues, labelValue }) {
  const forceSearch = field.type === 'search-remote'
  const [options, setOptions] = useState([])
  const [mode, setMode] = useState(forceSearch ? 'search' : 'probing')
  const [query, setQuery] = useState('')
  // True when the server refused or failed the list request (so the dropdown can say so instead of looking empty).
  const [loadError, setLoadError] = useState(false)
  // Server-search results are paginated (page_size=20) — hasMore/loadingMore
  // back the "load next page on scroll" behavior below so a long list (e.g.
  // ~700 Locations) never just gets cut off after the first page.
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const pageRef = useRef(1)
  const requestIdRef = useRef(0)
  const sep = field.remote.includes('?') ? '&' : '?'

  // Only optionValue/optionLabel ever render, filterOptionField is the only
  // other one read off an option for cascade-filtering, and every
  // `derives` source is the complete set of what a picked option's `raw`
  // gets read for (verified: nothing else in the app reads `raw` outside
  // that mechanism) — so this is the full, safe set to ask for instead of
  // whatever else the endpoint's default serializer carries. Profiling a
  // 318-row Company fetch found ~100ms of pure DRF serialization on
  // columns nothing here reads; this preload runs on every mount of every
  // FK picker up to INSTANT_LIST_THRESHOLD rows, so it's the single
  // highest-traffic place this matters.
  const neededFields = [
    field.optionValue,
    field.optionLabel,
    field.filterOptionField,
    ...Object.values(field.derives || {}),
  ].filter(Boolean)
  const fieldsParam = `&fields=${[...new Set(neededFields)].join(',')}`

  useEffect(() => {
    if (forceSearch) return
    let cancelled = false
    cachedGet(`${field.remote}${sep}page_size=${INSTANT_LIST_THRESHOLD}${fieldsParam}`)
      .then((data) => {
        if (cancelled) return
        setLoadError(!Array.isArray(data) && !Array.isArray(data?.results))
        if (Array.isArray(data)) {
          // Endpoint isn't paginated — whatever it returns is the full set.
          setOptions(data)
          setMode('local')
        } else {
          const results = data.results || []
          setOptions(results)
          setMode(data.count > results.length ? 'search' : 'local')
        }
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field.remote])

  // Some search-remote fields (e.g. Location, scoped to a picked Country)
  // narrow the server-side search itself rather than filtering a
  // client-side option list — the lookup is too large to preload. Most
  // fields narrow on a single picked value; a few (e.g. Model, narrowed by
  // whichever of Manufacturer/Type/Subtype are already picked) narrow on
  // several at once via `filterValues`.
  let remoteFilterParam =
    field.remoteFilterParam && filterValue ? `&${field.remoteFilterParam}=${filterValue}` : ''
  if (filterValues) {
    for (const [param, val] of Object.entries(filterValues)) {
      if (val) remoteFilterParam += `&${param}=${val}`
    }
  }

  useEffect(() => {
    if (mode !== 'search') return
    const timer = setTimeout(() => {
      const thisRequest = ++requestIdRef.current
      cachedGet(`${field.remote}${sep}search=${encodeURIComponent(query)}&page_size=20&page=1${remoteFilterParam}`)
        .then((data) => {
          if (thisRequest !== requestIdRef.current) return
          setLoadError(!Array.isArray(data) && !Array.isArray(data?.results))
          pageRef.current = 1
          if (Array.isArray(data)) {
            setOptions(data)
            setHasMore(false)
          } else {
            setOptions(data.results || [])
            setHasMore(Boolean(data.next))
          }
        })
    }, 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field.remote, query, mode, remoteFilterParam])

  function loadMore() {
    if (!hasMore || loadingMore) return
    setLoadingMore(true)
    const thisRequest = ++requestIdRef.current
    const nextPage = pageRef.current + 1
    apiFetch(
      `${field.remote}${sep}search=${encodeURIComponent(query)}&page_size=20&page=${nextPage}${remoteFilterParam}`
    )
      .then((r) => r.json())
      .then((data) => {
        if (thisRequest !== requestIdRef.current) return
        const results = Array.isArray(data) ? [] : data.results || []
        // two scroll events can ask for the same page before the first answer lands: never list an option twice
        setOptions((prev) => {
          const have = new Set(prev.map((o) => String(o[field.optionValue])))
          return [...prev, ...results.filter((o) => !have.has(String(o[field.optionValue])))]
        })
        setHasMore(Array.isArray(data) ? false : Boolean(data.next))
        pageRef.current = Math.max(pageRef.current, nextPage)
      })
      .finally(() => setLoadingMore(false))
  }

  // The "select a category first" cascade (e.g. Rank filtered by Fs
  // Category) only makes sense once everything's already loaded locally —
  // a lookup large enough to need server search is in practice never one of
  // these small, cascade-filtered sets.
  const needsFilter = mode === 'local' && Boolean(field.filterOptionField)
  const filtered =
    needsFilter && filterValue
      ? options.filter((o) => String(o[field.filterOptionField]) === String(filterValue))
      : needsFilter
        ? []
        : options

  // Always surface the currently-selected option even if it falls outside
  // the active filter — legacy rows can have a rank whose own category has
  // since drifted from the row's stored category, and the value should
  // still display rather than silently blank out.
  const selectedOutsideFilter =
    value && !filtered.some((o) => String(o[field.optionValue]) === String(value))
      ? options.find((o) => String(o[field.optionValue]) === String(value))
      : null
  const shown = selectedOutsideFilter ? [...filtered, selectedOutsideFilter] : filtered

  const items = useMemo(
    () => shown.map((o) => ({ value: String(o[field.optionValue]), label: o[field.optionLabel], raw: o })),
    [shown, field.optionValue, field.optionLabel]
  )
  // Some cascades (e.g. Rig Subtype under Rig Type) have only one valid
  // option once the parent is picked — auto-fill it instead of making the
  // user pick the sole choice themselves.
  useEffect(() => {
    if (!needsFilter || !field.autoSelectSingleMatch || !filterValue) return
    if (filtered.length !== 1) return
    const only = String(filtered[0][field.optionValue])
    if (String(value ?? '') !== only) onChange(only)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterValue, filtered.length, field.autoSelectSingleMatch])

  const selectedItem =
    value != null
      ? (items.find((i) => i.value === String(value)) ??
        // `valueIsLabel`: the stored value is itself the text to show (Document To Sign's document name), so a value that has since been switched off
        // or is outside the loaded list still displays.
        (labelValue || field.valueIsLabel ? { value: String(value), label: labelValue || String(value) } : null))
      : null
  const comboItems =
    selectedItem && !items.some((i) => i.value === selectedItem.value) ? [selectedItem, ...items] : items
  const blocked = needsFilter && !filterValue && !value

  return (
    <Combobox
      items={comboItems}
      value={selectedItem}
      onValueChange={(item) => onChange(item ? item.value : null, item?.raw)}
      onInputValueChange={mode === 'search' ? setQuery : undefined}
      disabled={disabled || blocked}
    >
      <ComboboxInput
        placeholder={
          blocked
            ? field.filterPlaceholder || 'Select above first…'
            : field.placeholder || (mode === 'search' ? 'Type to search…' : 'Search…')
        }
        disabled={disabled || blocked}
        showClear
        className="w-full"
      />
      <ComboboxContent>
        <ComboboxEmpty>
          {loadError ? 'Could not load this list. Please tell your administrator.' : mode === 'search' && !query ? 'Type to search…' : 'No results'}
        </ComboboxEmpty>
        <ComboboxList
          onScroll={
            mode === 'search'
              ? (e) => {
                  const el = e.currentTarget
                  if (el.scrollHeight - el.scrollTop - el.clientHeight < 64) loadMore()
                }
              : undefined
          }
        >
          {(item) => (
            <ComboboxItem key={item.value} value={item}>
              {item.label}
            </ComboboxItem>
          )}
        </ComboboxList>
        {mode === 'search' && loadingMore && (
          <div className="py-1.5 text-center text-xs text-muted-foreground"><RigLoading more /></div>
        )}
      </ComboboxContent>
    </Combobox>
  )
}

function FileUploadField({ field, value, onChange, disabled, form }) {
  const [uploading, setUploading] = useState(false)
  const [freshUrl, setFreshUrl] = useState(null)
  const inputRef = useRef(null)
  const urlFieldValue = field.urlField ? form[field.urlField] : null
  const previewUrl = freshUrl || urlFieldValue

  async function handleChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const keyValue = field.uploadKeyField ? form[field.uploadKeyField] : null
    if (field.uploadKeyField && !keyValue) {
      toast.error(`Select a ${field.uploadKeyLabel || 'value'} first`)
      e.target.value = ''
      return
    }
    setUploading(true)
    const body = new FormData()
    body.append('file', file)
    if (keyValue) body.append(field.uploadKeyParam || 'user_id', keyValue)
    try {
      const res = await apiFetch(field.uploadUrl, { method: 'POST', body })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Upload failed')
      onChange(data.path)
      setFreshUrl(data.url)
      toast.success('File uploaded')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? 'Uploading…' : value ? 'Replace file' : 'Choose file'}
        </Button>
        {value ? (
          previewUrl ? (
            <MediaLink url={previewUrl} className="truncate text-sm text-primary underline underline-offset-2">
              {value.split('/').pop()}
            </MediaLink>
          ) : (
            <span className="truncate text-sm text-muted-foreground">{value.split('/').pop()}</span>
          )
        ) : (
          <span className="text-sm text-muted-foreground">No file chosen</span>
        )}
      </div>
      {value && previewUrl && <FilePreview url={previewUrl} name={value} />}
      <input
        ref={inputRef}
        type="file"
        accept={field.accept}
        className="hidden"
        onChange={handleChange}
        disabled={disabled || uploading}
      />
    </div>
  )
}

const TILE_LIMIT = 3 // up to this many choices show as tiles; four or more become a dropdown

// A fixed list of options as a searchable dropdown, for lists too long to show as tiles.
export function StaticCombobox({ options, value, onChange, disabled }) {
  const items = useMemo(() => options.map((o) => ({ value: String(o.value), label: o.label })), [options])
  const selected = value != null ? (items.find((i) => i.value === String(value)) ?? { value: String(value), label: String(value) }) : null
  const list = selected && !items.some((i) => i.value === selected.value) ? [selected, ...items] : items
  return (
    <Combobox items={list} value={selected} onValueChange={(item) => onChange(item ? item.value : null)} disabled={disabled}>
      <ComboboxInput placeholder="Search…" disabled={disabled} showClear className="w-full" />
      <ComboboxContent>
        <ComboboxEmpty>No results</ComboboxEmpty>
        <ComboboxList>
          {(item) => (
            <ComboboxItem key={item.value} value={item}>
              {item.label}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

// A small fixed set of options (≤4) reads and picks faster as a row of
// tiles than as a dropdown you have to open first — one click instead of
// two, and every choice is visible at a glance.
export function TilePicker({ options, value, onChange, disabled }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup">
      {options.map((o) => {
        const selected = value === o.value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              'flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
              selected
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-input bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            {selected && <IconCheck className="h-3.5 w-3.5" />}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

// Safari renders a native <input type="date" value=""> with today's date
// visibly filled in rather than a blank/placeholder state (Chrome shows a
// muted "dd/mm/yyyy") — indistinguishable from an actually-set date, which
// is exactly the confusion these "blank means still active" fields need to
// avoid. Side-step the browser inconsistency entirely: show plain text
// until the user explicitly opts to set a date, then mount the real input.
export function NullableDateField({ value, onChange, disabled }) {
  const [editing, setEditing] = useState(Boolean(value))

  useEffect(() => {
    if (value) setEditing(true)
  }, [value])

  if (!editing) {
    return (
      <div className="flex h-8 items-center gap-2">
        <span className="text-sm text-muted-foreground">No end date</span>
        {!disabled && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-xs font-medium text-primary underline underline-offset-2"
          >
            Set a date
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2">
      <Input
        type="date"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="flex-1"
      />
      {!disabled && (
        <button
          type="button"
          onClick={() => {
            onChange(null)
            setEditing(false)
          }}
          className="text-xs text-muted-foreground hover:text-foreground"
        >
          Clear
        </button>
      )}
    </div>
  )
}

// A number field that debounce-checks the server for a duplicate as the
// user types, surfacing an amber banner with a one-click suggestion instead
// of letting them find out on save (or worse, silently collide with
// whatever the DB does on a duplicate).
function UniqueCodeField({ value, onChange, disabled, checkUnique, excludeId }) {
  const [status, setStatus] = useState('idle') // idle | checking | taken | available
  const [suggestion, setSuggestion] = useState(null)
  const requestIdRef = useRef(0)

  useEffect(() => {
    if (value === '' || value == null) {
      setStatus('idle')
      return
    }
    setStatus('checking')
    const timer = setTimeout(() => {
      const thisRequest = ++requestIdRef.current
      const params = new URLSearchParams({ [checkUnique.param]: value })
      if (excludeId) params.set('exclude', excludeId)
      apiFetch(`${checkUnique.url}?${params}`)
        .then((r) => r.json())
        .then((data) => {
          if (thisRequest !== requestIdRef.current) return
          setStatus(data.taken ? 'taken' : 'available')
          setSuggestion(data.suggestion ?? null)
        })
        .catch(() => {
          if (thisRequest !== requestIdRef.current) return
          setStatus('idle')
        })
    }, 400)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, checkUnique.url, checkUnique.param, excludeId])

  return (
    <div className="flex flex-col gap-1.5">
      <Input
        type="number"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
      />
      {status === 'taken' && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] leading-relaxed text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <IconAlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Code {value} is already in use.
            {suggestion != null && (
              <>
                {' '}
                Try{' '}
                <button
                  type="button"
                  onClick={() => onChange(String(suggestion))}
                  className="font-semibold underline underline-offset-2"
                >
                  {suggestion}
                </button>{' '}
                instead.
              </>
            )}
          </span>
        </div>
      )}
    </div>
  )
}

export function FormField({ field, value, onChange, disabled, filterValue, form, recordId, onRecord, apiBase }) {
  if (field.type === 'photo') {
    // Uploaded on its own (the photo is saved the moment it is chosen), so it needs a saved record to attach to.
    const name = [form?.fs_emp_fname, form?.fs_emp_lname].filter(Boolean).join(' ')
    return (
      <PhotoBadge
        url={form?.[field.urlField]}
        name={name}
        endpoint={recordId ? `${apiBase}${recordId}/photo/` : null}
        onRecord={onRecord}
        disabled={disabled}
      />
    )
  }
  if (field.type === 'active-select') {
    // Some legacy rows have '' rather than 'Y'/'N' in this column — treat
    // anything but an explicit 'N' as Active.
    return (
      <TilePicker
        options={[
          { value: 'Y', label: 'Active' },
          { value: 'N', label: 'Inactive' },
        ]}
        value={value === 'N' ? 'N' : 'Y'}
        onChange={onChange}
        disabled={disabled}
      />
    )
  }
  if (field.type === 'flag-id') {
    // Legacy checkbox whose "on" value isn't a plain boolean but a fixed
    // sentinel (e.g. Mst_Buss_Cert's Business_System_Id_N columns store
    // that business system's own id when checked, NULL when not) — kept
    // faithful to the real column rather than normalizing to Y/N.
    return (
      <input
        type="checkbox"
        checked={value != null}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked ? field.checkedValue : null)}
        className="h-4 w-4 rounded border-input accent-[#1a3f7a] disabled:opacity-50"
      />
    )
  }
  if (field.type === 'select-remote' || field.type === 'search-remote') {
    // Most filtered fields narrow on one picked value (`filterField` +
    // `filterValue`, passed in by the caller). A few narrow on several at
    // once (e.g. Model, by whichever of Manufacturer/Type/Subtype are
    // already picked) — those declare `filterFields` on the schema and get
    // read straight from `form` here instead of threading each value
    // through every caller.
    const filterValues = field.filterFields
      ? Object.fromEntries(field.filterFields.map((ff) => [ff.param, form?.[ff.field]]))
      : undefined
    return (
      <RemoteCombobox
        field={field}
        value={value}
        onChange={onChange}
        disabled={disabled}
        filterValue={filterValue}
        filterValues={filterValues}
        labelValue={field.labelField ? form[field.labelField] : undefined}
      />
    )
  }
  if (field.type === 'select') {
    // optionsByValue + optionsForField: the option set itself depends on
    // another field's current value (e.g. which Events are valid depends on
    // which Approval Code is picked) — a small code-maintained registry
    // rather than a static list, since new entries get added here exactly
    // when that other thing (a new approval code's notification wiring)
    // gets built, not through an admin form.
    const options = field.optionsByValue
      ? field.optionsByValue[form?.[field.optionsForField]] || []
      : field.options
    if (field.optionsByValue && !form?.[field.optionsForField]) {
      return <p className="pt-2 text-xs text-muted-foreground">{field.optionsPlaceholder || 'Pick the field above first…'}</p>
    }
    if (field.optionsByValue && options.length === 0) {
      return <p className="pt-2 text-xs text-muted-foreground">{field.optionsEmptyText || 'No options configured for this yet.'}</p>
    }
    // One to three choices read fastest as tiles; four or more (and the 28 documents on Document To Sign) are a searchable dropdown.
    if (options.length > TILE_LIMIT) return <StaticCombobox options={options} value={value || null} onChange={onChange} disabled={disabled} />
    return <TilePicker options={options} value={value || null} onChange={onChange} disabled={disabled} />
  }
  if (field.type === 'file') {
    return <FileUploadField field={field} value={value} onChange={onChange} disabled={disabled} form={form} />
  }
  if (field.type === 'textarea') {
    return (
      <Textarea
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        rows={4}
        disabled={disabled}
      />
    )
  }
  // A single-line text field long enough to regularly overflow a normal
  // Input gets a wrapping textarea instead, so the value is visible at a
  // glance instead of scrolling inside a one-line box.
  if (field.wide) {
    return (
      <Textarea
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        rows={2}
        maxLength={field.maxLength}
        disabled={disabled}
      />
    )
  }
  // A whole month (not a day): two dropdowns, month and year. It is kept as the 1st of the month ("2026-11-01").
  if (field.type === 'month') {
    return <MonthYearSelect value={value ? String(value).slice(0, 7) : ''} onChange={(v) => onChange(v ? `${v}-01` : '')} disabled={disabled} minYear={field.minYear ?? 2020} />
  }
  if (field.type === 'date' && field.hint) {
    return <NullableDateField value={value} onChange={onChange} disabled={disabled} />
  }
  if (field.type === 'number' && field.checkUnique) {
    return (
      <UniqueCodeField
        value={value}
        onChange={onChange}
        disabled={disabled}
        checkUnique={field.checkUnique}
        excludeId={recordId}
      />
    )
  }
  return (
    <Input
      type={
        field.type === 'number'
          ? 'number'
          : field.type === 'date'
            ? 'date'
            : field.type === 'email'
              ? 'email'
              : field.type === 'password'
                ? 'password'
                : 'text'
      }
      step={field.type === 'number' ? 'any' : undefined}
      // A password box here holds a stored mail password, never the person's own: stop the browser filling in a saved sign-in.
      autoComplete={field.type === 'password' ? 'new-password' : undefined}
      // Date pickers: `maxToday` stops at today, `minAfter: 'other_field'` starts the day after that field's date, `minField` starts on it.
      max={field.type === 'date' && field.maxToday ? localDateStr() : undefined}
      min={field.type === 'date' && field.minAfter ? nextDay(form?.[field.minAfter]) : field.type === 'date' && field.minField ? form?.[field.minField] || undefined : field.type === 'date' && field.minToday ? localDateStr() : undefined}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      maxLength={field.maxLength}
      disabled={disabled}
    />
  )
}

// /masters/:slug and /qhse/:slug both land here, so an address with a slug that is not a known master (a typo,
// an old bookmark) must show the "page not found" screen, not crash while reading the schema.
export default function MasterCrudPage() {
  const { slug } = useParams()
  if (!mastersSchemas[slug]) return <NotFound />
  return <MasterCrudPageInner />
}

function MasterCrudPageInner() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const schema = mastersSchemas[slug]
  const { user } = useAuth()
  const canAdd = can(user, schema?.menuKey, 'add')
  const canEdit = can(user, schema?.menuKey, 'edit')
  const canDelete = can(user, schema?.menuKey, 'delete') && !schema?.noDelete
  const canExport = can(user, schema?.menuKey, 'export')
  const canViewHistory = useCanViewHistory(user, schema?.menuKey)
  const [historyOpen, setHistoryOpen] = useState(false)

  const [rows, setRows] = useState([])
  const [totalCount, setTotalCount] = useState(0)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [query, setQuery] = useState('')
  // Generic list sort/filter, backed by BaseMasterViewSet's ?ordering=
  // name|-name and ?active=Y/N — every master gets name sort for free;
  // the Active filter only shows when the schema declares activeField.
  const [ordering, setOrdering] = useState('name')
  const [activeFilter, setActiveFilter] = useState('')
  // Extra filter dropdowns, one per schema field with `filterable: true`
  // (e.g. Rank Classification's Junior/Senior) — keyed by field name,
  // sent as plain ?<field>=<value> since these are always small fixed
  // choice sets, not FK ids.
  const [extraFilters, setExtraFilters] = useState(EMPTY_EXTRA_FILTERS)
  const [filterLabels, setFilterLabels] = useState({})
  const filterableFields = useMemo(() => schema.fields.filter((f) => f.filterable), [schema])
  // Deep-link filter carried in via URL query params (e.g. Alert Details'
  // "View recipients" button landing here with ?alert=<id>&alertName=<name>)
  // — separate from extraFilters/filterableFields above since it's driven by
  // navigation, not a dropdown, and doesn't need schema.fields to declare it.
  const linkFilterValue = schema.linkFilter ? searchParams.get(schema.linkFilter.param) : null
  const linkFilterLabel = schema.linkFilter
    ? searchParams.get(schema.linkFilter.labelParam) || linkFilterValue
    : null
  const hasActiveFilter = Boolean(schema.activeField || schema.dateActiveField)
  const [selectedId, setSelectedId] = useState(null)
  // A record opened from a link elsewhere (?select=<id>&q=<search>): fetched on its own so it
  // shows even when it is not on the first page of the list.
  const [pinned, setPinned] = useState(null)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState(() => emptyForm(schema))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const bannerRef = useRef(null)
  const [fieldErrors, setFieldErrors] = useState({})
  const [deleteInfo, setDeleteInfo] = useState(null)
  const [snapshot, setSnapshot] = useState(null)
  // A date field whose record carries a date AND time (for example Alert Details > Next Mail): the form shows the date part, because a date box cannot
  // show a time (Safari fills in today's date instead of the stored one, Chrome shows it blank). The full value is kept here and sent back unchanged when the
  // person has not changed the date, so saving a record does not reset its time.
  const dateTimesRef = useRef({})
  const listRef = useRef(null)
  const requestIdRef = useRef(0)
  const searchTimerRef = useRef(null)
  const lastUrlRef = useRef(null)
  // Strict Mode (dev only) deliberately re-invokes every effect a second
  // time shortly after mount, to surface effects that aren't safe to run
  // twice. The slug effect below unconditionally resets activeFilter (and
  // everything else) back to blank — if that second Strict Mode pass fires
  // after a real user click already landed in between, it silently wipes
  // the selection right back out, looking like "the first click did
  // nothing." This ref makes the reset itself run at most once per real
  // slug value, regardless of how many times React re-invokes the effect.
  //
  // There used to also be a skipNextLoadRef here, meant to let the query
  // and ordering/filter effects skip the one redundant fetch already
  // covered by this slug effect's own loadPage call. It was removed: since
  // /masters/:slug reuses the same MasterCrudPage instance across every
  // masters page (React Router doesn't remount it, only `slug` changes),
  // that ref's value persisted across page-to-page navigation. React also
  // skips an effect entirely when none of its own dependencies changed
  // value — so on a page where the default filter/ordering happened to
  // already match what the previous page was left at, the effect that was
  // supposed to clear the flag never ran, leaving it stuck `true`. The
  // *next* real click then triggered that effect for the first time, saw
  // the stale flag, and swallowed itself — exactly the "first click does
  // nothing" bug. A once-in-a-while duplicate fetch on navigation (only
  // when the destination's filters differ from where you started) is a
  // fully acceptable cost for not reintroducing that class of bug.
  const resetForSlugRef = useRef(null)

  // Shared by loadPage and exportCsv, so "export" always matches whatever
  // search/sort/filter is currently on screen. `overrides` lets a caller
  // bypass ordering/activeFilter/extraFilters state entirely — needed right
  // after a slug change, where setActiveFilter('') etc. have been called
  // but not yet applied (state updates aren't synchronous), so reading
  // those via closure here would still see the *previous* master's values.
  function buildFilterParams(searchQuery, overrides = {}) {
    const params = new URLSearchParams()
    if (searchQuery) params.set('search', searchQuery)
    const ord = 'ordering' in overrides ? overrides.ordering : ordering
    const af = 'activeFilter' in overrides ? overrides.activeFilter : activeFilter
    const ef = 'extraFilters' in overrides ? overrides.extraFilters : extraFilters
    if (ord !== 'name') params.set('ordering', ord)
    if (hasActiveFilter && af) params.set('active', af)
    for (const f of filterableFields) {
      if (ef[f.name]) params.set(f.name, ef[f.name])
    }
    if (linkFilterValue) params.set(schema.linkFilter.field, linkFilterValue)
    return params
  }

  async function exportCsv() {
    const params = buildFilterParams(query)
    const res = await apiFetch(`${schema.apiBase}export/?${params.toString()}`)
    if (!res.ok) {
      toast.error('Failed to export')
      return
    }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${slug}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  // Lists are server-paginated (50/page) and server-searched — large
  // masters (imported legacy data already puts some in the hundreds) never
  // ship the whole table to the browser up front.
  // `dedupe` is for the query / sort / filter effects: they also fire on
  // first open and right after the slug effect has already fetched, so
  // they skip a request whose address is the one last sent.
  function loadPage(pageNum, searchQuery, { append, overrides, dedupe } = {}) {
    const params = buildFilterParams(searchQuery, overrides)
    params.set('page', String(pageNum))
    const url = `${schema.apiBase}?${params}`
    if (dedupe && url === lastUrlRef.current) return
    if (!append) lastUrlRef.current = url
    const thisRequest = ++requestIdRef.current
    if (append) setLoadingMore(true)
    else setLoading(true)
    return apiFetch(url)
      .then((r) => r.json())
      .then((data) => {
        if (thisRequest !== requestIdRef.current) return // stale response, a newer search/page superseded it
        const results = Array.isArray(data) ? data : data.results || []
        setRows((prev) => (append ? [...prev, ...results] : results))
        setTotalCount(Array.isArray(data) ? results.length : (data.count ?? results.length))
        setHasMore(!Array.isArray(data) && Boolean(data.next))
        setPage(pageNum)
      })
      .finally(() => {
        if (thisRequest !== requestIdRef.current) return
        setLoading(false)
        setLoadingMore(false)
      })
  }

  function loadMore() {
    if (loadingMore || !hasMore) return
    loadPage(page + 1, query, { append: true })
  }

  useEffect(() => {
    // Only actually reset once per real slug value — see resetForSlugRef's
    // own comment above for why a second, StrictMode-only invocation of
    // this same effect must not repeat the reset.
    if (resetForSlugRef.current === slug) return
    resetForSlugRef.current = slug
    // A pending debounced search from the master we're leaving can otherwise
    // fire after navigation and — since it still closes over that master's
    // schema/apiBase, and the requestIdRef guard only rejects responses
    // older than the latest *started* request — win the race and load the
    // wrong master's rows into the new page.
    clearTimeout(searchTimerRef.current)
    setSelectedId(null)
    setCreating(false)
    setQuery('')
    setOrdering('name')
    setActiveFilter('')
    setExtraFilters(EMPTY_EXTRA_FILTERS)
    if (listRef.current) listRef.current.scrollTop = 0
    // Explicit overrides, not the just-reset state — setOrdering/
    // setActiveFilter/setExtraFilters above haven't been applied yet
    // (state updates aren't synchronous), so reading them via closure
    // here would still fetch with whatever master we were just on.
    loadPage(1, '', { overrides: { ordering: 'name', activeFilter: '', extraFilters: EMPTY_EXTRA_FILTERS } })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug])

  // Opened from a link with ?select=<id> (and ?q=<text> to narrow the list): select that record and,
  // when asked, apply the search. Declared after the slug effect so it wins over that reset.
  const selectParam = searchParams.get('select')
  const qParam = searchParams.get('q')
  useEffect(() => {
    if (!selectParam || !schema) return
    let cancelled = false
    apiFetch(`${schema.apiBase}${selectParam}/`)
      .then((r) => (r.ok ? r.json() : null))
      .then((rec) => {
        if (cancelled || !rec) return
        setPinned(rec)
        setSelectedId(rec[schema.idField])
        if (qParam) setQuery(qParam)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, selectParam])

  // Debounced server-side search — resets to page 1 on every new query.
  useEffect(() => {
    clearTimeout(searchTimerRef.current)
    searchTimerRef.current = setTimeout(() => {
      if (listRef.current) listRef.current.scrollTop = 0
      loadPage(1, query, { dedupe: true })
    }, 300)
    return () => clearTimeout(searchTimerRef.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])

  // Sort/filter changes reload immediately (no debounce needed — these are
  // discrete clicks, not keystrokes). Also runs on first open and after the
  // slug effect's reset; `dedupe` drops those, since the address is the one
  // the slug effect just fetched (compared by address, not a flag, so it
  // can't get stuck — see resetForSlugRef's comment).
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0
    loadPage(1, query, { dedupe: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordering, activeFilter, extraFilters, linkFilterValue])

  function clearLinkFilter() {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete(schema.linkFilter.param)
      next.delete(schema.linkFilter.labelParam)
      return next
    })
  }

  function handleListScroll(e) {
    const el = e.currentTarget
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 100) loadMore()
  }

  const selected =
    rows.find((r) => r[schema.idField] === selectedId) ??
    (pinned && pinned[schema.idField] === selectedId ? pinned : undefined)
  const canWrite = creating ? canAdd : canEdit

  function formFromRecord(rec) {
    const loaded = {}
    dateTimesRef.current = {}
    for (const f of schema.fields) {
      loaded[f.name] = rec[f.name]
      if (f.type === 'date' && typeof rec[f.name] === 'string' && rec[f.name].length > 10) {
        dateTimesRef.current[f.name] = rec[f.name]
        loaded[f.name] = rec[f.name].slice(0, 10)
      }
      // Shadow fields (a resolved display label / media URL alongside an id
      // or path) aren't part of the schema's own field list but ride along
      // in the API response — carry them into form state too so a
      // search-remote combobox or file preview doesn't need a refetch.
      if (f.labelField) loaded[f.labelField] = rec[f.labelField]
      if (f.urlField) loaded[f.urlField] = rec[f.urlField]
    }
    return loaded
  }

  useEffect(() => {
    if (!selected) return
    const loaded = formFromRecord(selected)
    setForm(loaded)
    setSnapshot(JSON.stringify(loaded))
    setError('')
    setFieldErrors({})
  }, [selectedId]) // eslint-disable-line react-hooks/exhaustive-deps

  // After an App Admin restores this record from its history: pull the row again so the list and the
  // form show what is in the database now (or drop it if the restore removed it).
  async function refreshAfterRestore() {
    const id = selectedId
    if (id == null) return
    const res = await apiFetch(`${schema.apiBase}${id}/`)
    if (!res.ok) {
      setRows((prev) => prev.filter((r) => r[schema.idField] !== id))
      setTotalCount((c) => Math.max(0, c - 1))
      setSelectedId(null)
      return
    }
    applyServerRecord(await res.json(), true)
  }

  // Shows a record as the server now has it (after a restore, or a photo saved on its own) without touching what the person is typing.
  function applyServerRecord(data, replaceAll = false) {
    setRows((prev) => prev.map((r) => (r[schema.idField] === data[schema.idField] ? data : r)))
    // otherwise only the photo's own keys are taken over, so anything half-typed in the form stays as it is
    const photoKeys = schema.fields.filter((f) => f.type === 'photo').flatMap((f) => [f.name, f.urlField])
    const pick = (obj) => Object.fromEntries(photoKeys.map((k) => [k, obj[k]]))
    const loaded = formFromRecord(data)
    if (replaceAll) {
      setForm(loaded)
      setSnapshot(JSON.stringify(loaded))
      return
    }
    setForm((prev) => ({ ...prev, ...pick(loaded) }))
    setSnapshot((prev) => {
      try {
        return JSON.stringify({ ...JSON.parse(prev), ...pick(loaded) })
      } catch {
        return prev
      }
    })
  }

  const isDirty = creating
    ? schema.fields.filter((f) => f.required).every((f) => String(form[f.name] ?? '').trim())
    : snapshot !== null && JSON.stringify(form) !== snapshot

  const hasChanges = !schema
    ? false
    : creating
      ? JSON.stringify(form) !== JSON.stringify(emptyForm(schema))
      : snapshot !== null && JSON.stringify(form) !== snapshot
  const { dialog: leaveDialog, confirmLeave } = useUnsavedChanges(hasChanges, {
    onSave: canWrite && !saving ? handleSave : undefined,
  })

  function startCreate() {
    setCreating(true)
    setSelectedId(null)
    setForm(emptyForm(schema))
    setSnapshot(null)
    setError('')
    setFieldErrors({})
  }

  async function handleSave() {
    setError('')
    setFieldErrors({})
    // A schema can declare `checkForm(form, original, today)` for rules the browser can check itself.
    const original = selected && snapshot ? JSON.parse(snapshot) : null
    const found = { ...checkCommon(schema, form, original), ...(schema.checkForm ? schema.checkForm(form, original, localDateStr()) : {}) }
    if (Object.keys(found).length) {
      showFormError(formatApiError(found, schema), { setError, bannerRef })
      setFieldErrors(buildFieldErrors(found, schema))
      scrollToFirstFieldError()
      return
    }
    // A schema can declare `confirmSave(form, original, record)`: a sentence to ask before an edit is saved (nothing is asked when it returns null).
    if (selected && schema.confirmSave) {
      const question = schema.confirmSave(form, original, selected)
      if (question && !window.confirm(question)) return
    }
    setSaving(true)
    try {
      const isEdit = Boolean(selected)
      const url = isEdit ? `${schema.apiBase}${selected[schema.idField]}/` : schema.apiBase
      // An untouched optional date/number field starts out as '' (see
      // emptyForm) — DRF rejects an empty string for those types, so it has
      // to go over the wire as null instead.
      const payload = { ...form }
      for (const f of schema.fields) {
        if ((f.type === 'date' || f.type === 'month' || f.type === 'number') && payload[f.name] === '') {
          payload[f.name] = null
        }
        const kept = dateTimesRef.current[f.name]
        if (f.type === 'date' && kept && payload[f.name] === kept.slice(0, 10)) payload[f.name] = kept // the date was not changed: send the stored date and time back
      }
      const res = await apiFetch(url, {
        method: isEdit ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) {
        showFormError(formatApiError(data, schema), { setError, bannerRef })
        setFieldErrors(buildFieldErrors(data, schema))
        scrollToFirstFieldError()
        return
      }
      // Merge into the already-loaded rows rather than refetching the list —
      // a full reload would drop back to page 1 and could leave a
      // just-created row invisible if it doesn't happen to sort onto it.
      if (!isEdit) {
        setRows((prev) => [data, ...prev])
        setTotalCount((c) => c + 1)
        setCreating(false)
        setSelectedId(data[schema.idField])
      } else {
        setRows((prev) => prev.map((r) => (r[schema.idField] === data[schema.idField] ? data : r)))
        setSnapshot(JSON.stringify(form))
        for (const f of schema.fields) {
          if (f.type === 'date' && typeof data[f.name] === 'string' && data[f.name].length > 10) dateTimesRef.current[f.name] = data[f.name]
          else delete dateTimesRef.current[f.name]
        }
      }
      toast.success(isEdit ? 'Changes saved' : `${data[schema.nameField]} created`)
    } catch {
      showFormError("Couldn't reach the server. Check your connection and try again.", { setError, bannerRef })
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteClick() {
    if (!selected) return
    const res = await apiFetch(`${schema.apiBase}${selected[schema.idField]}/check-delete/`)
    const data = await res.json()
    setDeleteInfo(data)
  }

  async function confirmDelete() {
    const res = await apiFetch(`${schema.apiBase}${selected[schema.idField]}/`, { method: 'DELETE' })
    setDeleteInfo(null)
    if (res.status === 204) {
      toast.success('Deleted')
      setRows((prev) => prev.filter((r) => r[schema.idField] !== selectedId))
      setTotalCount((c) => Math.max(0, c - 1))
      setSelectedId(null)
    } else {
      const data = await res.json().catch(() => ({}))
      toast.error(data.error || 'Failed to delete')
    }
  }

  if (!schema) {
    return <p className="text-sm text-muted-foreground">Unknown master.</p>
  }

  if (!can(user, schema.menuKey, 'view')) {
    return <AccessDenied />
  }

  return (
    <div className="flex h-full flex-col gap-3">
      {schema.hubPath !== null && (
        <Link
          to={schema.hubPath ?? '/masters'}
          className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <IconChevronLeft className="h-4 w-4" />
          {schema.hubLabel ?? 'All Masters'}
        </Link>
      )}
      {schema.helpText && (
        <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <p>{schema.helpText}</p>
        </div>
      )}
      <div className="flex flex-1 gap-5 overflow-hidden">
      <div className="flex w-[300px] shrink-0 flex-col rounded-2xl border border-border bg-card">
        <div className="flex items-center justify-between p-3 pb-2">
          <span className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
            {schema.title}
          </span>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold text-foreground">
              {totalCount}
            </span>
            {canExport && (
              <button
                type="button"
                title="Export CSV (current search/sort/filter)"
                onClick={exportCsv}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <Download className="h-4 w-4" />
              </button>
            )}
            {canAdd && (
              <Button size="sm" onClick={() => confirmLeave(startCreate)}>
                + New
              </Button>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-2 px-3 pb-3">
          {linkFilterValue && (
            <div className="flex items-center gap-1.5 rounded-lg bg-primary/10 px-2.5 py-1.5 text-[11px] font-medium text-primary">
              <span className="min-w-0 flex-1 truncate">Filtered to alert: {linkFilterLabel}</span>
              <button
                type="button"
                title="Clear filter"
                onClick={clearLinkFilter}
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-primary/20"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
          <div className="relative">
            <IconSearch className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={schema.searchPlaceholder || 'Search…'}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-9 pl-8"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              title={ordering === 'name' ? 'Sorted A–Z — click for Z–A' : 'Sorted Z–A — click for A–Z'}
              onClick={() => setOrdering((prev) => (prev === 'name' ? '-name' : 'name'))}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-input px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {ordering === 'name' ? (
                <ArrowDownAZ className="h-3.5 w-3.5" />
              ) : (
                <ArrowUpZA className="h-3.5 w-3.5" />
              )}
              Name
            </button>
            {hasActiveFilter && (
              <select
                value={activeFilter}
                onChange={(e) => setActiveFilter(e.target.value)}
                className="h-8 flex-1 rounded-lg border border-input bg-transparent px-2 text-xs text-foreground outline-none focus:border-ring"
              >
                <option value="">All</option>
                <option value="Y">Active</option>
                <option value="N">Inactive</option>
              </select>
            )}
          </div>
          {filterableFields.map((f) =>
            f.remote ? (
              // A lookup (e.g. Category, Rank) filters through the same
              // searchable picker the form uses; the label is kept here so a
              // server-searched pick still shows its name.
              <div key={f.name} className="flex items-center gap-1">
                <div className="min-w-0 flex-1">
                  <RemoteCombobox
                    field={{ ...f, labelField: undefined, placeholder: `Filter by ${f.label}…` }}
                    value={extraFilters[f.name] || null}
                    labelValue={filterLabels[f.name] || ''}
                    onChange={(v, raw) => {
                      setFilterLabels((prev) => ({ ...prev, [f.name]: raw?.[f.optionLabel] || '' }))
                      setExtraFilters((prev) => ({ ...prev, [f.name]: v || '' }))
                    }}
                  />
                </div>
                {extraFilters[f.name] && (
                  <button
                    type="button"
                    title={`Clear ${f.label} filter`}
                    onClick={() => setExtraFilters((prev) => ({ ...prev, [f.name]: '' }))}
                    className="rounded-md px-1.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    ✕
                  </button>
                )}
              </div>
            ) : (
            <select
              key={f.name}
              value={extraFilters[f.name] || ''}
              onChange={(e) => setExtraFilters((prev) => ({ ...prev, [f.name]: e.target.value }))}
              className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-xs text-foreground outline-none focus:border-ring"
            >
              <option value="">All {f.label}</option>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            )
          )}
        </div>
        <div
          ref={listRef}
          onScroll={handleListScroll}
          className="flex-1 overflow-y-auto border-t border-border"
        >
          {loading && <p className="p-4 text-sm text-muted-foreground"><RigLoading /></p>}
          {!loading && rows.length === 0 && (
            <p className="p-4 text-sm text-muted-foreground">No records found.</p>
          )}
          {rows.map((r) => (
            <button
              key={r[schema.idField]}
              type="button"
              onClick={() => {
                if (!creating && selectedId === r[schema.idField]) return
                confirmLeave(() => {
                  setCreating(false)
                  setSelectedId(r[schema.idField])
                })
              }}
              className={`flex w-full items-center gap-3 border-b border-border/60 px-3 py-2.5 text-left transition-colors last:border-b-0 hover:bg-accent ${
                selectedId === r[schema.idField] ? 'bg-accent' : ''
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-foreground">
                  {r[schema.nameField]}
                </p>
                {schema.listSecondary && (
                  <p className="truncate text-[11px] text-muted-foreground">
                    {schema.listSecondary(r)}
                  </p>
                )}
              </div>
              {schema.activeField && (
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    r[schema.activeField] === 'Y' ? 'bg-emerald-500' : 'bg-gray-300'
                  }`}
                />
              )}
              {schema.dateActiveField && (
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    isDateActive(r[schema.dateActiveField]) ? 'bg-emerald-500' : 'bg-gray-300'
                  }`}
                />
              )}
              {[schema.rowLink, schema.rowLink2].filter(Boolean).map((linkOf, k) => (
                <span
                  key={k}
                  role="link"
                  tabIndex={0}
                  title={linkOf(r).title}
                  onClick={(e) => {
                    e.stopPropagation()
                    navigate(linkOf(r).to)
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return
                    e.stopPropagation()
                    e.preventDefault()
                    navigate(linkOf(r).to)
                  }}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  {k === 0 ? <ExternalLink className="h-3.5 w-3.5" /> : <Users className="h-3.5 w-3.5" />}
                </span>
              ))}
            </button>
          ))}
          {loadingMore && (
            <p className="p-3 text-center text-xs text-muted-foreground"><RigLoading more /></p>
          )}
        </div>
      </div>

      <div className="flex-1 rounded-2xl border border-border bg-card">
        {!creating && !selected && (
          <div className="flex h-full items-center justify-center p-10 text-sm text-muted-foreground">
            Pick a record from the list to view or edit it, or use + New to add one.
          </div>
        )}

        {(creating || selected) && (
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between border-b border-border p-4">
              <h2 className="text-base font-semibold text-foreground">
                {creating ? `New ${singularize(schema.title)}` : selected[schema.nameField]}
              </h2>
              <div className="flex items-center gap-2">
                {selected && canViewHistory && (
                  <Button variant="outline" size="sm" onClick={() => setHistoryOpen(true)} aria-label="Show history">
                    <IconHistory className="h-4 w-4" /> History
                  </Button>
                )}
                {selected && canDelete && (
                  <Button variant="destructive" size="sm" onClick={handleDeleteClick} aria-label={`Delete ${selected[schema.nameField]}`}>
                    <IconTrash className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {error && (
                <p ref={bannerRef} className="mb-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm whitespace-pre-line text-destructive">
                  {error}
                </p>
              )}
              {!canWrite && (
                <p className="mb-4 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
                  You have view-only access to this master.
                </p>
              )}
              <div className="grid max-w-2xl grid-cols-2 gap-4">
                {schema.fields.map((f) => (
                  <div
                    key={f.name}
                    className={`flex flex-col gap-1.5 ${f.type === 'textarea' || f.wide ? 'col-span-2' : ''}`}
                  >
                    <Label>
                      {f.label}
                      {f.required && <span className="text-destructive"> *</span>}
                    </Label>
                    <FieldFrame error={fieldErrors[f.name]}>
                      <FormField
                        field={f}
                        value={form[f.name]}
                        onChange={(v, raw) => {
                          const next = { ...form, [f.name]: v }
                          // Changing a field that other select-remote fields
                          // filter on (e.g. Category) invalidates whatever
                          // they'd already picked from the old option set.
                          for (const other of schema.fields) {
                            if (
                              other.filterField === f.name ||
                              other.filterFields?.some((ff) => ff.field === f.name)
                            )
                              next[other.name] = null
                          }
                          // Some fields (e.g. Rig Type from a picked Rig
                          // Subtype) are derived from the selected option
                          // itself rather than chosen independently.
                          if (f.derives && raw) {
                            for (const [targetField, sourceKey] of Object.entries(f.derives)) {
                              next[targetField] = raw[sourceKey]
                            }
                          }
                          // RemoteCombobox falls back to form[f.labelField]
                          // once its own just-picked option scrolls out of the
                          // live search results (e.g. the query resets after
                          // picking) — without this, that fallback stays blank
                          // on a freshly-picked value, which flips the
                          // displayed label between blank and the real text on
                          // every re-search (visible as a flicker).
                          if (f.labelField && raw) {
                            next[f.labelField] = raw[f.optionLabel]
                          } else if (f.labelField && v == null) {
                            next[f.labelField] = ''
                          }
                          setForm(next)
                          // A field can fill others from the server (Alert To Users: the chosen employee's email).
                          if (f.fillFrom && v != null) {
                            apiFetch(`${f.fillFrom.url}?${f.fillFrom.param}=${encodeURIComponent(v)}`)
                              .then((r) => (r.ok ? r.json() : null))
                              .then((d) => {
                                if (!d) return
                                setForm((prev) => {
                                  const filled = { ...prev }
                                  for (const [key, target] of Object.entries(f.fillFrom.fills)) if (d[key]) filled[target] = d[key]
                                  return filled
                                })
                              })
                              .catch(() => {})
                          }
                          setFieldErrors((prev) => (prev[f.name] ? { ...prev, [f.name]: undefined } : prev))
                        }}
                        disabled={!canWrite || f.readOnly || (f.lockOnEdit && !creating)}
                        filterValue={f.filterField ? form[f.filterField] : undefined}
                        form={form}
                        recordId={selected ? selected[schema.idField] : null}
                        onRecord={(d) => applyServerRecord(d)}
                        apiBase={schema.apiBase}
                      />
                    </FieldFrame>
                    {/* NullableDateField already says "No end date" / "Set a
                        date" itself, so the hint would just repeat that. */}
                    {f.hint && f.type !== 'date' && (
                      <p className="text-[11px] text-muted-foreground">{f.hint}</p>
                    )}
                  </div>
                ))}
              </div>

              {schema.formNote && (
                <div className="mt-4 flex max-w-2xl items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] leading-relaxed text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  <IconAlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{schema.formNote}</span>
                </div>
              )}

              {canWrite && (
                <Button
                  onClick={handleSave}
                  disabled={saving || !isDirty}
                  variant={isDirty ? 'default' : 'secondary'}
                  className="mt-5"
                >
                  {saving
                    ? 'Saving…'
                    : creating
                      ? 'Create'
                      : isDirty
                        ? 'Save changes'
                        : 'Saved'}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
      </div>

      <Dialog open={Boolean(deleteInfo)} onOpenChange={(open) => !open && setDeleteInfo(null)}>
        <DialogContent>
          {deleteInfo?.can_delete ? (
            <DialogHeader>
              <DialogTitle>Delete this record?</DialogTitle>
              <DialogDescription>This can't be undone.</DialogDescription>
            </DialogHeader>
          ) : (
            <DialogHeader>
              <DialogTitle>Can't delete this</DialogTitle>
              <DialogDescription render={<ul className="space-y-1" />}>
                {deleteInfo?.references.map((r) => (
                  <li key={r.label}>
                    Referenced by {r.count} {r.label}
                  </li>
                ))}
              </DialogDescription>
            </DialogHeader>
          )}
          <DialogFooter>
            <Button variant="secondary" onClick={() => setDeleteInfo(null)}>
              {deleteInfo?.can_delete ? 'Cancel' : 'Close'}
            </Button>
            {deleteInfo?.can_delete && (
              <Button variant="destructive" onClick={confirmDelete}>
                Delete
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {leaveDialog}

      {historyOpen && selected && (
        <RecordHistory
          open
          entity={schema.menuKey}
          recordId={selected[schema.idField]}
          title={selected[schema.nameField]}
          onClose={() => setHistoryOpen(false)}
          onChanged={refreshAfterRestore}
        />
      )}
    </div>
  )
}
