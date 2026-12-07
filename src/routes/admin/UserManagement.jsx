import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api'
import { useUserList } from '@/hooks/useUserList'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { EMAIL_MSG, isValidEmail, yearError } from '@/lib/mastersChecks'
import UserFilterTabs from '@/components/admin/UserFilterTabs'
import { IconSearch } from '@/components/icons'
import { useUnsavedChanges } from '@/lib/useUnsavedChanges'
import RigLoading from '@/components/RigLoading'
import PhotoBadge from '@/components/PhotoBadge'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

function onListScroll(e, hasMore, loadMore) {
  const el = e.currentTarget
  if (!hasMore) return
  if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) loadMore()
}

const emptyForm = {
  login_id: '',
  name: '',
  email: '',
  user_type: 'E',
  user_from: '',
  user_to: '',
  password: '',
  first_name: '',
  middle_name: '',
  last_name: '',
  date_of_birth: '',
  mobile_no: '',
  company_id: '',
  work_designation_id: '',
}

const PERSON_KEYS = ['first_name', 'middle_name', 'last_name', 'date_of_birth', 'mobile_no', 'company_id', 'work_designation_id']

function initials(name) {
  if (!name) return '?'
  return name.slice(0, 2).toUpperCase()
}

export default function UserManagement() {
  const {
    query,
    setQuery,
    filter,
    setFilter,
    items: users,
    setItems: setUsers,
    loading: loadingUsers,
    loadingMore,
    hasMore,
    loadMore,
    counts,
    refresh: reloadUsers,
  } = useUserList('/api/admin/user-management/', { extraParam: 'local_only' })

  const [selectedId, setSelectedId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [detail, setDetail] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [error, setError] = useState('')
  const [snapshot, setSnapshot] = useState(null)
  const [companies, setCompanies] = useState([])
  const [designations, setDesignations] = useState([])
  const [emailPrompt, setEmailPrompt] = useState(null) // { rows, oldEmail, newEmail } while asking about alert recipients

  useEffect(() => {
    apiFetch('/api/masters/companies/?page_size=200')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setCompanies(Array.isArray(d) ? d : d.results || []))
      .catch(() => {})
    apiFetch('/api/admin/user-management/designations/')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setDesignations(d))
      .catch(() => {})
  }, [])

  function editableFields(f) {
    return JSON.stringify({
      name: f.name,
      email: f.email,
      user_type: f.user_type,
      user_from: f.user_from,
      user_to: f.user_to,
      ...Object.fromEntries(PERSON_KEYS.map((k) => [k, f[k]])),
    })
  }

  const isDirty = creating
    ? Boolean(form.login_id.trim() && form.name.trim())
    : snapshot !== null && editableFields(form) !== snapshot

  useEffect(() => {
    if (!selectedId) {
      setDetail(null)
      return
    }
    setError('')
    apiFetch(`/api/admin/user-management/${selectedId}/`)
      .then(async (r) => {
        const data = await r.json()
        if (!r.ok) throw new Error(data.detail || data.error || 'Failed to load user')
        setDetail(data)
        const loaded = {
          login_id: data.login_id,
          name: data.name,
          email: data.email,
          user_type: data.user_type || 'E',
          user_from: data.user_from || '',
          user_to: data.user_to || '',
          password: '',
          ...Object.fromEntries(PERSON_KEYS.map((k) => [k, data[k] ?? ''])),
        }
        setForm(loaded)
        setSnapshot(editableFields(loaded))
      })
      .catch((e) => setError(e.message))
  }, [selectedId])

  function startCreate() {
    setCreating(true)
    setSelectedId(null)
    setDetail(null)
    setForm(emptyForm)
    setError('')
  }

  function selectUser(id) {
    setCreating(false)
    setSelectedId(id)
    setError('')
  }

  async function handleSave(alertEmailSync) {
    if (typeof alertEmailSync !== 'string') alertEmailSync = ''
    setError('')
    // An email must look like name@company.com and a date's year must be a full, sensible one (a date typed 12-01-26 is turned into 2026 by the date box).
    const problem = (form.email && !isValidEmail(form.email) && EMAIL_MSG) || yearError(form.user_from) || yearError(form.user_to)
    if (problem) {
      setError(problem)
      toast.error(problem)
      return
    }
    setSaving(true)
    try {
      if (creating) {
        const res = await apiFetch('/api/admin/user-management/create/', {
          method: 'POST',
          body: JSON.stringify(form),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Failed to create user')
        await reloadUsers()
        setCreating(false)
        setSelectedId(data.user_id)
        toast.success(`${form.name} created`)
      } else if (selectedId) {
        const res = await apiFetch(`/api/admin/user-management/${selectedId}/update/`, {
          method: 'POST',
          body: JSON.stringify({ ...form, alert_email_sync: alertEmailSync }),
        })
        const data = await res.json()
        if (res.status === 409 && data.needs_choice === 'alert_email') {
          // Nothing is saved yet: ask whether the alert recipients that use this user's old email should follow it.
          setEmailPrompt({ rows: data.alert_rows, oldEmail: data.old_email, newEmail: data.new_email })
          return
        }
        if (!res.ok) throw new Error(data.error || "Your changes weren't saved. Please try again.")
        setSnapshot(editableFields(form))
        await reloadUsers()
        toast.success(data.alert_rows_updated ? `Changes saved, and ${data.alert_rows_updated} alert recipient${data.alert_rows_updated === 1 ? '' : 's'} updated` : 'Changes saved')
      }
    } catch (e) {
      setError(e.message)
      toast.error(e.message)
    } finally {
      setSaving(false)
    }
  }

  async function refetchDetail() {
    const r = await apiFetch(`/api/admin/user-management/${selectedId}/`)
    const data = await r.json()
    if (!r.ok) {
      const message = data.detail || data.error || 'Request failed'
      setError(message)
      toast.error(message)
      return
    }
    setError('')
    setDetail(data)
  }

  async function handleSetPassword() {
    if (!selectedId || !newPassword) return
    const res = await apiFetch(`/api/admin/user-management/${selectedId}/set-password/`, {
      method: 'POST',
      body: JSON.stringify({ password: newPassword }),
    })
    setNewPassword('')
    await refetchDetail()
    if (res.ok) toast.success('Local password set')
    else toast.error('Failed to set password')
  }

  async function handleRemovePassword() {
    if (!selectedId) return
    const res = await apiFetch(`/api/admin/user-management/${selectedId}/remove-password/`, {
      method: 'POST',
    })
    await refetchDetail()
    if (res.ok) toast.success('Local password removed — now using AD login')
    else toast.error('Failed to remove password')
  }

  async function handleToggleActive() {
    if (!selectedId) return
    const res = await apiFetch(`/api/admin/user-management/${selectedId}/toggle-active/`, {
      method: 'POST',
    })
    const body = await res.json().catch(() => ({}))
    await reloadUsers()
    await refetchDetail()
    // The leaving date follows the status (set when made inactive, cleared when made active): show it in the form too, without
    // counting it as an unsaved change and without losing anything else the admin has typed.
    if (res.ok && typeof body.user_to === 'string') {
      setForm((f) => ({ ...f, user_to: body.user_to }))
      setSnapshot((s) => (s ? JSON.stringify({ ...JSON.parse(s), user_to: body.user_to }) : s))
    }
    if (res.ok) toast.success(body.active ? 'Active again. The leaving date was cleared.' : `Inactive. Leaving date set to ${body.user_to}: change it below if it was earlier.`)
    else toast.error('Failed to update status')
  }


  const hasChanges = creating
    ? editableFields(form) !== editableFields(emptyForm)
    : snapshot !== null && isDirty
  const { dialog: leaveDialog, confirmLeave } = useUnsavedChanges(hasChanges, {
    onSave: isDirty && !saving ? handleSave : undefined,
  })
  return (
    <div className="flex h-full gap-5">
      <div className="flex w-[320px] shrink-0 flex-col rounded-2xl border border-border bg-card">
        <div className="flex items-center justify-between p-3 pb-2">
          <span className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
            Users
          </span>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold text-foreground">
              {counts.total}
            </span>
            <Button size="sm" onClick={() => confirmLeave(startCreate)}>
              + New
            </Button>
          </div>
        </div>
        <div className="px-3 pb-3">
          <div className="relative">
            <IconSearch className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search name or login ID…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-9 pl-8"
            />
          </div>
        </div>
        <UserFilterTabs filter={filter} onChange={setFilter} counts={counts} extraLabel="Local" />
        <div
          className="flex-1 overflow-y-auto border-t border-border"
          onScroll={(e) => onListScroll(e, hasMore, loadMore)}
        >
          {loadingUsers && <p className="p-4 text-sm text-muted-foreground"><RigLoading /></p>}
          {!loadingUsers && users.length === 0 && (
            <p className="p-4 text-sm text-muted-foreground">No users found.</p>
          )}
          {users.map((u) => (
            <button
              key={u.user_id}
              type="button"
              onClick={() => confirmLeave(() => selectUser(u.user_id))}
              className={`flex w-full items-center gap-3 border-b border-border/60 px-3 py-2.5 text-left transition-colors last:border-b-0 hover:bg-accent ${
                selectedId === u.user_id ? 'bg-accent' : ''
              }`}
            >
              <div
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                style={{ background: 'linear-gradient(135deg, #5b9bff, #2563eb)' }}
              >
                {initials(u.name)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-foreground">{u.name}</p>
                <p className="truncate font-mono text-[11px] text-muted-foreground">
                  {u.login_id}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
                  {u.auth_type}
                </span>
                <span
                  className={`h-1.5 w-1.5 rounded-full ${u.active ? 'bg-emerald-500' : 'bg-gray-300'}`}
                />
              </div>
            </button>
          ))}
          {loadingMore && (
            <p className="p-3 text-center text-xs text-muted-foreground"><RigLoading more /></p>
          )}
        </div>
      </div>

      <div className="flex-1 rounded-2xl border border-border bg-card">
        {!creating && !selectedId && (
          <div className="flex h-full items-center justify-center p-10 text-sm text-muted-foreground">
            Select a user, or create a new one.
          </div>
        )}

        {(creating || detail) && (
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between border-b border-border p-4">
              <h2 className="text-base font-semibold text-foreground">
                {creating ? 'New user' : detail?.name}
              </h2>
              {!creating && detail && (
                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-wide ${detail.active ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${detail.active ? 'bg-emerald-500' : 'bg-gray-400'}`} />
                    {detail.active ? (detail.user_to ? `Active · leaves ${detail.user_to}` : 'Active') : 'Inactive'}
                  </span>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {error && (
                <p className="mb-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {error}
                </p>
              )}

              {!creating && detail && (
                <div className="mb-5">
                  <PhotoBadge
                    url={detail.photo_url}
                    name={detail.name}
                    endpoint={`/api/admin/user-management/${selectedId}/photo/`}
                    onRecord={(d) => setDetail((prev) => ({ ...prev, ...d }))}
                  />
                </div>
              )}

              <div className="grid max-w-lg grid-cols-2 gap-4">
                {creating && (
                  <div className="col-span-2 flex flex-col gap-1.5">
                    <Label>Login ID</Label>
                    <Input
                      value={form.login_id}
                      onChange={(e) => setForm({ ...form, login_id: e.target.value })}
                    />
                  </div>
                )}
                <div className="col-span-2 flex flex-col gap-1.5">
                  <Label>Name</Label>
                  <Input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </div>
                <div className="col-span-2 flex flex-col gap-1.5">
                  <Label>Email</Label>
                  <Input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
                {/* person details: on the new-user form as well */}
                <>
                    <div className="flex flex-col gap-1.5">
                      <Label>First name</Label>
                      <Input value={form.first_name} maxLength={26} onChange={(e) => setForm({ ...form, first_name: e.target.value })} />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label>Middle name</Label>
                      <Input value={form.middle_name} maxLength={20} onChange={(e) => setForm({ ...form, middle_name: e.target.value })} />
                    </div>
                    <div className="col-span-2 flex flex-col gap-1.5">
                      <Label>Last name</Label>
                      <Input value={form.last_name} maxLength={35} onChange={(e) => setForm({ ...form, last_name: e.target.value })} />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label>Date of birth</Label>
                      <Input type="date" value={form.date_of_birth || ''} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })} />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label>Mobile</Label>
                      <Input value={form.mobile_no} maxLength={16} onChange={(e) => setForm({ ...form, mobile_no: e.target.value })} />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label>Company</Label>
                      <select
                        className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                        value={form.company_id ?? ''}
                        onChange={(e) => setForm({ ...form, company_id: e.target.value })}
                      >
                        <option value="">—</option>
                        {companies.map((c) => (
                          <option key={c.company_id} value={c.company_id}>{c.company_name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label>Working designation</Label>
                      <select
                        className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                        value={form.work_designation_id ?? ''}
                        onChange={(e) => setForm({ ...form, work_designation_id: e.target.value })}
                      >
                        <option value="">—</option>
                        {designations.map((d) => (
                          <option key={d.id} value={d.id}>{d.name}{d.active ? '' : ' (inactive)'}</option>
                        ))}
                      </select>
                    </div>
                </>
                <div className="flex flex-col gap-1.5">
                  <Label>From</Label>
                  <Input
                    type="date"
                    value={form.user_from || ''}
                    onChange={(e) => setForm({ ...form, user_from: e.target.value })}
                  />
                  {creating && (
                    <p className="text-[11px] text-muted-foreground">
                      Leave blank to default to today
                    </p>
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>To</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      type="date"
                      value={form.user_to || ''}
                      disabled={creating}
                      onChange={(e) => setForm({ ...form, user_to: e.target.value })}
                    />
                    {!creating && detail && (
                      <button
                        type="button"
                        onClick={handleToggleActive}
                        className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          detail.active ? 'border border-border text-foreground hover:bg-muted' : 'bg-[#1a3f7a] text-white hover:bg-[#15336a]'
                        }`}
                      >
                        {detail.active ? 'Make inactive' : 'Make active'}
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {creating
                      ? 'Leave blank. A leaving date can be planned once the user exists.'
                      : detail?.active
                        ? form.user_to
                          ? 'Planned: stays active until the end of this day, then becomes Inactive by itself. Clear it to cancel.'
                          : 'Pick the last day to plan a leaver (today or later), or use Make inactive to end access now.'
                        : form.user_to
                          ? 'The last day. Correct it here if it was earlier than the day they were made inactive.'
                          : 'Inactive with no leaving date on record. Add the last day if you know it.'}
                  </p>
                </div>
                {creating && (
                  <div className="col-span-2 flex flex-col gap-1.5">
                    <Label>Local password (optional — leave blank for AD login)</Label>
                    <Input
                      type="password"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                    />
                  </div>
                )}
              </div>

              <Button
                onClick={handleSave}
                disabled={saving || !isDirty}
                variant={isDirty ? 'default' : 'secondary'}
                className="mt-5"
              >
                {saving
                  ? 'Saving…'
                  : creating
                    ? 'Create user'
                    : isDirty
                      ? 'Save changes'
                      : 'Saved'}
              </Button>

              {!creating && detail && (
                <div className="mt-8 max-w-lg border-t border-border pt-5">
                  <p className="mb-3 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                    Authentication — currently {detail.auth_type === 'local' ? 'local password' : 'AD'}
                  </p>
                  <div className="flex items-end gap-2">
                    <div className="flex flex-1 flex-col gap-1.5">
                      <Label>New local password</Label>
                      <Input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                      />
                    </div>
                    <Button variant="secondary" onClick={handleSetPassword} disabled={!newPassword}>
                      Set password
                    </Button>
                    {detail.auth_type === 'local' && (
                      <Button variant="outline" onClick={handleRemovePassword}>
                        Remove — fall back to AD
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {leaveDialog}
      <Dialog open={Boolean(emailPrompt)} onOpenChange={(open) => !open && setEmailPrompt(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change this email on alert recipients too?</DialogTitle>
            <DialogDescription>
              {emailPrompt && (
                <>
                  {emailPrompt.rows} alert recipient{emailPrompt.rows === 1 ? '' : 's'} (Alert To Users) use this user's current email
                  {' '}<span className="font-mono">{emailPrompt.oldEmail}</span>. Changing the email to{' '}
                  <span className="font-mono">{emailPrompt.newEmail || '(none)'}</span> can update {emailPrompt.rows === 1 ? 'it' : 'them'} as well.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col gap-2 sm:flex-col">
            <Button onClick={() => { setEmailPrompt(null); handleSave('all') }}>Change in both</Button>
            <Button variant="secondary" onClick={() => { setEmailPrompt(null); handleSave('user_only') }}>Only change this user</Button>
            <Button variant="outline" onClick={() => setEmailPrompt(null)}>Cancel</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
