import { useEffect, useMemo, useState } from 'react'
import { Layers, MonitorUp, UserRound, X } from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { Input } from '@/components/ui/input'

// Who a notice is for. No entries = everyone who signs in. Otherwise a person gets it when they match ANY entry:
// a named person, anyone mapped to a rig right now, or anyone who can open a page. The reach line asks the server (nothing is saved).
const TYPES = {
  U: { label: 'Person', icon: UserRound },
  R: { label: 'Rig', icon: MonitorUp },
  P: { label: 'Page right', icon: Layers },
}
const MAX_SHOWN = 6

export default function NoticeAudience({ value, onChange }) {
  const [options, setOptions] = useState(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [reach, setReach] = useState(null)

  useEffect(() => {
    apiFetch('/api/admin/notices/audience-options/')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setOptions)
      .catch(() => setOptions({ users: [], rigs: [], pages: [], everyone: 0, failed: true }))
  }, [])

  const key = JSON.stringify(value.map((v) => [v.type, v.value]))
  useEffect(() => {
    const t = setTimeout(() => {
      apiFetch('/api/admin/notices/audience-preview/', { method: 'POST', body: JSON.stringify({ audience: value.map(({ type, value: v }) => ({ type, value: v })) }) })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then(setReach)
        .catch(() => setReach(null))
    }, 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const chosen = useMemo(() => new Set(value.map((v) => `${v.type}:${v.value}`)), [value])
  const q = query.trim().toLowerCase()
  const groups = useMemo(() => {
    if (!options) return []
    const hit = (s) => !q || s.toLowerCase().includes(q)
    return [
      ['U', options.users.filter((u) => hit(`${u.name} ${u.login}`)).map((u) => ({ type: 'U', value: String(u.id), label: u.name, sub: u.login }))],
      ['R', options.rigs.filter((r) => hit(r.name)).map((r) => ({ type: 'R', value: String(r.id), label: r.name }))],
      ['P', options.pages.filter((p) => hit(`${p.label} ${p.group}`)).map((p) => ({ type: 'P', value: p.key, label: p.label, sub: p.group }))],
    ].map(([t, items]) => [t, items.filter((i) => !chosen.has(`${i.type}:${i.value}`))])
  }, [options, q, chosen])

  const add = (item) => {
    onChange([...value, { type: item.type, value: item.value, label: item.label }])
    setQuery('')
  }
  const remove = (item) => onChange(value.filter((v) => !(v.type === item.type && v.value === item.value)))
  const everyone = value.length === 0

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <Label2 />
        {reach && (
          <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground" aria-live="polite">
            {everyone ? `Everyone: ${reach.everyone} people` : `Reaches ${reach.reach} of ${reach.everyone} people`}
          </span>
        )}
      </div>
      {everyone ? (
        <p className="text-sm text-muted-foreground">Everyone who signs in. Add a person, a rig or a page below to narrow it.</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((v) => {
            const Icon = TYPES[v.type].icon
            return (
              <li key={`${v.type}:${v.value}`} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 py-0.5 pr-1 pl-2 text-xs">
                <Icon className="h-3 w-3 text-muted-foreground" aria-hidden />
                <span className="sr-only">{TYPES[v.type].label}: </span>
                {v.label}
                <button type="button" onClick={() => remove(v)} className="rounded-full p-0.5 hover:bg-background" aria-label={`Remove ${v.label}`}>
                  <X className="h-3 w-3" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <div className="relative">
        <Input
          value={query}
          placeholder="Search a person, rig or page to add…"
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          aria-label="Add to the audience"
        />
        {open && options && (
          <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-lg">
            {options.failed && <p className="px-2 py-1.5 text-sm text-muted-foreground">Couldn&apos;t load the lists. Please close and try again.</p>}
            {groups.every(([, items]) => items.length === 0) && !options.failed && <p className="px-2 py-1.5 text-sm text-muted-foreground">Nothing matches.</p>}
            {groups.map(([t, items]) =>
              items.length === 0 ? null : (
                <div key={t}>
                  <p className="px-2 pt-1.5 pb-0.5 text-[11px] font-bold tracking-wider text-muted-foreground uppercase">{TYPES[t].label}s</p>
                  {items.slice(0, MAX_SHOWN).map((it) => (
                    <button key={`${it.type}:${it.value}`} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(it)} className="flex w-full items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted">
                      <span className="truncate">{it.label}</span>
                      {it.sub && <span className="shrink-0 text-xs text-muted-foreground">{it.sub}</span>}
                    </button>
                  ))}
                  {items.length > MAX_SHOWN && <p className="px-2 py-1 text-xs text-muted-foreground">{items.length - MAX_SHOWN} more: type to narrow the list.</p>}
                </div>
              ),
            )}
          </div>
        )}
      </div>
      {!everyone && <p className="text-xs text-muted-foreground">A person sees the notice if they match any one of these. &ldquo;Page right&rdquo; means anyone who can open that page.</p>}
    </div>
  )
}

function Label2() {
  return <span className="text-sm font-medium">Who sees it</span>
}
