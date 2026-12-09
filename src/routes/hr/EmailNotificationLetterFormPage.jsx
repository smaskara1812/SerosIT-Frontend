import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { FileText, Mail, Trash2 } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { can } from '@/lib/permissions'
import AccessDenied from '@/components/AccessDenied'
import RigLoading from '@/components/RigLoading'
import { RemoteCombobox } from '@/routes/masters/MasterCrudPage'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { formatApiError } from '@/lib/errors'
import { API, MENU_KEY, fmtDateTime } from './emailNotificationLetter'
import SentPill from './SentPill'

const LIST = '/rig-personnel/email-notification-letters'
const EMP_FIELD = { type: 'search-remote', remote: '/api/masters/fs-employees/?active=Y', optionLabel: 'full_name', optionValue: 'fs_emp_id' }
const TYPE_FIELD = { type: 'search-remote', remote: '/api/masters/email-notification-types/?active=Y', optionLabel: 'en_type_name', optionValue: 'en_type_id' }
const today = () => new Date().toISOString().slice(0, 10)
const EMPTY = { fs_emp: null, en_letter_dt: today(), en_type: null, en_type_subject: '', en_type_description: '' }

export default function EmailNotificationLetterFormPage() {
  const { id } = useParams()
  const isNew = !id
  const { user } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState(EMPTY)
  const [saved, setSaved] = useState(null)
  const [emp, setEmp] = useState(null)
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(!isNew)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(null) // recipients for the send dialog
  const [del, setDel] = useState(false)
  const typeRaw = useRef(null)

  useEffect(() => {
    if (isNew) return undefined
    let live = true
    apiFetch(`${API}${id}/`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!live) return
      if (d) {
        setSaved(d)
        setForm({ fs_emp: d.fs_emp, en_letter_dt: d.en_letter_dt, en_type: d.en_type, en_type_subject: d.en_type_subject, en_type_description: d.en_type_description })
        setEmp({ name: d.fs_emp_name, staff_id: d.fs_emp_staff_id, rank_name: d.rank_name, rig_name: d.rig_name, email: (d.fs_emp_email_pers || '').trim() })
      }
      setLoading(false)
    })
    return () => { live = false }
  }, [id, isNew])

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  async function pickEmployee(v) {
    set('fs_emp', v)
    setEmp(null)
    if (!v) return
    const r = await apiFetch(`${API}employee/?fs_emp=${v}`)
    if (r.ok) setEmp(await r.json())
  }

  function pickType(v, raw) {
    set('en_type', v)
    if (raw) setForm((f) => ({ ...f, en_type: v, en_type_subject: raw.en_type_subject || '', en_type_description: raw.en_description || '' }))
    typeRaw.current = raw
  }

  async function save() {
    setBusy(true)
    setErrors({})
    const res = await apiFetch(isNew ? API : `${API}${id}/`, { method: isNew ? 'POST' : 'PATCH', body: JSON.stringify(form) })
    setBusy(false)
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      setErrors(data)
      toast.error(formatApiError(data) || 'Could not save the letter.')
      return null
    }
    toast.success('Letter saved.')
    if (isNew) navigate(`${LIST}/${data.en_letter_id}`, { replace: true })
    else setSaved(data)
    return data
  }

  async function pdf() {
    const rec = saved || (await save())
    if (!rec) return
    const res = await apiFetch(`${API}${rec.en_letter_id}/pdf/`)
    if (!res.ok) return toast.error('Could not make the PDF.')
    window.open(URL.createObjectURL(await res.blob()), '_blank', 'noopener')
  }

  async function askSend() {
    const rec = dirty ? await save() : saved
    if (!rec) return
    const res = await apiFetch(`${API}${rec.en_letter_id}/recipients/`)
    if (res.ok) setConfirm(await res.json())
  }

  async function doSend() {
    setBusy(true)
    const res = await apiFetch(`${API}${id || saved.en_letter_id}/send/`, { method: 'POST' })
    setBusy(false)
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return toast.error(data.detail || 'Could not send the mail.')
    setSaved(data)
    setConfirm(null)
    toast.success('Mail sent.')
  }

  async function remove() {
    const res = await apiFetch(`${API}${id}/`, { method: 'DELETE' })
    if (!res.ok) return toast.error((await res.json().catch(() => ({}))).detail || 'Could not delete the letter.')
    toast.success('Letter deleted.')
    navigate(LIST)
  }

  const canAdd = can(user, MENU_KEY, 'add')
  const canEdit = can(user, MENU_KEY, 'edit')
  if (!can(user, MENU_KEY, 'view')) return <AccessDenied />
  if (loading) return <RigLoading />
  const canSave = isNew ? canAdd : canEdit
  const dirty = isNew || ['en_letter_dt', 'en_type_subject', 'en_type_description'].some((k) => form[k] !== saved?.[k])
  const missing = !form.fs_emp || !form.en_type || !form.en_letter_dt || !form.en_type_subject.trim() || !form.en_type_description.trim()
  const noEmail = emp && !emp.email
  const err = (k) => errors[k] && <p className="text-xs text-destructive">{[].concat(errors[k]).join(' ')}</p>

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      {saved && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm">
          <SentPill state={saved.sent} />
          {saved.email_sent_dt && <span className="text-muted-foreground">Mailed {fmtDateTime(saved.email_sent_dt)}</span>}
          {saved.sent === 'changed' && <span className="text-amber-700 dark:text-amber-300">The letter was changed after it was sent. Send it again to give the employee the new version.</span>}
        </div>
      )}
      <div className="grid gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm md:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label>Employee</Label>
          {isNew ? <RemoteCombobox field={EMP_FIELD} value={form.fs_emp} onChange={pickEmployee} /> : <Input value={emp?.name || ''} disabled />}
          {err('fs_emp')}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>Letter date</Label>
          <Input type="date" max={today()} value={form.en_letter_dt || ''} onChange={(e) => set('en_letter_dt', e.target.value)} disabled={!canSave} />
          {err('en_letter_dt')}
        </div>
        {emp && (
          <div className="grid gap-2 text-sm md:col-span-2 md:grid-cols-4">
            {[['Staff code', emp.staff_id], ['Designation', emp.rank_name], ['Rig', emp.rig_name], ['Personal e-mail', emp.email]].map(([k, v]) => (
              <div key={k}><div className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">{k}</div>{v || <span className="text-destructive">Not on record</span>}</div>
            ))}
          </div>
        )}
        {noEmail && isNew && <p className="text-sm text-destructive md:col-span-2">This employee has no personal e-mail address, so the letter can't be mailed. Add it on the employee record first.</p>}
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <Label>Type</Label>
          {isNew ? <RemoteCombobox field={TYPE_FIELD} value={form.en_type} onChange={pickType} /> : <Input value={saved?.en_type_name || ''} disabled />}
          {isNew && <p className="text-xs text-muted-foreground">Choosing a type fills in its stock subject and text. Edit them below as needed.</p>}
          {err('en_type')}
        </div>
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <Label>Subject</Label>
          <Input value={form.en_type_subject} maxLength={100} onChange={(e) => set('en_type_subject', e.target.value)} disabled={!canSave} />
          {err('en_type_subject')}
        </div>
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <Label>Text of the letter</Label>
          <Textarea rows={12} value={form.en_type_description} onChange={(e) => set('en_type_description', e.target.value)} disabled={!canSave} />
          <p className="text-xs text-muted-foreground">&quot;Dear {emp?.name?.split(' ')[0] || 'name'},&quot; is added above the text unless the text starts with its own greeting. Leave a blank line between paragraphs.</p>
          {err('en_type_description')}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {canSave && <Button onClick={save} disabled={busy || missing || !dirty || (isNew && noEmail)}>Save</Button>}
        {can(user, MENU_KEY, 'export') && <Button variant="outline" onClick={pdf} disabled={busy || missing || (isNew && noEmail)}><FileText className="size-4" /> Print PDF</Button>}
        {(canAdd || canEdit) && <Button variant="outline" onClick={askSend} disabled={busy || missing || (isNew && noEmail)}><Mail className="size-4" /> {saved?.email_sent_dt ? 'Send again' : 'Send mail'}</Button>}
        {!isNew && saved && !saved.email_sent_dt && can(user, MENU_KEY, 'delete') && <Button variant="outline" className="ml-auto text-destructive" onClick={() => setDel(true)}><Trash2 className="size-4" /> Delete</Button>}
        <Button variant="ghost" onClick={() => navigate(LIST)}>Back to list</Button>
      </div>

      <Dialog open={Boolean(confirm)} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirm?.sent_dt ? 'Send the letter again?' : 'Send the letter?'}</DialogTitle>
            <DialogDescription>The letter goes as a PDF attachment, from your own mailbox.</DialogDescription>
          </DialogHeader>
          {confirm?.problems?.length > 0 ? (
            <p className="text-sm text-destructive">{confirm.problems.join(' ')}</p>
          ) : (
            <div className="flex flex-col gap-1 text-sm">
              {[['To', confirm?.to], ['Cc', confirm?.cc], ['Bcc', confirm?.bcc]].filter(([, v]) => v?.length).map(([k, v]) => (
                <div key={k}><b>{k}:</b> {v.join(', ')}</div>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
            <Button onClick={doSend} disabled={busy || confirm?.problems?.length > 0}>Send</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={del} onOpenChange={setDel}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete this letter?</DialogTitle><DialogDescription>It was never mailed. This can&apos;t be undone.</DialogDescription></DialogHeader>
          <DialogFooter><Button variant="ghost" onClick={() => setDel(false)}>Cancel</Button><Button variant="destructive" onClick={remove}>Delete</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
