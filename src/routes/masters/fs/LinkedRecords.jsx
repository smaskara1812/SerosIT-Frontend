import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { can } from '@/lib/permissions'
import { mastersSchemas } from '@/config/mastersSchemas'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { FieldFrame } from '@/components/FieldFrame'
import { FormField, emptyForm } from '@/routes/masters/MasterCrudPage'
import MediaLink from '@/components/MediaLink'
import { buildFieldErrors, formatApiError } from '@/lib/errors'
import { FS_KINDS } from './fsKinds'

// Visas and certificates of the employee being viewed, shown on the employee record. Each row is saved on its own through the same endpoint (and the same
// server rules) as the Visa and Certificate pages, so nothing here can bypass them. Only what the person holds a right for is shown.

const FILE_ACCEPT = '.pdf,.jpg,.jpeg,.png'
const FILE_MAX_MB = 5
const NULLABLE = new Set(['date', 'number', 'select', 'select-remote', 'search-remote'])
const HIDDEN = new Set(['fs_emp', 'fs_emp_staff_id', 'rank_name'])
const fmtDate = (v) => (v ? v.split('-').reverse().join('/') : '—')

const VALIDITY = { valid: ['Valid', 'text-emerald-700 bg-emerald-500/10'], soon: ['Expiring soon', 'text-amber-700 bg-amber-500/10'], expired: ['Expired', 'text-red-700 bg-red-500/10'] }

function Pill({ state }) {
  const [label, cls] = VALIDITY[state] || ['—', 'text-muted-foreground']
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{label}</span>
}

function certState(r) {
  if (!r.fs_cert_valid_till) return null
  const today = new Date().toISOString().slice(0, 10)
  const soon = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)
  return r.fs_cert_valid_till < today ? 'expired' : r.fs_cert_valid_till <= soon ? 'soon' : 'valid'
}

const SECTIONS = {
  visa: {
    kind: FS_KINDS.visa,
    title: 'Visas',
    addLabel: 'Add visa',
    empty: 'No visas recorded for this employee.',
    columns: [
      ['Country', (r) => r.country_name],
      ['Visa No.', (r) => r.fs_visa_no],
      ['Visa Date', (r) => fmtDate(r.fs_visa_dt)],
      ['Valid Till', (r) => fmtDate(r.fs_visa_valid_till)],
      ['Location', (r) => r.location_name || '—'],
      ['Status', (r) => <Pill state={r.validity} />],
    ],
  },
  certificate: {
    kind: FS_KINDS.certificate,
    title: 'Certificates',
    addLabel: 'Add certificate',
    empty: 'No certificates recorded for this employee.',
    columns: [
      ['Certificate', (r) => r.cert_name],
      ['Number', (r) => r.fs_cert_no || '—'],
      ['Valid Until', (r) => fmtDate(r.fs_cert_valid_till)],
      ['Status', (r) => (r.fs_cert_active === 'Y' ? <Pill state={certState(r)} /> : <span className="text-xs text-muted-foreground">Inactive</span>)],
      ['File', (r) => (r.file_url ? <MediaLink url={r.file_url} className="text-primary underline underline-offset-2">{r.file_state === 'stale' ? 'Out of date' : 'View'}</MediaLink> : '—')],
    ],
  },
}

function RecordDialog({ section, employee, record, onClose, onSaved }) {
  const { kind } = section
  const schema = mastersSchemas[kind.schemaKey]
  const isEdit = Boolean(record)
  const [form, setForm] = useState(() => (record ? { ...record } : { ...emptyForm(schema), fs_emp: employee.id, fs_emp_name: employee.name }))
  const [file, setFile] = useState(null)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const inputRef = useRef(null)
  const saved = record || {}
  const fields = schema.fields.filter((f) => !HIDDEN.has(f.name) && (!f.showWhen || String(form[f.showWhen.field] ?? '') === String(f.showWhen.equals)))

  function change(f, v, raw) {
    const next = { ...form, [f.name]: v }
    if (f.derives && raw) for (const [target, source] of Object.entries(f.derives)) next[target] = raw[source]
    setForm(next)
    setFieldErrors((prev) => (prev[f.name] ? { ...prev, [f.name]: undefined } : prev))
  }

  async function save() {
    setSaving(true)
    setError('')
    setFieldErrors({})
    try {
      const payload = { ...form }
      for (const f of schema.fields) {
        if (f.type === 'pending-file') delete payload[f.name]
        else if (payload[f.name] === '' && NULLABLE.has(f.type || 'text')) payload[f.name] = null
      }
      const res = await apiFetch(isEdit ? `${schema.apiBase}${kind.idOf(record)}/` : schema.apiBase, { method: isEdit ? 'PATCH' : 'POST', body: JSON.stringify(payload) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(formatApiError(data, schema))
        setFieldErrors(buildFieldErrors(data, schema))
        return
      }
      if (file) {
        const body = new FormData()
        body.append('file', file)
        const up = await apiFetch(`${schema.apiBase}${kind.idOf(data)}/file/`, { method: 'POST', body })
        if (!up.ok) toast.error(`${(await up.json().catch(() => ({}))).error || "The file couldn't be uploaded."} The record itself is saved.`)
      }
      toast.success(isEdit ? 'Changes saved' : `${section.title.replace(/s$/, '')} added`)
      onSaved()
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Edit ${section.title.replace(/s$/, '').toLowerCase()}` : section.addLabel}</DialogTitle>
          <DialogDescription>{employee.name}</DialogDescription>
        </DialogHeader>
        {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm whitespace-pre-line text-destructive">{error}</p>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {fields.map((f) => (
            <div key={f.name} className={`flex flex-col gap-1.5 ${f.wide ? 'col-span-full' : ''}`}>
              <Label>
                {f.label}
                {f.required && <span className="text-destructive"> *</span>}
              </Label>
              <FieldFrame error={fieldErrors[f.name]}>
                {f.type === 'pending-file' ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" variant="outline" size="sm" disabled={isEdit && form.fs_cert_active === 'N'} onClick={() => inputRef.current?.click()}>
                      {file || form[f.urlField] ? 'Replace file' : 'Choose file'}
                    </Button>
                    <span className="truncate text-sm text-muted-foreground">{file ? `${file.name} (saved with the record)` : form[f.urlField] ? 'A file is stored' : 'No file'}</span>
                    <input
                      ref={inputRef}
                      type="file"
                      accept={FILE_ACCEPT}
                      className="hidden"
                      onChange={(e) => {
                        const chosen = e.target.files?.[0]
                        e.target.value = ''
                        if (!chosen) return
                        if (chosen.size > FILE_MAX_MB * 1024 * 1024) return toast.error(`The file is over ${FILE_MAX_MB} MB.`)
                        setFile(chosen)
                      }}
                    />
                  </div>
                ) : (
                  <FormField
                    field={f}
                    value={form[f.name]}
                    onChange={(v, raw) => change(f, v, raw)}
                    disabled={f.readOnly || (f.lockOnEdit && isEdit) || (f.lockWhenSet && isEdit && Boolean(saved[f.name]))}
                    form={form}
                    recordId={isEdit ? kind.idOf(record) : null}
                    apiBase={schema.apiBase}
                  />
                )}
              </FieldFrame>
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : isEdit ? 'Save changes' : 'Add'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Section({ sectionKey, user, employee, reload: tick }) {
  const section = SECTIONS[sectionKey]
  const { kind } = section
  const [rows, setRows] = useState(null)
  const [dialog, setDialog] = useState(null) // { record } — record null = add
  const [removing, setRemoving] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    apiFetch(`${kind.apiBase}?fs_emp=${employee.id}&page_size=200`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setRows(d.results || d))
      .catch(() => setRows([]))
  }, [kind.apiBase, employee.id])
  useEffect(load, [load, tick])

  const canAdd = can(user, kind.menuKey, 'add')
  const canEdit = can(user, kind.menuKey, 'edit')
  const canDelete = can(user, kind.menuKey, 'delete')

  async function confirmRemove() {
    setBusy(true)
    try {
      const res = await apiFetch(`${kind.apiBase}${kind.idOf(removing)}/`, { method: 'DELETE' })
      if (res.ok || res.status === 204) {
        toast.success('Deleted')
        setRemoving(null)
        load()
      } else toast.error(formatApiError(await res.json().catch(() => ({})), mastersSchemas[kind.schemaKey]) || "Couldn't delete.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-bold tracking-widest text-muted-foreground uppercase">{section.title}</h2>
        {canAdd && (
          <Button type="button" variant="outline" size="sm" onClick={() => setDialog({ record: null })}>
            <Plus className="h-4 w-4" />
            {section.addLabel}
          </Button>
        )}
      </div>
      {rows === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{section.empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                {section.columns.map(([label]) => <th key={label} className="py-2 pr-4 font-medium">{label}</th>)}
                <th className="w-20" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={kind.idOf(r)} className="border-b border-border/60 last:border-0">
                  {section.columns.map(([label, render]) => <td key={label} className="py-2 pr-4">{render(r)}</td>)}
                  <td className="py-2 text-right whitespace-nowrap">
                    {canEdit && (
                      <Button type="button" variant="ghost" size="icon-sm" aria-label="Edit" onClick={() => setDialog({ record: r })}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                    )}
                    {canDelete && (
                      <Button type="button" variant="ghost" size="icon-sm" aria-label="Delete" onClick={() => setRemoving(r)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dialog && (
        <RecordDialog
          section={section}
          employee={employee}
          record={dialog.record}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null)
            load()
          }}
        />
      )}
      <Dialog open={Boolean(removing)} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {removing ? kind.nameOf(removing) : ''}?</DialogTitle>
            <DialogDescription>This can’t be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setRemoving(null)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmRemove} disabled={busy}>{busy ? 'Deleting…' : 'Delete'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default function LinkedRecords({ user, employeeId, employeeName }) {
  const employee = { id: Number(employeeId), name: employeeName }
  const keys = ['visa', 'certificate'].filter((k) => can(user, SECTIONS[k].kind.menuKey, 'view'))
  if (keys.length === 0) return null
  return keys.map((k) => <Section key={k} sectionKey={k} user={user} employee={employee} />)
}
