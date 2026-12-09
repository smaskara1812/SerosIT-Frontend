import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Download, Plus } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { can } from '@/lib/permissions'
import usePersistedState from '@/hooks/usePersistedState'
import { useListReturn } from '@/hooks/useListReturn'
import { usePageSubtitle } from '@/context/TopbarContext'
import AccessDenied from '@/components/AccessDenied'
import RigLoading from '@/components/RigLoading'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { API, MENU_KEY, fmtDate, fmtDateTime } from './emailNotificationLetter'
import SentPill from './SentPill'

export default function EmailNotificationLettersPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const listRef = useRef(null)
  const ret = useListReturn('hr.email-notification-letters', listRef)
  const [query, setQuery] = usePersistedState('hr.email-notification-letters.query', '')
  const [sent, setSent] = usePersistedState('hr.email-notification-letters.sent', '')
  const [from, setFrom] = usePersistedState('hr.email-notification-letters.from', '')
  const [to, setTo] = usePersistedState('hr.email-notification-letters.to', '')
  const [rows, setRows] = useState([])
  const [count, setCount] = useState(0)
  const [more, setMore] = useState(false)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const reqRef = useRef(0)
  const firstRef = useRef(true)
  usePageSubtitle(count ? `${count} letters` : null)

  function load(n, append) {
    const id = ++reqRef.current
    const p = new URLSearchParams({ page: String(n), page_size: '50' })
    if (query) p.set('search', query)
    if (sent) p.set('sent', sent)
    if (from) p.set('date_from', from)
    if (to) p.set('date_to', to)
    return apiFetch(`${API}?${p}`)
      .then((r) => r.json())
      .then((d) => {
        if (id !== reqRef.current) return false
        const res = d.results || d
        setRows((prev) => (append ? [...prev, ...res] : res))
        setCount(d.count ?? res.length)
        setMore(Boolean(d.next))
        setPage(n)
        return Boolean(d.next)
      })
      .finally(() => id === reqRef.current && setLoading(false))
  }

  useEffect(() => {
    const t = setTimeout(() => {
      if (firstRef.current) {
        firstRef.current = false
        ret.load((n, append) => load(n, append))
      } else {
        setLoading(true)
        load(1, false)
      }
    }, 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, sent, from, to])

  async function exportXlsx() {
    const p = new URLSearchParams()
    if (query) p.set('search', query)
    if (sent) p.set('sent', sent)
    if (from) p.set('date_from', from)
    if (to) p.set('date_to', to)
    const res = await apiFetch(`${API}export/?${p}`)
    if (!res.ok) return toast.error('Could not download the file.')
    const url = URL.createObjectURL(await res.blob())
    const a = document.createElement('a')
    a.href = url
    a.download = 'email-notification-letters.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  if (!can(user, MENU_KEY, 'view')) return <AccessDenied />
  const open = (id) => ret.open(navigate, `/rig-personnel/email-notification-letters/${id}`, page)
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search employee, subject or rig" className="h-9 w-64" />
        <select value={sent} onChange={(e) => setSent(e.target.value)} className="h-9 rounded-lg border border-input bg-background px-2 text-sm">
          <option value="">All letters</option>
          <option value="N">Not sent</option>
          <option value="Y">Sent</option>
          <option value="C">Changed after sent</option>
        </select>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">From <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 w-36" /></label>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">To <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9 w-36" /></label>
        <div className="ml-auto flex gap-2">
          {can(user, MENU_KEY, 'export') && <Button variant="outline" onClick={exportXlsx}><Download className="size-4" /> Export</Button>}
          {can(user, MENU_KEY, 'add') && <Button onClick={() => navigate('/rig-personnel/email-notification-letters/new')}><Plus className="size-4" /> New letter</Button>}
        </div>
      </div>
      <div ref={listRef} className="min-h-0 flex-1 overflow-auto rounded-2xl border border-border bg-card">
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-card">
            <tr className="border-b border-border">
              {['Date', 'Employee', 'Rig', 'Type', 'Subject', 'Status', 'Sent on'].map((h) => (
                <th key={h} className="px-3 py-2.5 text-left text-[11px] font-bold tracking-wide text-muted-foreground uppercase">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={7} className="p-6 text-center"><RigLoading /></td></tr>}
            {!loading && rows.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-sm text-muted-foreground">No letters found.</td></tr>}
            {rows.map((r, i) => (
              <tr key={r.en_letter_id} onClick={() => open(r.en_letter_id)} className={`cursor-pointer border-b border-border/60 hover:bg-muted/50 ${i % 2 ? 'bg-muted/30' : ''}`}>
                <td className="px-3 py-2.5 whitespace-nowrap">{fmtDate(r.en_letter_dt)}</td>
                <td className="px-3 py-2.5 font-medium">{r.fs_emp_name} <span className="text-xs font-normal text-muted-foreground">{r.fs_emp_staff_id}</span></td>
                <td className="px-3 py-2.5">{r.rig_name}</td>
                <td className="px-3 py-2.5">{r.en_type_name}</td>
                <td className="max-w-xs truncate px-3 py-2.5">{r.en_type_subject}</td>
                <td className="px-3 py-2.5"><SentPill state={r.sent} /></td>
                <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">{fmtDateTime(r.email_sent_dt)}</td>
              </tr>
            ))}
            {more && !loading && (
              <tr><td colSpan={7} className="p-3 text-center"><Button variant="outline" size="sm" onClick={() => load(page + 1, true)}>Show more</Button></td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
