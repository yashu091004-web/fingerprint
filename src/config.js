// Supabase project "fp-bench". The publishable key is meant to be public: it can only call
// log_visit(), plus admin_stats()/admin_clear(), which refuse to run without the admin key.
export const SUPABASE_URL = 'https://rtidyyhiyhksjlgtvjfk.supabase.co'
export const SUPABASE_KEY = 'sb_publishable_9qbKJmtN5FCpmW3zOM3C9g_OENZZh3L'

export async function rpc(fn, args, { keepalive = false } = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    keepalive,
  })
  if (!res.ok) {
    let msg = `${res.status}`
    try {
      msg = (await res.json()).message ?? msg
    } catch {}
    throw new Error(msg)
  }
  return res.status === 204 ? null : res.json()
}
