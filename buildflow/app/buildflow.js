'use strict';
// BuildFlow – tilbud og faktura for håndverkere. MLF Digital, privat demo.
// Alt skjer lokalt i nettleseren: ingen konto, ingen server, ingenting sendes.
{
/* ================= Hjelpere ================= */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = x => { const n = Number(String(x ?? '').trim().replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? Math.max(0, Math.min(n, 1e9)) : 0; };
const pad2 = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const todayISO = () => iso(new Date());
const parseISO = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(); };
const fmtDate = d => pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + '.' + d.getFullYear();
const fmtISO = s => fmtDate(parseISO(s));
const r2 = x => Math.round(x * 100) / 100;
const nb2 = n => new Intl.NumberFormat('nb-NO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const nbQ = n => new Intl.NumberFormat('nb-NO', { maximumFractionDigits: 2 }).format(n);
const krDoc = n => nb2(n) + ' kr';
const krShort = n => (Number.isInteger(r2(n)) ? nbQ(n) : nb2(n)) + ' kr';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = o => JSON.parse(JSON.stringify(o));
const validLogo = s => typeof s === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s);
const fileSafe = s => (String(s || 'utkast').replace(/[^\wÆØÅæøå.-]+/g, '-').replace(/^-+|-+$/g, '') || 'utkast');
const reduceMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };

const NO_MVA = 'Leverandøren er ikke registrert i Merverdiavgiftsregisteret. Det beregnes ikke merverdiavgift.';
const TYPES = [['arbeid', 'Arbeid'], ['materiell', 'Materiell'], ['annet', 'Annet']];
const STATUS = [['utkast', 'Utkast'], ['sendt', 'Sendt'], ['akseptert', 'Akseptert'], ['avslatt', 'Avslått']];
const MAX_LINES = 40;
const DEF_VILKAR = 'Tilbudet gjelder arbeidet som er beskrevet over. Endringer og tillegg avtales skriftlig og faktureres etter medgått tid. Betaling 14 dager etter faktura.';
const typeName = t => (TYPES.find(x => x[0] === t) || [, 'Annet'])[1];
const statusName = t => (STATUS.find(x => x[0] === t) || [, 'Utkast'])[1];

// Eksempelmaler. Prisene er eksempler som håndverkeren justerer selv. Arbeid bruker standard timepris.
const BUILTIN = [
  { id: 'b-lader', navn: 'Montering av elbillader', beskrivelse: 'Levering og montering av lader i garasje, med egen kurs fra sikringsskapet.',
    linjer: [['arbeid', 'Arbeid, montering', 6, 'timer', null], ['materiell', 'Ladeboks 22 kW', 1, 'stk', 9990], ['materiell', 'Kabel, vern og festemateriell', 1, 'pakke', 2400], ['annet', 'Kjøring', 1, 'stk', 450]] },
  { id: 'b-skap', navn: 'Nytt sikringsskap', beskrivelse: 'Utskifting av gammelt sikringsskap med automatsikringer og jordfeilbrytere.',
    linjer: [['arbeid', 'Arbeid, demontering og montering', 10, 'timer', null], ['materiell', 'Sikringsskap komplett', 1, 'stk', 8500], ['materiell', 'Jordfeilautomater', 8, 'stk', 650], ['annet', 'Samsvarserklæring og dokumentasjon', 1, 'stk', 1200]] },
  { id: 'b-bad', navn: 'Varmekabler på bad', beskrivelse: 'Varmekabler i gulv med termostat og tilkobling.',
    linjer: [['arbeid', 'Arbeid, legging og tilkobling', 4, 'timer', null], ['materiell', 'Varmekabelmatte', 6, 'm²', 690], ['materiell', 'Termostat med gulvføler', 1, 'stk', 1490]] }
];

/* ================= Bevegelse ================= */
// Tall som teller opp, og myk inntoning når en visning åpnes. Av når brukeren har valgt redusert bevegelse.
const prevVals = {};
function countTo(el, to, fmt, from) {
  const f = fmt === 'pct' ? v => Math.round(v) + ' %' : fmt === 'int' ? v => String(Math.round(v)) : v => krShort(v);
  if (el._raf) cancelAnimationFrame(el._raf);
  if (reduceMotion() || from === to) { el.textContent = f(to); return; }
  const t0 = performance.now(), dur = 800, a = from || 0;
  const step = t => {
    const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3), v = a + (to - a) * e;
    el.textContent = p < 1 ? f(fmt === 'kr' ? Math.round(v) : v) : f(to);
    if (p < 1) el._raf = requestAnimationFrame(step);
  };
  el._raf = requestAnimationFrame(step);
}
function animateCounts(root) {
  root.querySelectorAll('[data-count]').forEach(el => {
    const k = el.dataset.key, to = Number(el.dataset.count);
    countTo(el, to, el.dataset.fmt, prevVals[k] ?? 0); prevVals[k] = to;
  });
}
function reveal(root) {
  if (reduceMotion()) return;
  const els = [...root.querySelectorAll('.bf-head, .kpi, .q-tools, .q-row, .tpl, .sec-title, .bf-form > *, .bf-side > *, .set-col > *, .ed-top')].slice(0, 40);
  els.forEach((el, i) => { el.classList.add('rv'); el.style.setProperty('--d', Math.min(i * 45, 420) + 'ms'); });
  requestAnimationFrame(() => requestAnimationFrame(() => els.forEach(el => el.classList.add('in'))));
  setTimeout(() => els.forEach(el => el.classList.remove('rv', 'in')), 1300);
}

/* ================= Toast og dialog ================= */
let toastTimer;
function toast(msg, action) {
  const t = $('toast'); t.textContent = '';
  const span = document.createElement('span'); span.textContent = msg; t.append(span);
  t.classList.toggle('has-act', !!action);
  if (action) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'toast-act'; b.textContent = action.label;
    b.addEventListener('click', () => { t.classList.remove('visible'); action.fn(); });
    t.append(b);
  }
  t.classList.add('visible'); clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('visible'), action ? 7000 : 2800);
}
function dialog(html, cls = '') { $('bfDlgBody').innerHTML = html; const d = $('bfDlg'); d.className = cls; if (!d.open) d.showModal(); return d; }
function closeDialog() { const d = $('bfDlg'); if (d.open) d.close(); }

/* ================= Nedlasting ================= */
// I Claude-visningen brukes plattformens lagring. Lokalt brukes vanlig nedlasting.
let dlNS = null;
const inClaude = () => { try { return typeof self.claude?.use === 'function'; } catch (e) { return false; } };
if (inClaude()) self.claude.use('downloads').then(n => { dlNS = n; }).catch(() => {});
async function download(name, content, mime) {
  if (/\.csv$/i.test(name) && typeof content === 'string' && content.charCodeAt(0) !== 0xFEFF) content = '\uFEFF' + content; // æøå i Excel
  if (dlNS) {
    try { await dlNS.save({ filename: name, data: content }); return true; }
    catch (e) { const c = e && e.code; toast(c === 'declined' ? 'Nedlastingen ble avbrutt' : c === 'rate_limited' ? 'Vent litt og prøv igjen' : 'Filen kunne ikke lagres her'); return false; }
  }
  if (inClaude()) { toast('Nedlasting er ikke tilgjengelig i denne visningen'); return false; }
  const blob = new Blob([content], { type: mime || 'application/octet-stream' }); const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return true;
}

/* ================= Data ================= */
const KEY = 'mlf-buildflow-v3', OLD = 'mlf-buildflow-v2';
const year = new Date().getFullYear();
const defSettings = () => ({
  firma: { navn: 'Ditt firma', orgnr: '', tlf: '', epost: '', adresse: '' },
  logo: '', logoW: 0, logoH: 0, mva: false,
  timepris: 650, paslag: 15, paslagPa: 'materiell', gyldig: 14, vilkar: DEF_VILKAR,
  prefiks: 'T-' + year + '-', neste: 1,
  konto: '', forfall: 14, fprefiks: 'F-' + year + '-', fneste: 1, oppsett: false, as: false
});
const cleanLine = l => ({
  type: TYPES.some(t => t[0] === l?.type) ? l.type : 'annet',
  tekst: String(l?.tekst ?? '').slice(0, 160), antall: l?.antall ?? '', enhet: String(l?.enhet ?? '').slice(0, 12), pris: l?.pris ?? ''
});
function cleanParts(o) { // kunde, prosjekt, linjer og pris – brukt både i tilbud og i fakturaens øyeblikksbilde
  const kunde = Object.assign({ navn: '', adresse: '', epost: '', tlf: '' }, o?.kunde || {});
  for (const k of ['navn', 'adresse', 'epost', 'tlf']) kunde[k] = String(kunde[k] ?? '').slice(0, 100);
  const prosjekt = { tittel: String(o?.prosjekt?.tittel ?? '').slice(0, 100), beskrivelse: String(o?.prosjekt?.beskrivelse ?? '').slice(0, 600) };
  return { kunde, prosjekt, linjer: Array.isArray(o?.linjer) ? o.linjer.slice(0, MAX_LINES).map(cleanLine) : [], paslag: o?.paslag ?? 0, paslagPa: o?.paslagPa === 'alle' ? 'alle' : 'materiell', rabatt: o?.rabatt ?? 0, mva: !!o?.mva };
}
function cleanInvoice(f) {
  if (!f || typeof f !== 'object' || !f.nr) return null;
  return {
    nr: String(f.nr).slice(0, 30), dato: /^\d{4}-\d{2}-\d{2}$/.test(f.dato) ? f.dato : todayISO(), forfall: /^\d{4}-\d{2}-\d{2}$/.test(f.forfall) ? f.forfall : todayISO(),
    levert: /^\d{4}-\d{2}-\d{2}$/.test(f.levert) ? f.levert : (/^\d{4}-\d{2}-\d{2}$/.test(f.dato) ? f.dato : todayISO()),
    status: f.status === 'betalt' ? 'betalt' : 'ubetalt', betalt: /^\d{4}-\d{2}-\d{2}$/.test(f.betalt) ? f.betalt : null, snap: cleanParts(f.snap || {})
  };
}
function cleanQuote(q, s) {
  const parts = cleanParts({ ...q, paslag: q?.paslag ?? s.paslag, paslagPa: q?.paslagPa ?? s.paslagPa, mva: typeof q?.mva === 'boolean' ? q.mva : s.mva });
  if (!parts.linjer.length) parts.linjer = [cleanLine({ type: 'arbeid', tekst: 'Arbeid', antall: 1, enhet: 'timer', pris: s.timepris })];
  return {
    id: typeof q?.id === 'string' ? q.id : uid(), nr: String(q?.nr ?? '').slice(0, 30) || s.prefiks + '001',
    status: STATUS.some(x => x[0] === q?.status) ? q.status : 'utkast',
    opprettet: Number(q?.opprettet) || Date.now(), endret: Number(q?.endret) || Date.now(),
    dato: /^\d{4}-\d{2}-\d{2}$/.test(q?.dato) ? q.dato : todayISO(), gyldig: q?.gyldig ?? s.gyldig,
    ...parts, vilkar: String(q?.vilkar ?? s.vilkar).slice(0, 1200), eksempel: !!q?.eksempel, faktura: cleanInvoice(q?.faktura)
  };
}
function cleanDb(d) {
  const s = Object.assign(defSettings(), d?.settings || {});
  s.firma = Object.assign(defSettings().firma, d?.settings?.firma || {});
  for (const k of Object.keys(s.firma)) s.firma[k] = String(s.firma[k] ?? '').slice(0, 100);
  if (!validLogo(s.logo) || !(s.logoW > 0) || !(s.logoH > 0)) { s.logo = ''; s.logoW = 0; s.logoH = 0; }
  s.mva = !!s.mva; s.as = !!s.as; s.paslagPa = s.paslagPa === 'alle' ? 'alle' : 'materiell';
  s.prefiks = String(s.prefiks ?? '').slice(0, 20); s.neste = Math.max(1, Math.round(num(s.neste)) || 1); s.vilkar = String(s.vilkar ?? '').slice(0, 1200);
  s.fprefiks = String(s.fprefiks ?? '').slice(0, 20); s.fneste = Math.max(1, Math.round(num(s.fneste)) || 1);
  s.konto = String(s.konto ?? '').replace(/[^\d .]/g, '').slice(0, 20);
  s.oppsett = typeof d?.settings?.oppsett === 'boolean' ? d.settings.oppsett : (!!d?.settings && s.firma.navn !== 'Ditt firma');
  const tilbud = (Array.isArray(d?.tilbud) ? d.tilbud : []).slice(0, 2000).map(q => cleanQuote(q, s));
  const maler = (Array.isArray(d?.maler) ? d.maler : []).slice(0, 200).map(m => ({ id: typeof m?.id === 'string' ? m.id : uid(), navn: String(m?.navn ?? 'Mal').slice(0, 80), beskrivelse: String(m?.beskrivelse ?? '').slice(0, 300), linjer: (Array.isArray(m?.linjer) ? m.linjer : []).slice(0, MAX_LINES).map(cleanLine) }));
  return { v: 3, settings: s, tilbud, maler, aktiv: typeof d?.aktiv === 'string' ? d.aktiv : null };
}
function exampleQuote(s) {
  return cleanQuote({
    nr: s.prefiks + '001', eksempel: true,
    kunde: { navn: 'Eksempelkunde', adresse: 'Eksempelveien 1, 3660 Rjukan' },
    prosjekt: { tittel: 'Montering av elbillader', beskrivelse: 'Levering og montering av lader i garasje, inkludert ny kurs fra sikringsskapet.' },
    linjer: [{ type: 'arbeid', tekst: 'Arbeid, montør', antall: 8, enhet: 'timer', pris: s.timepris }, { type: 'materiell', tekst: 'Materialer', antall: 1, enhet: 'pakke', pris: 3200 }]
  }, s);
}
function loadDb() {
  try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && d.v === 3) return cleanDb(d); } catch (e) {}
  const db = cleanDb({});
  try { // Ta med et utkast fra versjon 2 hvis det finnes
    const o = JSON.parse(localStorage.getItem(OLD) || 'null');
    if (o && Array.isArray(o.linjer)) {
      Object.assign(db.settings.firma, o.firma || {});
      if (validLogo(o.logo)) Object.assign(db.settings, { logo: o.logo, logoW: o.logoW, logoH: o.logoH });
      Object.assign(db.settings, { mva: !!o.mva, paslag: o.paslag ?? 15, paslagPa: o.paslagPa === 'alle' ? 'alle' : 'materiell', vilkar: o.vilkar || DEF_VILKAR, oppsett: db.settings.firma.navn !== 'Ditt firma' });
      db.tilbud.push(cleanQuote({ nr: o.nr, dato: o.dato, gyldig: o.gyldig, kunde: o.kunde, prosjekt: o.prosjekt, linjer: o.linjer, paslag: o.paslag, paslagPa: o.paslagPa, mva: o.mva, vilkar: o.vilkar }, db.settings));
    }
  } catch (e) {}
  if (!db.tilbud.length) db.tilbud.push(exampleQuote(db.settings));
  db.settings.neste = Math.max(db.settings.neste, db.tilbud.length + 1);
  return db;
}
let db = loadDb();
let saveTimer;
function save(now) {
  const ind = $('savedInd'); if (ind) { ind.textContent = 'Lagrer …'; ind.classList.add('busy'); }
  clearTimeout(saveTimer);
  const run = () => {
    let ok = true;
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { ok = false; }
    const i = $('savedInd'); if (i) { i.textContent = ok ? 'Lagret' : 'Ikke lagret'; i.classList.remove('busy'); }
  };
  if (now) run(); else saveTimer = setTimeout(run, 300);
}
const current = () => db.tilbud.find(q => q.id === db.aktiv) || null;
const touch = q => { if (q) { q.endret = Date.now(); q.eksempel = false; } };

function nextNr() {
  const s = db.settings; let n = s.neste, nr;
  do { nr = s.prefiks + String(n).padStart(3, '0'); n++; } while (db.tilbud.some(q => q.nr === nr));
  s.neste = n; return nr;
}
function nextInvoiceNr() {
  const s = db.settings; let n = s.fneste, nr;
  do { nr = s.fprefiks + String(n).padStart(3, '0'); n++; } while (db.tilbud.some(q => q.faktura && q.faktura.nr === nr));
  s.fneste = n; return nr;
}
function newQuote(fromTpl) {
  const s = db.settings;
  const q = cleanQuote({ nr: nextNr(), gyldig: s.gyldig, paslag: s.paslag, paslagPa: s.paslagPa, mva: s.mva, vilkar: s.vilkar }, s);
  if (fromTpl) {
    q.prosjekt.tittel = fromTpl.navn; q.prosjekt.beskrivelse = fromTpl.beskrivelse || '';
    q.linjer = fromTpl.linjer.map(l => Array.isArray(l) ? cleanLine({ type: l[0], tekst: l[1], antall: l[2], enhet: l[3], pris: l[4] == null ? s.timepris : l[4] }) : cleanLine(l));
  }
  db.tilbud.unshift(q); db.aktiv = q.id; save(); return q;
}
function duplicate(q) {
  const c = clone(q); c.id = uid(); c.nr = nextNr(); c.status = 'utkast'; c.dato = todayISO(); c.opprettet = c.endret = Date.now(); c.eksempel = false; c.faktura = null;
  db.tilbud.unshift(c); db.aktiv = c.id; save(); return c;
}
function makeInvoice(q) {
  const s = db.settings, f = new Date(); f.setDate(f.getDate() + Math.max(0, Math.round(num(s.forfall))));
  q.faktura = { nr: nextInvoiceNr(), dato: todayISO(), levert: todayISO(), forfall: iso(f), status: 'ubetalt', betalt: null,
    snap: clone({ kunde: q.kunde, prosjekt: q.prosjekt, linjer: q.linjer, paslag: q.paslag, paslagPa: q.paslagPa, rabatt: q.rabatt, mva: q.mva }) };
  if (q.status !== 'akseptert') q.status = 'akseptert';
  touch(q); save(); return q.faktura;
}
// Fakturaen bruker et øyeblikksbilde fra da den ble laget, så senere endringer i tilbudet ikke endrer den.
const invQuote = q => ({ ...q.faktura.snap, nr: q.nr, dato: q.faktura.dato, gyldig: 0, vilkar: '' });

/* ================= Beregning ================= */
function calc(q) {
  const m = Math.min(num(q.paslag), 1000) / 100;
  const rows = q.linjer.map(l => {
    const a = num(l.antall), p = num(l.pris), med = q.paslagPa === 'alle' || l.type === 'materiell';
    const enh = r2(p * (med ? 1 + m : 1));
    return { type: l.type, tekst: String(l.tekst || ''), enhet: String(l.enhet || ''), a, p, enh, kost: r2(a * p), sum: r2(a * enh) };
  });
  const sum = k => r2(rows.reduce((t, r) => t + r[k], 0));
  const by = t => r2(rows.filter(r => r.type === t).reduce((x, r) => x + r.sum, 0));
  const brutto = sum('sum'), kost = sum('kost');
  const rabattPst = Math.min(num(q.rabatt), 100), rabatt = r2(brutto * rabattPst / 100);
  const netto = r2(brutto - rabatt), mva = q.mva ? r2(netto * 0.25) : 0;
  return { rows, brutto, kost, paslag: r2(brutto - kost), rabattPst, rabatt, netto, mva, total: r2(netto + mva), arbeid: by('arbeid'), materiell: by('materiell'), annet: by('annet') };
}
const invTotal = q => q.faktura ? calc(invQuote(q)).total : 0;
const isOverdue = f => f && f.status === 'ubetalt' && parseISO(f.forfall) < parseISO(todayISO());
const datesOf = q => { const d = parseISO(q.dato), g = new Date(d); g.setDate(g.getDate() + Math.max(0, Math.round(num(q.gyldig)))); return { d, g }; };
const orgLine = (s, mva) => s.firma.orgnr ? (s.as ? 'Foretaksregisteret ' : 'Org.nr ') + s.firma.orgnr + (mva ? ' MVA' : '') : '';
const fraLines = (s, mva) => { const F = s.firma; return [F.adresse, orgLine(s, mva), F.tlf ? 'Tlf ' + F.tlf : '', F.epost].filter(Boolean); };
const tilLines = q => [q.kunde.adresse, q.kunde.tlf ? 'Tlf ' + q.kunde.tlf : '', q.kunde.epost].filter(Boolean);

/* ================= Ruting ================= */
const VIEWS = ['tilbud', 'rediger', 'maler', 'innstillinger'];
let view = 'tilbud', filter = 'alle', query = '', previewKind = 'tilbud';
function route() {
  const h = location.hash.slice(1);
  view = VIEWS.includes(h) ? h : 'tilbud';
  if (view === 'rediger' && !current()) { const first = db.tilbud[0]; if (first) db.aktiv = first.id; else view = 'tilbud'; }
  render();
}
function go(v) { if (location.hash === '#' + v) route(); else location.hash = v; }
function render() {
  document.querySelectorAll('[data-tab]').forEach(a => { if (a.dataset.tab === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  document.querySelectorAll('[data-tab="rediger"]').forEach(a => a.classList.toggle('off', !current()));
  const v = $('view');
  if (view === 'rediger') renderEditor(v); else if (view === 'maler') renderMaler(v); else if (view === 'innstillinger') renderSettings(v); else renderList(v);
  window.scrollTo(0, 0);
  reveal(v); animateCounts(v);
}

/* ================= Felt-hjelpere ================= */
const rootOf = p => p[0] === 'q' ? current() : db.settings;
const getPath = p => p.split('.').slice(1).reduce((o, k) => o?.[k], rootOf(p));
const setPath = (p, v) => { const ks = p.split('.').slice(1), last = ks.pop(); const o = ks.reduce((x, k) => x[k], rootOf(p)); if (o) o[last] = v; };
const fid = p => 'bf-' + p.replace(/\./g, '-');
function fld(label, path, type = 'text', extra = '') {
  return '<label class="field" for="' + fid(path) + '">' + label + '<input id="' + fid(path) + '" data-f="' + path + '" type="' + type + '" value="' + esc(getPath(path)) + '" ' + extra + '></label>';
}
function area(label, path, max) {
  return '<label class="field" for="' + fid(path) + '">' + label + '<textarea id="' + fid(path) + '" data-f="' + path + '" maxlength="' + max + '">' + esc(getPath(path)) + '</textarea></label>';
}
const sec = (title, body, cls = '') => '<section class="bf-sec ' + cls + '"><h3>' + title + '</h3>' + body + '</section>';
const statusSelect = (q, cls, attrs) => '<select class="' + cls + ' s-' + q.status + '" ' + attrs + '>' + STATUS.map(([v, t]) => '<option value="' + v + '"' + (q.status === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>';
const sw = (path, on, label, helpId, help) => '<label class="bf-switch" for="' + fid(path) + '"><input id="' + fid(path) + '" type="checkbox" data-f="' + path + '"' + (on ? ' checked' : '') + '><span>' + label + '</span></label><p class="bf-help" id="' + helpId + '">' + help + '</p>';
const mvaHelp = on => on ? '25 % mva legges på, og org.nr vises med «MVA».' : 'Ikke mva-registrert: tilbudet viser ingen mva. Du må registrere deg når salget passerer 50 000 kr i løpet av 12 måneder.';
const countEl = (key, val, fmt) => '<b data-count="' + val + '" data-key="' + key + '" data-fmt="' + fmt + '">' + (fmt === 'pct' ? Math.round(val) + ' %' : fmt === 'int' ? Math.round(val) : krShort(val)) + '</b>';
const invBadge = f => f ? '<span class="q-inv ' + (f.status === 'betalt' ? 'paid' : isOverdue(f) ? 'late' : 'due') + '">' + esc(f.nr) + ' · ' + (f.status === 'betalt' ? 'Betalt' : isOverdue(f) ? 'Forfalt' : 'Til gode') + '</span>' : '';

/* ================= Visning: oversikt ================= */
function renderList(v) {
  const all = db.tilbud, by = k => all.filter(q => q.status === k);
  const val = list => r2(list.reduce((t, q) => t + calc(q).total, 0));
  const open = [...by('utkast'), ...by('sendt')], acc = by('akseptert'), dec = acc.length + by('avslatt').length;
  const due = all.filter(q => q.faktura && q.faktura.status === 'ubetalt'), late = due.filter(q => isOverdue(q.faktura));
  const paid = all.filter(q => q.faktura && q.faktura.status === 'betalt' && parseISO(q.faktura.betalt || q.faktura.dato).getFullYear() === year);
  const sumInv = list => r2(list.reduce((t, q) => t + invTotal(q), 0));
  const counts = { alle: all.length, tilgode: due.length }; STATUS.forEach(([k]) => counts[k] = by(k).length);
  v.innerHTML =
    '<div class="bf-head"><div><div class="eyebrow"><span class="dot gold"></span> Oversikt</div><h1>Dine <em class="gold-text">tilbud</em></h1><p>Lag tilbud, følg dem opp, fakturer og se hva som er betalt. Alt ligger i denne nettleseren – ta sikkerhetskopi under Innstillinger.</p></div>' +
    '<div class="actions head-acts" style="margin:0"><a class="btn ghost" href="#maler">Fra mal</a><button type="button" class="btn primary pil" data-a="new">Nytt tilbud</button></div></div>' +
    '<div class="kpis">' +
    '<div class="kpi gold"><small>Åpne tilbud</small>' + countEl('k-open', val(open), 'kr') + '<span>' + open.length + ' utkast og sendt</span></div>' +
    '<div class="kpi"><small>Akseptert</small>' + countEl('k-acc', val(acc), 'kr') + '<span>' + acc.length + ' tilbud' + (dec ? ' · treff ' + Math.round(acc.length / dec * 100) + ' %' : '') + '</span></div>' +
    '<div class="kpi' + (late.length ? ' warn' : '') + '"><small>Til gode</small>' + countEl('k-due', sumInv(due), 'kr') + '<span>' + (due.length ? due.length + ' faktura' + (due.length > 1 ? 'er' : '') + (late.length ? ' · ' + late.length + ' forfalt' : '') : 'Ingen ubetalte fakturaer') + '</span></div>' +
    '<div class="kpi paid"><small>Betalt i ' + year + '</small>' + countEl('k-paid', sumInv(paid), 'kr') + '<span>' + paid.length + ' faktura' + (paid.length === 1 ? '' : 'er') + '</span></div></div>' +
    '<div class="q-tools"><div class="q-filters" role="group" aria-label="Filtrer">' +
    [['alle', 'Alle'], ...STATUS, ['tilgode', 'Til gode']].map(([k, t]) => '<button type="button" class="filter' + (filter === k ? ' active' : '') + '" aria-pressed="' + (filter === k) + '" data-a="filter" data-k="' + k + '">' + t + '<i>' + counts[k] + '</i></button>').join('') +
    '</div><label class="search"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><input type="search" id="bfSearch" placeholder="Søk på kunde, prosjekt eller nr." value="' + esc(query) + '" aria-label="Søk i tilbud"></label></div>' +
    '<div class="q-list" id="bfList"></div>';
  renderRows();
}
function renderRows() {
  const box = $('bfList'); if (!box) return;
  const q = query.trim().toLowerCase();
  const list = db.tilbud.filter(t => (filter === 'alle' || (filter === 'tilgode' ? t.faktura && t.faktura.status === 'ubetalt' : t.status === filter)) && (!q || [t.nr, t.faktura?.nr, t.kunde.navn, t.prosjekt.tittel, t.kunde.adresse].join(' ').toLowerCase().includes(q))).sort((a, b) => b.endret - a.endret);
  if (!db.tilbud.length) { box.innerHTML = '<div class="q-empty"><h3>Ingen tilbud ennå</h3><p>Start med et tomt tilbud, eller bruk en mal.</p><div class="actions"><button type="button" class="btn primary pil" data-a="new">Nytt tilbud</button><a class="btn ghost" href="#maler">Se malene</a></div></div>'; return; }
  if (!list.length) { box.innerHTML = '<div class="q-empty"><h3>Ingen treff</h3><p>Prøv et annet søk eller velg «Alle».</p></div>'; return; }
  box.innerHTML = list.map(t => {
    const c = calc(t);
    return '<article class="q-row">' +
      '<button type="button" class="q-main" data-a="open" data-id="' + t.id + '"><span class="q-nr">' + esc(t.nr) + '</span><span class="q-kunde">' + esc(t.kunde.navn || 'Uten kunde') + (t.eksempel ? '<span class="q-ex">EKSEMPEL</span>' : '') + '</span><span class="q-prosjekt">' + esc(t.prosjekt.tittel || 'Uten prosjektnavn') + invBadge(t.faktura) + '</span></button>' +
      '<span class="q-date">' + fmtISO(t.dato) + '</span>' +
      '<span class="q-sum">' + krDoc(c.total) + '</span>' +
      statusSelect(t, 'q-status', 'data-a="status" data-id="' + t.id + '" aria-label="Status for ' + esc(t.nr) + '"') +
      '<div class="q-acts"><button type="button" class="card-btn" data-a="dup" data-id="' + t.id + '">Dupliser</button><button type="button" class="card-btn" data-a="pdf" data-id="' + t.id + '">PDF</button><button type="button" class="card-btn" data-a="del" data-id="' + t.id + '" aria-label="Slett ' + esc(t.nr) + '">Slett</button></div>' +
      '</article>';
  }).join('');
}

/* ================= Visning: editor ================= */
function linesHTML(q) {
  return '<div class="bf-lhead" aria-hidden="true"><span>Type</span><span>Beskrivelse</span><span>Antall</span><span>Enhet</span><span>Pris (kr)</span><span></span></div>' +
    q.linjer.map((l, i) => {
      const a = ' data-l="' + i + '" ';
      return '<div class="bf-line">' +
        '<select class="bf-ty"' + a + 'data-k="type" aria-label="Type, linje ' + (i + 1) + '">' + TYPES.map(([v, t]) => '<option value="' + v + '"' + (l.type === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>' +
        '<label class="bf-c bf-tx"><span>Beskrivelse</span><input' + a + 'data-k="tekst" value="' + esc(l.tekst) + '" placeholder="Hva gjelder linjen?" maxlength="160" aria-label="Beskrivelse, linje ' + (i + 1) + '"></label>' +
        '<label class="bf-c bf-an"><span>Antall</span><input' + a + 'data-k="antall" type="number" min="0" step="any" inputmode="decimal" value="' + esc(l.antall) + '" aria-label="Antall, linje ' + (i + 1) + '"></label>' +
        '<label class="bf-c bf-en"><span>Enhet</span><input' + a + 'data-k="enhet" value="' + esc(l.enhet) + '" placeholder="stk" maxlength="12" aria-label="Enhet, linje ' + (i + 1) + '"></label>' +
        '<label class="bf-c bf-pr"><span>Pris (kr)</span><input' + a + 'data-k="pris" type="number" min="0" step="any" inputmode="decimal" value="' + esc(l.pris) + '" aria-label="Pris per enhet, linje ' + (i + 1) + '"></label>' +
        '<button type="button" class="bf-del" data-a="del-line" data-i="' + i + '" aria-label="Fjern linje ' + (i + 1) + '"' + (q.linjer.length < 2 ? ' disabled' : '') + '>×</button></div>';
    }).join('');
}
const allTemplates = () => [...BUILTIN.map(t => ({ ...t, innebygd: true })), ...db.maler];
let lastEd = { id: null, total: 0 };
function renderEditor(v) {
  const q = current(), s = db.settings;
  previewKind = 'tilbud';
  v.innerHTML =
    '<div class="ed-top"><a class="textlink" href="#tilbud">← Alle tilbud</a><div class="ed-id"><div class="eyebrow">Tilbud</div><h1>' + esc(q.nr) + (q.kunde.navn ? ' <em class="gold-text">· ' + esc(q.kunde.navn) + '</em>' : '') + '</h1></div>' +
    '<label class="ed-status" for="bf-q-status">Status ' + statusSelect(q, 'q-status', 'id="bf-q-status" data-f="q.status"') + '</label><span class="saved" id="savedInd" aria-live="polite">Lagret</span></div>' +
    '<div class="bf" id="bf"><div class="bf-form">' +
    '<div class="ed-fra">' + (s.logo ? '<img src="' + s.logo + '" alt="Din logo">' : '') + '<span>Fra <b>' + esc(s.firma.navn || 'Ditt firma') + '</b>' + (s.firma.orgnr ? ' · org.nr ' + esc(s.firma.orgnr) : '') + '</span><a class="textlink" href="#innstillinger">Firma og logo</a></div>' +
    (q.eksempel ? '<div class="note bf-note">Dette er et eksempel. Bytt ut med en ekte kunde, eller lag et nytt tilbud.</div>' : '') +
    (q.faktura ? '<div class="note bf-note">Fakturert som ' + esc(q.faktura.nr) + '. Endringer her endrer ikke fakturaen.</div>' : '') +
    sec('Kunde',
      '<div class="bf-two">' + fld('Navn', 'q.kunde.navn', 'text', 'maxlength="100" autocomplete="off" list="bfKunder"') + fld('Adresse', 'q.kunde.adresse', 'text', 'maxlength="100"') + '</div>' +
      '<div class="bf-two">' + fld('E-post', 'q.kunde.epost', 'email', 'maxlength="100" autocomplete="off"') + fld('Telefon', 'q.kunde.tlf', 'tel', 'maxlength="20" autocomplete="off"') + '</div>' +
      '<datalist id="bfKunder">' + [...new Set(db.tilbud.map(t => t.kunde.navn).filter(Boolean))].slice(0, 100).map(n => '<option value="' + esc(n) + '"></option>').join('') + '</datalist>') +
    sec('Prosjekt',
      fld('Prosjekt', 'q.prosjekt.tittel', 'text', 'maxlength="100"') + area('Kort beskrivelse', 'q.prosjekt.beskrivelse', 600) +
      '<div class="bf-three">' + fld('Tilbudsnr.', 'q.nr', 'text', 'maxlength="30"') + fld('Dato', 'q.dato', 'date') + fld('Gyldig (dager)', 'q.gyldig', 'number', 'min="0" max="365" inputmode="numeric"') + '</div>') +
    sec('Linjer',
      '<div id="bfLines">' + linesHTML(q) + '</div>' +
      '<div class="bf-add"><button type="button" class="card-btn" data-a="add" data-type="arbeid">+ Arbeid</button><button type="button" class="card-btn" data-a="add" data-type="materiell">+ Materiell</button><button type="button" class="card-btn" data-a="add" data-type="annet">+ Annet</button></div>' +
      '<div class="bf-tpl"><label for="bfTplPick" class="bf-help" style="margin:0">Legg til linjer fra mal</label><select id="bfTplPick"><option value="">Velg mal …</option>' + allTemplates().map(t => '<option value="' + esc(t.id) + '">' + esc(t.navn) + '</option>').join('') + '</select></div>') +
    sec('Pris',
      '<div class="bf-three">' + fld('Påslag (%)', 'q.paslag', 'number', 'min="0" max="1000" step="any" inputmode="decimal"') +
      '<label class="field" for="bf-q-paslagPa">Påslag gjelder<select id="bf-q-paslagPa" data-f="q.paslagPa"><option value="materiell"' + (q.paslagPa === 'materiell' ? ' selected' : '') + '>Bare materiell</option><option value="alle"' + (q.paslagPa === 'alle' ? ' selected' : '') + '>Alle linjer</option></select></label>' +
      fld('Rabatt (%)', 'q.rabatt', 'number', 'min="0" max="100" step="any" inputmode="decimal"') + '</div>' +
      '<p class="bf-help">Påslaget ligger inne i prisene. Kunden ser ikke kostprisen din. Rabatt vises som egen linje.</p>' +
      sw('q.mva', q.mva, 'Mva på dette tilbudet', 'bfMvaHelp', mvaHelp(q.mva))) +
    sec('Vilkår', area('Tekst nederst på tilbudet', 'q.vilkar', 1200)) +
    '</div>' +
    '<div class="bf-side" id="bfSide"><div class="box bf-calc" id="bfCalc" aria-live="polite"></div>' +
    '<div id="bfInv"></div>' +
    '<div class="bf-actions"><button type="button" class="btn primary pil" data-a="pdf-cur">Last ned PDF</button><button type="button" class="btn ghost" data-a="mail">Kopier e-posttekst</button></div>' +
    '<div class="bf-more2"><button type="button" class="card-btn" data-a="csv">Kalkyle (CSV)</button><button type="button" class="card-btn" data-a="dup-cur">Dupliser</button><button type="button" class="card-btn" data-a="savetpl">Lagre som mal</button><button type="button" class="card-btn" data-a="del-cur">Slett</button></div>' +
    '<div id="bfSeg"></div>' +
    '<div class="bf-paperwrap"><div class="bf-paper" id="bfPaper" aria-label="Forhåndsvisning"></div></div></div>' +
    '<div class="bf-bar"><div><small id="bfBarLabel">Å betale</small><strong id="bfBarTotal"></strong></div><button type="button" class="btn ghost" data-a="see">Se tilbud</button><button type="button" class="btn primary" data-a="pdf-cur">PDF</button></div>' +
    '</div>';
  lastEd = { id: q.id, total: lastEd.id === q.id ? lastEd.total : 0 };
  updateEditor();
}
function invBoxHTML(q) {
  if (q.faktura) {
    const f = q.faktura, tot = invTotal(q), paidF = f.status === 'betalt', late = isOverdue(f);
    return '<div class="box inv ' + (paidF ? 'is-paid' : late ? 'is-late' : '') + '"><div class="inv-h"><div><small>Faktura</small><b>' + esc(f.nr) + '</b></div><span class="q-inv ' + (paidF ? 'paid' : late ? 'late' : 'due') + '">' + (paidF ? 'Betalt ' + fmtISO(f.betalt || f.dato) : late ? 'Forfalt' : 'Til gode') + '</span></div>' +
      '<p class="inv-sum">' + krDoc(tot) + '</p><p class="muted inv-meta">Fakturadato ' + fmtISO(f.dato) + ' · Forfall ' + fmtISO(f.forfall) + (db.settings.konto ? '' : ' · <a class="textlink" href="#innstillinger">Legg inn kontonummer</a>') + '</p>' +
      '<label class="field inv-lev" for="bf-q-faktura-levert">Arbeidet levert / utført<input id="bf-q-faktura-levert" type="date" data-f="q.faktura.levert" value="' + esc(f.levert || f.dato) + '"></label>' +
      '<div class="actions"><button type="button" class="btn primary pil" data-a="inv-pdf">Faktura-PDF</button><button type="button" class="btn ghost" data-a="inv-paid">' + (paidF ? 'Merk som ubetalt' : 'Merk som betalt') + '</button></div>' +
      '<div class="inv-links"><button type="button" class="textlink" data-a="inv-mail">E-posttekst for faktura</button><button type="button" class="textlink" data-a="inv-del">Slett faktura</button></div>' +
      '<p class="bf-help inv-note">PDF-fakturaen passer for privatkunder. Fra 1. januar 2027 skal faktura til bedrifter som kan ta imot e-faktura sendes som EHF – bruk regnskapsprogrammet ditt til dem.</p></div>';
  }
  if (q.status === 'akseptert') return '<div class="box inv ready"><div class="inv-h"><div><small>Akseptert</small><b>Klar for faktura</b></div></div><p class="muted inv-meta">Fakturaen får nummer, forfall og kontonummer fra Innstillinger. PDF-faktura passer for privatkunder.</p><div class="actions"><button type="button" class="btn primary pil" data-a="inv-make">Lag faktura</button></div></div>';
  return '';
}
function updateEditor() {
  const q = current(); if (!q || !$('bfCalc')) return;
  const c = calc(q), payLabel = 'Å betale' + (q.mva ? ' inkl. mva' : '');
  const parts = [['Arbeid', c.arbeid], ['Materiell', c.materiell], ['Annet', c.annet]].filter(p => p[1] > 0).map(p => p[0] + ' ' + krShort(p[1]));
  if (c.rabatt > 0) parts.push('Rabatt −' + krShort(c.rabatt));
  if (q.mva) parts.push('Mva ' + krShort(c.mva));
  $('bfCalc').innerHTML = '<div class="metric-label">' + payLabel + '</div><div class="metric" id="bfTotal">' + krShort(c.total) + '</div>' +
    '<p class="muted bf-parts">' + (parts.join(' · ') || 'Legg inn linjer for å se summen') + '</p>' +
    '<div class="bf-intern"><span>Din kostpris <b>' + krShort(c.kost) + '</b></span><span>Påslag <b>' + krShort(c.paslag) + '</b></span>' + (c.rabatt > 0 ? '<span>Rabatt <b>−' + krShort(c.rabatt) + '</b></span>' : '') + '</div>' +
    '<small class="bf-help">Kostpris og påslag vises ikke for kunden.' + (q.mva ? '' : ' Ikke mva-registrert.') + '</small>';
  countTo($('bfTotal'), c.total, 'kr', lastEd.total); lastEd.total = c.total;
  const ik = JSON.stringify([q.faktura?.nr, q.faktura?.status, q.faktura?.betalt, q.status, !!db.settings.konto]);
  if ($('bfInv').dataset.k !== ik) { $('bfInv').innerHTML = invBoxHTML(q); $('bfInv').dataset.k = ik; }
  if (!q.faktura) previewKind = 'tilbud';
  $('bfSeg').innerHTML = q.faktura ? '<div class="seg" role="group" aria-label="Forhåndsvisning"><button type="button" data-a="pv" data-k="tilbud" aria-pressed="' + (previewKind === 'tilbud') + '">Tilbud</button><button type="button" data-a="pv" data-k="faktura" aria-pressed="' + (previewKind === 'faktura') + '">Faktura</button></div>' : '';
  $('bfPaper').innerHTML = previewKind === 'faktura' && q.faktura ? paperHTML(invQuote(q), calc(invQuote(q)), q.faktura) : paperHTML(q, c);
  $('bfBarLabel').textContent = payLabel; $('bfBarTotal').textContent = krShort(c.total);
}
function paperHTML(q, c, inv) {
  const s = db.settings, F = s.firma, K = q.kunde, P = q.prosjekt, { d, g } = datesOf(q);
  const meta = inv ? ['Fakturanr. ' + inv.nr, 'Fakturadato ' + fmtISO(inv.dato), 'Levert ' + fmtISO(inv.levert || inv.dato), 'Forfall ' + fmtISO(inv.forfall), 'Tilbud ' + q.nr] : ['Nr. ' + q.nr, 'Dato ' + fmtDate(d), 'Gyldig til ' + fmtDate(g)];
  return '<div class="bf-ph"><div class="bf-brand">' + (s.logo ? '<img src="' + s.logo + '" alt="Logo">' : '<strong>' + esc(F.navn || 'Ditt firma') + '</strong>') + '</div>' +
    '<div class="bf-doc"><b>' + (inv ? 'FAKTURA' : 'TILBUD') + '</b>' + meta.map(m => '<span>' + esc(m) + '</span>').join('') + '</div></div><i class="bf-gold"></i>' +
    '<div class="bf-parties"><div><small>Fra</small><strong>' + esc(F.navn) + '</strong>' + fraLines(s, q.mva).map(x => '<span>' + esc(x) + '</span>').join('') + '</div>' +
    '<div><small>Til</small><strong>' + esc(K.navn) + '</strong>' + tilLines(q).map(x => '<span>' + esc(x) + '</span>').join('') + '</div></div>' +
    (P.tittel ? '<h4>' + esc(P.tittel) + '</h4>' : '') + (P.beskrivelse ? '<p class="bf-desc">' + esc(P.beskrivelse) + '</p>' : '') +
    '<div class="bf-tw"><table><thead><tr><th>Beskrivelse</th><th class="r">Antall</th><th class="bf-ec">Enhet</th><th class="r">Pris</th><th class="r">Beløp</th></tr></thead><tbody>' +
    c.rows.map(r => '<tr><td>' + esc(r.tekst || '–') + '</td><td class="r">' + nbQ(r.a) + (r.enhet ? '<span class="bf-u"> ' + esc(r.enhet) + '</span>' : '') + '</td><td class="bf-ec">' + esc(r.enhet) + '</td><td class="r">' + nb2(r.enh) + '</td><td class="r">' + nb2(r.sum) + '</td></tr>').join('') +
    '</tbody></table></div><div class="bf-tot">' +
    (c.rabatt > 0 ? '<div><span>Sum</span><span>' + krDoc(c.brutto) + '</span></div><div><span>Rabatt ' + nbQ(c.rabattPst) + ' %</span><span>−' + krDoc(c.rabatt) + '</span></div>' : '') +
    (q.mva ? '<div><span>Sum eks. mva</span><span>' + krDoc(c.netto) + '</span></div><div><span>Mva 25 %</span><span>' + krDoc(c.mva) + '</span></div>' : '') +
    '<div class="bf-pay"><span>Å betale' + (q.mva ? ' inkl. mva' : '') + '</span><span>' + krDoc(c.total) + '</span></div></div>' +
    (q.mva ? '' : '<p class="bf-small">' + NO_MVA + '</p>') +
    (inv
      ? '<div class="bf-payinfo"><b>Betaling</b><div><span>Beløp</span><span>' + krDoc(c.total) + '</span></div><div><span>Kontonummer</span><span>' + (s.konto ? esc(s.konto) : '<em>Legg inn under Innstillinger</em>') + '</span></div><div><span>Forfall</span><span>' + fmtISO(inv.forfall) + '</span></div><p>Merk betalingen med fakturanummer ' + esc(inv.nr) + '.</p></div>'
      : (q.vilkar ? '<h5>Vilkår</h5><p class="bf-small bf-pre">' + esc(q.vilkar) + '</p>' : '') + '<div class="bf-sign"><b>Tilbudet aksepteres</b><div><i></i><i></i></div><div><small>Sted og dato</small><small>Signatur</small></div></div>');
}

/* ================= Visning: maler ================= */
function renderMaler(v) {
  const s = db.settings;
  const card = t => {
    const fake = cleanQuote({ linjer: t.linjer.map(l => Array.isArray(l) ? { type: l[0], tekst: l[1], antall: l[2], enhet: l[3], pris: l[4] == null ? s.timepris : l[4] } : l), paslag: s.paslag, paslagPa: s.paslagPa, mva: s.mva }, s);
    const c = calc(fake);
    return '<article class="tpl"><span class="tpl-tag">' + (t.innebygd ? 'Eksempel' : 'Din mal') + '</span><h3>' + esc(t.navn) + '</h3>' + (t.beskrivelse ? '<p>' + esc(t.beskrivelse) + '</p>' : '') +
      '<ul>' + c.rows.slice(0, 5).map(r => '<li><span>' + esc(r.tekst || typeName(r.type)) + '</span><span>' + nbQ(r.a) + ' ' + esc(r.enhet) + '</span></li>').join('') + (c.rows.length > 5 ? '<li><span>+ ' + (c.rows.length - 5) + ' linjer til</span><span></span></li>' : '') + '</ul>' +
      '<div class="tpl-sum"><span class="muted">Omtrent</span><b>' + krShort(c.total) + '</b></div>' +
      '<div class="actions"><button type="button" class="btn primary pil" data-a="usetpl" data-id="' + esc(t.id) + '">Bruk mal</button>' + (t.innebygd ? '' : '<button type="button" class="btn ghost" data-a="deltpl" data-id="' + esc(t.id) + '">Slett</button>') + '</div></article>';
  };
  v.innerHTML = '<div class="bf-head"><div><div class="eyebrow"><span class="dot gold"></span> Maler</div><h1>Start <em class="gold-text">raskere</em></h1><p>Bruk en mal for jobber du gjør ofte. Eksempelprisene er bare et utgangspunkt – juster dem til dine egne. Arbeid bruker din standard timepris (' + krShort(num(s.timepris)) + ').</p></div></div>' +
    '<div class="tpl-grid">' + BUILTIN.map(t => card({ ...t, innebygd: true })).join('') + '</div>' +
    '<h2 class="sec-title">Dine maler</h2>' +
    (db.maler.length ? '<div class="tpl-grid">' + db.maler.map(card).join('') + '</div>' : '<div class="q-empty"><h3>Ingen egne maler ennå</h3><p>Åpne et tilbud og trykk «Lagre som mal».</p></div>');
}

/* ================= Visning: innstillinger ================= */
function logoBox() {
  const s = db.settings;
  return s.logo ? '<img src="' + s.logo + '" alt="Din logo"><button type="button" class="card-btn" data-a="logo-fjern">Fjern logo</button>'
    : '<span class="bf-file card-btn">Velg logo (PNG eller JPG)<input type="file" id="bfLogo" accept="image/png,image/jpeg,image/webp" aria-label="Velg logo"></span><span class="bf-help">Vises øverst på tilbud og faktura.</span>';
}
const nrExample = (p, n) => p + String(Math.max(1, Math.round(num(n)) || 1)).padStart(3, '0');
function renderSettings(v) {
  const s = db.settings;
  v.innerHTML = '<div class="bf-head"><div><div class="eyebrow"><span class="dot gold"></span> Innstillinger</div><h1>Ditt <em class="gold-text">firma</em></h1><p>Dette står på alle tilbud og fakturaer. Endringer lagres med en gang.</p></div><div class="actions head-acts" style="margin:0"><button type="button" class="btn ghost" data-a="setup-open">Kjør oppsettet på nytt</button><span class="saved" id="savedInd">Lagret</span></div></div>' +
    '<div class="set-grid"><div class="set-col">' +
    sec('Firma',
      fld('Firmanavn', 's.firma.navn', 'text', 'maxlength="80" autocomplete="organization"') +
      '<div class="bf-two">' + fld('Org.nr', 's.firma.orgnr', 'text', 'maxlength="20" inputmode="numeric" placeholder="9 siffer"') + fld('Telefon', 's.firma.tlf', 'tel', 'maxlength="20"') + '</div>' +
      '<div class="bf-two">' + fld('E-post', 's.firma.epost', 'email', 'maxlength="80"') + fld('Adresse', 's.firma.adresse', 'text', 'maxlength="100"') + '</div>' +
      '<div class="bf-logo" id="bfLogoBox">' + logoBox() + '</div>' +
      sw('s.mva', s.mva, 'Firmaet er mva-registrert', 'bfMvaHelpS', mvaHelp(s.mva) + ' Gjelder nye tilbud.') +
      sw('s.as', s.as, 'Firmaet er et aksjeselskap (AS)', 'bfAsHelp', 'Da står «Foretaksregisteret» foran org.nr på tilbud og faktura, slik AS skal ha det.')) +
    sec('Faktura',
      '<div class="bf-two">' + fld('Kontonummer', 's.konto', 'text', 'maxlength="20" inputmode="numeric" placeholder="Ditt kontonummer" autocomplete="off"') + fld('Betalingsfrist (dager)', 's.forfall', 'number', 'min="0" max="120" inputmode="numeric"') + '</div>' +
      '<div class="bf-two">' + fld('Prefiks', 's.fprefiks', 'text', 'maxlength="20"') + fld('Neste fakturanr.', 's.fneste', 'number', 'min="1" step="1" inputmode="numeric"') + '</div>' +
      '<p class="bf-help" id="bfFnrEx">Neste faktura får nummer ' + esc(nrExample(s.fprefiks, s.fneste)) + '. Kontonummeret står bare på fakturaene dine.</p>') +
    sec('Nummerering av tilbud',
      '<div class="bf-two">' + fld('Prefiks', 's.prefiks', 'text', 'maxlength="20"') + fld('Neste nummer', 's.neste', 'number', 'min="1" step="1" inputmode="numeric"') + '</div>' +
      '<p class="bf-help" id="bfNrEx">Neste tilbud får nummer ' + esc(nrExample(s.prefiks, s.neste)) + '.</p>') +
    '</div><div class="set-col">' +
    sec('Standardverdier for nye tilbud',
      '<div class="bf-two">' + fld('Timepris (kr)', 's.timepris', 'number', 'min="0" step="any" inputmode="decimal"') + fld('Gyldig (dager)', 's.gyldig', 'number', 'min="0" max="365" inputmode="numeric"') + '</div>' +
      '<div class="bf-two">' + fld('Påslag (%)', 's.paslag', 'number', 'min="0" max="1000" step="any" inputmode="decimal"') +
      '<label class="field" for="bf-s-paslagPa">Påslag gjelder<select id="bf-s-paslagPa" data-f="s.paslagPa"><option value="materiell"' + (s.paslagPa === 'materiell' ? ' selected' : '') + '>Bare materiell</option><option value="alle"' + (s.paslagPa === 'alle' ? ' selected' : '') + '>Alle linjer</option></select></label></div>' +
      area('Vilkår', 's.vilkar', 1200)) +
    sec('Sikkerhetskopi',
      '<p class="bf-help">Dataene ligger bare i denne nettleseren. Last ned en kopi jevnlig, og bruk den for å flytte BuildFlow til en annen maskin.</p>' +
      '<div class="actions" style="margin-top:6px"><button type="button" class="btn primary pil" data-a="export">Last ned kopi</button><span class="bf-file btn ghost">Gjenopprett fra fil<input type="file" id="bfImport" accept="application/json,.json" aria-label="Gjenopprett fra fil"></span></div>' +
      '<p class="bf-help" style="margin-top:12px">' + db.tilbud.length + ' tilbud, ' + db.tilbud.filter(q => q.faktura).length + ' fakturaer og ' + db.maler.length + ' egne maler lagret.</p>') +
    sec('Slett alt',
      '<p class="bf-help">Fjerner alle tilbud, fakturaer, maler og firmaopplysninger fra denne nettleseren. Kan ikke angres – last ned en kopi først.</p>' +
      '<button type="button" class="btn ghost warn" data-a="wipe" id="bfWipe">Slett alle data</button>', 'danger') +
    '</div></div>';
}

/* ================= Førstegangsoppsett ================= */
let setupStep = 0, setupActive = false;
function setupHTML() {
  const s = db.settings, steps = ['Firma', 'Logo og mva', 'Priser'];
  const dots = '<ol class="steps">' + steps.map((t, i) => '<li class="' + (i === setupStep ? 'on' : i < setupStep ? 'done' : '') + '"><span>' + (i + 1) + '</span>' + t + '</li>').join('') + '</ol>';
  let body;
  if (setupStep === 0) body = '<h2 id="bfDlgTitle">Velkommen til <em class="gold-text">BuildFlow</em></h2><p>Tre korte steg, så står firmaet ditt på alle tilbud og fakturaer. Du kan endre alt senere.</p>' +
    fld('Firmanavn', 's.firma.navn', 'text', 'maxlength="80" autocomplete="organization"') +
    '<div class="bf-two">' + fld('Org.nr', 's.firma.orgnr', 'text', 'maxlength="20" inputmode="numeric" placeholder="9 siffer"') + fld('Telefon', 's.firma.tlf', 'tel', 'maxlength="20"') + '</div>' +
    fld('E-post', 's.firma.epost', 'email', 'maxlength="80"');
  else if (setupStep === 1) body = '<h2 id="bfDlgTitle">Logo og <em class="gold-text">mva</em></h2><p>Logoen havner øverst på tilbudene. Står du ikke i Merverdiavgiftsregisteret, lar du mva være av.</p>' +
    '<div class="bf-logo" id="bfLogoBox">' + logoBox() + '</div>' + sw('s.mva', s.mva, 'Firmaet er mva-registrert', 'bfMvaHelpS', mvaHelp(s.mva));
  else body = '<h2 id="bfDlgTitle">Dine <em class="gold-text">priser</em></h2><p>Brukes når du lager nye tilbud og fakturaer.</p>' +
    '<div class="bf-two">' + fld('Timepris (kr)', 's.timepris', 'number', 'min="0" step="any" inputmode="decimal"') + fld('Påslag på materiell (%)', 's.paslag', 'number', 'min="0" max="1000" step="any" inputmode="decimal"') + '</div>' +
    '<div class="bf-two">' + fld('Kontonummer (valgfritt)', 's.konto', 'text', 'maxlength="20" inputmode="numeric" placeholder="Ditt kontonummer" autocomplete="off"') + fld('Betalingsfrist (dager)', 's.forfall', 'number', 'min="0" max="120" inputmode="numeric"') + '</div>';
  return dots + body + '<div class="actions setup-acts">' + (setupStep > 0 ? '<button type="button" class="btn ghost" data-a="setup-back">Tilbake</button>' : '<button type="button" class="btn ghost" data-a="setup-skip">Hopp over</button>') +
    (setupStep < 2 ? '<button type="button" class="btn primary pil" data-a="setup-next">Neste</button>' : '<button type="button" class="btn primary pil" data-a="setup-done">Ferdig</button>') + '</div>';
}
function openSetup() {
  if (view === 'innstillinger') go('tilbud');
  setupStep = 0; setupActive = true;
  dialog(setupHTML(), 'setup');
  setTimeout(() => $('bf-s-firma-navn')?.select(), 60);
}
function setupGo(n) { setupStep = n; $('bfDlgBody').innerHTML = setupHTML(); }
function finishSetup(msg) {
  db.settings.oppsett = true; setupActive = false; save(true); closeDialog(); render();
  if (msg) toast(msg);
}

/* ================= Hendelser ================= */
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'bfSearch') { query = t.value; renderRows(); return; }
  if (t.dataset.f) {
    const p = t.dataset.f;
    setPath(p, t.type === 'checkbox' ? t.checked : t.value);
    if (p === 'q.mva') $('bfMvaHelp').textContent = mvaHelp(t.checked);
    if (p === 's.mva' && $('bfMvaHelpS')) $('bfMvaHelpS').textContent = mvaHelp(t.checked) + (setupActive ? '' : ' Gjelder nye tilbud.');
    if (p === 'q.status') t.className = 'q-status s-' + t.value;
    if ((p === 's.prefiks' || p === 's.neste') && $('bfNrEx')) $('bfNrEx').textContent = 'Neste tilbud får nummer ' + nrExample(db.settings.prefiks, db.settings.neste) + '.';
    if ((p === 's.fprefiks' || p === 's.fneste') && $('bfFnrEx')) $('bfFnrEx').textContent = 'Neste faktura får nummer ' + nrExample(db.settings.fprefiks, db.settings.fneste) + '. Kontonummeret står bare på fakturaene dine.';
    if (p === 's.konto') db.settings.konto = String(t.value).replace(/[^\d .]/g, '').slice(0, 20);
    if (p[0] === 'q') { touch(current()); updateEditor(); }
    save(); return;
  }
  if (t.dataset.l !== undefined && t.dataset.k) {
    const q = current(), l = q?.linjer[Number(t.dataset.l)];
    if (l) { l[t.dataset.k] = t.value; touch(q); updateEditor(); save(); }
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'bfLogo') return readLogo(t);
  if (t.id === 'bfImport') return readImport(t);
  if (t.id === 'bfTplPick' && t.value) {
    const tpl = allTemplates().find(x => x.id === t.value), q = current(); t.value = '';
    if (!tpl || !q) return;
    const add = tpl.linjer.map(l => Array.isArray(l) ? cleanLine({ type: l[0], tekst: l[1], antall: l[2], enhet: l[3], pris: l[4] == null ? db.settings.timepris : l[4] }) : cleanLine(l));
    q.linjer = q.linjer.filter(l => l.tekst || num(l.pris)).concat(add).slice(0, MAX_LINES); if (!q.linjer.length) q.linjer = add;
    touch(q); $('bfLines').innerHTML = linesHTML(q); updateEditor(); save(); toast('La til ' + add.length + ' linjer fra «' + tpl.navn + '»');
    return;
  }
  if (t.dataset.a === 'status') {
    const q = db.tilbud.find(x => x.id === t.dataset.id); if (!q) return;
    q.status = t.value; q.endret = Date.now(); t.className = 'q-status s-' + t.value; save();
    if (view === 'tilbud') { const sc = window.scrollY; renderList($('view')); animateCounts($('view')); window.scrollTo(0, sc); }
    toast(q.nr + ': ' + statusName(q.status), q.status === 'akseptert' && !q.faktura ? { label: 'Lag faktura', fn: () => { db.aktiv = q.id; const f = makeInvoice(q); go('rediger'); toast('Faktura ' + f.nr + ' er laget'); } } : null);
  }
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b || b.tagName === 'SELECT') return;
  const a = b.dataset.a, byId = id => db.tilbud.find(x => x.id === id);
  if (a === 'new') { newQuote(); go('rediger'); toast('Nytt tilbud ' + current().nr); }
  else if (a === 'open') { db.aktiv = b.dataset.id; save(); go('rediger'); }
  else if (a === 'filter') { filter = b.dataset.k; renderList($('view')); animateCounts($('view')); }
  else if (a === 'dup' || a === 'dup-cur') { const src = a === 'dup' ? byId(b.dataset.id) : current(); if (!src) return; const c = duplicate(src); go('rediger'); toast('Kopi laget: ' + c.nr); }
  else if (a === 'pdf') { const q = byId(b.dataset.id); if (q) pdfFor(q); }
  else if (a === 'pdf-cur') { const q = current(); if (q) pdfFor(q); }
  else if (a === 'del' || a === 'del-cur') { const q = a === 'del' ? byId(b.dataset.id) : current(); if (q) removeQuote(q); }
  else if (a === 'add') addLine(b.dataset.type);
  else if (a === 'del-line') { const q = current(); if (q && q.linjer.length > 1) { q.linjer.splice(Number(b.dataset.i), 1); touch(q); $('bfLines').innerHTML = linesHTML(q); updateEditor(); save(); } }
  else if (a === 'see') $('bfSide').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  else if (a === 'csv') { const q = current(); if (q) csvFor(q); }
  else if (a === 'mail') mailText(false);
  else if (a === 'inv-mail') mailText(true);
  else if (a === 'copy-mail') { const ta = $('bfMailText'); ta.select(); copyText(ta.value).then(ok => toast(ok ? 'Kopiert – lim inn i e-posten din' : 'Merk teksten og kopier den manuelt')); }
  else if (a === 'inv-make') { const q = current(); if (!q) return; const f = makeInvoice(q); previewKind = 'faktura'; updateEditor(); toast('Faktura ' + f.nr + ' er laget' + (db.settings.konto ? '' : ' – husk kontonummer under Innstillinger')); }
  else if (a === 'inv-pdf') { const q = current(); if (q?.faktura) pdfFor(q, true); }
  else if (a === 'inv-paid') {
    const q = current(); if (!q?.faktura) return;
    const f = q.faktura; f.status = f.status === 'betalt' ? 'ubetalt' : 'betalt'; f.betalt = f.status === 'betalt' ? todayISO() : null; touch(q); save(); updateEditor();
    toast(f.status === 'betalt' ? 'Betalt: +' + krShort(invTotal(q)) : f.nr + ' er merket som ubetalt');
  }
  else if (a === 'inv-del') { const q = current(); if (!q?.faktura) return; const f = q.faktura; q.faktura = null; previewKind = 'tilbud'; save(); updateEditor(); toast('Faktura ' + f.nr + ' er slettet', { label: 'Angre', fn: () => { q.faktura = f; save(); if (view === 'rediger' && current() === q) updateEditor(); } }); }
  else if (a === 'pv') { previewKind = b.dataset.k; updateEditor(); }
  else if (a === 'savetpl') saveTemplate();
  else if (a === 'usetpl') { const t = allTemplates().find(x => x.id === b.dataset.id); if (t) { const q = newQuote(t); go('rediger'); toast('Nytt tilbud ' + q.nr + ' fra «' + t.navn + '»'); } }
  else if (a === 'deltpl') { const i = db.maler.findIndex(x => x.id === b.dataset.id); if (i < 0) return; const [m] = db.maler.splice(i, 1); save(); renderMaler($('view')); toast('Malen «' + m.navn + '» er slettet', { label: 'Angre', fn: () => { db.maler.splice(i, 0, m); save(); if (view === 'maler') renderMaler($('view')); } }); }
  else if (a === 'logo-fjern') { Object.assign(db.settings, { logo: '', logoW: 0, logoH: 0 }); save(); $('bfLogoBox').innerHTML = logoBox(); toast('Logoen er fjernet'); }
  else if (a === 'export') exportData();
  else if (a === 'wipe') { if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Trykk igjen for å slette alt'; setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.textContent = 'Slett alle data'; } }, 5000); } else wipe(); }
  else if (a === 'import-yes') { if (pendingImport) { db = pendingImport; pendingImport = null; save(true); closeDialog(); toast('Sikkerhetskopien er gjenopprettet'); go('tilbud'); } }
  else if (a === 'setup-open') openSetup();
  else if (a === 'setup-next') setupGo(Math.min(2, setupStep + 1));
  else if (a === 'setup-back') setupGo(Math.max(0, setupStep - 1));
  else if (a === 'setup-skip') finishSetup('Du kan fylle inn firmaet under Innstillinger');
  else if (a === 'setup-done') finishSetup('Klart! Lag ditt første tilbud');
  else if (a === 'dlg-close') closeDialog();
});
$('bfDlg').addEventListener('click', e => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDialog(); } });
$('bfDlg').addEventListener('close', () => { if (setupActive) { setupActive = false; db.settings.oppsett = true; save(true); render(); } });
addEventListener('hashchange', route);

/* ================= Handlinger ================= */
function addLine(type) {
  const q = current(); if (!q) return;
  if (q.linjer.length >= MAX_LINES) { toast('Maks ' + MAX_LINES + ' linjer'); return; }
  q.linjer.push(type === 'arbeid' ? cleanLine({ type, tekst: 'Arbeid', antall: 1, enhet: 'timer', pris: db.settings.timepris }) : cleanLine({ type, tekst: '', antall: 1, enhet: 'stk', pris: '' }));
  touch(q); $('bfLines').innerHTML = linesHTML(q); updateEditor(); save();
  const ins = document.querySelectorAll('#bfLines [data-k="tekst"]'); ins[ins.length - 1]?.focus();
}
function removeQuote(q) {
  const i = db.tilbud.indexOf(q); if (i < 0) return;
  db.tilbud.splice(i, 1); if (db.aktiv === q.id) db.aktiv = null; save();
  if (view === 'rediger') go('tilbud'); else { renderList($('view')); animateCounts($('view')); }
  toast('Tilbud ' + q.nr + ' er slettet', { label: 'Angre', fn: () => { db.tilbud.splice(Math.min(i, db.tilbud.length), 0, q); save(); if (view === 'tilbud') { renderList($('view')); animateCounts($('view')); } } });
}
function saveTemplate() {
  const q = current(); if (!q) return;
  const navn = (q.prosjekt.tittel || 'Mal ' + (db.maler.length + 1)).slice(0, 80);
  db.maler.unshift({ id: uid(), navn, beskrivelse: q.prosjekt.beskrivelse, linjer: clone(q.linjer) }); save();
  toast('Lagret som mal: «' + navn + '»', { label: 'Se maler', fn: () => go('maler') });
}
async function pdfFor(q, invoice) {
  let bytes; const src = invoice ? invQuote(q) : q;
  try { bytes = buildPdf(src, db.settings, calc(src), invoice ? q.faktura : null); } catch (e) { console.error(e); toast('Kunne ikke lage PDF'); return; }
  const name = (invoice ? 'Faktura-' + fileSafe(q.faktura.nr) : 'Tilbud-' + fileSafe(q.nr)) + (src.kunde.navn ? '-' + fileSafe(src.kunde.navn) : '') + '.pdf';
  const ok = await download(name, bytes, 'application/pdf');
  if (!ok) return;
  if (invoice) toast('Faktura-PDF klar: ' + q.faktura.nr + (db.settings.konto ? '' : ' – uten kontonummer'));
  else if (q.status === 'utkast') toast('PDF klar: ' + q.nr, { label: 'Merk som sendt', fn: () => { q.status = 'sendt'; q.endret = Date.now(); save(); render(); toast(q.nr + ': Sendt'); } });
  else toast('PDF klar: ' + q.nr);
}
function csvFor(q) {
  const c = calc(q), n2 = x => x.toFixed(2).replace('.', ',');
  const cell = v => { v = String(v ?? ''); if (/^[=+@\-]/.test(v) && !/^-?\d/.test(v)) v = "'" + v; return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const pad = (l, v) => [l, '', '', '', '', '', v];
  const rows = [['Tilbud', q.nr], ['Kunde', q.kunde.navn], ['Prosjekt', q.prosjekt.tittel], ['Dato', fmtISO(q.dato)], ['Status', statusName(q.status)], ...(q.faktura ? [['Faktura', q.faktura.nr + (q.faktura.status === 'betalt' ? ' (betalt)' : ' (ubetalt)')]] : []), [],
    ['Type', 'Beskrivelse', 'Antall', 'Enhet', 'Kostpris per enhet', 'Pris til kunde per enhet', 'Beløp']];
  c.rows.forEach(r => rows.push([typeName(r.type), r.tekst, String(r.a).replace('.', ','), r.enhet, n2(r.p), n2(r.enh), n2(r.sum)]));
  rows.push([], pad('Kostpris', n2(c.kost)), pad('Påslag (' + String(num(q.paslag)).replace('.', ',') + ' % på ' + (q.paslagPa === 'alle' ? 'alle linjer' : 'materiell') + ')', n2(c.paslag)));
  if (c.rabatt > 0) rows.push(pad('Sum', n2(c.brutto)), pad('Rabatt ' + String(c.rabattPst).replace('.', ',') + ' %', '-' + n2(c.rabatt)));
  if (q.mva) rows.push(pad('Sum eks. mva', n2(c.netto)), pad('Mva 25 %', n2(c.mva)), pad('Å betale inkl. mva', n2(c.total)));
  else rows.push(pad('Å betale (ikke mva-registrert)', n2(c.total)));
  download('BuildFlow-kalkyle-' + fileSafe(q.nr) + '.csv', rows.map(r => r.map(cell).join(';')).join('\r\n') + '\r\n', 'text/csv;charset=utf-8').then(ok => ok && toast('Kalkylen er lastet ned'));
}
async function copyText(t) { try { await navigator.clipboard.writeText(t); return true; } catch (e) { try { const ta = $('bfMailText'); if (ta) { ta.select(); return document.execCommand('copy'); } } catch (_) {} return false; } }
function mailText(invoice) {
  const q = current(); if (!q) return;
  if (invoice && !q.faktura) return;
  const s = db.settings, src = invoice ? invQuote(q) : q, c = calc(src), { g } = datesOf(q);
  const hei = src.kunde.navn ? 'Hei ' + src.kunde.navn.split(/\s+/)[0] + ',' : 'Hei,';
  const proj = src.prosjekt.tittel ? src.prosjekt.tittel.charAt(0).toLowerCase() + src.prosjekt.tittel.slice(1) : '';
  const mvaTxt = src.mva ? ' inkl. mva' : ' (vi er ikke mva-registrert, så det kommer ingen mva i tillegg)';
  const sign = '\n\nVennlig hilsen\n' + (s.firma.navn || '') + (s.firma.tlf ? '\nTlf ' + s.firma.tlf : '') + (s.firma.epost ? '\n' + s.firma.epost : '');
  const text = invoice
    ? hei + '\n\nTakk for oppdraget! Vedlagt er faktura ' + q.faktura.nr + (proj ? ' for ' + proj : '') + '.\n\n' +
      'Å betale: ' + krDoc(c.total) + mvaTxt + '.\nForfall: ' + fmtISO(q.faktura.forfall) + '.' + (s.konto ? '\nKontonummer: ' + s.konto + '.' : '') + '\nMerk betalingen med fakturanummer ' + q.faktura.nr + '.' + sign
    : hei + '\n\nTakk for at jeg fikk se på jobben. Her er tilbudet' + (proj ? ' på ' + proj : '') + ' (tilbud ' + q.nr + ').\n\n' +
      'Totalt: ' + krDoc(c.total) + mvaTxt + '.\nTilbudet gjelder til ' + fmtDate(g) + '.\n\n' +
      'Tilbudet ligger vedlagt som PDF. Si gjerne fra om du har spørsmål, eller svar på denne e-posten for å takke ja.' + sign;
  dialog('<div class="modal-header"><div class="eyebrow">E-posttekst' + (invoice ? ' · faktura' : '') + '</div><h2 id="bfDlgTitle">Klar til å lime inn</h2><p>Kopier teksten og send den fra din egen e-post sammen med PDF-en. BuildFlow sender ingenting selv.</p></div>' +
    '<label class="field" for="bfMailText">Tekst<textarea id="bfMailText">' + esc(text) + '</textarea></label>' +
    '<div class="actions"><button type="button" class="btn primary pil" data-a="copy-mail">Kopier tekst</button><button type="button" class="btn ghost" data-a="dlg-close">Lukk</button></div>');
}
function readLogo(input) {
  const f = input.files && input.files[0]; if (!f) return;
  if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { toast('Velg en PNG- eller JPG-fil'); return; }
  if (f.size > 8e6) { toast('Bildet er for stort (maks 8 MB)'); return; }
  const url = URL.createObjectURL(f), img = new Image();
  img.onload = () => {
    const sc = Math.min(1, 600 / img.naturalWidth, 240 / img.naturalHeight);
    const w = Math.max(1, Math.round(img.naturalWidth * sc)), h = Math.max(1, Math.round(img.naturalHeight * sc));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
    Object.assign(db.settings, { logo: cv.toDataURL('image/jpeg', 0.9), logoW: w, logoH: h }); URL.revokeObjectURL(url);
    save(); const box = $('bfLogoBox'); if (box) box.innerHTML = logoBox(); toast('Logoen er lagt inn');
  };
  img.onerror = () => { URL.revokeObjectURL(url); toast('Kunne ikke lese bildet'); };
  img.src = url;
}
function exportData() {
  const d = new Date(), stamp = iso(d);
  download('BuildFlow-kopi-' + stamp + '.json', JSON.stringify({ ...db, app: 'BuildFlow', eksportert: d.toISOString() }, null, 1), 'application/json').then(ok => ok && toast('Sikkerhetskopien er lastet ned'));
}
let pendingImport = null;
function readImport(input) {
  const f = input.files && input.files[0]; input.value = ''; if (!f) return;
  if (f.size > 20e6) { toast('Filen er for stor'); return; }
  f.text().then(txt => {
    let d; try { d = JSON.parse(txt); } catch (e) { toast('Filen er ikke en BuildFlow-kopi'); return; }
    if (!d || d.v !== 3 || !Array.isArray(d.tilbud)) { toast('Filen er ikke en BuildFlow-kopi'); return; }
    pendingImport = cleanDb(d);
    dialog('<div class="modal-header"><div class="eyebrow">Gjenopprett</div><h2 id="bfDlgTitle">Erstatte dataene dine?</h2><p>Filen har ' + pendingImport.tilbud.length + ' tilbud og ' + pendingImport.maler.length + ' egne maler. Det som ligger her nå (' + db.tilbud.length + ' tilbud) blir erstattet.</p></div>' +
      '<div class="actions"><button type="button" class="btn primary pil" data-a="import-yes">Gjenopprett</button><button type="button" class="btn ghost" data-a="dlg-close">Avbryt</button></div>');
  }).catch(() => toast('Kunne ikke lese filen'));
}
function wipe() {
  try { localStorage.removeItem(KEY); localStorage.removeItem(OLD); } catch (e) {}
  db = cleanDb({}); db.tilbud.push(exampleQuote(db.settings)); db.settings.neste = 2; save(true);
  toast('Alle data er slettet'); go('tilbud'); setTimeout(openSetup, 400);
}

/* ================= PDF (A4, Helvetica, ingen biblioteker) ================= */
function buildPdf(q, s, c, inv) {
  const PW = 595.28, PH = 841.89, M = 50, CW = PW - 2 * M, BOTTOM = M + 36;
  const INK = '#15110b', GREY = '#5f6670', GOLD = '#b88a3e', LINE = '#dfd8ca', SOFT = '#f4efe4';
  const cx = document.createElement('canvas').getContext('2d');
  const tw = (t, z, b) => { cx.font = (b ? 'bold ' : '') + '100px Helvetica, Arial, "Liberation Sans", sans-serif'; return cx.measureText(String(t)).width * z / 100; };
  const MAP = { '\u2013': 150, '\u2014': 151, '\u20ac': 128, '\u2018': 145, '\u2019': 146, '\u201a': 130, '\u201c': 147, '\u201d': 148, '\u201e': 132, '\u2022': 149, '\u2026': 133, '\u2212': 45, '\u202f': 32, '\u00a0': 32, '\u2009': 32 };
  const enc = t => { let o = ''; for (const ch of String(t)) { let k = MAP[ch]; if (k === undefined) { k = ch.codePointAt(0); if (k > 255 || (k > 126 && k < 160) || k < 32) k = 63; } o += String.fromCharCode(k); } return o.replace(/[\\()]/g, '\\$&'); };
  const col = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => (v / 255).toFixed(3)).join(' '); };
  const f = n => String(Math.round(n * 100) / 100);
  const pages = []; let ops = [], y = PH - M;
  const text = (x, yy, t, z, b, cl, al) => { t = String(t ?? ''); if (!t) return; if (al === 'r') x -= tw(t, z, b); ops.push('BT /' + (b ? 'F2' : 'F1') + ' ' + z + ' Tf ' + col(cl || INK) + ' rg ' + f(x) + ' ' + f(yy) + ' Td (' + enc(t) + ') Tj ET'); };
  const rect = (x, yy, w, h, cl) => ops.push(col(cl) + ' rg ' + f(x) + ' ' + f(yy) + ' ' + f(w) + ' ' + f(h) + ' re f');
  const line = (x1, y1, x2, y2, cl, w) => ops.push(col(cl) + ' RG ' + (w || 0.6) + ' w ' + f(x1) + ' ' + f(y1) + ' m ' + f(x2) + ' ' + f(y2) + ' l S');
  const wrap = (t, z, b, w) => {
    const out = [];
    for (const para of String(t ?? '').split(/\r?\n/)) {
      let cur = '';
      for (let word of para.split(/\s+/).filter(Boolean)) {
        while (tw(word, z, b) > w && word.length > 1) { let k = word.length - 1; while (k > 1 && tw(word.slice(0, k), z, b) > w) k--; if (cur) { out.push(cur); cur = ''; } out.push(word.slice(0, k)); word = word.slice(k); }
        const tryS = cur ? cur + ' ' + word : word;
        if (tw(tryS, z, b) <= w || !cur) cur = tryS; else { out.push(cur); cur = word; }
      }
      out.push(cur);
    }
    return out;
  };
  const fit = (t, z, b, w) => { t = String(t ?? ''); if (tw(t, z, b) <= w) return t; while (t.length > 1 && tw(t + '…', z, b) > w) t = t.slice(0, -1); return t + '…'; };
  const newPage = () => { pages.push(ops); ops = []; y = PH - M; };
  const { d, g } = datesOf(q);
  const img = validLogo(s.logo) && s.logoW > 0 && s.logoH > 0 ? { w: s.logoW, h: s.logoH, data: atob(s.logo.split(',')[1]) } : null;

  let hh;
  if (img) { const sc = Math.min(150 / img.w, 54 / img.h), w = img.w * sc, h = img.h * sc; ops.push('q ' + f(w) + ' 0 0 ' + f(h) + ' ' + f(M) + ' ' + f(y - h) + ' cm /Im1 Do Q'); hh = h; }
  else { const nm = wrap(s.firma.navn || 'Ditt firma', 17, true, CW * 0.55); nm.forEach((l, i) => text(M, y - 17 - i * 20, l, 17, true)); hh = nm.length * 20; }
  const meta = inv ? ['Fakturanr. ' + inv.nr, 'Fakturadato ' + fmtISO(inv.dato), 'Levert ' + fmtISO(inv.levert || inv.dato), 'Forfall ' + fmtISO(inv.forfall), 'Tilbud ' + q.nr] : ['Nr. ' + q.nr, 'Dato ' + fmtDate(d), 'Gyldig til ' + fmtDate(g)];
  text(PW - M, y - 20, inv ? 'FAKTURA' : 'TILBUD', 22, true, INK, 'r');
  meta.forEach((m, i) => text(PW - M, y - 36 - i * 13, m, 9.5, false, GREY, 'r'));
  y -= Math.max(hh, 36 + (meta.length - 1) * 13 + 2) + 16; rect(M, y, CW, 1.4, GOLD); y -= 26;

  const colW = CW / 2 - 12;
  const block = (x, label, name, lines) => { let yy = y; text(x, yy, label, 8, true, GOLD); yy -= 15; wrap(name || '', 10.5, true, colW).forEach(l => { text(x, yy, l, 10.5, true); yy -= 14; }); lines.forEach(t => wrap(t, 9.5, false, colW).forEach(l => { text(x, yy, l, 9.5, false, GREY); yy -= 13; })); return y - yy; };
  const h1 = block(M, 'FRA', s.firma.navn, fraLines(s, q.mva)), h2 = block(M + CW / 2 + 12, 'TIL', q.kunde.navn, tilLines(q));
  y -= Math.max(h1, h2) + 12;
  if (q.prosjekt.tittel) wrap(q.prosjekt.tittel, 14, true, CW).forEach(l => { text(M, y, l, 14, true); y -= 18; });
  if (q.prosjekt.beskrivelse) wrap(q.prosjekt.beskrivelse, 10, false, CW).forEach(l => { if (y < BOTTOM + 60) newPage(); text(M, y, l, 10); y -= 14; });
  y -= 12;

  const X = { d: M + 8, a: M + CW * 0.6, e: M + CW * 0.63, p: M + CW * 0.83, s: PW - M - 8 }, DW = CW * 0.5 - 8;
  const thead = () => { rect(M, y - 8, CW, 22, SOFT); text(X.d, y, 'Beskrivelse', 8.5, true); text(X.a, y, 'Antall', 8.5, true, INK, 'r'); text(X.e, y, 'Enhet', 8.5, true); text(X.p, y, 'Pris', 8.5, true, INK, 'r'); text(X.s, y, 'Beløp', 8.5, true, INK, 'r'); y -= 26; };
  if (y < BOTTOM + 80) newPage();
  thead();
  c.rows.forEach(r => {
    const ls = wrap(r.tekst || '–', 9.5, false, DW);
    if (y - (ls.length * 13 + 9) < BOTTOM) { newPage(); thead(); }
    ls.forEach((l, i) => text(X.d, y - i * 13, l, 9.5));
    text(X.a, y, nbQ(r.a), 9.5, false, INK, 'r'); text(X.e, y, fit(r.enhet, 9.5, false, X.p - X.e - 58), 9.5);
    text(X.p, y, nb2(r.enh), 9.5, false, INK, 'r'); text(X.s, y, nb2(r.sum), 9.5, false, INK, 'r');
    const sep = y - (ls.length - 1) * 13 - 7; line(M, sep, PW - M, sep, LINE, 0.6); y = sep - 15;
  });

  const extra = (c.rabatt > 0 ? 34 : 0) + (q.mva ? 34 : 0);
  if (y - (extra + 60) < BOTTOM) newPage();
  y -= 4; const TX = M + CW * 0.52;
  if (c.rabatt > 0) {
    text(TX, y, 'Sum', 10, false, GREY); text(X.s, y, krDoc(c.brutto), 10, false, INK, 'r'); y -= 17;
    text(TX, y, 'Rabatt ' + nbQ(c.rabattPst) + ' %', 10, false, GREY); text(X.s, y, '-' + krDoc(c.rabatt), 10, false, INK, 'r'); y -= 17;
  }
  if (q.mva) {
    text(TX, y, 'Sum eks. mva', 10, false, GREY); text(X.s, y, krDoc(c.netto), 10, false, INK, 'r'); y -= 17;
    text(TX, y, 'Mva 25 %', 10, false, GREY); text(X.s, y, krDoc(c.mva), 10, false, INK, 'r'); y -= 12;
  } else if (c.rabatt > 0) y += 5;
  rect(TX - 10, y - 22, PW - M - (TX - 10), 28, INK);
  text(TX, y - 12.5, 'Å betale' + (q.mva ? ' inkl. mva' : ''), 10.5, true, '#ffffff');
  text(X.s, y - 12.5, krDoc(c.total), 11.5, true, '#f0d49a', 'r');
  y -= 44;
  if (!q.mva) { wrap(NO_MVA, 8.5, false, CW).forEach(l => { text(M, y, l, 8.5, false, GREY); y -= 12; }); y -= 8; }

  if (inv) {
    // Betalingsinformasjon
    if (y - 110 < BOTTOM) newPage();
    const top = y + 6, bh = 92;
    rect(M, top - bh, CW, bh, SOFT);
    let yy = top - 20;
    text(M + 14, yy, 'Betaling', 11, true); yy -= 18;
    const rowP = (k, v) => { text(M + 14, yy, k, 9.5, false, GREY); text(M + 150, yy, v, 9.5, true); yy -= 14; };
    rowP('Beløp', krDoc(c.total)); rowP('Kontonummer', s.konto || '—'); rowP('Forfall', fmtISO(inv.forfall));
    text(M + 14, yy - 2, 'Merk betalingen med fakturanummer ' + inv.nr + '.', 9, false, GREY);
    y = top - bh - 14;
  } else {
    if (q.vilkar) {
      const ls = wrap(q.vilkar, 9, false, CW);
      if (y - Math.min(ls.length * 12 + 22, 120) < BOTTOM) newPage();
      text(M, y, 'Vilkår', 10, true); y -= 15;
      ls.forEach(l => { if (y < BOTTOM) newPage(); text(M, y, l, 9, false, GREY); y -= 12; }); y -= 6;
    }
    if (y - 64 < BOTTOM) newPage();
    y -= 16; text(M, y, 'Tilbudet aksepteres', 10, true);
    y -= 34; line(M, y, M + CW * 0.42, y, INK, 0.7); line(M + CW * 0.52, y, PW - M, y, INK, 0.7);
    text(M, y - 11, 'Sted og dato', 8, false, GREY); text(M + CW * 0.52, y - 11, 'Signatur', 8, false, GREY);
  }
  pages.push(ops);

  const foot = fit([s.firma.navn, orgLine(s, q.mva), s.firma.tlf, s.firma.epost].filter(Boolean).join('  ·  '), 8, false, CW - 70);
  pages.forEach((p, i) => { ops = p; line(M, M + 18, PW - M, M + 18, LINE, 0.6); text(M, M + 6, foot, 8, false, GREY); text(PW - M, M + 6, 'Side ' + (i + 1) + ' av ' + pages.length, 8, false, GREY, 'r'); });

  let out = '%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n';
  const off = []; let n = 0; const alloc = () => ++n;
  const put = (k, body) => { off[k] = out.length; out += k + ' 0 obj\n' + body + '\nendobj\n'; };
  const cat = alloc(), pg = alloc(), f1 = alloc(), f2 = alloc(), info = alloc(), im = img ? alloc() : 0;
  const pn = pages.map(() => [alloc(), alloc()]);
  const now = new Date(), stamp = now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + pad2(now.getHours()) + pad2(now.getMinutes()) + pad2(now.getSeconds());
  put(cat, '<< /Type /Catalog /Pages ' + pg + ' 0 R >>');
  put(pg, '<< /Type /Pages /Kids [' + pn.map(p => p[0] + ' 0 R').join(' ') + '] /Count ' + pages.length + ' >>');
  put(f1, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  put(f2, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  put(info, '<< /Title (' + enc((inv ? 'Faktura ' + inv.nr : 'Tilbud ' + q.nr)) + ') /Author (' + enc(s.firma.navn || '') + ') /Producer (BuildFlow) /CreationDate (D:' + stamp + ') >>');
  if (img) put(im, '<< /Type /XObject /Subtype /Image /Width ' + img.w + ' /Height ' + img.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + img.data.length + ' >>\nstream\n' + img.data + '\nendstream');
  pages.forEach((p, i) => {
    const [pp, cn] = pn[i], data = p.join('\n');
    put(pp, '<< /Type /Page /Parent ' + pg + ' 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 ' + f1 + ' 0 R /F2 ' + f2 + ' 0 R >>' + (img ? ' /XObject << /Im1 ' + im + ' 0 R >>' : '') + ' >> /Contents ' + cn + ' 0 R >>');
    put(cn, '<< /Length ' + data.length + ' >>\nstream\n' + data + '\nendstream');
  });
  const xo = out.length;
  out += 'xref\n0 ' + (n + 1) + '\n0000000000 65535 f \n';
  for (let k = 1; k <= n; k++) out += String(off[k]).padStart(10, '0') + ' 00000 n \n';
  out += 'trailer\n<< /Size ' + (n + 1) + ' /Root ' + cat + ' 0 R /Info ' + info + ' 0 R >>\nstartxref\n' + xo + '\n%%EOF\n';
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
  return bytes;
}

/* ================= Start ================= */
save(true);
route();
if (!db.settings.oppsett) setTimeout(openSetup, 500);
// Behold det man har skrevet hvis siden lastes på nytt i Claude-visningen.
try {
  const hot = self.claude?.hot;
  if (hot) {
    hot.snapshot?.(() => db);
    hot.ready?.(d => { if (d && d.v === 3 && Array.isArray(d.tilbud)) { db = cleanDb(d); save(true); route(); } });
  }
} catch (e) {}
}
