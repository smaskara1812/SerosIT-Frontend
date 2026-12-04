// Calls to the public offer letter page (/api/public/offer/). Plain fetch on purpose: this page has no signed-in user, so it must never go through apiFetch (which adds a
// token, tries to refresh one and can send the person to the sign-in page). The link's token travels in the body, not the address.
const BASE = '/api/public/offer/'
const NO_SERVER = { message: "Couldn't reach the server. Check your connection and try again." }

export async function call(endpoint, body = {}) {
  try {
    const res = await fetch(`${BASE}${endpoint}/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
    })
    const data = await res.json().catch(() => ({}))
    return { ok: res.ok, status: res.status, data }
  } catch {
    return { ok: false, status: 0, data: NO_SERVER }
  }
}

// The letter as a PDF (a POST, so the token never appears in an address or a log). Returns { ok, blob }.
export async function letterPdf(token, session) {
  try {
    const res = await fetch(`${BASE}pdf/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, session }),
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
    })
    if (!res.ok) return { ok: false, status: res.status, blob: null }
    return { ok: true, status: 200, blob: await res.blob() }
  } catch {
    return { ok: false, status: 0, blob: null }
  }
}
