// Load test: fires N visits at the backend with C running at once, then reports throughput,
// latency percentiles and errors. Rows are tagged source=loadtest so the admin page can tell
// them apart and clear them ("Clear load-test rows").
//
//   node scripts/loadtest.mjs                 # 500 visits, 25 at a time
//   node scripts/loadtest.mjs 2000 100        # 2000 visits, 100 at a time
//   node scripts/loadtest.mjs 300 30 https://fingerprints-seven.vercel.app   # also time page loads
//
// Optional third argument: the site URL. Each simulated visit then also fetches the page
// (like a browser would) before logging the visit, so you measure the static host too.

import { SUPABASE_URL, SUPABASE_KEY } from '../src/config.js'

const total = Number(process.argv[2] ?? 500)
const concurrency = Number(process.argv[3] ?? 25)
const site = process.argv[4]

const pageTimes = []
const logTimes = []
const errors = new Map()
let done = 0

function fail(what, e) {
  // Node's fetch hides the network reason in e.cause (ECONNRESET, ETIMEDOUT, ...)
  const k = `${what}: ${e.message}${e.cause ? ` (${e.cause.code ?? e.cause.message})` : ''}`
  errors.set(k, (errors.get(k) ?? 0) + 1)
}

async function oneVisit(i) {
  if (site) {
    const t = performance.now()
    try {
      const res = await fetch(site, { headers: { 'user-agent': 'fp-loadtest' } })
      await res.arrayBuffer()
      if (!res.ok) throw new Error(res.status)
      pageTimes.push(performance.now() - t)
    } catch (e) {
      fail('page', e)
    }
  }
  const t = performance.now()
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/log_visit`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p: {
          visitor_id: `loadtest-${(i % 50).toString().padStart(2, '0')}`, // 50 fake "people"
          user_agent: 'fp-loadtest (node)',
          language: 'en',
          timezone: 'UTC',
          screen: '0x0',
          path: '/',
          source: 'loadtest',
        },
      }),
    })
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 80)}`)
    logTimes.push(performance.now() - t)
  } catch (e) {
    fail('log_visit', e)
  }
  done++
  if (done % Math.max(1, Math.floor(total / 10)) === 0) process.stdout.write(`  ${done}/${total}\n`)
}

function stats(name, arr) {
  if (!arr.length) return `${name}: no successful requests`
  const s = [...arr].sort((a, b) => a - b)
  const p = (q) => s[Math.min(s.length - 1, Math.floor(q * s.length))].toFixed(0)
  return `${name}: ${s.length} ok · p50 ${p(0.5)} ms · p90 ${p(0.9)} ms · p99 ${p(0.99)} ms · max ${s.at(-1).toFixed(0)} ms`
}

console.log(`load test: ${total} visits, ${concurrency} concurrent${site ? `, page ${site}` : ''}`)
const t0 = performance.now()
let next = 0
await Promise.all(
  Array.from({ length: Math.min(concurrency, total) }, async () => {
    while (next < total) await oneVisit(next++)
  }),
)
const secs = (performance.now() - t0) / 1000

console.log(`\nfinished in ${secs.toFixed(1)} s · ${(total / secs).toFixed(1)} visits/s`)
if (site) console.log(stats('page load ', pageTimes))
console.log(stats('log_visit ', logTimes))
const errCount = [...errors.values()].reduce((a, b) => a + b, 0)
console.log(`errors: ${errCount}${errCount ? '' : ' (none)'}`)
for (const [k, n] of errors) console.log(`  ${n} × ${k}`)
