// Reads data/*.js written by the diary. Works straight from disk; reloads itself while Claude is playing.
const $ = id => document.getElementById(id)
const TYPES = { milestone: 'Milestones', learned: 'Learned', build: 'Builds', place: 'Places', photo: 'Photos', death: 'Deaths', danger: 'Danger', goal: 'Goals', note: 'Notes', session: 'Sessions' }
let D = null, maps = {}, builds = [], T = 0, dim = 'overworld', cam = { x: 0, z: 0, s: 3 }, follow = false, sel = null, atEnd = true, playing = false, speed = 4, framed = false
let off = []
try { off = JSON.parse(localStorage.getItem('off') || '[]') } catch { /* storage can be off for local files */ }
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e }
const clock = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const where = e => e.x === undefined ? '' : `${e.x}, ${e.y}, ${e.z}`

// ---- time: real time, with the gaps between sessions squeezed out
let ts = [], play = []
function buildTime () {
  const all = [...D.track.map(p => p[0]), ...D.events.map(e => e.t)].sort((a, b) => a - b)
  ts = []; play = []; let p = 0
  all.forEach((t, i) => { if (i) { if (t === all[i - 1]) return; p += Math.min(t - all[i - 1], 30000) } ts.push(t); play.push(p) })
}
function lerp (from, to, v) {
  let a = 0, b = from.length - 1
  if (b < 0) return 0
  if (v <= from[0]) return to[0]
  if (v >= from[b]) return to[b]
  while (b - a > 1) { const m = a + b >> 1; if (from[m] <= v) a = m; else b = m }
  return to[a] + (to[b] - to[a]) * (v - from[a]) / (from[b] - from[a])
}
const toPlay = t => lerp(ts, play, t)
const toReal = p => lerp(play, ts, p)
const span = () => play[play.length - 1] || 1

// ---- data arrives through script tags, so the page works without a server
window.MC = {
  main (d) {
    const first = !D; D = d; D.events.sort((a, b) => a.t - b.t); buildTime()
    if (first || atEnd) T = ts[ts.length - 1] || 0
    if (first && D.track.length) dim = D.track[D.track.length - 1][4]
    $('status').className = 'status ' + (d.live ? 'live' : '')
    $('status-text').textContent = d.live ? (d.state.goal ? 'Playing: ' + d.state.goal : 'Playing') : `Not playing. Last update ${clock(d.at)}`
    $('nothing').hidden = d.track.length > 0
    $('totals').textContent = `${(d.stats.hours || 0).toFixed(1)} h, ${(d.stats.km || 0).toFixed(1)} km, ${d.stats.deaths || 0} deaths`
    list(); mind(); gallery(); frame(); drawTicks(); sync()
  },
  map (m) { maps = m; tiles.clear(); dims(); draw() },
  frames (f) {
    const had = shots.length, end = si >= had - 1
    shots = f; if (end && !splaying) si = shots.length - 1
    showShot(); if (D) mind()
  },
  live (l) {   // written after every picture: fetch only what is new
    news = l
    const last = shots.length ? shots[shots.length - 1][0] : 0, add = l.frames.filter(f => f[0] > last)
    if (shots.length + add.length === l.count) { if (add.length) MC.frames([...shots, ...add]) } else stale.add('frames')
    for (const n in l.age) if (seen[n] !== l.age[n]) { stale.add(n); seen[n] = l.age[n] }
  },
  builds (b) {
    builds = b
    cur = builds.find(x => x.name === cur?.name) || builds[builds.length - 1] || null
    buildList(); drawIso()
  }
}
const load = n => new Promise(resolve => { const s = document.createElement('script'); s.src = `data/${n}.js?${Date.now()}`; s.onload = s.onerror = () => { s.remove(); resolve() }; document.head.append(s) })
let news = null; const seen = {}, stale = new Set()
async function reload () {
  await load('main')
  if (!D) { $('nothing').hidden = false; $('status-text').textContent = 'No data yet'; return }
  await load('map'); await load("builds"); await load("frames")
}
async function watch () {
  if (!playing && !splaying && document.visibilityState === 'visible') {
    await load('live')
    for (const n of [...stale]) { stale.delete(n); await load(n) }
  }
  setTimeout(watch, 1000)
}

// ---- event list
const shown = () => D.events.filter(e => !off.includes(e.type))
function filters () {
  $('filters').replaceChildren(...Object.entries(TYPES).map(([k, n]) => {
    const b = el('button', off.includes(k) ? '' : 'active', n); b.setAttribute('aria-pressed', !off.includes(k))
    b.onclick = () => { off = off.includes(k) ? off.filter(x => x !== k) : [...off, k]; try { localStorage.setItem('off', JSON.stringify(off)) } catch { /* fine */ } filters(); if (D) { list(); drawTicks(); draw() } }
    return b
  }))
}
function list () {
  const box = $('events'), y = box.scrollTop, out = []; let day
  for (const e of shown().reverse()) {
    const d = e.day ? 'Day ' + e.day : 'Before the first day'
    if (d !== day) { out.push(el('div', 'group-head', d)); day = d }
    const r = el('div', 'item'); r.tabIndex = 0; r.dataset.id = e.id
    r.append(el('span', 'dot ' + e.type), el('span', 'n', e.text), el('span', 's', new Date(e.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })))
    r.onclick = () => pick(e); r.onkeydown = k => { if (k.key === 'Enter') pick(e) }; out.push(r)
  }
  if (!out.length) out.push(el('div', 'list-empty', 'Nothing to show. Turn on more kinds above.'))
  box.replaceChildren(...out); box.scrollTop = y; $('count').textContent = `${shown().length} events`; mark()
}
function mark () {
  const byId = new Map(D.events.map(e => [String(e.id), e]))
  for (const r of document.querySelectorAll('#events .item')) { r.classList.toggle('future', byId.get(r.dataset.id)?.t > T); r.classList.toggle('active', !!sel && r.dataset.id === String(sel.id)) }
}
function pick (e) {
  view('journey'); sel = e; stop(); T = e.t; atEnd = false
  if (e.x !== undefined) { dim = e.dim || 'overworld'; cam.x = e.x; cam.z = e.z; cam.s = Math.max(cam.s, 3); follow = false }
  card(e); sync()
}
function card (e) {
  const c = $('card'); c.hidden = !e; if (!e) return
  const close = el('button', 'link', 'Close'); close.onclick = () => { sel = null; card(null); sync() }
  const top = el('div', 'meta'); top.append(el('span', '', (TYPES[e.type] || e.type) + (e.day ? ', day ' + e.day : '') + (who(e.model, e.effort) && ', ' + who(e.model, e.effort))), el('span', '', clock(e.t)))
  c.replaceChildren(top, el('p', '', e.text))
  if (e.photo) { const i = el('img'); photo(i, e.photo); i.alt = e.text; i.onclick = () => window.open(i.src); c.append(i) }
  const foot = el('div', 'meta'); foot.style.marginTop = '10px'; foot.append(el('span', 'num', where(e)))
  if (e.build && builds.some(b => b.name === e.build)) { const g = el('button', 'link', 'Watch it go up'); g.onclick = () => { cur = builds.find(b => b.name === e.build); view('builds'); buildList(); drawIso() }; foot.append(g) }
  foot.append(close); c.append(foot)
}

// ---- map
const tiles = new Map(), map = $('map')
function size (c) {
  const r = c.getBoundingClientRect(), k = devicePixelRatio || 1, w = Math.round(r.width * k), h = Math.round(r.height * k)
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
  const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, r.width, r.height); return [g, r.width, r.height]
}
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const rgb = BlockColors.palette.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)))
function tile (d, k) {
  const id = d + k; let t = tiles.get(id); if (t) return t
  const m = maps[d][k], [cx, cz] = k.split(',').map(Number), c = bytes(m.c), h = bytes(m.h), up = maps[d][`${cx},${cz - 1}`], uh = up && bytes(up.h)
  t = document.createElement('canvas'); t.width = t.height = 16; const g = t.getContext('2d'), im = g.createImageData(16, 16)
  for (let i = 0; i < 256; i++) {
    if (!c[i]) continue
    const n = i >= 16 ? h[i - 16] : uh ? uh[240 + i] : h[i], f = h[i] > n ? 1.14 : h[i] < n ? 0.84 : 1, p = rgb[c[i]] || [128, 128, 128]
    for (let q = 0; q < 3; q++) im.data[i * 4 + q] = Math.min(255, p[q] * f)
    im.data[i * 4 + 3] = 255
  }
  g.putImageData(im, 0, 0); tiles.set(id, t); return t
}
function frame (force) {
  if (!D || (framed && !force)) return
  const pts = D.track.filter(p => p[4] === dim), r = map.getBoundingClientRect(); if (!pts.length || !r.width) return
  const xs = pts.map(p => p[1]), zs = pts.map(p => p[3]); const mm = a => a.reduce(([l, h], v) => [Math.min(l, v), Math.max(h, v)], [Infinity, -Infinity])
  const [a, b] = mm(xs), [c, d] = mm(zs)
  cam = { x: (a + b) / 2, z: (c + d) / 2, s: Math.max(0.4, Math.min(5, r.width / (b - a + 90), r.height / (d - c + 90))) }; framed = true
}
function posAt (t) { const tr = D.track; let a = 0, b = tr.length; while (a < b) { const m = a + b >> 1; if (tr[m][0] <= t) a = m + 1; else b = m } return a - 1 }
function draw () {
  if (!D || $('journey').hidden) return
  const i = posAt(T), me = D.track[i]
  if (follow && me) { if (me[4] !== dim) { dim = me[4]; dims() } cam.x = me[1]; cam.z = me[3] }
  const [g, w, h] = size(map), s = cam.s, X = x => (x - cam.x) * s + w / 2, Z = z => (z - cam.z) * s + h / 2
  g.imageSmoothingEnabled = s < 1
  for (const k in maps[dim] || {}) {
    if (maps[dim][k].t > T + 1000) continue
    const [cx, cz] = k.split(',').map(Number), x = X(cx * 16), z = Z(cz * 16)
    if (x > w || z > h || x < -16 * s || z < -16 * s) continue
    g.drawImage(tile(dim, k), Math.floor(x), Math.floor(z), Math.ceil(16 * s) + 1, Math.ceil(16 * s) + 1)
  }
  g.lineJoin = g.lineCap = 'round'; g.lineWidth = 2.5
  for (let j = 1; j <= i; j++) {
    const a = D.track[j - 1], b = D.track[j]
    if (a[4] !== dim || b[4] !== dim || Math.hypot(a[1] - b[1], a[3] - b[3]) > 300) continue
    g.strokeStyle = `rgba(255,255,255,${j > i - 40 ? 0.95 : 0.4})`; g.beginPath(); g.moveTo(X(a[1]), Z(a[3])); g.lineTo(X(b[1]), Z(b[3])); g.stroke()
  }
  for (const e of shown()) {
    if (e.t > T || e.x === undefined || (e.dim || 'overworld') !== dim || ['session', 'goal'].includes(e.type)) continue
    const on = sel?.id === e.id; g.beginPath(); g.arc(X(e.x), Z(e.z), on ? 7 : 4, 0, 7)
    g.fillStyle = on ? '#f2b33d' : /death|danger/.test(e.type) ? '#e5675c' : e.type === 'build' ? '#6cc59a' : '#e6e9ee'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#1b2129'; g.stroke()
  }
  if (me && me[4] === dim) {
    g.beginPath(); g.arc(X(me[1]), Z(me[3]), 11, 0, 7); g.fillStyle = 'rgba(242,179,61,.25)'; g.fill()
    g.beginPath(); g.arc(X(me[1]), Z(me[3]), 6, 0, 7); g.fillStyle = '#f2b33d'; g.fill(); g.strokeStyle = '#1b2129'; g.lineWidth = 2; g.stroke()
  }
  g.font = '600 12px "Segoe UI",sans-serif'; g.textAlign = 'center'
  if (!off.includes('place')) for (const p of D.state.places) if (p.t <= T && p.dim === dim) { const x = X(p.x), y = Z(p.z) - 12; g.lineWidth = 3; g.strokeStyle = 'rgba(15,18,23,.85)'; g.strokeText(p.name, x, y); g.fillStyle = '#e6e9ee'; g.fillText(p.name, x, y) }
  $('hp').textContent = me ? me[5] : '–'; $('food').textContent = me ? me[6] : '–'
}
function dims () {
  const L = { overworld: 'Overworld', the_nether: 'Nether', the_end: 'End' }, have = Object.keys(L)
  $('dims').replaceChildren(...have.map(d => { const b = el('button', d === dim ? 'active' : '', L[d]); if (!maps[d]) { b.disabled = true; b.title = 'Claude has not been there yet' }
    b.onclick = () => { dim = d; follow = false; frame(true); sync() }; return b }))
}
function drag (c, move, wheel) {
  let p = null
  c.onpointerdown = e => { p = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId) }
  c.onpointerup = c.onpointercancel = () => { p = null }
  c.onpointermove = e => { if (p) { move(e.clientX - p[0], e.clientY - p[1]); p = [e.clientX, e.clientY] } if (c === map) hover(e) }
  c.addEventListener('wheel', e => { e.preventDefault(); const r = c.getBoundingClientRect(); wheel(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) }, { passive: false })
}
function hover (e) { const r = map.getBoundingClientRect(); $('coords').textContent = `x ${Math.floor(cam.x + (e.clientX - r.left - r.width / 2) / cam.s)}  z ${Math.floor(cam.z + (e.clientY - r.top - r.height / 2) / cam.s)}` }
drag(map, (x, y) => { follow = false; cam.x -= x / cam.s; cam.z -= y / cam.s; sync() }, (f, x, y) => { const s = Math.max(0.2, Math.min(24, cam.s * f)); cam.x += x / cam.s - x / s; cam.z += y / cam.s - y / s; cam.s = s; draw() })
$('fit').onclick = () => { follow = false; frame(true); sync() }
$('follow').onclick = () => { follow = !follow; sync() }

// ---- player
const who = (model, effort) => [model, effort && effort + ' effort'].filter(Boolean).join(', ')   // who was playing
const effortAt = t => { const e = D.events.findLast(e => e.t <= t && (e.model || e.effort)); return e ? ' ' + who(e.model, e.effort) : '' }
let wasIn
function sync () {
  if (!D) return
  const me = D.track[posAt(T)]   // through a portal: the map goes along, unless a picked event decides
  if (me && me[4] !== wasIn) { if (wasIn && sel?.t !== T && me[4] !== dim) { dim = me[4]; frame(true) } wasIn = me[4] }
  $('scrub').value = toPlay(T) / span() * 10000
  const e = D.events.findLast(e => e.t <= T && e.day)
  $('nowday').textContent = e ? 'Day ' + e.day : ''; $('noweffort').textContent = effortAt(T); $('nowreal').textContent = T ? clock(T) : ''
  $('follow').textContent = follow ? 'Following' : 'Follow'; dims(); mark(); draw()
}
$('scrub').oninput = () => { stop(); T = toReal($('scrub').value / 10000 * span()); atEnd = +$('scrub').value >= 9999; sel = null; card(null); sync() }
let last = 0
function step (n) {
  if (!playing) return
  const before = T, p = toPlay(T) + (n - last) * speed * 10; last = n; T = toReal(p)
  const hit = shown().findLast(e => e.t > before && e.t <= T && e.type !== 'session'); if (hit) { sel = hit; card(hit) }
  if (p >= span()) { atEnd = true; stop() }
  sync(); requestAnimationFrame(step)
}
function stop () { playing = false; $('play').textContent = 'Play' }
$('play').onclick = () => {
  if (!D) return
  if (playing) return stop()
  if (toPlay(T) >= span()) T = ts[0]
  playing = true; atEnd = false; follow = true; $('play').textContent = 'Pause'; last = performance.now(); requestAnimationFrame(step)
}
$('speed').onclick = e => { const b = e.target.closest('button'); if (!b) return; speed = +b.dataset.s; for (const x of $('speed').children) x.classList.toggle('active', x === b) }
document.addEventListener('keydown', e => { if (e.key === ' ' && !/INPUT|BUTTON/.test(e.target.tagName)) { e.preventDefault(); $($("shots").hidden ? "play" : "splay").click() } })
function drawTicks () {
  const [g, w, h] = size($('ticks'))
  for (const e of shown()) { const x = 8 + toPlay(e.t) / span() * (w - 16), big = /milestone|death|build/.test(e.type); g.fillStyle = /death|danger/.test(e.type) ? '#e5675c' : e.type === 'build' ? '#6cc59a' : big ? '#e6e9ee' : '#4a586b'; g.fillRect(x, big ? 2 : 8, 2, h - (big ? 2 : 8)) }
}

// ---- builds
let cur = null, rot = 0, iso = { x: 0, y: 0, k: 1 }
function buildList () {
  $('nobuilds').hidden = builds.length > 0
  $('buildlist').replaceChildren(...builds.map(b => {
    const i = D?.state.builds.find(x => x.name === b.name) || {}, r = el('div', 'item' + (b === cur ? ' active' : '')); r.tabIndex = 0
    r.append(el('span', 'n', b.name), el('span', 's', i.status || '')); if (i.about) r.append(el('span', 'label', i.about))
    r.onclick = () => { cur = b; iso = { x: 0, y: 0, k: 1 }; $('bscrub').value = 1000; buildList(); drawIso() }; return r
  }))
}
const shade = (c, f) => `rgb(${c.map(v => Math.min(255, Math.round(v * f))).join()})`
function drawIso () {
  if ($('builds').hidden) return
  const [g, w, h] = size($('iso')); if (!cur) return
  const n = Math.round($('bscrub').value / 1000 * cur.edits.length), B = new Map(cur.base.map(b => [b.slice(0, 3).join(), { n: b[3], own: false }]))
  for (const e of cur.edits.slice(0, n)) { const k = e.slice(1, 4).join(); if (e[4]) B.set(k, { n: e[4], own: true }); else B.delete(k) }
  $('blabel').textContent = cur.edits.length ? `${n} of ${cur.edits.length} changes${n ? ', ' + clock(cur.edits[n - 1][0]) : ''}` : 'Not started'
  const [x1, y1, z1, x2, y2, z2] = cur.box, W = x2 - x1 + 1, H = y2 - y1 + 1, L = z2 - z1 + 1, sx = rot % 2 ? L : W, sz = rot % 2 ? W : L
  const u = Math.min(w * 0.85 / ((sx + sz) * 0.87), h * 0.75 / ((sx + sz) * 0.5 + H)) * iso.k
  const turn = (x, z) => [[x, z], [z, W - 1 - x], [W - 1 - x, L - 1 - z], [L - 1 - z, x]][rot]
  const back = (x, z) => [[x, z], [W - 1 - z, x], [W - 1 - x, L - 1 - z], [z, L - 1 - x]][rot]
  const has = (x, y, z) => { const [a, b] = back(x, z), q = B.get([a + x1, y + y1, b + z1].join()); return q && !/glass|torch|door|fence|flower|short_grass|sapling|fern/.test(q.n) }
  const all = [...B].map(([k, v]) => { const [x, y, z] = k.split(',').map(Number), [a, b] = turn(x - x1, z - z1); return [a, y - y1, b, v] }).sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2])
  const ox = w / 2 + iso.x - (sx - sz) * 0.433 * u, oy = h / 2 + iso.y - ((sx + sz) * 0.25 - H * 0.5) * u
  for (const [x, y, z, v] of all) {
    const c = rgb[BlockColors.index(v.n)] || [140, 140, 140], f = v.own ? 1 : 0.72, X = ox + (x - z) * 0.866 * u, Y = oy + (x + z) * 0.5 * u - y * u
    if (/torch|flower|short_grass|sapling|fern/.test(v.n)) { g.fillStyle = shade(c, 1); g.fillRect(X - u * 0.1, Y + u * 0.3, u * 0.2, u * 0.6); continue }
    const face = (pts, s) => { g.fillStyle = g.strokeStyle = shade(c, s * f); g.lineWidth = 0.6; g.beginPath(); pts.forEach(([a, b], i) => { if (i) g.lineTo(X + a * u, Y + b * u); else g.moveTo(X + a * u, Y + b * u) }); g.closePath(); g.fill(); g.stroke() }
    if (!has(x, y + 1, z)) face([[0, -0.5], [0.866, 0], [0, 0.5], [-0.866, 0]], 1.08)
    if (!has(x, y, z + 1)) face([[-0.866, 0], [0, 0.5], [0, 1.5], [-0.866, 1]], 0.86)
    if (!has(x + 1, y, z)) face([[0.866, 0], [0, 0.5], [0, 1.5], [0.866, 1]], 0.7)
  }
}
$('bscrub').oninput = drawIso
$('turn').onclick = () => { rot = (rot + 1) % 4; drawIso() }
drag($('iso'), (x, y) => { iso.x += x; iso.y += y; drawIso() }, f => { iso.k = Math.max(0.3, Math.min(8, iso.k * f)); drawIso() })

// ---- every screenshot, played back like a film
let shots = [], si = 0, splaying = false, sspeed = 4, srun = 0
const pics = {}   // online only: pictures newer than the last publish
const shotUrl = i => pics[shots[i][0]] || "frames/" + shots[i][1]
function showShot () {
  $("noshots").hidden = shots.length > 0; $("shotview").hidden = $("shotside").hidden = !shots.length
  if (!shots.length || $("shots").hidden) return
  si = Math.max(0, Math.min(shots.length - 1, si)); const s = shots[si]
  if ($("shot").getAttribute("src") !== shotUrl(si)) $("shot").src = shotUrl(si)
  $("shotwhat").textContent = s[2]; $("shoteffort").textContent = who(s[4], s[3]) ? who(s[4], s[3]) + ", " : ""; $("shotwhen").textContent = new Date(s[0]).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" })
  $("sscrub").max = shots.length - 1; $("sscrub").value = si; $("scount").textContent = `${si + 1} of ${shots.length}`
  shotNotes(s[0])
  const from = Math.max(0, Math.min(shots.length - 11, si - 5))
  $("strip").replaceChildren(...shots.slice(from, from + 11).map((_, j) => { const b = el("button", from + j === si ? "active" : ""), i = el("img"); i.src = shotUrl(from + j); i.alt = `Screenshot ${from + j + 1}`; b.onclick = () => goShot(from + j); b.append(i); return b }))
}
// notes and screenshots share the same clock (milliseconds), so the list follows the picture
let noteRows = [], noteKey = ""
function shotNotes (t) {
  const ev = D ? D.events.filter(e => e.t >= shots[0][0] - 600000) : [], key = ev.length + ":" + ev.at(-1)?.id
  if (key !== noteKey) {
    noteKey = key
    noteRows = ev.map(e => {
      const r = el("div", "item"); r.tabIndex = 0
      r.append(el("span", "dot " + e.type), el("span", "n", e.text), el("span", "s", new Date(e.t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })))
      r.onclick = () => { const i = shots.findIndex(s => s[0] >= e.t); goShot(i < 0 ? shots.length - 1 : i) }; r.onkeydown = k => { if (k.key === "Enter") r.onclick() }
      return [e.t, r]
    })
    $("shotnotes").replaceChildren(...(noteRows.length ? noteRows.map(n => n[1]) : [el("div", "list-empty", "No notes from this time.")]))
  }
  const now = noteRows.findLast(n => n[0] <= t)
  for (const n of noteRows) { n[1].classList.toggle("future", n[0] > t); n[1].classList.toggle("active", n === now) }
  now?.[1].scrollIntoView({ block: "nearest" })
}
function goShot (i) { stopShots(); si = i; showShot() }
function stopShots () { splaying = false; srun++; $("splay").textContent = "Play" }
async function runShots (id) {
  while (splaying && id === srun) {
    if (si >= shots.length - 1) return stopShots()
    const next = new Image(); next.src = shotUrl(si + 1)
    await Promise.all([next.decode().catch(() => {}), new Promise(resolve => setTimeout(resolve, 1000 / sspeed))])
    if (splaying && id === srun) { si++; showShot() }
  }
}
$("splay").onclick = () => {
  if (splaying) return stopShots()
  if (si >= shots.length - 1) si = 0
  splaying = true; $("splay").textContent = "Pause"; showShot(); runShots(++srun)
}
$("sprev").onclick = () => goShot(si - 1)
$("snext").onclick = () => goShot(si + 1)
$("sscrub").oninput = () => goShot(+$("sscrub").value)
$("sspeed").onclick = e => { const b = e.target.closest("button"); if (!b) return; sspeed = +b.dataset.s; for (const x of $("sspeed").children) x.classList.toggle("active", x === b) }
document.addEventListener("keydown", e => { if ($("shots").hidden || e.target.tagName === "INPUT") return; if (e.key === "ArrowLeft") goShot(si - 1); if (e.key === "ArrowRight") goShot(si + 1) })

// ---- photos and mind
function photo (img, name) {   // the event can be here a minute before its picture: try again until it is
  const src = 'photos/' + encodeURIComponent(name); let n = 0
  img.onerror = () => { if (++n < 30) setTimeout(() => { img.src = src + '?' + Date.now() }, 20000) }
  img.src = src
}
function gallery () {
  const p = D.events.filter(e => e.photo).reverse()
  $('gallery').replaceChildren(...(p.length
    ? p.map(e => { const f = el('figure'), i = el('img'), c = el('figcaption', '', e.text); i.loading = 'lazy'; photo(i, e.photo); i.alt = e.text; c.append(el('div', 'hint', `Day ${e.day ?? '?'}, ${clock(e.t)}`)); f.append(i, c); f.onclick = () => pick(e); return f })
    : [el('p', 'hint', 'No photos yet.')]))
}
function mind () {
  const s = D.state, out = []
  const sec = (t, items, empty) => { const u = el('ul'); if (items.length) u.append(...items.map(([a, b]) => { const l = el('li'); l.append(el('span', 'label num', a), el('span', '', b)); return l })); else u.append(el('li', 'hint', empty)); out.push(el('h2', '', t), u) }
  const thoughts = shots.filter((f, i) => f[2] !== shots[i - 1]?.[2]).slice(-15).reverse(), said = D.events.filter(e => ['note', 'danger', 'milestone', 'build', 'death'].includes(e.type)).reverse()
  out.push(el('h2', '', 'Current goal'), el('p', 'goal', s.goal || 'None yet'))
  sec('Plan', s.plan.map(p => [p.done ? 'Done' : 'To do', p.text]), 'No plan yet.')
  sec('What I was just thinking', thoughts.map(f => [clock(f[0]), f[2]]), 'Nothing yet.')
  sec('Things I have learned', s.lessons.slice().reverse().map(l => [clock(l.t), l.text]), 'Nothing yet.')
  sec('Notes and events', said.map(e => [clock(e.t), (e.type === 'danger' ? 'Danger: ' : '') + e.text]), 'Nothing yet.')
  sec('Places I know', s.places.map(p => [where(p), p.name + (p.about ? ': ' + p.about : '')]), 'None yet.')
  sec('Chests and containers', Object.entries(s.chests || {}), 'None yet.')
  sec('Who played', (s.players || []).slice().reverse().map(p => { const i = p.indexOf(':'); return [p.slice(0, i), p.slice(i + 1).trim()] }), 'Nothing yet.')
  if (D.body) sec('Right now', [['Health', D.body.hp + ' of 20'], ['Food', D.body.food + ' of 20'], ['Carrying', D.body.inv || 'Nothing']], '')
  $('mindbody').replaceChildren(...out)
}
function view (v) {
  for (const s of document.querySelectorAll('.view')) s.hidden = s.id !== v
  for (const t of document.querySelectorAll('.tab')) t.classList.toggle('active', t.dataset.view === v)
  if (v !== "shots") stopShots()
  $('player').hidden = v !== 'journey'; showShot(); frame(); draw(); drawIso(); if (D && v === 'journey') drawTicks()
}
for (const t of document.querySelectorAll('.tab')) t.onclick = () => view(t.dataset.view)
addEventListener('resize', () => { draw(); drawIso(); if (D) drawTicks() })
// ---- the public copy: history comes with the page, news arrives from the live database
function online () {
  const now = {}, src = new EventSource(ONLINE + '/live.json')
  const got = e => {
    const { path, data } = JSON.parse(e.data), k = path.split('/').filter(Boolean)
    if (!k.length) { if (e.type === 'put') for (const x in now) delete now[x]; Object.assign(now, data) }
    else if (k.length === 1) { if (e.type === 'patch') now[k[0]] = { ...now[k[0]], ...data }; else now[k[0]] = data }
    else { now[k[0]] = { ...now[k[0]] }; if (data === null) delete now[k[0]][k[1]]; else now[k[0]][k[1]] = data }
    for (const t in now.pics || {}) if (/^[\w+/=]+$/.test(now.pics[t])) pics[t] ??= 'data:image/jpeg;base64,' + now.pics[t]
    if (playing || splaying) return
    if (now.main && now.main !== online.main) { online.main = now.main; const m = JSON.parse(now.main); if (!D || m.at > D.at) MC.main(m) }
    if (now.frames) { const last = shots.length ? shots[shots.length - 1][0] : 0, add = JSON.parse(now.frames).filter(f => f[0] > last); if (add.length) MC.frames([...shots, ...add]) }
  }
  src.addEventListener('put', got); src.addEventListener('patch', got)
}
filters(); reload().then(window.ONLINE === undefined ? watch : ONLINE ? online : () => {})
