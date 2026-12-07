import { useEffect, useRef, useState } from 'react'
import { MonthYearSelect } from '@/components/PeriodSelects'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { can } from '@/lib/permissions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import AccessDenied from '@/components/AccessDenied'
import RigLoading from '@/components/RigLoading'
import SearchSelect from '@/components/SearchSelect'
import { TilePicker } from '@/routes/masters/MasterCrudPage'
import JourneyStrip from '@/components/JourneyStrip'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AlertTriangle, CheckCircle2, Plus, Trash2 } from 'lucide-react'

// Employee: turns an applicant who accepted the offer into an employee. HR confirms the joining details; the pay comes from the offer letter and is only shown here.
// Saving does the whole transfer in one go on the server (hr/employee_transfer.py): the applicant becomes Joined, or nothing changes.

const MENU_KEY = 'hr.fs_employees'
const BASE = '/api/hr/fs-employees/'
const LIST = '/rig-personnel/employees'
const SKILLS = [
  { value: 'H_S', label: 'Highly Skilled' },
  { value: 'S', label: 'Skilled' },
  { value: 'S_S', label: 'Semi Skilled' },
  { value: 'U_S', label: 'Unskilled' },
]
const YES_NO = [{ value: 'Y', label: 'Yes' }, { value: 'N', label: 'No' }]
const EXPERIENCE = [
  ['vfd_rig_exp', 'VFD Rig Experience'],
  ['scr_rig_exp', 'SCR Rig Experience'],
  ['hpht_exp', 'HPHT Experience'],
  ['erd_exp', 'ERD Experience'],
  ['nov_exp', 'NOV Experience'],
  ['canrig_exp', 'Canrig Experience'],
]
const dmy = (s) => (s ? String(s).split('-').reverse().join('/') : '')
const INPUT = 'h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm text-foreground outline-none focus:border-ring focus:ring-3 focus:ring-ring/50 disabled:opacity-60'

function Section({ title, children, cols = 'sm:grid-cols-2 lg:grid-cols-3' }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <h2 className="mb-4 text-[11px] font-bold tracking-widest text-muted-foreground uppercase">{title}</h2>
      <div className={`grid grid-cols-1 gap-x-6 gap-y-4 ${cols}`}>{children}</div>
    </div>
  )
}

function Item({ label, children }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-0.5 text-sm break-words">{children || '—'}</p>
    </div>
  )
}

function Field({ label, required, hint, children }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </span>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  )
}

// Yes / No as two tiles (the same look as the employee record). Pressing the chosen tile again clears it, so "not set" stays possible.
function YesNo({ value, onChange, disabled }) {
  return <TilePicker options={YES_NO} value={value || null} onChange={(v) => onChange(v === value ? '' : v)} disabled={disabled} />
}

function Select({ value, onChange, options, disabled, blank = 'Select…' }) {
  // short lists stay a plain drop-down; anything longer can be searched by typing
  if (options.length <= 8) {
    return (
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value)} disabled={disabled} className={INPUT}>
        <option value="">{blank}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    )
  }
  return <SearchSelect value={value} onChange={onChange} options={options} disabled={disabled} blank={blank} />
}

const FORMATS = [{ value: 'D', label: 'Date' }, { value: 'M', label: 'Month' }, { value: 'Y', label: 'Year' }]
const YESTERDAY = new Date(Date.now() - 86400000).toISOString().slice(0, 10)
const THIS_YEAR = new Date().getFullYear()

// Keeps the digits being typed in its own text: the form only holds a date once the year is complete,
// so showing the form's value would wipe a half-typed year.
function YearInput({ value, onChange, disabled }) {
  const [typed, setTyped] = useState(null) // null: show the saved year
  return (
    <input
      type="text"
      inputMode="numeric"
      maxLength={4}
      className={INPUT}
      disabled={disabled}
      placeholder="YYYY"
      value={typed ?? (value ? String(value).slice(0, 4) : '')}
      onBlur={() => {
        // "98" becomes 1998 and "07" becomes 2007: up to this year's last two digits means 20xx, above it 19xx.
        if (typed && typed.length === 2) {
          const n = Number(typed)
          const full = n <= THIS_YEAR % 100 ? 2000 + n : 1900 + n
          if (full >= 1950 && full <= THIS_YEAR) onChange(`${full}-01-01`)
        }
        setTyped(null)
      }}
      onChange={(e) => {
        const v = e.target.value.replace(/\D/g, '').slice(0, 4)
        setTyped(v)
        onChange(v.length === 4 && Number(v) >= 1950 && Number(v) <= THIS_YEAR ? `${v}-01-01` : '')
      }}
    />
  )
}

// From / To of an experience row: a day, a month or a year picker following the row's Date Format.
function PeriodInput({ value, format, onChange, disabled }) {
  if (format === 'M') return <MonthYearSelect value={value ? String(value).slice(0, 7) : ''} onChange={(v) => onChange(v ? `${v}-01` : '')} disabled={disabled} minYear={1950} maxYear={THIS_YEAR} />
  if (format === 'Y') {
    return <YearInput value={value} onChange={onChange} disabled={disabled} />
  }
  return <input type="date" className={INPUT} disabled={disabled} max={YESTERDAY} value={value ? String(value).slice(0, 10) : ''} onChange={(e) => onChange(e.target.value)} />
}

// A list of rows (qualifications, previous experience) with Add and Remove; `render(row, update)` draws one row's fields.
function RowList({ title, hint, rows, onChange, blank, addLabel, disabled, render }) {
  const list = rows || []
  const update = (i, patch) => onChange(list.map((r, k) => (k === i ? { ...r, ...patch } : r)))
  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <h2 className="mb-1 text-[11px] font-bold tracking-widest text-muted-foreground uppercase">{title}</h2>
      <p className="mb-3 text-xs text-muted-foreground">{hint}</p>
      <div className="flex flex-col gap-3">
        {list.length === 0 && <p className="text-sm text-muted-foreground">None added.</p>}
        {list.map((row, i) => (
          <div key={i} className="rounded-xl border border-border/70 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">{title.split(' ')[0]} {i + 1}</span>
              {!disabled && (
                <button type="button" onClick={() => onChange(list.filter((_, k) => k !== i))} className="flex items-center gap-1 text-xs text-destructive hover:underline">
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">{render(row, (patch) => update(i, patch))}</div>
          </div>
        ))}
      </div>
      {!disabled && (
        <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => onChange([...list, { ...blank }])}>
          <Plus className="h-4 w-4" /> {addLabel}
        </Button>
      )}
    </div>
  )
}

export default function EmployeeFormPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [plan, setPlan] = useState(null)
  const [form, setForm] = useState({})
  const [crew, setCrew] = useState([])
  const [problems, setProblems] = useState([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [ntbr, setNtbr] = useState(null) // the register matches the server asks to confirm
  const [done, setDone] = useState(null)
  const checkId = useRef(0)

  useEffect(() => {
    let alive = true
    apiFetch(`${BASE}${id}/plan/`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        if (!alive) return
        setPlan(d)
        setForm(d.defaults)
        setCrew(d.options.crew_groups)
        setProblems(d.problems)
      })
      .catch(() => alive && setNotFound(true))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [id])

  const waiting = plan?.applicant?.fs_new_appl_status === 'A' && !plan?.applicant?.fs_emp

  // The server's rules, shown while the person types (a short pause after the last change).
  useEffect(() => {
    if (!plan || !waiting) return undefined
    const timer = setTimeout(() => {
      const mine = ++checkId.current
      apiFetch(`${BASE}${id}/check/`, { method: 'POST', body: JSON.stringify(form) })
        .then((r) => r.json())
        .then((d) => mine === checkId.current && setProblems(d.problems || []))
        .catch(() => {})
    }, 400)
    return () => clearTimeout(timer)
  }, [form, plan, waiting, id])

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value === '' ? null : value }))
  }

  async function changeRig(value) {
    setForm((f) => ({ ...f, rig: value || null, crew_grp: null }))
    if (!value) return setCrew([])
    const d = await apiFetch(`${BASE}crew-groups/?rig=${value}${form.fs_emp_doj ? `&doj=${form.fs_emp_doj}` : ''}`).then((r) => r.json()).catch(() => null)
    if (!d) return
    setCrew(d.crew_groups || [])
    if (d.cost_centre) setForm((f) => ({ ...f, cost_centre: d.cost_centre }))
  }

  // The crew group list shows each group's on - off period around the joining date, so it is read again when the date changes.
  useEffect(() => {
    if (!form.rig || !form.fs_emp_doj || !waiting) return undefined
    let alive = true
    apiFetch(`${BASE}crew-groups/?rig=${form.rig}&doj=${form.fs_emp_doj}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && d && setCrew(d.crew_groups || []))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [form.rig, form.fs_emp_doj, waiting])

  async function save(confirmNtbr = false) {
    setBusy(true)
    try {
      const res = await apiFetch(`${BASE}${id}/transfer/`, { method: 'POST', body: JSON.stringify({ ...form, confirm_ntbr: confirmNtbr }) })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setConfirm(false)
        setNtbr(null)
        setDone(data)
        toast.success(`${data.name} is now an employee`)
        return
      }
      setConfirm(false)
      if (data.ntbr?.length) return setNtbr(data)
      setProblems(data.problems || [data.error || "Couldn't save"])
      toast.error((data.problems || [])[0] || data.error || "Couldn't make the employee")
    } catch {
      toast.error("Couldn't reach the server. Check your connection and try again.")
    } finally {
      setBusy(false)
    }
  }

  if (!can(user, MENU_KEY, 'view')) return <AccessDenied />
  if (loading) return <RigLoading />
  if (notFound || !plan) return <p className="py-16 text-center text-sm text-muted-foreground">This applicant isn't waiting to join, or you don't have access to the category.</p>

  const a = plan.applicant
  const joinedId = done?.fs_emp_id || a.fs_emp || null
  const canAdd = can(user, MENU_KEY, 'add')
  const disabled = !waiting || Boolean(done) || busy
  const blocked = problems.length > 0

  return (
    <div className="flex flex-col gap-4">
      <JourneyStrip applicantId={id} reloadKey={done?.fs_emp_id} />
      <div className="flex flex-wrap items-center gap-3">
        <Link to={LIST} className="text-sm text-muted-foreground hover:text-foreground">
          ‹ Employees
        </Link>
        <h1 className="text-lg font-bold">{a.full_name}</h1>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${joinedId ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400' : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'}`}>
          {joinedId ? 'Joined' : 'Waiting to join'}
        </span>
        {plan.rehire_of && <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-700 dark:bg-sky-950/40 dark:text-sky-300">Re-hire of {plan.rehire_of}</span>}
      </div>

      {joinedId && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4" /> This applicant is now an employee.
          {can(user, 'hr.fs_employee', 'view') && (
            <Link to={`/rig-personnel/fs-employee/${joinedId}`} className="font-semibold underline underline-offset-2">
              Open the employee record
            </Link>
          )}
        </div>
      )}

      <Section title="From the applicant (copied as it is)">
        <Item label="Date of birth">{dmy(a.fs_emp_dob)}</Item>
        <Item label="Gender">{a.gender === 'F' ? 'Female' : 'Male'}</Item>
        <Item label="Mobile">{a.fs_emp_mobile_no}</Item>
        <Item label="E-mail">{a.fs_emp_email_pers}</Item>
        <Item label="Offer letter">{a.offer_letter_dt ? `${dmy(a.offer_letter_dt)} for ${a.rank_name}` : ''}</Item>
        <Item label="Offered rig">{a.rig_name}</Item>
      </Section>

      <Section title="Joining details" cols="sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Date of joining" required hint="At most the end of next month.">
          <Input type="date" value={form.fs_emp_doj || ''} onChange={(e) => set('fs_emp_doj', e.target.value)} disabled={disabled} className="h-9" />
        </Field>
        <Field label="Hire date" required hint="On or after the date of joining.">
          <Input type="date" value={form.hire_dt || ''} onChange={(e) => set('hire_dt', e.target.value)} disabled={disabled} className="h-9" />
        </Field>
        <Field label="Category" required>
          <Select value={form.fs_category} onChange={(v) => set('fs_category', v)} options={plan.options.categories} disabled={disabled} />
        </Field>
        <Field label="Rank" required>
          <Select value={form.rank} onChange={(v) => set('rank', v)} options={plan.options.ranks} disabled={disabled} />
        </Field>
        <Field label="Employment type" required>
          <Select value={form.emp_type} onChange={(v) => set('emp_type', v)} options={plan.options.emp_types} disabled={disabled} />
        </Field>
        <Field label="Category of skill" required>
          <Select value={form.skill_category} onChange={(v) => set('skill_category', v)} options={SKILLS} disabled={disabled} />
        </Field>
        <Field label="Rig">
          <Select value={form.rig} onChange={changeRig} options={plan.options.rigs} disabled={disabled} blank="No rig yet" />
        </Field>
        <Field label="Cost centre" required hint="Filled from the rig; change it if needed.">
          <Select value={form.cost_centre} onChange={(v) => set('cost_centre', v)} options={plan.options.cost_centres} disabled={disabled} />
        </Field>
        <Field label="Crew group" hint={form.rig ? 'Shows the on - off dates around the joining date.' : 'Pick a rig to choose a crew group.'}>
          <Select value={form.crew_grp} onChange={(v) => set('crew_grp', v)} options={crew} disabled={disabled || !form.rig} blank="None" />
        </Field>
        <Field label="Staff ID" hint="Numbers only.">
          <Input value={form.fs_emp_staff_id ?? ''} onChange={(e) => set('fs_emp_staff_id', e.target.value)} disabled={disabled} inputMode="numeric" className="h-9" />
        </Field>
        <Field label="Official e-mail">
          <Input type="email" value={form.fs_emp_email_official ?? ''} onChange={(e) => set('fs_emp_email_official', e.target.value)} disabled={disabled} className="h-9" />
        </Field>
        <Field label="Temporary">
          <YesNo value={form.fs_emp_temporary} onChange={(v) => set('fs_emp_temporary', v)} disabled={disabled} />
        </Field>
        <Field label="Key personnel">
          <YesNo value={form.key_personnel} onChange={(v) => set('key_personnel', v)} disabled={disabled} />
        </Field>
      </Section>

      <Section title="Experience" cols="sm:grid-cols-2 lg:grid-cols-3">
        {EXPERIENCE.map(([key, label]) => (
          <Field key={key} label={label}>
            <YesNo value={form[key]} onChange={(v) => set(key, v)} disabled={disabled} />
          </Field>
        ))}
      </Section>

      <RowList
        title="Qualifications"
        hint="Optional. The applicant's own qualification is filled in; add the year, institute and others. A re-hire starts with the former employee's rows."
        rows={form.qualifications}
        onChange={(v) => set('qualifications', v)}
        blank={{ qualification: null, completion_year: '', institute_name: '', location: null, marks_obtained: '', remarks: '' }}
        addLabel="Add qualification"
        disabled={disabled}
        render={(r, up) => (
          <>
            <Field label="Qualification" required>
              <Select value={r.qualification} onChange={(v) => up({ qualification: v ? Number(v) : null })} options={plan.options.qualifications} disabled={disabled} />
            </Field>
            <Field label="Completion year">
              <Input value={r.completion_year ?? ''} maxLength={4} inputMode="numeric" onChange={(e) => up({ completion_year: e.target.value })} disabled={disabled} className="h-9" />
            </Field>
            <Field label="Institute">
              <Input value={r.institute_name ?? ''} maxLength={50} onChange={(e) => up({ institute_name: e.target.value })} disabled={disabled} className="h-9" />
            </Field>
            <Field label="Location">
              <Select value={r.location} onChange={(v) => up({ location: v ? Number(v) : null })} options={plan.options.locations} disabled={disabled} blank="None" />
            </Field>
            <Field label="Marks obtained">
              <Input value={r.marks_obtained ?? ''} maxLength={10} onChange={(e) => up({ marks_obtained: e.target.value })} disabled={disabled} className="h-9" />
            </Field>
            <Field label="Remark">
              <Input value={r.remarks ?? ''} maxLength={50} onChange={(e) => up({ remarks: e.target.value })} disabled={disabled} className="h-9" />
            </Field>
          </>
        )}
      />

      <RowList
        title="Previous rig experience"
        hint="Optional. Work done at other companies and rigs, oldest first as you add them. Give the From and To dates, or just the years and months."
        rows={form.prev_experience}
        onChange={(v) => set('prev_experience', v)}
        blank={{ rig_company_name: '', rank: null, rig: null, rig_name: '', rig_location: '', date_format: 'D', from_dt: '', to_dt: '', exp_years: '', exp_months: '' }}
        addLabel="Add experience"
        disabled={disabled}
        render={(r, up) => {
          const dated = Boolean(r.from_dt || r.to_dt)
          const rigLabel = plan.options.rigs.find((o) => o.value === r.rig)?.label
          return (
            <>
              <Field label="Rig company" required>
                <Input value={r.rig_company_name ?? ''} maxLength={50} onChange={(e) => up({ rig_company_name: e.target.value })} disabled={disabled} className="h-9" />
              </Field>
              <Field label="Rank" required>
                <Select value={r.rank} onChange={(v) => up({ rank: v ? Number(v) : null })} options={plan.options.ranks} disabled={disabled} />
              </Field>
              <Field label="Rig" hint="One of our rigs, or leave blank and type the name.">
                <Select value={r.rig} onChange={(v) => up({ rig: v ? Number(v) : null, rig_name: v ? plan.options.rigs.find((o) => String(o.value) === String(v))?.label : '' })} options={plan.options.rigs} disabled={disabled} blank="Not one of ours" />
              </Field>
              <Field label="Rig name">
                <Input value={r.rig ? rigLabel || '' : r.rig_name ?? ''} maxLength={40} onChange={(e) => up({ rig_name: e.target.value })} disabled={disabled || Boolean(r.rig)} className="h-9" />
              </Field>
              <Field label="Rig location">
                <Input value={r.rig_location ?? ''} maxLength={25} onChange={(e) => up({ rig_location: e.target.value })} disabled={disabled} className="h-9" />
              </Field>
              <Field label="Date format">
                <select value={r.date_format || 'D'} onChange={(e) => up({ date_format: e.target.value, from_dt: '', to_dt: '' })} disabled={disabled} className={INPUT}>
                  {FORMATS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </Field>
              <Field label="From">
                <PeriodInput value={r.from_dt} format={r.date_format || 'D'} onChange={(v) => up({ from_dt: v })} disabled={disabled} />
              </Field>
              <Field label="To">
                <PeriodInput value={r.to_dt} format={r.date_format || 'D'} onChange={(v) => up({ to_dt: v })} disabled={disabled} />
              </Field>
              <Field label="Experience (years)" hint={dated ? 'Worked out from the dates.' : ''}>
                <Input type="number" min={0} max={25} value={r.exp_years ?? ''} onChange={(e) => up({ exp_years: e.target.value })} disabled={disabled || dated} className="h-9" />
              </Field>
              <Field label="Experience (months)">
                <Input type="number" min={0} max={11} value={r.exp_months ?? ''} onChange={(e) => up({ exp_months: e.target.value })} disabled={disabled || dated} className="h-9" />
              </Field>
            </>
          )
        }}
      />

      <div className="rounded-2xl border border-border bg-card p-5">
        <h2 className="mb-1 text-[11px] font-bold tracking-widest text-muted-foreground uppercase">Pay set up from the offer letter ({plan.pay.currency})</h2>
        <p className="mb-3 text-xs text-muted-foreground">Taken from the approved offer letter. To change the pay, change the offer letter.</p>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="px-3 py-2 text-left text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Component</th>
                <th className="px-3 py-2 text-right text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Amount</th>
                <th className="px-3 py-2 text-left text-[11px] font-bold tracking-wide text-muted-foreground uppercase">In the total</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-border/60">
                <td className="px-3 py-2">Basic</td>
                <td className="px-3 py-2 text-right tabular-nums">{plan.pay.basic.toLocaleString()}</td>
                <td className="px-3 py-2">Yes</td>
              </tr>
              {plan.pay.earnings.map((c) => (
                <tr key={c.name} className="border-b border-border/60">
                  <td className="px-3 py-2">{c.name}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{c.amount.toLocaleString()}</td>
                  <td className="px-3 py-2">{c.counts ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="px-3 py-2 font-semibold">Cost to Company</td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums">{plan.pay.total.toLocaleString()}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {waiting && !done && blocked && (
        <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <ul className="list-disc space-y-1 pl-4">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      {waiting && !done && (
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={busy || blocked || !canAdd} onClick={() => setConfirm(true)}>
            Make employee
          </Button>
          <Button variant="secondary" onClick={() => navigate(LIST)}>
            Back
          </Button>
          {!canAdd && <span className="text-xs text-muted-foreground">You can view this page but not make employees (the Add right is needed).</span>}
        </div>
      )}

      <Dialog open={confirm} onOpenChange={(o) => !o && !busy && setConfirm(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Make {a.full_name} an employee?</DialogTitle>
            <DialogDescription>
              The applicant becomes Joined from {dmy(form.fs_emp_doj)}. The employee record, service line, basic pay, earnings, cost centre{form.crew_grp ? ', crew group' : ''}{(form.qualifications || []).length ? ', qualifications' : ''}{(form.prev_experience || []).length ? ', previous experience' : ''} and the other starting records are created now.
              This cannot be undone from here.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" disabled={busy} onClick={() => setConfirm(false)}>
              Back
            </Button>
            <Button disabled={busy} onClick={() => save(false)}>
              {busy ? 'Working…' : 'Make employee'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(ntbr)} onOpenChange={(o) => !o && !busy && setNtbr(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>In the not-to-be-rehired list</DialogTitle>
            <DialogDescription>{ntbr?.problems?.[0]}</DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border border-border">
            {(ntbr?.ntbr || []).map((m) => (
              <div key={m.ntbr_fs_id} className="border-b border-border/60 px-3 py-2 text-sm last:border-0">
                <p className="font-medium">{m.name}</p>
                <p className="text-xs text-muted-foreground">
                  Confirmed {dmy(m.confirmed_dt)}. {m.remark}
                  {m.rejoin_allowed ? ' Re-joining is allowed.' : ''}
                </p>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="secondary" disabled={busy} onClick={() => setNtbr(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => save(true)}>
              {busy ? 'Working…' : 'Proceed anyway'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
