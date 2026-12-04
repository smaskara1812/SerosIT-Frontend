import { useState } from 'react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { FileText, ShieldCheck } from 'lucide-react'

// How the applicant answered his offer letter, or what became of the signing link (backend hr/offer_acceptance.py). Used on the Offer Letter page and on Print Offer Letter.
// `canOpenFiles`: the person has the View right on Print Offer Letter, which is what protects the certificate, the letter copy and the scan.

const MANUAL_REASONS = [
  { value: 'paper', label: 'Signed a paper copy' },
  { value: 'no_device', label: 'No phone, computer or internet' },
  { value: 'call', label: 'Accepted by phone or in person' },
  { value: 'other', label: 'Other reason' },
]
const NOTE_REQUIRED = ['call', 'other']

const STYLE = {
  not_sent: 'bg-muted text-muted-foreground',
  sent: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300',
  opened: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300',
  signed: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400',
  offline: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400',
  declined: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400',
  expired: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
  locked: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
  cancelled: 'bg-muted text-muted-foreground',
}
const acceptanceStyle = (key) => STYLE[key] || STYLE.not_sent

const dmy = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '')
const dmyHm = (s) => (s ? `${dmy(s)} ${String(s).slice(11, 16)}` : '')

export function AcceptanceSummary({ acceptance, letterId, canOpenFiles }) {
  const [opening, setOpening] = useState('')
  if (!acceptance) return null
  const a = acceptance

  async function openFile(kind) {
    setOpening(kind)
    try {
      const res = await apiFetch(`/api/hr/fs-offer-letter-print/${letterId}/acceptance-file/?kind=${kind}`)
      if (!res.ok) return toast.error((await res.json().catch(() => null))?.error || "Couldn't open the file")
      const url = URL.createObjectURL(await res.blob())
      if (!window.open(url, '_blank')) toast.error('Allow pop-ups to open the file.')
    } finally {
      setOpening('')
    }
  }

  let text = 'The letter has not been mailed to the applicant yet.'
  if (a.key === 'sent' || a.key === 'opened' || a.key === 'locked') {
    text = `Signing link sent on ${dmyHm(a.sent_dt)}, valid until ${dmy(a.expires_dt)}.${a.opened_dt ? ` Opened on ${dmyHm(a.opened_dt)}.` : ' Not opened yet.'}${a.key === 'locked' ? ' Too many wrong codes: send a new link.' : ''}`
  } else if (a.key === 'expired') text = `The signing link sent on ${dmyHm(a.sent_dt)} expired on ${dmy(a.expires_dt)}. Send the letter again.`
  else if (a.key === 'cancelled') text = 'The signing link was cancelled (the letter was sent again, changed or answered). Send it again if the applicant still has to answer.'
  else if (a.key === 'signed') text = `Signed on screen by ${a.typed_name} on ${dmyHm(a.response_dt)}, after confirming a code sent to his e-mail.`
  else if (a.key === 'declined') text = `Declined on screen on ${dmyHm(a.response_dt)}.${a.decline_reason ? ` Reason: ${a.decline_reason}` : ''}`
  else if (a.key === 'offline') text = `Accepted offline (${a.manual_reason}) and recorded by ${a.recorded_by || 'HR'} on ${dmyHm(a.response_dt)}.${a.manual_note ? ` Note: ${a.manual_note}` : ''}`

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${acceptanceStyle(a.key)}`}>{a.label}</span>
        {a.attempts > 1 && <span className="text-xs text-muted-foreground">{a.attempts} attempts so far</span>}
      </div>
      <p className="text-sm text-muted-foreground">{text}</p>
      {canOpenFiles && (a.has_certificate || a.has_scan || a.key !== 'not_sent') && (
        <div className="flex flex-wrap gap-2">
          {a.has_signed_letter && (
            <Button type="button" size="sm" disabled={opening === 'signed_letter'} onClick={() => openFile('signed_letter')}>
              <FileText className="h-4 w-4" /> Download signed offer letter
            </Button>
          )}
          {a.has_certificate && (
            <Button type="button" variant="outline" size="sm" disabled={opening === 'certificate'} onClick={() => openFile('certificate')}>
              <ShieldCheck className="h-4 w-4" /> Acceptance certificate
            </Button>
          )}
          {a.has_scan && (
            <Button type="button" variant="outline" size="sm" disabled={opening === 'scan'} onClick={() => openFile('scan')}>
              <FileText className="h-4 w-4" /> Signed paper copy
            </Button>
          )}
          {a.method === 'E' && (
            <Button type="button" variant="outline" size="sm" disabled={opening === 'letter'} onClick={() => openFile('letter')}>
              <FileText className="h-4 w-4" /> Letter as mailed
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

// HR records an acceptance without an on-screen signature. onSubmit(FormData) returns true when it worked (the dialog then closes).
export function ManualAcceptDialog({ open, onClose, onSubmit, busy, name }) {
  const [reason, setReason] = useState('paper')
  const [note, setNote] = useState('')
  const [file, setFile] = useState(null)
  const needNote = NOTE_REQUIRED.includes(reason)
  const ok = reason && (!needNote || note.trim().length >= 3)

  async function submit() {
    const body = new FormData()
    body.append('reason', reason)
    body.append('note', note.trim())
    if (file) body.append('scan', file)
    if (await onSubmit(body)) {
      setNote('')
      setFile(null)
      setReason('paper')
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mark as accepted{name ? `: ${name}` : ''}</DialogTitle>
          <DialogDescription>
            For an applicant who cannot sign on screen. The offer letter's response becomes Accepted and the applicant becomes Accepted, as if he had signed. Any signing link still waiting stops working.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="manual-reason">How did he accept?</Label>
            <select
              id="manual-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm text-foreground outline-none focus:border-ring focus:ring-3 focus:ring-ring/50"
            >
              {MANUAL_REASONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="manual-note">Note{needNote ? '' : ' (optional)'}</Label>
            <Textarea id="manual-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} placeholder="For example: called on 3 Dec, confirmed he will join on the 15th" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="manual-scan">Signed paper copy or other proof (optional)</Label>
            <input id="manual-scan" type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-sm file:mr-3 file:rounded-md file:border file:border-input file:bg-transparent file:px-3 file:py-1.5 file:text-sm" />
            <span className="text-xs text-muted-foreground">PDF, JPG or PNG, up to 10 MB.</span>
          </div>
        </div>
        <DialogFooter>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !ok} onClick={submit}>
            {busy ? 'Saving…' : 'Mark as accepted'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
