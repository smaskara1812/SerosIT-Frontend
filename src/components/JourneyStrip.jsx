import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ArrowRight } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { can } from '@/lib/permissions'

// The new-joiner process in one strip, shown at the top of the Applicant, Offer Letter, Print Offer Letter and Employee pages:
// which step the applicant is on and the one thing to do next (the server works it out: hr/journey.py).
// Each step is a link to that step's page for this person when it has something to open. Pass `reloadKey` (anything that changes after a save) to refresh it. Shows nothing if it can't be loaded.
function Pill({ step, number, link }) {
  const tone =
    step.state === 'done'
      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
      : step.state === 'current'
        ? 'bg-primary text-primary-foreground'
        : 'bg-muted text-muted-foreground'
  const body = (
    <>
      {step.state === 'done' ? <Check className="h-3 w-3" /> : <span className="tabular-nums">{number}</span>}
      {step.label}
    </>
  )
  const base = `flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`
  return link ? (
    <Link to={link} title={`Open ${step.label.toLowerCase()}`} className={`${base} hover:ring-2 hover:ring-ring/40`}>
      {body}
    </Link>
  ) : (
    <span className={base}>{body}</span>
  )
}

export default function JourneyStrip({ applicantId, reloadKey }) {
  const { user } = useAuth()
  const [data, setData] = useState(null)

  useEffect(() => {
    if (!applicantId) return undefined
    let alive = true
    apiFetch(`/api/hr/fs-applicants/${applicantId}/journey/`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && setData(d))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [applicantId, reloadKey])

  if (!applicantId || !data) return null
  const next = data.next && can(user, data.next.right, data.next.need || 'view') ? data.next : null

  return (
    <div className="rounded-2xl border border-border bg-card px-4 py-3">
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-2">
        {data.steps.map((s, i) => (
          <li key={s.key} className="flex items-center gap-1">
            <Pill step={s} number={i + 1} link={s.to && can(user, s.right, 'view') ? s.to : null} />
            {i < data.steps.length - 1 && <span className="h-px w-3 bg-border" />}
          </li>
        ))}
      </ol>
      <div className="mt-2.5 flex flex-wrap items-center gap-3">
        <p className="text-sm text-foreground">{data.message}</p>
        {next && (
          <Link
            to={next.to}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            {next.label} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
    </div>
  )
}
