import { useEffect } from 'react'
import { Wrench } from 'lucide-react'
import { countdown, fmtWhen, useNow } from '@/lib/downtime'

// Shown instead of the app to everyone but App Admins while the system is closed. The page checks every minute and comes back by itself.
export default function MaintenanceScreen({ dt, onCheck }) {
  const now = useNow(1000)
  const left = new Date(dt.end_at).getTime() - now
  useEffect(() => {
    document.title = 'Down for maintenance · SerosIS'
  }, [])
  return (
    <div className="flex min-h-screen items-center justify-center px-6 py-10" style={{ background: 'linear-gradient(160deg,#0b1f45 0%,#12346b 60%,#1a3f7a 100%)' }}>
      <div className="w-full max-w-lg rounded-3xl bg-white p-9 text-center shadow-2xl">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700"><Wrench className="h-7 w-7" /></div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#1a3f7a]">We are down for maintenance</h1>
        <p className="mt-1 text-sm font-medium text-slate-500">{dt.title}</p>
        <p className="mt-5 text-slate-700">{dt.message || 'The system is closed for a short time while we maintain it. Nothing you saved has been lost.'}</p>
        <div className="mt-6 rounded-2xl bg-slate-50 px-5 py-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Expected back</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{fmtWhen(dt.end_at)}</p>
          <p className="text-sm text-slate-500">{left > 0 ? `in about ${countdown(left)}` : 'any moment now'}</p>
        </div>
        <button type="button" onClick={onCheck} className="mt-6 rounded-xl bg-[#1a3f7a] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#12346b]">Check again</button>
        <p className="mt-4 text-xs text-slate-400">You stay signed in. This page opens the system again when it is back.</p>
      </div>
    </div>
  )
}
