import { useEffect, useState } from 'react'
import { apiUrl } from '@/lib/api'

// What anyone may be told about planned downtime (no sign-in needed): { state: 'none' | 'planned' | 'active', title, message, start_at, end_at }.
// Read every minute, and at once when a call is refused because the system is down (api.js sends 'seros:downtime').
export function useDowntimeStatus() {
  const [st, setSt] = useState({ state: 'none' })
  useEffect(() => {
    let live = true
    async function load() {
      try {
        const res = await fetch(apiUrl('/api/downtime/status/'))
        if (res.ok && live) setSt(await res.json())
      } catch {
        /* the server cannot be reached: leave what we know */
      }
    }
    load()
    const id = setInterval(load, 60000)
    window.addEventListener('seros:downtime', load)
    return () => {
      live = false
      clearInterval(id)
      window.removeEventListener('seros:downtime', load)
    }
  }, [])
  return st
}

export function useNow(everyMs = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(id)
  }, [everyMs])
  return now
}

// '2 d 3 h', '3 h 20 min', '12 min 05 s'
export function countdown(ms) {
  if (ms <= 0) return 'now'
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (d > 0) return `${d} d ${h} h`
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`
  return `${m} min ${String(s % 60).padStart(2, '0')} s`
}

export function fmtWhen(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
