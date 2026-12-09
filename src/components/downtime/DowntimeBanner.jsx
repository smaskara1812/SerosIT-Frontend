import { CalendarClock, Wrench } from 'lucide-react'
import { countdown, fmtWhen, useNow } from '@/lib/downtime'

// The strip above every page: a planned downtime counting down (everyone), or "downtime is ON" (App Admins, who keep working).
export default function DowntimeBanner({ dt, admin, showActive = false, className = '' }) {
  const now = useNow(1000)
  if (!dt || dt.state === 'none') return null
  const startMs = new Date(dt.start_at).getTime() - now
  if (dt.state === 'planned') {
    const soon = startMs < 3600000
    return (
      <div role="status" className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm ${soon ? 'bg-amber-500 text-amber-950' : 'bg-amber-100 text-amber-900'} ${className}`}>
        <CalendarClock className="h-4 w-4 shrink-0" />
        <span><b>Planned downtime:</b> {dt.title}. The system closes {fmtWhen(dt.start_at)} (in {countdown(startMs)}) and is expected back {fmtWhen(dt.end_at)}.</span>
        {soon && <span className="font-semibold">Save your work.</span>}
        {dt.message && <span className="opacity-90">{dt.message}</span>}
      </div>
    )
  }
  if (admin || showActive) {
    return (
      <div role="status" className={`flex flex-wrap items-center gap-x-3 gap-y-1 bg-red-600 px-4 py-2 text-sm font-medium text-white ${className}`}>
        <Wrench className="h-4 w-4 shrink-0" />
        <span><b>{admin ? 'Downtime is ON:' : 'Down for maintenance:'}</b> {dt.title}. {admin ? 'Everyone except App Admins is shut out.' : 'Only App Admins can sign in now.'} Expected back {fmtWhen(dt.end_at)}.</span>
        {admin && <a href="/admin/downtime" className="underline underline-offset-2">Open Planned Downtime</a>}
      </div>
    )
  }
  return null
}
