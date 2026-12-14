import { rpc } from './config.js'

const KEY_STORE = 'visits.admin-key'
const $ = (id) => document.getElementById(id)
let timer = null

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const num = (n) => Number(n).toLocaleString()

// Short "Chrome · Windows" from a user agent; good enough for a test log.
function browserOs(ua = '') {
  const b =
    /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung' :
    /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' :
    /curl|node|python|undici/i.test(ua) ? 'script' : 'other'
  const o =
    /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' :
    /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '?'
  return `${b} · ${o}`
}

function fmtTime(ts) {
  const d = new Date(ts)
  const sameDay = d.toDateString() === new Date().toDateString()
  const t = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  return sameDay ? t : `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${t}`
}

/* ---------- chart: visits per day, one series, bars ---------- */

function renderChart(byDay) {
  // fill in days with no visits so the axis is continuous
  const map = new Map(byDay.map((d) => [d.day, d]))
  const days = []
  const today = new Date()
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i))
    const key = d.toISOString().slice(0, 10)
    days.push({ day: key, visits: map.get(key)?.visits ?? 0, unique: map.get(key)?.unique ?? 0 })
  }

  const W = 1000, H = 220, L = 40, R = 8, T = 10, B = 26
  const max = Math.max(1, ...days.map((d) => d.visits))
  const step = niceStep(max)
  const top = Math.ceil(max / step) * step
  const y = (v) => T + (H - T - B) * (1 - v / top)
  const slot = (W - L - R) / days.length
  const bw = Math.min(36, slot - 2) // 2px+ surface gap between bars

  let g = ''
  for (let v = 0; v <= top; v += step) {
    g += `<line class="gridline" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>`
    g += `<text class="axis" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${num(v)}</text>`
  }
  days.forEach((d, i) => {
    const cx = L + slot * i + slot / 2
    const x = cx - bw / 2
    const h = (H - T - B) * (d.visits / top)
    const r = Math.min(4, bw / 2, h) // 4px rounded data-end, square at the baseline
    if (h > 0) {
      g += `<rect class="hit" x="${L + slot * i}" y="${T}" width="${slot}" height="${H - T - B}" data-i="${i}"/>`
      g += `<path class="bar" data-i="${i}" d="M${x},${y(0)} V${y(0) - h + r} Q${x},${y(0) - h} ${x + r},${y(0) - h} H${x + bw - r} Q${x + bw},${y(0) - h} ${x + bw},${y(0) - h + r} V${y(0)} Z"/>`
    } else {
      g += `<rect class="hit" x="${L + slot * i}" y="${T}" width="${slot}" height="${H - T - B}" data-i="${i}"/>`
    }
    if (i % 2 === 1 || days.length <= 7) {
      const label = new Date(d.day + 'T00:00:00Z').toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' })
      g += `<text class="axis" x="${cx}" y="${H - 6}" text-anchor="middle">${label}</text>`
    }
  })

  const box = $('chart')
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Visits per day, last 14 days">${g}</svg><div class="tip" hidden></div>`
  const svg = box.querySelector('svg')
  const tip = box.querySelector('.tip')
  svg.addEventListener('mousemove', (e) => {
    const i = e.target.dataset?.i
    box.querySelectorAll('.bar.on').forEach((b) => b.classList.remove('on'))
    if (i === undefined) return (tip.hidden = true)
    const d = days[i]
    box.querySelector(`.bar[data-i="${i}"]`)?.classList.add('on')
    const label = new Date(d.day + 'T00:00:00Z').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
    tip.innerHTML = `<b>${label}</b><br>${num(d.visits)} visits · ${num(d.unique)} unique`
    const rect = box.getBoundingClientRect()
    const sx = rect.width / W
    tip.style.left = (L + slot * i + slot / 2) * sx + 'px'
    tip.style.top = Math.max(0, (y(d.visits) * rect.height) / H - 6) + 'px'
    tip.hidden = false
  })
  svg.addEventListener('mouseleave', () => {
    tip.hidden = true
    box.querySelectorAll('.bar.on').forEach((b) => b.classList.remove('on'))
  })
}

function niceStep(max) {
  const raw = max / 4
  const p = 10 ** Math.floor(Math.log10(raw))
  const m = raw / p
  return Math.max(1, (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p)
}

/* ---------- table ---------- */

let seenIds = new Set()

function renderRows(recent) {
  const firstSeen = new Map()
  // oldest first, to mark the first visit of each fingerprint within the list
  for (const v of [...recent].reverse()) if (v.visitor_id && !firstSeen.has(v.visitor_id)) firstSeen.set(v.visitor_id, v.id)

  $('rows').innerHTML =
    recent
      .map((v) => {
        const isNew = seenIds.size && !seenIds.has(v.id)
        return `<tr${isNew ? ' style="background:var(--tag)"' : ''}>
        <td class="mono">${fmtTime(v.at)}</td>
        <td class="mono" title="${esc(v.visitor_id)}">${esc((v.visitor_id ?? '—').slice(0, 10))}${firstSeen.get(v.visitor_id) === v.id ? ' <span class="new">first</span>' : ''}</td>
        <td class="mono">${esc(v.ip || '—')}</td>
        <td>${esc(v.country || '—')}</td>
        <td class="ua" title="${esc(v.user_agent)}">${esc(browserOs(v.user_agent))}</td>
        <td>${esc(v.language || '—')}</td>
        <td>${esc(v.timezone || '—')}</td>
        <td class="mono">${esc(v.screen || '—')}</td>
        <td>${esc(v.referrer ? v.referrer.replace(/^https?:\/\//, '').slice(0, 40) : '—')}</td>
        <td>${v.source === 'loadtest' ? '<span class="tag">load test</span>' : ''}</td>
      </tr>`
      })
      .join('') || `<tr><td colspan="10" class="muted">No visits yet.</td></tr>`
  seenIds = new Set(recent.map((v) => v.id))
  $('recent-n').textContent = recent.length ? `latest ${recent.length}` : ''
}

/* ---------- load / auth ---------- */

async function load() {
  const key = localStorage.getItem(KEY_STORE)
  if (!key) return showLogin()
  $('refresh').disabled = true
  try {
    const s = await rpc('admin_stats', { p_key: key, p_limit: 200 })
    $('t-total').textContent = num(s.total)
    $('t-total-s').textContent = s.loadtest ? `${num(s.loadtest)} from load tests` : 'all real visits'
    $('t-unique').textContent = num(s.unique)
    $('t-today').textContent = num(s.today)
    $('t-hour').textContent = num(s.last_hour)
    renderChart(s.by_day)
    renderRows(s.recent)
    $('updated').textContent = 'updated ' + new Date().toLocaleTimeString()
    $('login').hidden = true
    $('dash').hidden = false
  } catch (err) {
    if (/invalid admin key/.test(err.message)) {
      localStorage.removeItem(KEY_STORE)
      showLogin('Wrong key.')
    } else {
      $('updated').textContent = 'refresh failed: ' + err.message
    }
  } finally {
    $('refresh').disabled = false
  }
}

function showLogin(msg = '') {
  clearInterval(timer)
  $('dash').hidden = true
  $('login').hidden = false
  $('login-err').textContent = msg
  $('key').focus()
}

function schedule() {
  clearInterval(timer)
  if ($('auto').checked) timer = setInterval(() => document.visibilityState === 'visible' && load(), 10_000)
}

$('login-form').addEventListener('submit', (e) => {
  e.preventDefault()
  localStorage.setItem(KEY_STORE, $('key').value.trim())
  $('key').value = ''
  load().then(schedule)
})
$('refresh').addEventListener('click', load)
$('auto').addEventListener('change', schedule)
$('logout').addEventListener('click', () => {
  localStorage.removeItem(KEY_STORE)
  showLogin()
})
$('clear-lt').addEventListener('click', async () => {
  const btn = $('clear-lt')
  btn.disabled = true
  try {
    const n = await rpc('admin_clear', { p_key: localStorage.getItem(KEY_STORE), p_only_loadtest: true })
    btn.textContent = `Cleared ${num(n)}`
    setTimeout(() => (btn.textContent = 'Clear load-test rows'), 2000)
    await load()
  } finally {
    btn.disabled = false
  }
})

load().then(schedule)
