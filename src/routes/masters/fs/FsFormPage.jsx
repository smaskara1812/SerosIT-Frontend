import { useEffect, useRef, useState } from 'react'
import { MonthYearSelect } from '@/components/PeriodSelects'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { can } from '@/lib/permissions'
import { mastersSchemas } from '@/config/mastersSchemas'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { FormField, emptyForm } from '@/routes/masters/MasterCrudPage'
import AccessDenied from '@/components/AccessDenied'
import { buildFieldErrors, formatApiError, scrollToFirstFieldError, showFormError } from '@/lib/errors'
import { FieldFrame } from '@/components/FieldFrame'
import { useUnsavedChanges } from '@/lib/useUnsavedChanges'
import { Award, Briefcase, Download, Eye, FileText, GraduationCap, Plane, Trash2, Upload, UserCheck, UserRound, Users } from 'lucide-react'
import { FS_KINDS } from './fsKinds'
import { openEmployeeStatus } from './openStatus'
import LinkedRecords from './LinkedRecords'
import RigLoading from '@/components/RigLoading'
import MediaLink from '@/components/MediaLink'
import { downloadMedia, openMedia } from '@/lib/authedMedia'

// Fields in the order the schema declares them, grouped by their `section`.
function groupBySection(fields) {
  const sections = []
  const by = new Map()
  for (const f of fields) {
    if (!by.has(f.section)) {
      const group = { title: f.section, fields: [] }
      by.set(f.section, group)
      sections.push(group)
    }
    by.get(f.section).fields.push(f)
  }
  return sections
}

const NULLABLE_TYPES = new Set(['date', 'number', 'select', 'select-remote', 'search-remote', 'period'])

const FILE_ACCEPT = '.pdf,.jpg,.jpeg,.png'
const FILE_MAX_MB = 5

// A file chosen now and sent right after the record is saved (the record needs to exist for the file to be filed under it).
function PendingFileField({ field, form, file, onPick, disabled }) {
  const inputRef = useRef(null)
  const url = form[field.urlField]
  function handleChange(e) {
    const chosen = e.target.files?.[0]
    e.target.value = ''
    if (!chosen) return
    if (chosen.size > FILE_MAX_MB * 1024 * 1024) return toast.error(`The file is over ${FILE_MAX_MB} MB.`)
    onPick(chosen)
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => inputRef.current?.click()}>
          {file || url ? 'Replace file' : 'Choose file'}
        </Button>
        {file ? (
          <span className="truncate text-sm text-foreground">{file.name} <span className="text-muted-foreground">(saved with the record)</span></span>
        ) : url ? (
          <MediaLink url={url} className="text-sm text-primary underline underline-offset-2">Preview</MediaLink>
        ) : (
          <span className="text-sm text-muted-foreground">No file</span>
        )}
      </div>
      {!file && url && form.file_state === 'stale' && (
        <p className="text-xs text-amber-600 dark:text-amber-400">This file is out of date: the valid-until date changed. Upload the renewed certificate.</p>
      )}
      <input ref={inputRef} type="file" accept={FILE_ACCEPT} className="hidden" onChange={handleChange} />
    </div>
  )
}

// From / To of a previous-experience row: a day, a month or a year picker following the row's Date Format.
const YESTERDAY = new Date(Date.now() - 86400000).toISOString().slice(0, 10)
const THIS_YEAR = new Date().getFullYear()

// The year box keeps what is being typed in its own text, so a half-typed year ("20") is not wiped by the form
// (which only holds a date once the year is complete).
function YearBox({ value, onChange, disabled, cls, max }) {
  const saved = value ? String(value).slice(0, 4) : ''
  const [typed, setTyped] = useState(null) // null: show the saved year
  return (
    <input
      type="text"
      inputMode="numeric"
      maxLength={4}
      className={cls}
      disabled={disabled}
      placeholder="YYYY"
      value={typed ?? saved}
      onBlur={() => {
        // "98" becomes 1998 and "07" becomes 2007: up to this year's last two digits means 20xx, above it 19xx.
        if (typed && typed.length === 2) {
          const n = Number(typed)
          const full = n <= THIS_YEAR % 100 ? 2000 + n : 1900 + n
          if (full >= 1950 && full <= max) onChange(`${full}-01-01`)
        }
        setTyped(null)
      }}
      onChange={(e) => {
        const v = e.target.value.replace(/\D/g, '').slice(0, 4)
        setTyped(v)
        onChange(v.length === 4 && Number(v) >= 1950 && Number(v) <= max ? `${v}-01-01` : '')
      }}
    />
  )
}

function PeriodField({ value, format, onChange, disabled }) {
  const thisYear = THIS_YEAR
  const cls = 'h-9 w-full rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring disabled:opacity-50'
  if (format === 'M') {
    return <MonthYearSelect value={value ? String(value).slice(0, 7) : ''} onChange={(v) => onChange(v ? `${v}-01` : '')} disabled={disabled} minYear={1950} maxYear={thisYear - 1} />
  }
  if (format === 'Y') {
    return <YearBox value={value} onChange={onChange} disabled={disabled} cls={cls} max={thisYear - 1} />
  }
  return <input type="date" className={cls} disabled={disabled} max={YESTERDAY} value={value ? String(value).slice(0, 10) : ''} onChange={(e) => onChange(e.target.value)} />
}

const RESUME_ACCEPT = '.pdf,.doc,.docx,.rtf,.jpg,.jpeg,.png'
const RESUME_MAX_MB = 10

// The employee's resume: saved on its own the moment a file is chosen (the record already exists), kept as a file that opens; Word files download rather than preview.
function ResumeField({ url, name, recordId, apiBase, disabled, onSaved }) {
  const inputRef = useRef(null)
  const [busy, setBusy] = useState(false)
  async function send(method, body) {
    setBusy(true)
    try {
      const res = await apiFetch(`${apiBase}${recordId}/resume/`, { method, body })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) return toast.error(data.error || "The resume couldn't be saved.")
      onSaved(data)
      toast.success(method === 'DELETE' ? 'Resume removed' : 'Resume saved')
    } catch {
      toast.error("Couldn't reach the server. Check your connection and try again.")
    } finally {
      setBusy(false)
    }
  }
  function handleChange(e) {
    const chosen = e.target.files?.[0]
    e.target.value = ''
    if (!chosen) return
    if (chosen.size > RESUME_MAX_MB * 1024 * 1024) return toast.error(`The file is over ${RESUME_MAX_MB} MB.`)
    const body = new FormData()
    body.append('file', chosen)
    send('POST', body)
  }
  const previewable = /\.(pdf|jpe?g|png)$/i.test(name || '')
  return (
    <div className="flex flex-col gap-2">
      {url && (
        <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
          <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="break-all">{name}</span>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={disabled || busy || !recordId} onClick={() => inputRef.current?.click()}>
          <Upload className="h-4 w-4" />
          {url ? 'Replace resume' : 'Upload resume'}
        </Button>
        {url && previewable && (
          <Button type="button" variant="outline" size="sm" onClick={() => openMedia(url)}>
            <Eye className="h-4 w-4" />
            Preview
          </Button>
        )}
        {url && (
          <Button type="button" variant="outline" size="sm" onClick={() => downloadMedia(url, name)}>
            <Download className="h-4 w-4" />
            Download
          </Button>
        )}
        {url && !disabled && (
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => send('DELETE')} className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive">
            <Trash2 className="h-4 w-4" />
            Remove
          </Button>
        )}
        {!url && <span className="text-sm text-muted-foreground">No resume</span>}
      </div>
      <input ref={inputRef} type="file" accept={RESUME_ACCEPT} className="hidden" onChange={handleChange} />
    </div>
  )
}

// The form page for FS Employee and FS Employee Status — same sectioned
// layout as the IT Asset form, with a header shortcut across to the other
// FS page when the user may open it.
export default function FsFormPage({ kind: kindKey }) {
  const kind = FS_KINDS[kindKey]
  const other = kind.other ? FS_KINDS[kind.other] : null
  const schema = mastersSchemas[kind.schemaKey]
  const menuKey = kind.menuKey || schema.menuKey
  const apiBase = kind.apiBase || schema.apiBase
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const { user } = useAuth()
  const canWrite = can(user, menuKey, isEdit ? 'edit' : 'add')
  const canOpenOther = other ? can(user, other.menuKey, 'view') : false
  const canAddStatus = can(user, FS_KINDS.status.menuKey, 'add')
  const canOpenRelations = kindKey === 'employee' && can(user, FS_KINDS.relation.menuKey, 'view')
  const canOpenPrevExp = kindKey === 'employee' && can(user, FS_KINDS.prvRigExp.menuKey, 'view')
  const canOpenQualifications = kindKey === 'employee' && can(user, FS_KINDS.qualification.menuKey, 'view')
  const canOpenVisas = kindKey === 'employee' && can(user, FS_KINDS.visa.menuKey, 'view')
  const canOpenCertificates = kindKey === 'employee' && can(user, FS_KINDS.certificate.menuKey, 'view')

  // A new status can be started from an employee (?employee=<id>&name=…).
  const prefill = () => {
    const form = emptyForm(schema)
    const employee = searchParams.get('employee')
    if ((kindKey === 'status' || kind.byEmployee) && employee) {
      form.fs_emp = Number(employee)
      form.fs_emp_name = searchParams.get('name') || ''
    }
    return form
  }

  const [form, setForm] = useState(prefill)
  const [pendingFile, setPendingFile] = useState(null)
  const isVisible = (f) => !(f.editOnly && !isEdit) && (!f.showWhen || String(form[f.showWhen.field] ?? '') === String(f.showWhen.equals))
  const [loading, setLoading] = useState(isEdit)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const bannerRef = useRef(null)
  const [fieldErrors, setFieldErrors] = useState({})
  const [notFound, setNotFound] = useState(false)
  const [snapshot, setSnapshot] = useState(() => (isEdit ? null : JSON.stringify(prefill())))

  useEffect(() => {
    if (!isEdit) return
    // This route doesn't remount on an :id-only change, so reset explicitly.
    setLoading(true)
    setNotFound(false)
    setSnapshot(null)
    apiFetch(`${apiBase}${id}/`)
      .then((r) => {
        if (!r.ok) throw new Error('not found')
        return r.json()
      })
      .then((data) => {
        setForm(data)
        setSnapshot(JSON.stringify(data))
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isEdit])

  // A photo is saved on its own the moment it is chosen: take over just its keys so anything half-typed stays as it is.
  function applyPhoto(data) {
    const keys = schema.fields.filter((f) => f.type === 'photo' || f.type === 'resume').flatMap((f) => (f.type === 'resume' ? [f.name, f.urlField, 'resume_name'] : [f.name, f.urlField]))
    const pick = (obj) => Object.fromEntries(keys.map((k) => [k, obj[k]]))
    setForm((prev) => ({ ...prev, ...pick(data) }))
    setSnapshot((prev) => {
      try {
        return JSON.stringify({ ...JSON.parse(prev), ...pick(data) })
      } catch {
        return prev
      }
    })
  }

  const heading = isEdit ? kind.nameOf(form) || `Edit ${kind.title}` : `New ${kind.title}`

  function handleChange(f, v, raw) {
    const next = { ...form, [f.name]: v }
    // Changing the Date Format clears the From / To already typed (they mean something different in the other format).
    for (const reset of f.resetOnChange || []) next[reset] = ''
    if (f.derives && raw) {
      for (const [target, source] of Object.entries(f.derives)) next[target] = raw[source]
    }
    setForm(next)
    setFieldErrors((prev) => (prev[f.name] ? { ...prev, [f.name]: undefined } : prev))
    // A first qualification for an employee: bring in the one on the employee's own record (it can still be changed)
    if (kindKey === 'qualification' && f.name === 'fs_emp' && !isEdit && raw?.qualification) {
      apiFetch(`${apiBase}?fs_emp=${v}&qualification=${raw.qualification}&page_size=1`)
        .then((r) => r.json())
        .then((data) => {
          if ((data.count ?? 0) > 0) return
          setForm((prev) => (prev.fs_emp !== v || prev.qualification ? prev : { ...prev, qualification: raw.qualification, qualification_name: raw.qualification_name, qualification_abrv: '', qualification_type: '' }))
          apiFetch(`/api/masters/qualifications/${raw.qualification}/`)
            .then((r) => r.json())
            .then((q) => setForm((prev) => (prev.qualification === raw.qualification ? { ...prev, qualification_abrv: q.qualification_abrv, qualification_type: q.qualification_type } : prev)))
            .catch(() => {})
        })
        .catch(() => {})
    }
  }

  async function handleSave() {
    setSaving(true)
    setError('')
    setFieldErrors({})
    try {
      const payload = { ...form }
      for (const f of schema.fields) {
        if (f.type === 'pending-file') delete payload[f.name]
        else if (payload[f.name] === '' && NULLABLE_TYPES.has(f.type || 'text')) payload[f.name] = null
      }
      const res = await apiFetch(isEdit ? `${apiBase}${id}/` : apiBase, {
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
      let saved = data
      let fileFailed = false
      if (pendingFile) {
        const body = new FormData()
        body.append('file', pendingFile)
        const up = await apiFetch(`${apiBase}${kind.idOf(data)}/file/`, { method: 'POST', body })
        const upData = await up.json().catch(() => ({}))
        if (up.ok) {
          saved = upData
          setPendingFile(null)
        } else {
          fileFailed = true
          toast.error(`${upData.error || "The file couldn't be uploaded."} The record itself is saved.`)
        }
      }
      allowNextNavigation()
      if (!fileFailed) toast.success(isEdit ? 'Changes saved' : `${kind.nameOf(data)} created`)
      if (isEdit) {
        setForm(saved)
        setSnapshot(JSON.stringify(saved))
      } else {
        navigate(kind.editPath(kind.idOf(data)), { replace: true })
      }
    } catch {
      showFormError("Couldn't reach the server. Check your connection and try again.", { setError, bannerRef })
    } finally {
      setSaving(false)
    }
  }

  const savedValues = (() => {
    try {
      return snapshot ? JSON.parse(snapshot) : {}
    } catch {
      return {}
    }
  })()
  const hasChanges = pendingFile !== null || (snapshot !== null && JSON.stringify(form) !== snapshot)
  const { dialog: leaveDialog, allowNextNavigation } = useUnsavedChanges(hasChanges, {
    onSave: canWrite && !saving && !loading ? handleSave : undefined,
  })

  function goOther() {
    if (kindKey === 'employee') openEmployeeStatus(navigate, id, kind.nameOf(form), canAddStatus)
    else navigate(other.editPath(id))
  }

  if (notFound) return <Navigate to={kind.listPath} replace />
  if (!can(user, menuKey, 'view')) return <AccessDenied />

  const OtherIcon = kindKey === 'employee' ? UserCheck : UserRound
  const saveLabel = saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create'

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          {(kind.noCreate || !other) && (
            <Link to={kind.listPath} className="text-sm text-muted-foreground hover:text-foreground">
              ‹ {kind.title}
            </Link>
          )}
          <h1 className="text-lg font-bold text-foreground">{heading}</h1>
        </div>
        <div className="flex items-center gap-2">
          {isEdit && canOpenOther && (
            <Button variant="outline" onClick={goOther}>
              <OtherIcon className="h-4 w-4" />
              {kindKey === 'employee' ? 'FS Employee Status' : 'FS Employee'}
            </Button>
          )}
          {isEdit && canOpenCertificates && (
            <Button variant="outline" onClick={() => navigate(`${FS_KINDS.certificate.listPath}?employee=${id}&name=${encodeURIComponent(kind.nameOf(form) || '')}`)}>
              <Award className="h-4 w-4" />
              Certificates
            </Button>
          )}
          {isEdit && canOpenQualifications && (
            <Button variant="outline" onClick={() => navigate(`${FS_KINDS.qualification.listPath}?employee=${id}&name=${encodeURIComponent(kind.nameOf(form) || '')}`)}>
              <GraduationCap className="h-4 w-4" />
              Qualifications
            </Button>
          )}
          {isEdit && canOpenVisas && (
            <Button variant="outline" onClick={() => navigate(`${FS_KINDS.visa.listPath}?employee=${id}&name=${encodeURIComponent(kind.nameOf(form) || '')}`)}>
              <Plane className="h-4 w-4" />
              Visas
            </Button>
          )}
          {isEdit && canOpenPrevExp && (
            <Button variant="outline" onClick={() => navigate(`${FS_KINDS.prvRigExp.listPath}?employee=${id}&name=${encodeURIComponent(kind.nameOf(form) || '')}`)}>
              <Briefcase className="h-4 w-4" />
              Previous Experience
            </Button>
          )}
          {isEdit && canOpenRelations && (
            <Button variant="outline" onClick={() => navigate(`${FS_KINDS.relation.listPath}?employee=${id}&name=${encodeURIComponent(kind.nameOf(form) || '')}`)}>
              <Users className="h-4 w-4" />
              Relations
            </Button>
          )}
          {canWrite && (
            <Button onClick={handleSave} disabled={saving || loading || (isEdit && !hasChanges)}>
              {saveLabel}
            </Button>
          )}
        </div>
      </div>

      {error && (
        <p ref={bannerRef} className="rounded-lg bg-destructive/10 px-3 py-2 text-sm whitespace-pre-line text-destructive">{error}</p>
      )}
      {!canWrite && <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">You have view-only access to this page.</p>}

      {loading ? (
        <p className="py-16 text-center text-sm text-muted-foreground"><RigLoading /></p>
      ) : (
        groupBySection(schema.fields.filter(isVisible)).map((section) => (
          <div key={section.title} className="rounded-2xl border border-border bg-card p-5">
            <h2 className="mb-4 text-[11px] font-bold tracking-widest text-muted-foreground uppercase">{section.title}</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {section.fields.map((f) => (
                <div key={f.name} className={`flex flex-col gap-1.5 ${f.wide || f.type === 'textarea' ? 'col-span-full' : ''}`}>
                  <Label>
                    {f.label}
                    {f.required && <span className="text-destructive"> *</span>}
                  </Label>
                  <FieldFrame error={fieldErrors[f.name]}>
                    {f.type === 'pending-file' ? (
                      <PendingFileField field={f} form={form} file={pendingFile} onPick={setPendingFile} disabled={!canWrite || (isEdit && form.fs_cert_active === 'N')} />
                    ) : f.type === 'resume' ? (
                      <ResumeField url={form[f.urlField]} name={form.resume_name} recordId={isEdit ? id : null} apiBase={apiBase} disabled={!canWrite} onSaved={applyPhoto} />
                    ) : f.type === 'period' ? (
                      <PeriodField key={form.date_format || 'D'} value={form[f.name]} format={form.date_format || 'D'} onChange={(v) => handleChange(f, v)} disabled={!canWrite} />
                    ) : f.type === 'order-select' ? (
                      <select className="h-9 w-full rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring disabled:opacity-50" disabled={!canWrite}
                        value={form[f.name] ?? ''} onChange={(e) => handleChange(f, Number(e.target.value))}>
                        {Array.from({ length: form.order_count || 1 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                      </select>
                    ) : (
                    <FormField
                      field={f}
                      value={form[f.name]}
                      onChange={(v, raw) => handleChange(f, v, raw)}
                      disabled={!canWrite || f.readOnly || (f.lockWhenFilled && f.lockWhenFilled.some((n) => form[n] !== null && form[n] !== undefined && form[n] !== '')) || (f.lockOnEdit && isEdit) || (f.lockWhenSet && isEdit && Boolean(savedValues[f.name]))}
                      form={form}
                      recordId={isEdit ? id : null}
                      apiBase={apiBase}
                      onRecord={applyPhoto}
                    />
                    )}
                  </FieldFrame>
                </div>
              ))}
            </div>
          </div>
        ))
      )}

      {canWrite && !loading && (
        <div className="flex justify-end">
          <Button onClick={handleSave} disabled={saving || (isEdit && !hasChanges)}>
            {saveLabel}
          </Button>
        </div>
      )}

      {kindKey === 'employee' && isEdit && !loading && <LinkedRecords user={user} employeeId={id} employeeName={kind.nameOf(form)} />}

      {leaveDialog}
    </div>
  )
}
