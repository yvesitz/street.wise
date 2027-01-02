// street.wise: Städte, Karte, Standort, Auswahl, Vorlesen, Ausflug, Navigation
// Jede Stadt hat ihren Ordner (Liste in staedte.json) mit stadt.json, orte.json, geschichten-en.json, m (Kartenbilder, durchgezählt
// in der Reihenfolge von stadt.json) und audio (eine MP3 je Ort, Zeiten in audio/zeiten.json). Das Rechnen für die Wege steht in weg.js.
// Orte mit "mehr": true haben dazu mehrere Themen in themen-en.json. Sie stehen blau auf der Karte und öffnen ein Blatt mit Kacheln.
(async () => {
const $ = id => document.getElementById(id);
// Entfernung in Worten: bis 1 km in Metern, darüber in Kilometern. In Städten mit einheit "mi": Fuß und Meilen
const meilen = () => stadt.einheit === 'mi';
const strecke = (m, kurz) => meilen() ? (f => f < 995 ? `${Math.round(f / (f < 200 ? 10 : 50)) * (f < 200 ? 10 : 50)} ${kurz ? 'ft' : 'feet'}` : (n => `${n} ${kurz ? 'mi' : n === '1' ? 'mile' : 'miles'}`)((f / 5280).toFixed(f < 52000 ? 1 : 0).replace('.0', '')))(m * 3.28084)
  : m < 950 ? `${m} ${kurz ? 'm' : 'metres'}` : `${(m / 1000).toFixed(m < 9950 ? 1 : 0)} ${kurz ? 'km' : 'kilometres'}`;
const T = {
  was: 'What’s here?', hoeren: 'Listen', pause: 'Pause', weiter: 'Resume', laedt: 'Loading …', vorn: 'Start over', findet: 'Finding you …',
  weg: (m, r) => `${strecke(m, true)} away, to the ${r}`, da: 'You are right here.',
  himmel: ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'],
  fern: (m, r) => `Just so you know: this place is a bit further away, to the ${r}. It’s about ${strecke(m)}.`,
  quellen: 'Sources: ', stumm: 'The audio didn’t load. You can read the story here.', bereit: 'Tap Listen to hear the story.',
  alles: 'You have heard everything here. “Start over” begins again.', fehler: 'That did not work. Check your connection and try again.',
  keinOrt: 'I can’t see where you are', keinOrtText: 'Allow location for this page in your browser settings. Or tap any place on the map, or drag the grey dot to where you are.',
  langsam: 'I couldn’t find your position. Try again outside, tap any place on the map, or drag the grey dot to where you are.',
  andersWo: hier => hier ? `You’re in ${hier.name}, and this is ${stadt.name}` : 'You’re not in one of our cities right now',
  andersWoText: hier => hier ? 'Tap any place on the map and listen from where you are.' : 'No problem. Tap any place on the map and listen from where you are. You can change the city at the top.',
  ich: 'Your position', ichZiehen: 'Your position, draggable'
};

// ---------- Regeln der Auswahl ----------
const NAEHE = 60;                           // Punkte für Nähe. Dazu kommen Geschichte (g, bis 25) und Bedeutung (w, bis 15)

const lade = async datei => { const r = await fetch(datei); if (!r.ok) throw Error(datei); return r.json() };
const lies = (k, sonst) => { try { return JSON.parse(localStorage.getItem(k)) ?? sonst } catch { return sonst } };
const schreib = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)) } catch {} };
const kaputt = () => { $('karte').hidden = false; $('titel').textContent = 'street.wise'; $('text').textContent = T.fehler; $('los').onclick = () => location.reload() };

// ---------- Städte ----------
let STAEDTE; try { STAEDTE = await lade('staedte.json') } catch { kaputt(); return }
const stadtMit = id => STAEDTE.find(s => s.id === id), drin = (s, p) => p[0] > s.grenzen[0][0] && p[0] < s.grenzen[1][0] && p[1] > s.grenzen[0][1] && p[1] < s.grenzen[1][1];
const stadtBei = p => STAEDTE.find(s => drin(s, p));
// Knapp außerhalb (bis 150 km) zählt die nächste Stadt
const stadtNahe = p => STAEDTE.map(s => [s, WEG.weite(p, [(s.grenzen[0][0] + s.grenzen[1][0]) / 2, (s.grenzen[0][1] + s.grenzen[1][1]) / 2])]).filter(x => x[1] < 150000).sort((a, b) => a[1] - b[1])[0]?.[0];
const vorrat = new Map();
const holeStadt = id => { if (!vorrat.has(id)) vorrat.set(id, Promise.all(['stadt.json', 'orte.json', 'geschichten-en.json', 'audio/zeiten.json'].map(d => lade(`${id}/${d}`)))
  .then(async d => [...d, d[1].some(o => o.mehr) ? await lade(`${id}/themen-en.json`).catch(() => ({})) : {}]).catch(e => { vorrat.delete(id); throw e })); return vorrat.get(id) };
// Von Hand gewählt (Menü oder Link mit ?city=): dann wechselt der Standort die Stadt nicht mehr von selbst
const gewuenscht = stadtMit(new URLSearchParams(location.search).get('city'));
let ausgesucht = !!gewuenscht; if (location.search) history.replaceState(null, '', location.pathname);
// Ohne Standort und beim ersten Besuch gibt die Zeitzone einen Hinweis
const zone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || '' } catch { return '' } })();
// Die genaueste Angabe gewinnt: „Europe/Lisbon“ vor „Europe/“
function nachZone() {
  let best = null, laenge = 0;
  for (const s of STAEDTE) for (const z of s.zone) if (zone.startsWith(z) && z.length > laenge) { best = s; laenge = z.length }
  return best;
}
const ersteStadt = gewuenscht || stadtMit(lies('sw-stadt')) || nachZone() || STAEDTE[0];

let stadt, orte = [], texte, zeiten, themen = {}, UMKREISE, FERN, ENTFERNUNG, LEISTE, MERKER, KX, rahmen, da, kartei = [], kacheln = null;
// Standort: 'offen' (noch nicht gefragt), 'echt' (vom Gerät) oder 'gezogen' (Punkt von Hand gesetzt)
let standort = 'offen', ich = [0, 0], gehoert = new Set(), genau = 0;
const merke = () => schreib(MERKER, [...gehoert]);

const KY = 111200;
const xy = p => [(p[1] - ich[1]) * KX, (p[0] - ich[0]) * KY];
// Entfernung bis zur Außenwand. Wer auf dem Platz oder im Gebäude steht, ist 0 m entfernt.
function weit(o) {
  const q = o.rand.map(xy);
  if (q.length === 1) return Math.hypot(...q[0]);
  let d = Infinity, innen = false;
  for (let i = 0; i < q.length - 1; i++) {
    const [ax, ay] = q[i], [bx, by] = q[i + 1], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
    d = Math.min(d, Math.hypot(ax + t * dx, ay + t * dy));
    if ((ay > 0) !== (by > 0) && 0 < (bx - ax) * -ay / (by - ay) + ax) innen = !innen;
  }
  const zu = o.rand[0][0] === o.rand.at(-1)[0] && o.rand[0][1] === o.rand.at(-1)[1];
  return innen && zu ? 0 : o.zugang ? Math.min(d, Math.hypot(...xy(o.zugang))) : d;
}
// Wohin der Weg führt: zum Eingang, wenn einer angegeben ist (bei der Insel der Anleger), sonst an den Rand des Ortes
// „faehre“: Wer nördlich von „ab“ steht, wird zum Anleger geführt, denn zu Fuß wäre es ein Tagesmarsch über die nächste Brücke
const eingang = (o, von) => o.zugang || (o.faehre && von[0] > o.faehre.ab ? o.faehre.pos : WEG.anRand(o.rand, von));
// Orte mit mehreren Themen. Was gerade zu sehen ist (Jahreszeit), steht vorn
const heute = (d => (d.getMonth() + 1) * 100 + d.getDate())(new Date()), zahl = ([m, t]) => m * 100 + t;
const inZeit = t => !!t.season && (([a, b]) => a <= b ? heute >= a && heute <= b : heute >= a || heute <= b)(t.season.map(zahl));
const mehrVon = o => o?.mehr && themen[o.id]?.length ? themen[o.id] : null;
const himmel = o => { const [x, y] = xy(o.pos); return Math.round(Math.atan2(x, y) / (Math.PI / 4) + 8) % 8 }, richtung = o => T.himmel[himmel(o)];
const rund = m => meilen() ? m : m < 100 ? Math.round(m / 5) * 5 : m < 1000 ? Math.round(m / 10) * 10 : Math.round(m / 100) * 100;
// Filter: '' alles, M die blauen Orte mit mehreren Themen, sonst ein Thema (G, A, K, E, B). Er gilt auch für den Vorschlag des Knopfs.
let filter = '';
const passt = o => !filter || (filter === 'M' ? !!mehrVon(o) : o.thema === filter);
function bester() {
  const moeglich = orte.filter(passt), frei = moeglich.filter(o => !gehoert.has(o.id)).map(o => ({o, d: weit(o)}));
  for (const lim of UMKREISE) {
    const k = frei.filter(x => x.d <= lim).map(x => ({...x, p: NAEHE * (1 - x.d / lim) + x.o.g + x.o.w})).sort((a, b) => b.p - a.p);
    if (k.length) return k[0].o;
  }
  // Weit weg von allem: Gibt es im größten Umkreis gar keinen Ort, zählt der nächste überhaupt
  if (moeglich.some(o => weit(o) <= UMKREISE.at(-1))) return null;
  return frei.sort((a, b) => a.d - b.d)[0]?.o || null;
}

// ---------- Karte ----------
const map = L.map('map', {maxZoom: 19, zoomControl: false, maxBoundsViscosity: .8, attributionControl: false}).setView([51, 7], 5);
L.control.attribution({prefix: false}).addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors').addTo(map);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
// Rund um die Orte gibt es feine Kacheln, dazwischen gröbere. Wo eine feine fehlt, wird die nächstgröbere vergrößert gezeigt.
const Kacheln = L.GridLayer.extend({createTile(c, fertigGeladen) {
  const {da, ordner} = this.options, f = document.createElement('div'), s = this.options.tileSize; let {x, y, z} = c, n = 1;
  while (z > 11 && !da[z]?.has(x + '_' + y)) { x >>= 1; y >>= 1; z--; n *= 2 }
  f.style.overflow = 'hidden';
  const bildNr = da[z]?.get(x + '_' + y);
  if (!bildNr) { setTimeout(() => fertigGeladen(null, f)); return f }
  const b = new Image(); b.alt = ''; b.onload = () => fertigGeladen(null, f); b.onerror = e => fertigGeladen(e, f);
  Object.assign(b.style, {position: 'absolute', width: s * n + 'px', height: s * n + 'px', left: -(c.x - x * n) * s + 'px', top: -(c.y - y * n) * s + 'px', maxWidth: 'none'});
  b.src = `${ordner}/m/${bildNr}.webp`; f.append(b); return f;
}});

const SYMBOL = {
  M: '<path d="M6 18.5C3.5 10 9 4.5 20 4c.5 11-5 16.5-14 14.5zM4 21c2.5-5.5 6-9 11-12"/>',
  G: '<path d="M4 21h16M5 9l7-5 7 5zM7 9v9M12 9v9M17 9v9"/>',
  A: '<path d="M4 21V11a8 8 0 0 1 16 0v10M9 21v-8a3 3 0 0 1 6 0v8M3 21h18"/>',
  K: '<path d="M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.9 6.4 20l1.3-6.2L3 9.5l6.3-.7z"/>',
  E: '<path d="M7 3h10l-1 7a4 4 0 0 1-8 0zM12 14v7M8 21h8"/>',
  B: '<path d="M6 8h9v12H6zM15 11h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2M6 8a2.5 2.5 0 0 1 1-4.5 3.5 3.5 0 0 1 6 0A2.5 2.5 0 0 1 15 8M9 12v4M12 12v4"/>'
};
// Blaue Orte haben ihr eigenes Zeichen, damit sie nicht nur an der Farbe zu erkennen sind.
// „mehr“ in stadt.json sagt, worum es dort geht: Natur (ein Blatt) oder alles Mögliche (vier Kacheln)
const MEHRART = {natur: ['Nature', SYMBOL.M], entdecken: ['Discover', '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>']};
const zeichen = o => SYMBOL[mehrVon(o) ? 'M' : o.thema], farbe = o => mehrVon(o) ? 'blau' : o.thema === 'B' ? 'bar' : '', artWort = o => THEMEN.find(t => t[0] === (mehrVon(o) ? 'M' : o.thema))[1];
let gewaehlt = null, vonHand = false;
const punkt = L.marker([0, 0], {draggable: true, autoPan: true, zIndexOffset: 500, alt: T.ich, icon: L.divIcon({className: 'ich', html: '<span class="blick"></span>', iconSize: [64, 64]})});
function schild(o) {
  if (!o.m) {
    o.m = L.marker(o.pos, {icon: L.divIcon({className: ('ort ' + farbe(o)).trim(), iconSize: null, html: `<div><i><svg viewBox="0 0 24 24" aria-hidden="true">${zeichen(o)}</svg></i><b>${esc(o.name)}</b></div>`}), alt: o.name, riseOnHover: true});
    o.m.on('click', e => tippe(o, e));
    o.m.on('keypress', e => { if (e.originalEvent.key === 'Enter') tippe(o, e) });
    o.m.on('add', () => o.m.getElement()?.setAttribute('aria-label', o.name));
  }
  o.m.addTo(map);
}
// Alles austauschen, was zu einer Stadt gehört
function setzeStadt(s, [einst, o, t, z, mehr]) {
  mehrWeg();
  for (const x of orte) x.m.remove(); punkt.remove(); kreis.remove(); kacheln?.remove();
  stadt = {...einst, id: s.id}; orte = []; texte = t; zeiten = z; themen = mehr; for (const l of Object.values(themen)) l.sort((a, b) => inZeit(b) - inZeit(a)); gewaehlt = benannt = null; vonHand = false; MASSE.clear();
  // Eine Stadt zu Fuß und eine mit dem Auto brauchen andere Maße, darum kann stadt.json sie ändern
  UMKREISE = stadt.umkreise || [150, 400, 1000];           // Meter, der Reihe nach
  FERN = stadt.fern || 150;                                // ab hier sagt die Stimme zuerst, in welcher Richtung der Ort liegt
  ENTFERNUNG = stadt.entfernung !== false;                 // false: Geschichten ohne Entfernung, weder gesprochen noch geschrieben
  LEISTE = stadt.leiste || UMKREISE.at(-1);                // ab hier steht der Vorschlag mit Entfernung in einer schmalen Leiste
  MERKER = 'gehoert' + (stadt.kurz ? '-' + stadt.kurz : ''); gehoert = new Set(lies(MERKER, []));
  standort = 'offen'; ich = stadt.start.slice(); KX = 111320 * Math.cos(stadt.start[0] * Math.PI / 180); genau = 0;
  rahmen = L.latLngBounds(...stadt.grenzen); let nr = 0;
  // „16+“ sind später dazugekommene Bilder: sie zählen hinten weiter, damit die alten ihre Nummer behalten
  da = {}; for (const [z, l] of Object.entries(stadt.kacheln)) { const m = da[parseInt(z)] ??= new Map(); for (const k of l.split(' ')) m.set(k, ++nr) }
  map.setMaxBounds(null); map.setMinZoom(0); map.setView(ich, stadt.zoom, {animate: false}); map.setMinZoom(stadt.zoomMin); map.setMaxBounds(rahmen.pad(.12));
  kacheln = new Kacheln({tileSize: stadt.kachel, minZoom: stadt.zoomMin, maxZoom: 19, bounds: rahmen, keepBuffer: 1, da, ordner: s.id}).addTo(map);
  const [mehrName, mehrZeichen] = MEHRART[stadt.mehr] || MEHRART.natur; SYMBOL.M = mehrZeichen; THEMEN.find(x => x[0] === 'M')[1] = mehrName;
  $('mehrknopf').querySelector('svg').innerHTML = mehrZeichen; $('filter').querySelector('[data-f=M]').textContent = mehrName;
  orte = o; orte.forEach(schild); kartei = orte.map(o => ({o, n: glatt(o.name), alle: (t => glatt(t) + ' ' + glatt(ae(t)))([o.name, o.lokal, o.wiki].join(' '))}));
  $('map').setAttribute('aria-label', 'Map of ' + stadt.name); $('stadtname').textContent = stadt.name; $('stadtwahl').setAttribute('aria-label', 'City: ' + stadt.name); schreib('sw-stadt', s.id);
  const e = lies('sw-mehr-' + s.id, {}); themaWar = new Set(e.g || []); entdeckt = new Set(e.f || []);
  $('filter').querySelector('[data-f=M]').hidden = !orte.some(mehrVon);
  ladeAusflug();
}
// hand: im Menü gewählt. Sonst hat der Standort entschieden
async function wechsle(id, hand) {
  const s = stadtMit(id); if (hand) ausgesucht = true; if (s.id === stadt.id) return true;
  let d; try { d = await holeStadt(id) } catch { melde(T.fehler); return false }
  halt(); naviWeg(); setzeStadt(s, d); filtere(''); waehle(null, false);
  if (letzte && Date.now() - letzte.timestamp < 300000 && setze(letzte)) { folge(); waehle(bester(), false); zentriere() }
  zeigeTab(tab); return true;
}
function zeigePunkt(art) {
  standort = art; punkt.setLatLng(ich); if (!map.hasLayer(punkt)) punkt.addTo(map);
  if (art === 'echt') punkt.dragging.disable(); else punkt.dragging.enable();
  punkt.getElement()?.classList.toggle('fest', art === 'echt');
  punkt.getElement()?.classList.remove('platzhalter');
  punkt.getElement()?.setAttribute('aria-label', art === 'echt' ? T.ich : T.ichZiehen);
}
punkt.on('dragend', () => { const p = punkt.getLatLng(); ich = [p.lat, p.lng]; standort = 'gezogen'; genau = 0; punkt.getElement()?.classList.remove('platzhalter'); if (navi) { naviTick(); return } if (zustand === 'bereit' && tab === 'karte') waehle(bester(), false); else { ordne(); blatt() } });

const aktiv = () => gewaehlt;
// Kein Ort verschwindet: Wo Platz ist, steht er mit Symbol und Name, sonst als kleiner Punkt.
function ordne() {
  const z = map.getZoom(), belegt = [], me = map.project(ich, z), punkte = [], symbole = [];
  // Beim Planen und unterwegs stehen nur die Halte auf der Karte, mit ihrer Nummer
  const halte = tab === 'herz' ? [...herz] : naviIds(), nurHalte = tab !== 'karte' && halte.length > 0, gewaehlt = tab === 'karte' || navi?.da ? aktiv() : null, zeigt = o => nurHalte ? halte.includes(o.id) : passt(o) || halte.includes(o.id);
  const stelle = new Map(orte.filter(zeigt).map(o => [o, map.project(o.pos, z)]));
  if (map.hasLayer(punkt)) { belegt.push([me.x - 18, me.y - 18, me.x + 18, me.y + 18]); symbole.push({x: me.x, y: me.y, k: 13}) }
  const rang = o => (o === gewaehlt ? 1e4 : 0) + (halte.includes(o.id) ? 500 - halte.indexOf(o.id) : 0) - (gehoert.has(o.id) ? 10 : 0) + (mehrVon(o) ? 14 : 0) + o.g + o.w - weit(o) / (UMKREISE[0] / 6);
  for (const o of orte.slice().sort((a, b) => rang(b) - rang(a))) {
    const e = o.m.getElement(); if (!e) continue;
    const hn = tab === 'herz' ? 0 : halte.indexOf(o.id) + 1; e.classList.toggle('halt', hn > 0); e.classList.toggle('war', hn > 0 && !!navi && (hn - 1 < navi.i)); e.querySelector('i').dataset.nr = hn || '';
    if (!zeigt(o) && (o !== gewaehlt || nurHalte)) { e.classList.add('zu'); e.classList.remove('sel', 'mini'); e.tabIndex = -1; continue }
    e.classList.toggle('sel', o === gewaehlt); e.classList.toggle('alt', o !== gewaehlt && gehoert.has(o.id));
    o.m.setZIndexOffset(o === gewaehlt ? 1000 : 0); e.classList.remove('mini'); e.firstChild.style.cssText = '';
    // Name unter, rechts, links oder über dem Symbol: von den freien Stellen die, die am wenigsten andere Orte verdeckt
    const p = map.project(o.pos, z), k = o === gewaehlt ? 25 : 20, [bw, bh] = mass(o, e);
    const lagen = {
      '': [p.x - Math.max(k, bw / 2 + 3), p.y - k, p.x + Math.max(k, bw / 2 + 3), p.y + k + bh + 4],
      re: [p.x - k, p.y - k, p.x + k + bw + 8, p.y + k], li: [p.x - k - bw - 8, p.y - k, p.x + k, p.y + k],
      ob: [p.x - Math.max(k, bw / 2 + 3), p.y - k - bh - 4, p.x + Math.max(k, bw / 2 + 3), p.y + k]};
    const deckt = l => { let c = 0; for (const [q, w] of stelle) if (q !== o && w.x > lagen[l][0] && w.x < lagen[l][2] && w.y > lagen[l][1] && w.y < lagen[l][3]) c++; return c };
    let lage = Object.keys(lagen).filter(l => !belegt.some(q => lagen[l][0] < q[2] && lagen[l][2] > q[0] && lagen[l][1] < q[3] && lagen[l][3] > q[1]))
      .map(l => [l, deckt(l)]).sort((a, b) => a[1] - b[1])[0]?.[0];
    // Ein Symbol, das mehr als drei andere Orte zudecken würde, wird selbst zum Punkt
    let eng = 0; for (const [q, w] of stelle) if (q !== o && Math.abs(w.x - p.x) < k && Math.abs(w.y - p.y) < k) eng++;
    if (o === gewaehlt) lage ??= ''; else if (eng > 3) lage = undefined;
    for (const l of ['re', 'li', 'ob']) e.classList.toggle(l, l === lage);
    const mini = lage === undefined;
    e.classList.remove('zu'); e.classList.toggle('mini', mini); e.tabIndex = 0;
    if (mini) { o.m.setZIndexOffset(hn ? 700 - hn : mehrVon(o) ? -700 : -800); punkte.push({e, x: p.x, y: p.y, dx: 0, dy: 0}) } else symbole.push({x: p.x, y: p.y, k: k - 2});
    if (lage !== undefined) belegt.push(lagen[lage]);
  }
  ruecke(punkte, symbole);
  nenne(benannt?.m.getElement()?.classList.contains('mini') ? benannt : null);
}
// Größe der Schilder: einmal messen und merken, das hält das Zoomen flüssig
const MASSE = new Map();
function mass(o, e) {
  const s = o.id + e.classList.contains('sel') + e.classList.contains('alt'); if (MASSE.has(s)) return MASSE.get(s);
  const n = e.querySelector('b'), m = [n.offsetWidth, n.offsetHeight]; if (document.fonts?.status === 'loaded') MASSE.set(s, m); return m;
}
// Ein Punkt, der unter einem Symbol oder einem anderen Punkt läge, rückt ein kleines Stück zur Seite (höchstens 42 Pixel)
function ruecke(punkte, symbole) {
  for (let r = 0; r < 8; r++) punkte.forEach((a, i) => {
    for (const s of symbole) {
      let x = a.x + a.dx - s.x, y = a.y + a.dy - s.y; const d = Math.max(Math.abs(x), Math.abs(y)), soll = s.k + 6; if (d >= soll) continue;
      if (d < 1) { x = Math.cos(i * 2.4); y = Math.sin(i * 2.4) }
      const f = soll / Math.max(Math.abs(x), Math.abs(y)); a.dx = s.x + x * f - a.x; a.dy = s.y + y * f - a.y;
    }
    for (const b of punkte) {
      if (b === a) continue; let x = a.x + a.dx - b.x - b.dx, y = a.y + a.dy - b.y - b.dy; const d = Math.hypot(x, y); if (d >= 12) continue;
      if (d < .5) { x = Math.cos(i * 2.4); y = Math.sin(i * 2.4) } const f = (12 - d) / 2 / (d < .5 ? 1 : d);
      a.dx += x * f; a.dy += y * f; b.dx -= x * f; b.dy -= y * f;
    }
    for (const b of punkte) { const d = Math.hypot(b.dx, b.dy); if (d > 42) { b.dx *= 42 / d; b.dy *= 42 / d } }
  });
  for (const a of punkte) a.e.firstChild.style.cssText = `left:${Math.round(a.dx)}px;top:${Math.round(a.dy)}px`;
}
// Tippen: Steht der Name schon da, öffnet sich die Geschichte. Ein Punkt zeigt zuerst seinen Namen, der zweite Tipp öffnet sie.
let benannt = null;
const oeffneOrt = o => { nenne(null); if (tab !== 'karte') zeigeTab('karte'); waehle(o, true) };
function tippe(o, e) {
  const mini = q => q.m.getElement()?.classList.contains('mini'), t = e.originalEvent;
  let n = o; const schrift = t?.target.closest?.('b');
  // Punkte liegen oft dicht zusammen oder halb unter einem Namen: es zählt der, der dem Finger am nächsten ist
  if (t?.clientX !== undefined && (mini(o) ? !schrift : schrift)) {
    const weg = q => { const r = q.m.getElement().querySelector('i').getBoundingClientRect(); return Math.hypot(r.left + r.width / 2 - t.clientX, r.top + r.height / 2 - t.clientY) };
    const [q, d] = orte.filter(mini).map(q => [q, weg(q)]).sort((a, b) => a[1] - b[1])[0] || []; if (q && (mini(o) || d < 10)) n = q;
  }
  if (!mini(n) || n === benannt) oeffneOrt(n); else nenne(n);
}
function nenne(o) {
  if (benannt && benannt !== o) { const e = benannt.m.getElement(); e?.classList.remove('name', 'drunter'); if (e?.classList.contains('mini')) benannt.m.setZIndexOffset(e.classList.contains('halt') ? 690 : -800) }
  benannt = o; if (!o) return;
  const e = o.m.getElement(), b = e.querySelector('b'); e.classList.add('name'); e.classList.remove('drunter'); b.style.marginLeft = ''; o.m.setZIndexOffset(900);
  // Am Rand und unter der Filterleiste weicht das Schild aus
  let r = b.getBoundingClientRect(); if (r.top < $('oben').getBoundingClientRect().bottom + 4) e.classList.add('drunter');
  r = b.getBoundingClientRect(); const x = r.left < 10 ? 10 - r.left : r.right > innerWidth - 10 ? innerWidth - 10 - r.right : 0; if (x) b.style.marginLeft = x + 'px';
}
function spitze() {
  if ($('karte').hidden) return;
  if (!gewaehlt) { $('spitze').style.visibility = 'hidden'; return }
  const k = $('karte').getBoundingClientRect(), a = map.getContainer().getBoundingClientRect(), p = map.latLngToContainerPoint(gewaehlt.pos);
  const x = p.x + a.left - k.left, y = p.y + a.top, ok = x > 30 && x < k.width - 30 && y < k.top && y > k.top - 90;
  $('spitze').style.visibility = ok ? '' : 'hidden'; $('spitze').style.left = x + 'px';
}
// Rückt den Ort so ins Bild, dass er direkt über der Textkarte steht
function zeige(o) {
  const z = Math.max(stadt.zoom, map.getZoom()), h = map.getSize().y, oben = $('karte').hidden ? h * .48 : $('karte').getBoundingClientRect().top - map.getContainer().getBoundingClientRect().top - 42 - (o.m.getElement()?.querySelector('b').offsetHeight || 20);
  const q = quer(), y = q ? h * .55 : Math.max(90, oben), c = map.unproject(map.project(o.pos, z).add([q ? -170 : 0, h / 2 - y]), z);
  map.setView(c, z, {animate: !matchMedia('(prefers-reduced-motion: reduce)').matches});
}
let geschoben = false;
map.on('dragstart', () => { geschoben = true }); map.on('zoomend', ordne); map.on('move zoomend', spitze); addEventListener('resize', () => { map.invalidateSize(); spitze() });

// ---------- Knopf und Textkarte ----------
let zustand = 'bereit', lauf = 0;
const BILD = {play: 'M8 4.5 20 12 8 19.5z', pause: 'M8 5v14M16 5v14', stopp: 'M7 7h10v10H7z', neu: 'M8 4.5 20 12 8 19.5z'};
function knopf(z, wort, bild) {
  zustand = z; $('wort').textContent = wort; $('bild').setAttribute('d', BILD[bild]);
  const aktiv = z === 'spielt' || z === 'pause';
  document.body.classList.toggle('ton', aktiv); $('los').classList.toggle('laeuft', aktiv || z === 'sucht'); $('los').classList.toggle('sucht', z === 'sucht');
  $('los').classList.toggle('breit', z !== 'bereit'); $('zurueck').hidden = !aktiv;
  if (!aktiv) { $('voll').style.width = ''; $('zeit').textContent = '' } stumm(); messe();
}
// Die Textkarte lässt sich verkleinern (nur der Name bleibt) oder schließen. Der Ton läuft dabei weiter.
let klein = false, weg = false;
function groesse() {
  $('karte').classList.toggle('klein', klein); if (weg) $('karte').hidden = true;
  $('auf').hidden = !klein; spitze();
}
function oeffne() { klein = weg = false; if (zustand === 'spielt' || zustand === 'pause') { zeile = -1; tick() } groesse(); if (gewaehlt) zeige(gewaehlt) }
function schliesse() {
  if (zustand === 'spielt' || zustand === 'pause' || zustand === 'sucht') { weg = true; groesse(); return }
  const v = map.getCenter(), z = map.getZoom(); waehle(naechster(), false); karte(null); map.setView(v, z, {animate: false});
}
// lesen: der ganze Text zum Scrollen, die erste Zeile ist die Entfernung
// aktion: [Beschriftung, Funktion] für einen Knopf unter dem Text
function karte(titel, absaetze, quellen, lesen, aktion) {
  const mehr = (lesen || thema) && gewaehlt && mehrVon(gewaehlt); $('mehrknopf').hidden = !mehr; if (mehr) $('mehrwort').textContent = thema ? 'Back to this topic' : `Discover ${mehr.length} things here`; $('karte').classList.toggle('mitmehr', !!mehr);
  $('karte').classList.toggle('lesen', !!lesen); $('aktion').hidden = !aktion; if (aktion) { $('aktion').textContent = aktion[0]; $('aktion').onclick = e => { e.stopPropagation(); aktion[1]() } }
  zeigeTaten(lesen || zustand === 'spielt' || zustand === 'pause' || zustand === 'sucht' ? gewaehlt : null);
  if (titel === null) { $('karte').hidden = true; return }
  $('karte').hidden = weg; $('titel').textContent = titel; delete $('titel').dataset.weit; $('karte').classList.toggle('mitwo', !!lesen && (ENTFERNUNG || !!gewaehlt?.hinweis));
  $('text').replaceChildren(...absaetze.map(a => Object.assign(document.createElement('p'), {textContent: a}))); $('text').scrollTop = 0;
  const q = $('quellen'); q.hidden = !quellen?.length;
  if (quellen?.length) {
    q.replaceChildren(T.quellen);
    quellen.forEach(([n, u], i) => { if (!/^https?:\/\//.test(u)) return; if (i) q.append(', '); q.append(Object.assign(document.createElement('a'), {textContent: n, href: u, target: '_blank', rel: 'noopener'})) });
  }
  groesse();
}
// Alles zum Lesen: wie weit es ist oder wie man hinkommt, dann die Geschichte
const lesetext = o => [...(ENTFERNUNG ? [wo(o)] : o.hinweis ? [o.hinweis] : []), ...texte[o.id].text];
const wo = o => { if (standort === 'offen') return T.bereit; const d = weit(o); return d < 8 ? T.da : T.weg(rund(d), richtung(o)) };
function waehle(o, hand) {
  mehrWeg();
  if (hand && o === gewaehlt && zustand !== 'bereit') { oeffne(); return }
  halt(); klein = false; gewaehlt = o; vonHand = hand; if (hand) nenne(null); ordne();
  if (!o) { if (standort === 'offen') { knopf('bereit', T.was, 'play'); karte(null) } else { knopf('bereit', T.vorn, 'neu'); karte(T.was, [T.alles]) } return }
  knopf('bereit', hand ? T.hoeren : T.was, 'play');
  const voll = () => karte(o.name, lesetext(o), texte[o.id].quellen, true);
  if (hand) { voll(); zeige(o) }
  // Weit weg: nur eine schmale Leiste, damit man sich selbst auf der Karte sieht. Antippen öffnet den Text.
  else if (weit(o) > LEISTE) { klein = true; voll(); $('titel').dataset.weit = '\u00a0· ' + strecke(rund(weit(o)), true) }
  else karte(null);
}
// Der nächste Vorschlag. Ohne Standort gibt es keinen, dann fragt der Knopf erst danach.
const naechster = () => standort === 'offen' ? null : bester();
function halt() { lauf++; weg = alle = false; thema = danachTat = null; clearInterval(uhr); clearTimeout(geduld); ton.pause() }

// ---------- Standort ----------
let wache = null, letzte = null;            // letzte: die jüngste Meldung des Geräts, auch wenn sie in einer anderen Stadt liegt
// Die erste Meldung des Handys ist oft nur grob oder veraltet. Darum bis zu 7 Sekunden auf eine genaue warten.
const GENAU = 50, GROB = 250;               // Meter
const hole = (warten = 15000) => new Promise((ja, nein) => {
  if (!navigator.geolocation) return nein({code: 1});
  let beste = null, w = 0, fertig = false; const ende = f => { fertig = true; clearTimeout(u1); clearTimeout(u2); navigator.geolocation.clearWatch(w); f() };
  let u1 = 0; const u2 = setTimeout(() => ende(() => beste ? ja(beste) : nein({code: 3})), warten);
  const neu = p => {
    if (fertig) return;
    if (!u1) u1 = setTimeout(() => ende(() => ja(beste)), 7000);
    if (!beste || p.coords.accuracy <= beste.coords.accuracy) beste = p;
    if (p.coords.accuracy <= GENAU || !stadtBei([p.coords.latitude, p.coords.longitude])) ende(() => ja(p));
  }, nicht = e => { if (e.code === 1 && !fertig) ende(() => nein(e)) }, wie = {enableHighAccuracy: true, maximumAge: 0};
  w = navigator.geolocation.watchPosition(neu, nicht, wie); navigator.geolocation.getCurrentPosition(neu, nicht, wie);
});
let mitgehen = false;            // Genauigkeit in Metern; ob die Karte dem Punkt folgt
const kreis = L.circle([0, 0], {radius: 0, stroke: true, color: '#1257d6', weight: 1.5, opacity: .5, fillOpacity: .12, interactive: false});
map.on('dragstart', () => { mitgehen = false });
const grob = () => `Your phone only gives a rough position, within about ${strecke(rund(genau))}. For the exact spot, turn on “Precise Location” for your browser, or go outside.`;
// Die feinen Kartenbilder gibt es nur rund um die Orte. Weiter draußen nur so nah heran, wie die Karte scharf ist.
const scharf = pos => { for (let z = stadt.zoom; z > 13; z--) { const p = map.project(pos, z).divideBy(stadt.kachel).floor(); if (da[z]?.has(p.x + '_' + p.y)) return z } return 13 };
function zentriere() {
  mitgehen = true;
  if (genau > GROB) map.fitBounds(L.latLng(ich).toBounds(genau * 2), {maxZoom: stadt.zoom}); else { const z = scharf(ich); map.setView(ich, z < stadt.zoom ? z : Math.max(z, map.getZoom())) }
}
function setze(p) {
  letzte = p; const neu = [p.coords.latitude, p.coords.longitude]; if (!rahmen.contains(neu)) return false;
  ich = neu; genau = p.coords.accuracy || 0; zeigePunkt('echt'); kreis.setLatLng(ich).setRadius(genau);
  if (genau > GENAU) kreis.addTo(map); else kreis.remove();
  const h = p.coords.heading, geht = Number.isFinite(h) && p.coords.speed > .6, e = punkt.getElement(); e?.classList.toggle('geht', geht); if (geht) e.style.setProperty('--kurs', h + 'deg');
  return true;
}
// Folgt dem Standort. Der Vorschlag wechselt nur, solange nichts läuft und nichts von Hand gewählt ist.
function folge() {
  if (wache !== null) return; let zuletzt = ich;
  wache = navigator.geolocation.watchPosition(p => {
    letzte = p; if (standort !== 'echt' || p.coords.accuracy > Math.max(GROB, genau)) return;
    const vorher = genau; if (!setze(p)) return; if (vorher > GROB && genau <= GROB) $('meldung').hidden = true;
    if (navi) { naviTick(); return }
    if (map.distance(zuletzt, ich) < 20 && !(vorher > GROB && genau <= GROB)) return; zuletzt = ich;
    if (tab !== 'karte') { ordne(); return }
    if (zustand === 'bereit' && !vonHand) { const o = bester(); if (o !== gewaehlt) waehle(o, false); else ordne(); if (mitgehen && ($('karte').hidden || klein)) { if (vorher > GROB) zentriere(); else map.panTo(ich) } }
  }, () => {}, {enableHighAccuracy: true, maximumAge: 0});
}
// Ist der Vorschlag nah, zeigt die Karte beide. Sonst zählt, dass man sich selbst sieht.
function rahme() { if (gewaehlt && map.distance(ich, gewaehlt.pos) < 250) map.setView([ich[0] * .25 + gewaehlt.pos[0] * .75, ich[1] * .25 + gewaehlt.pos[1] * .75], Math.max(stadt.zoom, map.getZoom())); else zentriere() }
let danach = false;                          // Geschichte abspielen, sobald der Standort da ist
async function finde(spielen, warten) {
  danach = spielen; halt(); klein = false; const id = lauf; knopf('sucht', T.findet, 'stopp'); karte(null);
  try {
    const p = await hole(warten);
    // Inzwischen selbst etwas getan: nur den Punkt setzen, sonst nichts ändern
    if (id !== lauf) { if (standort === 'offen' && setze(p)) { folge(); ordne(); blatt() } return }
    // In einer anderen unserer Städte: dorthin wechseln, außer jemand hat die Stadt selbst gewählt
    letzte = p; const pos = [p.coords.latitude, p.coords.longitude], hier = stadtBei(pos), ziel = hier || stadtNahe(pos);
    if (ziel && ziel.id !== stadt.id && !ausgesucht) { knopf('bereit', T.was, 'play'); if (!await wechsle(ziel.id, false)) return; if (hier) { melde(`You’re in ${hier.name}. Here’s what’s around you.`); if (danach && gewaehlt) start(); return } }
    if (!setze(p)) { knopf('bereit', T.was, 'play'); karte(T.andersWo(hier), [T.andersWoText(hier)], null, false, hier && [`Go to ${hier.name}`, () => { ausgesucht = false; wechsle(hier.id, false) }]); return }
    folge(); waehle(bester(), false);
    if (genau > GROB) { zentriere(); melde(grob()); return }
    if (!gewaehlt) return; mitgehen = true; rahme(); if (danach) start();
  } catch (e) {
    if (id !== lauf) return;
    kreis.remove(); zeigePunkt('gezogen'); standort = 'offen'; punkt.getElement()?.classList.add('platzhalter'); map.setView(ich, Math.max(stadt.zoom, map.getZoom())); ordne();
    knopf('bereit', T.was, 'play'); karte(T.keinOrt, [e?.code === 1 ? T.keinOrtText : T.langsam]);
  }
}

// ---------- Abspielen ----------
// Ein einziges Tonelement für alles: Handys erlauben Ton nur Elementen, die beim Tippen gestartet wurden.
var uhr = 0, geduld = 0, ton = new Audio();
ton.preload = 'auto';
let zeilen = [], marken = [], vorlauf = 0, zeile = -1, spur = 0, aktuell = null;
const uhrzeit = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function tick() {
  // marken: Beginn jedes Absatzes in der MP3, zuletzt die Gesamtlänge. Davor läuft bei fernen Orten der Hinweis.
  const summe = vorlauf + marken.at(-1), war = spur ? vorlauf + ton.currentTime : ton.currentTime;
  const extra = vorlauf ? 1 : 0, i = spur ? Math.max(0, marken.findLastIndex((m, n) => n < marken.length - 1 && m <= ton.currentTime + .05)) + extra : 0;
  if (i !== zeile) { zeile = i; karte(thema ? thema.q : gewaehlt.name, [zeilen[i]], aktuell.quellen); if (mehrOffen) leuchte(); else if (!geschoben && tab === 'karte' || navi?.da) zeige(gewaehlt) }
  $('voll').style.width = Math.min(100, war / summe * 100) + '%';
  $('zeit').textContent = uhrzeit(Math.max(0, summe - war));
  // Lange Absätze laufen beim Vorlesen mit
  const x = $('text'), rest = x.scrollHeight - x.clientHeight, a = spur ? marken[i - extra] : 0, b = spur ? marken[i - extra + 1] : vorlauf;
  if (rest > 4 && !x.matches(':hover')) x.scrollTo({top: rest * Math.max(0, Math.min(1, ((ton.currentTime - a) / (b - a) - .3) / .6)), behavior: 'smooth'});
}
function spielt() { if (zustand !== 'spielt') { clearTimeout(geduld); knopf('spielt', T.pause, 'pause'); clearInterval(uhr); uhr = setInterval(tick, 300); tick() } }
function pausiert() { if (zustand === 'spielt') { clearInterval(uhr); knopf('pause', T.weiter, 'play'); tick() } }
// Linkes Ende des Knopfs: 10 Sekunden zurück, auch in der Pause und mehrmals hintereinander. Weiter geht es erst mit dem Knopf selbst.
function zurueck() { if (zustand !== 'spielt' && zustand !== 'pause') return; ton.currentTime = Math.max(0, ton.currentTime - 10); tick() }
function fertigGehoert() {
  clearInterval(uhr); if (thema) { themaFertig(); return }
  gehoert.add(gewaehlt.id); merke(); const o = gewaehlt, neu = mehrVon(o) && !mehrVon(o).every(t => themaWar.has(o.id + '/' + t.id));
  // Blauer Ort: dableiben, es gibt noch mehr zu entdecken. Läuft schon die Navigation zum nächsten Halt, geht es dort weiter
  if (neu && (!navi || navi.da && o.id === navi.ids[navi.i])) { lauf++; ton.pause(); vonHand = true; if (!mehrOffen) { klein = false; karte(o.name, lesetext(o), texte[o.id].quellen, true) } weiterMit('Discover more', () => oeffneMehr()); ordne(); if (mehrOffen) maleMehr(); else zeige(o); return }
  if (navi?.da && gewaehlt.id === navi.ids[navi.i]) { lauf++; ton.pause(); mehrWeg(); karte(gewaehlt.name, lesetext(gewaehlt), aktuell.quellen, true); knopf('weiter', navi.i < navi.ids.length - 1 ? 'Next stop' : navi.direkt ? 'Done' : 'Finish the trip', 'play'); ordne(); zeige(gewaehlt); return }
  const wartet = navi?.wartet; waehle(naechster(), false); if (wartet) { navi.wartet = false; naviTick() }
}
function nurText() {
  const t = thema; halt(); klein = false; if (mehrOffen && t) { thema = t; knopf('gelesen', 'Done', 'play'); melde(T.stumm); return }
  knopf('gelesen', T.was, 'play'); karte(t ? t.q : gewaehlt.name, [T.stumm, ...zeilen], aktuell.quellen); zeige(gewaehlt);
}

// t: ein Thema des blauen Ortes statt seiner Geschichte
function start(t) {
  const o = gewaehlt, a = alle; geschoben = false; if (!vonHand) klein = false; halt(); const id = lauf; alle = a && !!t; thema = t || null; aktuell = t ? {text: t.text, quellen: t.quellen} : texte[o.id]; marken = t ? t.times : zeiten[o.id];
  const d = standort === 'offen' ? 0 : weit(o), fern = !t && ENTFERNUNG && d > FERN, h = fern ? himmel(o) : 0;
  vorlauf = fern ? zeiten.hinweis[h] : 0; zeile = -1;
  zeilen = [...(fern ? [T.fern(rund(d), richtung(o))] : []), ...aktuell.text];
  karte(t ? t.q : o.name, [zeilen[0]], aktuell.quellen); if (!mehrOffen) zeige(o); knopf('sucht', T.laedt, 'stopp');
  const ab = n => { spur = n; ton.src = n ? `${stadt.id}/audio/${o.id}${t ? '-' + t.id : ''}.mp3` : `${stadt.id}/audio/hint-${h}.mp3`; ton.play().catch(e => { if (id === lauf && e?.name !== 'AbortError') nurText() }) };
  ton.onplaying = () => { if (id === lauf) spielt() };
  // Anruf, Kopfhörer raus oder Pause auf dem Sperrbildschirm
  ton.onpause = () => { if (id === lauf && !ton.ended) pausiert() };
  ton.onended = () => { if (id === lauf) spur ? fertigGehoert() : ab(1) };
  ton.onerror = () => { if (id === lauf) nurText() };
  geduld = setTimeout(() => { if (id === lauf && zustand === 'sucht') nurText() }, 20000);
  ab(fern ? 0 : 1);
  if (navigator.mediaSession && self.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({title: t ? t.name : o.name, artist: 'street.wise', album: t ? o.name : stadt.name, artwork: [{src: new URL('lib/icon-512.png', location.href).href, sizes: '512x512', type: 'image/png'}]});
}

// ---------- Mehr entdecken: die Themen der blauen Orte ----------
// Ein Blatt mit Kacheln, jede öffnet ein Thema mit Bild, Text und etwas zum Suchen. Gespielt wird mit demselben Knopf und demselben Ton.
// mehrOffen: das Blatt ist auf. gezeigt: das geöffnete Thema, sonst die Kacheln. thema: was gerade läuft. alle: danach geht es von selbst weiter
var mehrOffen = false, gezeigt = null, thema = null, alle = false, danachTat = null, themaWar = new Set(), entdeckt = new Set();
const merkeMehr = () => schreib('sw-mehr-' + stadt.id, {g: [...themaWar], f: [...entdeckt]});
const PFEIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4.5 20 12 8 19.5z"/></svg>';
const bildVon = t => `<svg class="bild" viewBox="0 0 320 170" role="img" aria-label="Drawing: ${esc(t.name)}">${t.pic}</svg>`;
function weiterMit(wort, tat) { knopf('mehr', wort, 'play'); danachTat = tat }
function oeffneMehr(t) { mehrOffen = true; vonHand = true; $('mehr').hidden = false; document.body.classList.add('mehrauf'); stadtmenue(false); $('feld').blur(); gezeigt = t || null; if (zustand === 'mehr') knopf('bereit', T.hoeren, 'play'); maleMehr(); $('mehr').querySelector('h2').focus({preventScroll: true}) }
// Nur das Blatt schließen, der Ton bleibt, wie er ist
function mehrWeg() { if (!mehrOffen) return; mehrOffen = false; gezeigt = null; $('mehr').hidden = true; document.body.classList.remove('mehrauf', 'stumm') }
function mehrZu() {
  mehrWeg(); const o = gewaehlt; if (!o) return;
  if (zustand === 'spielt' || zustand === 'pause' || zustand === 'sucht') { if (tab === 'karte' || navi?.da) oeffne() }
  else if (zustand === 'mehr') { klein = weg = false; karte(o.name, lesetext(o), texte[o.id].quellen, true); if (tab === 'karte' || navi?.da) zeige(o) }
  else { halt(); knopf('bereit', T.hoeren, 'play'); waehle(o, true) }
  if (!$('mehrknopf').hidden) $('mehrknopf').focus({preventScroll: true});
}
function maleMehr() {
  const o = gewaehlt, l = mehrVon(o), t = gezeigt, war = x => themaWar.has(o.id + '/' + x.id), fund = l.filter(x => entdeckt.has(o.id + '/' + x.id)).length, gehoertZahl = l.filter(war).length;
  $('mehr').innerHTML = `<div class="mkopf">${t ? '<button type="button" class="mback" data-m="zurueck">‹ All topics</button>' : ''}<h2 tabindex="-1">${esc(t ? t.name : o.name)}${t ? '' : `<small>${[l.length + ' topics', gehoertZahl && gehoertZahl + ' heard', fund && fund + ' found'].filter(Boolean).join(' · ')}</small>`}</h2><button type="button" class="mzu" data-m="zu" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg></button></div>`
    + (t ? `<div class="mthema">${bildVon(t)}<div><p class="mart">${esc(t.kind)}${inZeit(t) ? ' <b>In season now</b>' : ''}</p><h3>${esc(t.q)}</h3>${t.text.map(p => `<p class="mp">${esc(p)}</p>`).join('')}
<div class="msuch"><div><strong>Look for it</strong>${esc(t.look)}</div><button type="button" data-m="fund" aria-pressed="${entdeckt.has(o.id + '/' + t.id)}"></button></div><p class="mmerk">${esc(t.keep)}</p><p class="mquell">${T.quellen}${t.quellen.filter(q => /^https?:\/\//.test(q[1])).map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>`).join(', ')}</p></div></div>`
    : `<div class="mkacheln">${l.map(x => `<button type="button" data-m="thema" data-w="${x.id}" class="${war(x) ? 'war' : ''}">${bildVon(x)}<span>${esc(x.name)}<small>${uhrzeit(x.times.at(-1))}${inZeit(x) ? ' · in season' : ''}</small></span>${war(x) ? '<i role="img" aria-label="heard">✓</i>' : ''}</button>`).join('')}<button type="button" class="malle" data-m="alle">${PFEIL}<span>Play all<small>${Math.round(l.reduce((s, x) => s + x.times.at(-1), 0) / 60)} minutes</small></span></button></div>`);
  fundWort(); leuchte(true); if (zustand === 'bereit') knopf('bereit', T.hoeren, 'play'); stumm();
}
const fundWort = () => { const b = $('mehr').querySelector('[data-m=fund]'); if (b) b.textContent = b.getAttribute('aria-pressed') === 'true' ? 'Found ✓' : 'Found it' };
// Bei den Kacheln gibt es ohne Ton nichts zu drücken, dann verschwindet der rote Knopf. Beim Thema steht die Länge darauf
function stumm() { document.body.classList.toggle('stumm', mehrOffen && !gezeigt && zustand === 'bereit'); if (mehrOffen && gezeigt && zustand === 'bereit') { $('los').classList.add('breit'); $('zeit').textContent = uhrzeit(gezeigt.times.at(-1)) } }
// Der Absatz, der gerade gelesen wird, ist hinterlegt und bleibt im Bild
function leuchte(still) {
  if (!gezeigt) return; const p = [...$('mehr').querySelectorAll('.mp')], i = thema === gezeigt && (zustand === 'spielt' || zustand === 'pause') ? zeile : -1;
  p.forEach((e, n) => e.classList.toggle('an', n === i)); if (still || i < 1) return;
  const b = $('mehr').querySelector('.mthema'), r = b.getBoundingClientRect(), q = p[i].getBoundingClientRect(); if (q.top < r.top || q.bottom > r.bottom - 96) b.scrollBy({top: q.top - r.top - 20, behavior: 'smooth'});
}
const danachKommt = t => { const l = mehrVon(gewaehlt); return l[l.indexOf(t) + 1] };
function themaFertig() {
  const t = thema, n = danachKommt(t), weiter = alle && n; themaWar.add(gewaehlt.id + '/' + t.id); merkeMehr();
  // Inzwischen am nächsten Halt angekommen: dort geht es weiter
  if (navi?.wartet) { navi.wartet = false; halt(); knopf('bereit', T.was, 'play'); mehrWeg(); naviTick(); return }
  if (navi && !navi.da && !mehrOffen) { waehle(naechster(), false); return }
  if (weiter) { if (mehrOffen && gezeigt) gezeigt = n; start(n); if (mehrOffen) maleMehr(); return }
  halt(); const zeigeNaechstes = () => { if (!n) { oeffneMehr(); return } oeffneMehr(n); start(n) };
  if (!mehrOffen) { klein = false; karte(gewaehlt.name, lesetext(gewaehlt), texte[gewaehlt.id].quellen, true) }
  weiterMit(n ? 'Next topic' : 'All topics', zeigeNaechstes); if (mehrOffen) { leuchte(); if (!gezeigt) maleMehr() } else if (tab === 'karte' || navi?.da) zeige(gewaehlt);
}
$('mehr').addEventListener('click', e => {
  const b = e.target.closest('[data-m]'); if (!b) return; const l = mehrVon(gewaehlt), w = b.dataset.w && l.find(t => t.id === b.dataset.w);
  ({
    zu: mehrZu, zurueck() { const t = gezeigt; gezeigt = null; if (zustand === 'mehr') knopf('bereit', T.hoeren, 'play'); maleMehr(); $('mehr').querySelector(`[data-w=${t.id}]`)?.focus() },
    // Ein anderes Thema beendet, was gerade läuft
    thema() { if (thema !== w) { halt(); knopf('bereit', T.hoeren, 'play') } gezeigt = w; maleMehr(); $('mehr').querySelector('h2').focus({preventScroll: true}) },
    alle() { gezeigt = l[0]; alle = true; start(l[0]); maleMehr() },
    fund() { const k = gewaehlt.id + '/' + gezeigt.id, da = !entdeckt.delete(k); if (da) entdeckt.add(k); merkeMehr(); b.setAttribute('aria-pressed', da); fundWort() }
  })[b.dataset.m]?.();
});
$('mehr').addEventListener('keydown', e => { if (e.key === 'Escape') mehrZu() });
$('mehrknopf').addEventListener('click', e => { e.stopPropagation(); oeffneMehr(thema) });

// ---------- Suche, Filter, Standort-Knopf ----------
const THEMEN = [['', 'All'], ['M', 'Nature'], ['G', 'History'], ['A', 'Architecture & art'], ['K', 'Curious'], ['E', 'Food & drink'], ['B', 'Bars 🍻']];
function filtere(f) {
  filter = f; for (const b of $('filter').children) b.setAttribute('aria-pressed', b.dataset.f === f);
  if (zustand === 'bereit' && !vonHand && standort !== 'offen') { const v = map.getCenter(), z = map.getZoom(); waehle(bester(), false); map.setView(v, z, {animate: false}) } else ordne();
}
for (const [f, t] of THEMEN) {
  const b = Object.assign(document.createElement('button'), {type: 'button', textContent: t}); b.dataset.f = f;
  b.onclick = () => { filtere(f); b.scrollIntoView({block: 'nearest', inline: 'nearest'}) }; $('filter').append(b);
}
// Sucht im Namen und im Namen vor Ort, ohne Rücksicht auf Umlaute und ß
const glatt = s => String(s || '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[^a-z0-9 ]/g, '');
const ae = s => s.replace(/[äöüÄÖÜ]/g, c => c.toLowerCase().normalize('NFD')[0] + 'e');
let gefunden = [];
function suche() {
  const w = glatt($('feld').value).trim(); $('leer').hidden = !$('feld').value; $('treffer').hidden = !w; $('filter').hidden = $('mitte').hidden = !!w; $('staedte').hidden = true; zeigeInstall();
  if (!w) { gefunden = []; return }
  const teile = w.split(/ +/), rang = x => x.n.startsWith(w) ? 0 : (' ' + x.n).includes(' ' + w) ? 1 : 2;
  gefunden = kartei.filter(x => teile.every(t => x.alle.includes(t))).sort((a, b) => rang(a) - rang(b) || a.n.localeCompare(b.n)).slice(0, 12).map(x => x.o);
  $('treffer').replaceChildren(...gefunden.map(o => {
    const b = document.createElement('button'); b.type = 'button';
    b.append(Object.assign(document.createElement('span'), {textContent: o.name}), Object.assign(document.createElement('small'), {textContent: standort === 'offen' ? artWort(o) : strecke(rund(weit(o)), true)}));
    b.onclick = () => nimm(o); return b;
  }));
  if (!gefunden.length) $('treffer').append(Object.assign(document.createElement('p'), {textContent: 'No place found. Try another name.'}));
}
function zu() { $('feld').value = ''; $('feld').blur(); suche() }
function nimm(o) {
  zu(); if (!passt(o)) filtere('');
  waehle(o, true);
}
$('feld').addEventListener('input', suche);
$('feld').addEventListener('keydown', e => { if (e.key === 'Escape') zu() });
$('suche').addEventListener('submit', e => { e.preventDefault(); if (gefunden[0]) nimm(gefunden[0]) });
$('leer').addEventListener('click', () => { zu(); $('feld').focus() });
map.on('dragstart', () => { if (!$('treffer').hidden) zu(); else $('feld').blur() });
map.on('click', () => {
  if (!$('staedte').hidden) return stadtmenue(false); if (mehrOffen) return mehrZu();
  if (!$('treffer').hidden) return zu(); $('feld').blur();
  if (benannt) return nenne(null);
  if (!$('karte').hidden) { klein = true; groesse() }
});
$('schliessen').addEventListener('click', e => { e.stopPropagation(); schliesse() });
$('karte').addEventListener('click', () => { if (klein) oeffne() });

// ---------- Auswahl der Stadt ----------
function stadtmenue(auf) {
  $('staedte').hidden = !auf; $('stadtwahl').setAttribute('aria-expanded', auf); if (!auf) return; $('treffer').hidden = true;
  const hier = letzte && stadtBei([letzte.coords.latitude, letzte.coords.longitude]);
  $('staedte').replaceChildren(...STAEDTE.map(s => {
    const b = document.createElement('button'), x = document.createElement('span'); b.type = 'button'; b.setAttribute('role', 'menuitemradio'); b.setAttribute('aria-checked', s.id === stadt.id);
    x.append(s.name, Object.assign(document.createElement('small'), {textContent: `${s.orte} places · ${s === hier ? 'you are here' : s.land}`}));
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'; b.prepend(x);
    b.onclick = () => { stadtmenue(false); $('stadtwahl').focus(); wechsle(s.id, true) }; return b;
  }));
  $('staedte').querySelector('[aria-checked=true]').focus({preventScroll: true});
}
$('stadtwahl').addEventListener('click', () => stadtmenue($('staedte').hidden));
$('staedte').addEventListener('keydown', e => {
  const l = [...$('staedte').children], i = l.indexOf(document.activeElement); if (e.key === 'Escape') { stadtmenue(false); $('stadtwahl').focus() }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length].focus() }
});
map.on('dragstart', () => stadtmenue(false));

let meldUhr = 0;
function melde(t, aktion) {
  $('meldung').textContent = t; if (aktion) $('meldung').append(Object.assign(document.createElement('button'), {type: 'button', textContent: aktion[0], onclick() { $('meldung').hidden = true; aktion[1]() }})); $('meldung').hidden = false; clearTimeout(meldUhr); meldUhr = setTimeout(() => { $('meldung').hidden = true }, 7000) }
$('mitte').addEventListener('click', async () => {
  const knopf = $('mitte'); if (knopf.classList.contains('sucht')) return;
  $('meldung').hidden = true; geschoben = true; if (navi && !navi.da) { navi.folgt = true; naviTick(); return }
  if (standort === 'echt' && genau <= GROB) { zentriere(); return }        // der Standort läuft schon mit
  knopf.classList.add('sucht');
  try {
    const p = await hole(), hier = stadtBei([p.coords.latitude, p.coords.longitude]); letzte = p;
    // Der Knopf heißt „zu mir“: also auch in die Stadt, in der man gerade ist
    if (hier && hier.id !== stadt.id) { ausgesucht = false; if (await wechsle(hier.id, false)) melde(`You’re in ${hier.name}.`); return }
    if (!setze(p)) { melde(`${T.andersWo()}. Tap any place on the map and listen from where you are.`); return }
    folge(); if (zustand === 'bereit' && !vonHand) waehle(bester(), false); else ordne();
    blatt(); zentriere(); if (genau > GROB) melde(grob());
  } catch (e) { melde(e?.code === 1 ? 'I can’t see where you are. Allow location for this page in your browser settings.' : 'I couldn’t find your position. Try again outside.') }
  finally { knopf.classList.remove('sucht') }
});

// ---------- Menü unten: Karte, Ausflug, Navigation, Favoriten ----------
var tab = 'karte', ausflug = {ids: []}, planweg = null, planlauf = 0, herz = new Set(), navi = null, ruhe = null, einstellen = false, verworfen = new Set();
const nachId = () => new Map(orte.map(o => [o.id, o])), halteVon = ids => { const m = nachId(); return ids.map(i => m.get(i)).filter(Boolean) }, ort = id => orte.find(o => o.id === id);
const WIE = {foot: ['Walk', 'on foot', 'walking'], bike: ['Bike', 'by bike', 'bicycling'], car: ['Car', 'by car', 'driving']};
const ICON = {
  tausch: '<path d="M4 9h13l-3.5-3.5M20 15H7l3.5 3.5"/>', raus: '<path d="M7 7l10 10M17 7 7 17"/>', hin: '<path d="M20 4 4 11l7 2 2 7z"/>', herz: '<path d="M12 20S4 15 4 9.2A4.2 4.2 0 0 1 12 7.2 4.2 4.2 0 0 1 20 9.2C20 15 12 20 12 20z"/>',
  foot: '<circle cx="13" cy="4.5" r="1.7"/><path d="M9 21l2.5-6-2-2.5 1-5 3 1 1.5 2.5 2.5 1M12 15l2.5 2 .5 4M10.5 7.5 7.5 9.5 7 13"/>',
  bike: '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l3.5-7h6L18 16M9.5 9 13 16h-2M14.5 6H17"/>',
  car: '<path d="M4 17v-4l2-5.5A2 2 0 0 1 8 6h8a2 2 0 0 1 2 1.5L20 13v4zM4 13h16M6 17v2M18 17v2"/>'
};
const svg = (n, k = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" class="${k}">${ICON[n]}</svg>`;
const dauerWort = m => { m = m < 60 ? Math.max(1, Math.round(m)) : Math.round(m / 5) * 5; return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` };
const startPunkt = () => standort === 'offen' ? stadt.start : ich;
const naviIds = () => navi ? navi.ids : ausflug.ids;

function zeigeTab(t) {
  if (mehrOffen) mehrZu(); tab = t; document.body.dataset.tab = t; stadtmenue(false); if (t !== 'karte' && $('feld').value) zu();
  for (const b of $('menue').querySelectorAll('button')) if (b.dataset.tab === t) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  if (t !== 'karte') nenne(null);
  // Mit dem Blatt davor braucht die Karte mehr Spielraum, sonst lässt sich ein langer Ausflug nicht in den freien Teil schieben
  map.setMaxBounds(rahmen.pad(t === 'karte' ? .12 : 1));
  blatt(); ordne(); zeichne();
  if (t === 'karte') { if (zustand === 'bereit' && !vonHand && standort !== 'offen') waehle(bester(), false); spitze() }
  else if (navi && t === 'navi') { navi.folgt = true; if (navi.da) zeige(ort(navi.ids[navi.i])); else naviTick() } else { ueberblick(); if (!navi && t !== 'herz') holePlanweg() }
}
for (const b of $('menue').querySelectorAll('button')) b.addEventListener('click', () => zeigeTab(b.dataset.tab));
// Wie viel unten verdeckt ist. Danach richten sich Quellenangabe, Standort-Knopf und Kartenausschnitt
const quer = () => matchMedia('(max-height:520px) and (min-width:600px)').matches;     // Handy quer: das Blatt steht links statt unten
function messe() {
  const b = $('blatt'); document.documentElement.style.setProperty('--blatt', (b.hidden || quer() ? 0 : b.offsetHeight) + 'px');
  const n = ausflug.ids.length; $('anzahl').hidden = !n; $('anzahl').textContent = n; $('laeuft').hidden = !navi;
}
addEventListener('resize', messe);
function blatt() {
  const b = $('blatt'), da = tab === 'navi' && !!navi?.da, fahrt = tab === 'navi' && !!navi && !navi.da;
  document.body.classList.toggle('da', da); document.body.classList.toggle('unterwegs', fahrt); b.hidden = tab === 'karte' || da; $('weiser').hidden = !fahrt;
  if (!b.hidden) {
    const f = b.contains(document.activeElement) && document.activeElement.dataset, y = b.dataset.t === tab ? b.scrollTop : 0;
    b.dataset.t = tab; b.innerHTML = tab === 'tour' ? blattAusflug() : tab === 'navi' ? blattNavi() : blattHerz(); b.classList.toggle('kurz', tab === 'tour' && !!b.querySelector('.halte')); b.scrollTop = y;
    if (f) [...b.querySelectorAll('[data-a]')].find(e => e.dataset.a === f.a && e.dataset.w === f.w)?.focus({preventScroll: true});
  }
  $('tourzeile').hidden = !da; if (da) { $('tourwo').textContent = navi.direkt ? 'You’re here' : `${navi.i + 1} of ${navi.ids.length}`; if (!navi.direkt) $('tourwo').prepend(Object.assign(document.createElement('span'), {textContent: 'Stop '})); $('tourweiter').textContent = navi.i < navi.ids.length - 1 ? 'Next stop' : navi.direkt ? 'Done' : 'Finish the trip'; $('tourende').hidden = navi.i >= navi.ids.length - 1 }
  zeigeTaten($('taten').hidden ? null : gewaehlt); messe();
}

// ---------- Ausflug planen ----------
function ladeAusflug() {
  const k = stadt.id, m = nachId(), a = lies('sw-ausflug-' + k, {}), r = lies('sw-navi-' + k);
  ausflug = {minuten: a.minuten || 120, art: stadt.wege.includes(a.art) ? a.art : stadt.wege[0], themen: (a.themen || []).filter(t => t === 'M' ? orte.some(mehrVon) : SYMBOL[t]), ids: (a.ids || []).filter(i => m.has(i))};
  herz = new Set(lies('sw-herz-' + k, []).filter(i => m.has(i))); navi = null; planweg = null; planlauf++; einstellen = false; verworfen.clear();
  ruhe = r && Date.now() - r.von < 6 * 3600e3 && r.ids.every(i => m.has(i)) ? r : null; wege.clearLayers();
}
const merkeAusflug = () => schreib('sw-ausflug-' + stadt.id, ausflug);
const ziele = (start, l) => { let p = start; return [start, ...l.map(o => p = eingang(o, p))] };
function planzeit() {
  const l = halteVon(ausflug.ids), bleib = l.reduce((s, o) => s + WEG.bleibt(o) + WEG.ART[ausflug.art].extra, 0);
  if (planweg?.geo) return {m: planweg.m, min: planweg.min + bleib, teile: planweg.teile.map(t => t.min)};
  let p = startPunkt(); const teile = l.map(o => { const d = WEG.fahrt(p, o.pos, ausflug.art); p = o.pos; return d });
  return {m: teile.reduce((a, b) => a + b, 0) * WEG.ART[ausflug.art].tempo, min: teile.reduce((a, b) => a + b, 0) + bleib, teile};
}
// Der echte Weg für die Liste. Schon da und noch vom selben Start: nichts zu tun
async function holePlanweg(still) {
  const von = startPunkt().slice(); if (!ausflug.ids.length || planweg && WEG.weite(planweg.von, von) < 150) return false;
  const n = ++planlauf, r = await WEG.route(ziele(von, halteVon(ausflug.ids)), ausflug.art); if (n !== planlauf) return false;
  planweg = {...(r || {fehlt: true}), von}; if (!still) { blatt(); zeichne(); if (tab === 'tour' || tab === 'navi') ueberblick() } return true;
}
// Neue Liste: in gute Reihenfolge bringen, merken, den echten Weg holen
async function setzeAusflug(l, kuerzen) {
  if (navi && !navi.direkt) return aendereUnterwegs(l); ruhe = null; if (!navi) merkeNavi();
  ausflug.ids = WEG.sortiere(startPunkt(), l).map(o => o.id); merkeAusflug(); planweg = null; planlauf++; blatt(); ordne(); zeichne(); if (tab === 'tour') ueberblick();
  if (!l.length || !await holePlanweg(true)) return;
  // Die Straßen sind manchmal länger als geschätzt: dann fällt der unwichtigste Halt weg
  if (kuerzen && planweg.geo && planzeit().min > ausflug.minuten * 1.12 && l.length > 2) { const arm = halteVon(ausflug.ids).sort((a, b) => a.g + a.w - b.g - b.w)[0]; return setzeAusflug(halteVon(ausflug.ids).filter(o => o !== arm), kuerzen - 1) }
  blatt(); zeichne(); if (tab === 'tour') ueberblick();
}
// Unterwegs bleibt stehen, was schon besucht ist. Nur der Rest wird neu geordnet.
function aendereUnterwegs(l) {
  const n = navi, war = n.ids.slice(0, n.i + (n.da ? 1 : 0)), jetzt = n.ids[n.i], rest = WEG.sortiere(ich, l.filter(o => !war.includes(o.id))).map(o => o.id);
  n.ids = [...war, ...rest]; ausflug.ids = n.ids.slice(); planweg = null; merkeAusflug(); if (!n.da && !rest.length) { naviEnde(true); return }
  if (!n.da && n.ids[n.i] !== jetzt) { Object.assign(n, {r: null, l: null, ab: 0, ende: false, wartet: false}); neuerWeg() } merkeNavi(); blatt(); ordne(); zeichne(); holeRest();
}
function schlageVor() {
  const l = WEG.schlageVor({orte, start: startPunkt(), minuten: ausflug.minuten, art: ausflug.art, themen: ausflug.themen, gehoert});
  if (!l.length) { melde('Nothing fits into that time from here. Try more time, or another way of getting around.'); return }
  einstellen = false; verworfen.clear(); $('blatt').scrollTop = 0; setzeAusflug(l, 2);
}
const woher = () => standort === 'echt' ? 'where you are' : standort === 'gezogen' ? 'the blue dot' : stadt.startName;
const wahl = (a, liste, an) => `<div class="wahl" role="group">${liste.map(([w, t, i]) => `<button type="button" data-a="${a}" data-w="${w}" aria-pressed="${an(w)}">${i || ''}${t}</button>`).join('')}</div>`;
const DIENST = '<p class="leise">Routes come from the free <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener">OpenStreetMap route service</a>. Your start point and stops are sent there and saved in its log. A path is wrong? <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">Fix the map</a></p>';
function blattAusflug() {
  if (navi && !navi.direkt) {
    const l = halteVon(navi.ids), fertig = navi.i + (navi.da ? 1 : 0);
    return `<h2>Your trip</h2><p class="summe">${navi.da ? 'You’re at' : 'You’re on your way to'} stop ${navi.i + 1} of ${l.length}.</p><ol class="halte">${l.map((o, i) => `<li${i < fertig ? ' class="war"' : ''}><button type="button" class="halt" data-a="zeig" data-w="${o.id}"><i>${i + 1}</i><span>${esc(o.name)}<small>${i < navi.i ? 'Done' : i === navi.i ? (navi.da ? 'You’re here' : 'Next') : artWort(o)}</small></span></button>${i < fertig ? '' : `<button type="button" class="rund" data-a="tausch" data-w="${o.id}" aria-label="Swap ${esc(o.name)} for another place">${svg('tausch')}</button><button type="button" class="rund" data-a="raus" data-w="${o.id}" aria-label="Remove ${esc(o.name)}">${svg('raus')}</button>`}</li>`).join('')}</ol>
<p class="leise">To add a stop, tap a place on the map, then “Add to trip”.</p><div class="klebt"><button type="button" class="gross" data-a="zurnavi">Back to navigation</button></div>`;
  }
  if (!ausflug.ids.length || einstellen) {
    const themen = THEMEN.slice(1).filter(t => !(t[0] === 'B' && ausflug.art === 'car') && !(t[0] === 'M' && !orte.some(mehrVon)));
    return `<div class="bkopf"><h2>Plan a trip</h2>${ausflug.ids.length ? '<button type="button" class="schmal" data-a="zurueckplan">Back</button>' : ''}</div>
<h3>Your time</h3>${wahl('zeit', [[60, '1 h'], [120, '2 h'], [180, '3 h'], [300, '5 h']], w => w === ausflug.minuten)}
<h3>What do you like?</h3>${wahl('thema', [['', 'A bit of everything'], ...themen], w => w ? ausflug.themen.includes(w) : !ausflug.themen.length)}
<h3>Getting around</h3>${wahl('art', stadt.wege.map(w => [w, WIE[w][0], svg(w)]), w => w === ausflug.art)}
${ausflug.art === 'car' ? '<p class="leise">No bars on a trip by car.</p>' : ''}<div class="klebt"><button type="button" class="gross" data-a="vorschlag">Suggest a trip</button></div>
<p class="leise">It starts at ${esc(woher())}. You can change every stop afterwards. Or choose the places yourself: tap one on the map, then “Add to trip”.</p>${DIENST}`;
  }
  const l = halteVon(ausflug.ids), z = planzeit();
  return `<div class="bkopf"><h2>Your trip</h2><button type="button" class="schmal" data-a="einstellen">Change</button></div>
<p class="summe"><b>${l.length} ${l.length === 1 ? 'stop' : 'stops'}</b> · ${strecke(rund(z.m), true)} ${WIE[ausflug.art][1]} · about ${dauerWort(z.min)}</p>
${planweg?.fehlt ? '<p class="leise">The route service doesn’t answer right now, so the line on the map is only a straight one.</p>' : ''}
<ol class="halte"><li class="von">From ${esc(woher())}</li>${l.map((o, i) => `<li><button type="button" class="halt" data-a="zeig" data-w="${o.id}"><i>${i + 1}</i><span>${esc(o.name)}<small>${dauerWort(z.teile[i] || 0)} ${WIE[ausflug.art][1]} · ${artWort(o)}</small></span></button><button type="button" class="rund" data-a="tausch" data-w="${o.id}" aria-label="Swap ${esc(o.name)} for another place">${svg('tausch')}</button><button type="button" class="rund" data-a="raus" data-w="${o.id}" aria-label="Remove ${esc(o.name)}">${svg('raus')}</button></li>`).join('')}</ol>
<div class="zwei"><button type="button" class="hell" data-a="vorschlag">Another trip</button><button type="button" class="hell" data-a="leeren">Clear</button></div>
<p class="leise">To add a stop, tap a place on the map, then “Add to trip”. The time includes listening and looking around.</p>
<div class="klebt"><button type="button" class="gross" data-a="los">Start the trip</button></div>`;
}

// ---------- Favoriten ----------
const merkeHerz = () => schreib('sw-herz-' + stadt.id, [...herz]);
const zeileOrt = (o, rechts) => `<li><button type="button" class="halt" data-a="zeig" data-w="${o.id}"><i class="${farbe(o)}"><svg viewBox="0 0 24 24" aria-hidden="true">${zeichen(o)}</svg></i><span>${esc(o.name)}<small>${standort === 'offen' ? '' : strecke(rund(weit(o)), true) + ' · '}${artWort(o)}</small></span></button>${rechts}</li>`;
const knopfHin = o => `<button type="button" class="rund blau" data-a="hin" data-w="${o.id}" aria-label="Take me to ${esc(o.name)}">${svg('hin')}</button>`;
function blattHerz() {
  const l = halteVon([...herz]); if (standort !== 'offen') l.sort((a, b) => weit(a) - weit(b));
  if (!l.length) return `<h2>Favorites</h2><p>Nothing here yet. Open a place and tap the heart.</p><button type="button" class="gross" data-a="zurkarte">Back to the map</button>`;
  return `<h2>Favorites</h2><ol class="halte">${l.map(o => zeileOrt(o, knopfHin(o) + `<button type="button" class="rund rot" data-a="herzweg" data-w="${o.id}" aria-label="Remove ${esc(o.name)} from favorites">${svg('herz', 'voll')}</button>`)).join('')}</ol>
${l.length > 1 ? '<button type="button" class="hell" data-a="herztour">Make a trip of these</button>' : ''}`;
}
// Zeile unter dem Text: Herz, zum Ausflug, hinführen
function zeigeTaten(o) {
  $('taten').hidden = $('herz').hidden = !o; if (!o) return;
  $('herz').setAttribute('aria-pressed', herz.has(o.id)); $('herz').setAttribute('aria-label', herz.has(o.id) ? 'Remove from favorites' : 'Add to favorites');
  const drin = ausflug.ids.includes(o.id); $('dazu').textContent = drin ? 'In your trip ✓' : 'Add to trip'; $('dazu').setAttribute('aria-pressed', drin);
}
$('herz').addEventListener('click', e => { e.stopPropagation(); const o = gewaehlt; if (!o) return; if (!herz.delete(o.id)) herz.add(o.id); merkeHerz(); zeigeTaten(o) });
$('dazu').addEventListener('click', e => {
  e.stopPropagation(); const o = gewaehlt, l = halteVon(ausflug.ids); if (!o) return;
  if (l.includes(o)) { setzeAusflug(l.filter(x => x !== o)); melde(`${o.name} is no longer in your trip.`) }
  else if (l.length >= 20) melde('A trip can have up to 20 stops.');
  else { setzeAusflug([...l, o]); melde(l.length ? `Added. Your trip has ${l.length + 1} stops.` : 'Added. This is the first stop of your trip.', ['See the trip', () => { einstellen = false; zeigeTab('tour') }]) }
  zeigeTaten(o);
});
$('hin').addEventListener('click', e => { e.stopPropagation(); if (gewaehlt) starte([gewaehlt.id], true) });

// ---------- Weg auf der Karte ----------
var wege = L.layerGroup().addTo(map);
function linie(geo, blass, gerade) {
  if (geo.length < 2) return;
  L.polyline(geo, {color: '#fff', weight: blass ? 8 : 11, opacity: blass ? .7 : .95, interactive: false}).addTo(wege);
  L.polyline(geo, {color: '#1257d6', weight: blass ? 4 : 6, opacity: blass ? .45 : 1, dashArray: gerade ? '1 11' : null, interactive: false}).addTo(wege);
}
function zeichne() {
  wege.clearLayers(); if (tab === 'herz') return;
  if (navi) {
    const rest = halteVon(navi.ids).slice(navi.i); let p = rest[0]?.pos;
    if (navi.da || tab !== 'karte') for (const o of rest.slice(1)) { const t = navi.plan?.get(o.id); linie(t || [p, o.pos], true, !t); p = o.pos }
    if (!navi.da && rest[0]) { if (navi.r?.geo) linie(navi.r.geo); else linie([ich, rest[0].pos], false, true) }
  } else if (tab === 'tour' || (tab === 'navi' && ausflug.ids.length)) { if (planweg?.geo) linie(planweg.geo); else linie([startPunkt(), ...halteVon(ausflug.ids).map(o => o.pos)], false, true) }
}
// Start und alle Halte in den freien Teil der Karte zwischen Kopfzeile und Blatt
function ueberblick() {
  const l = tab === 'herz' ? halteVon([...herz]) : navi ? halteVon(navi.ids).slice(navi.i) : halteVon(ausflug.ids); if (!l.length || navi && tab === 'navi') return; messe();
  const q = quer(), u = $('blatt').hidden || q ? 0 : $('blatt').offsetHeight, unten = u + $('menue').offsetHeight;
  // Zwischenstufen beim Zoom, damit der kleine Ausschnitt gut gefüllt ist
  map.options.zoomSnap = .25; map.fitBounds(L.latLngBounds([...(tab === 'herz' ? [] : [startPunkt()]), ...l.map(o => o.pos), ...(!navi && tab !== 'herz' && planweg?.geo || [])]), {paddingTopLeft: [28 + (q ? $('blatt').offsetWidth : 0), 58], paddingBottomRight: [28, Math.min(unten + 40, map.getSize().y - 200)], maxZoom: 17, animate: false}); map.options.zoomSnap = 1;
}

// ---------- Navigation ----------
// Kurzer Ton bei der Ankunft, nur wenn gerade keine Geschichte läuft. Handys erlauben ihn, wenn er einmal beim Tippen angestoßen wurde.
const gong = new Audio('lib/da.mp3'); gong.preload = 'auto';
const entsperre = () => { gong.muted = true; gong.play().then(() => { gong.pause(); gong.currentTime = 0; gong.muted = false }).catch(() => { gong.muted = false }) };
const klingle = () => { gong.currentTime = 0; gong.play().catch(() => {}); navigator.vibrate?.([120, 80, 120]) };
let wachhalter = null;
const wach = () => navigator.wakeLock?.request('screen').then(w => { wachhalter = w; w.addEventListener('release', () => { wachhalter = null }) }).catch(() => {});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && navi && !wachhalter) wach() });
const stand = () => ({ids: navi.ids, i: navi.i, art: navi.art, direkt: navi.direkt, von: navi.von}), merkeNavi = () => schreib('sw-navi-' + stadt.id, navi ? stand() : ruhe);

async function starte(ids, direkt, weiter) {
  entsperre(); if (zustand !== 'spielt') { halt(); knopf('bereit', T.was, 'play') } let probe = false; const id = stadt.id, davor = navi ? navi.direkt ? navi.davor : navi.da && navi.i === navi.ids.length - 1 ? null : {...stand(), i: navi.i + (navi.da ? 1 : 0)} : ruhe && !ruhe.direkt ? ruhe : null;
  // Gerade erst gesehen, dass das Handy woanders ist: dann gleich als Vorschau
  if (standort !== 'echt' && standort !== 'gezogen' && !(letzte && Date.now() - letzte.timestamp < 600000 && !rahmen.contains([letzte.coords.latitude, letzte.coords.longitude]))) {
    zeigeTab('navi'); $('blatt').innerHTML = '<h2>Finding you …</h2><p>Allow location if your phone asks.</p>'; messe();
    try { const p = await hole(20000); letzte = p; if (stadt.id === id && setze(p)) folge() } catch {}
    if (stadt.id !== id || tab !== 'navi') return;
  }
  if (standort === 'offen') { probe = true; ich = stadt.start.slice(); zeigePunkt('gezogen') }
  const art = weiter?.art || ausflug.art, l = halteVon(ids), plan = new Map();
  // Von hier aus kann eine andere Reihenfolge besser sein
  const folgeIds = direkt || weiter ? ids : WEG.sortiere(ich, l).map(o => o.id);
  if (!direkt && planweg?.geo && folgeIds.join() === ausflug.ids.join()) planweg.teile.forEach((t, i) => plan.set(folgeIds[i], planweg.geo.slice(t.von, t.bis + 1)));
  navi = {ids: folgeIds, direkt: !!direkt, i: weiter?.i || 0, da: false, art, von: weiter?.von || Date.now(), folgt: true, zoom: true, probe: probe || standort === 'gezogen', daneben: 0, ab: 0, r: null, zuletzt: 0, lauf: 0, plan};
  if (davor && direkt) navi.davor = davor; else if (!direkt) { ausflug.ids = folgeIds.slice(); merkeAusflug() }
  ruhe = null; gewaehlt = null; vonHand = false; if (zustand !== 'spielt') karte(null); merkeNavi(); wach(); zeigeTab('navi'); neuerWeg();
  if (!direkt && !plan.size) holeRest();
}
// Die weiteren Abschnitte, nur zum Zeichnen
async function holeRest() { const n = navi, l = halteVon(n.ids).slice(n.i); if (l.length < 2) return; const r = await WEG.route(ziele(ich, l), n.art); if (navi !== n || !r) return; r.teile.forEach((t, i) => n.plan.set(l[i].id, r.geo.slice(t.von, t.bis + 1))); zeichne() }
async function neuerWeg() {
  const n = navi, o = ort(n.ids[n.i]), lauf = ++n.lauf; n.zuletzt = Date.now();
  const r = await WEG.route([ich, eingang(o, ich)], n.art); if (navi !== n || n.lauf !== lauf || n.da) return;
  if (r) { n.r = r; n.ab = 0; n.daneben = 0 } else n.r = n.r?.geo ? n.r : {fehlt: true}; naviTick(); zeichne();
}
function naviTick() {
  if (!navi || navi.da) return; const n = navi, o = ort(n.ids[n.i]), A = WEG.ART[n.art];
  if (weit(o) <= A.da && (n.probe || !genau || genau <= 80)) { ankunft(); return }
  if (n.r?.geo) {
    const l = WEG.lage(n.r, ich, n.ab), frei = Math.max(A.daneben, Math.min(70, (genau || 15) * 1.4));
    n.l = l;
    // Manchmal endet der Weg auf der Straße und das Haus steht ein Stück dahinter: auch das ist angekommen. Ist es weiter, zeigt der Pfeil das letzte Stück.
    n.ende = l.neben < frei && n.r.m - l.m < A.da; if (n.ende && n.r.m > 60 && weit(o) <= A.da + 60) { ankunft(); return }
    if (l.neben > frei) { n.daneben++; if (n.daneben >= 2 && Date.now() - n.zuletzt > 8000) neuerWeg() } else { n.daneben = 0; n.ab = l.i }
  } else if (n.r?.fehlt && Date.now() - n.zuletzt > 30000) neuerWeg();
  weise(); if (tab === 'navi') { if ($('rest')) { $('rest').textContent = restWort(); $('blatt').querySelector('a').href = gkarte(o) } else blatt() } if (!n.r?.geo) zeichne();
  if (n.folgt && tab === 'navi') folgeKarte();
}
function folgeKarte() {
  const g = map.getSize().y, oben = $('weiser').getBoundingClientRect().bottom, unten = (quer() ? $('menue') : $('blatt')).getBoundingClientRect().top, y = oben + (unten - oben) * .6, x = quer() ? $('blatt').offsetWidth / 2 : 0;
  const z = navi.zoom ? WEG.ART[navi.art].zoom : map.getZoom(); navi.zoom = false;
  map.setView(map.unproject(map.project(ich, z).add([-x, g / 2 - y]), z), z, {animate: !matchMedia('(prefers-reduced-motion: reduce)').matches});
}
map.on('dragstart', () => { if (navi) { navi.folgt = false; document.body.classList.add('geschoben') } });
// Nächste Abbiegung in Worten
const WINKEL = {straight: 0, 'slight right': 40, right: 90, 'sharp right': 135, uturn: 180, 'sharp left': -135, left: -90, 'slight left': -40};
function satz(s, o) {
  const auf = s.name ? ' onto ' + s.name : '', w = s.wohin.replace('slight ', 'slightly ').replace('sharp ', 'sharply ');
  if (s.art === 'arrive') return `${o.name} is right ahead`;
  if (s.art === 'depart') return s.name ? `Start on ${s.name}` : 'Follow the blue line';
  if (/^(roundabout|rotary)/.test(s.art)) return `At the roundabout, take exit ${s.ausfahrt || 1}${auf}`;
  if (s.wohin === 'straight' || !s.wohin) return `Straight on${s.name ? ' along ' + s.name : ''}`;
  if (s.wohin === 'uturn') return 'Turn around';
  return (s.art === 'fork' ? 'Keep ' + s.wohin.replace('slight ', '') : 'Turn ' + w) + auf;
}
function weise() {
  const n = navi, o = ort(n.ids[n.i]); let grad = 0, gross, text, dann = '';
  if (n.r?.geo && !n.ende) {
    const l = n.l || WEG.lage(n.r, ich, 0), s = n.r.schritte.filter(x => x.art !== 'depart' && x.i > l.i), j = s[0] || n.r.schritte.at(-1), erster = n.r.schritte[0];
    const m = Math.max(0, n.r.cum[j.i] - l.m); gross = strecke(rund(m), true); text = satz(j, o); if (s[1] && n.r.cum[s[1].i] - n.r.cum[j.i] < 120) dann = s[1].art === 'arrive' ? 'Then you’re there' : 'Then ' + satz(s[1], o).replace(/^[A-Z]/, c => c.toLowerCase());
    else if (l.m < 15 && erster?.art === 'depart' && erster.name) dann = `You’re on ${erster.name}`;
    grad = j.art === 'arrive' ? 0 : WINKEL[j.wohin] ?? 0;
  } else { gross = strecke(rund(weit(o)), true); text = n.r?.fehlt || n.ende ? `${o.name} is to the ${richtung(o)}` : 'Finding the way …'; grad = himmel(o) * 45; dann = n.ende ? 'Almost there' : n.r?.fehlt ? 'No street directions right now' : '' }
  if (n.gesagt !== text) { n.gesagt = text; $('ansage').textContent = `In ${gross}: ${text}` }
  $('weiser').innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(${grad}deg)"><path d="M12 20V4M5.5 10.5 12 4l6.5 6.5"/></svg><div><b>${gross}</b><span>${esc(text)}</span>${dann ? `<small>${esc(dann)}</small>` : ''}</div>`;
}
function ankunft(hand) {
  const o = ort(navi.ids[navi.i]);
  if (!hand && zustand === 'spielt') { if (!navi.wartet) { navi.wartet = true; melde(`You’re at ${o.name}. Its story is ready when this one ends.`) } return }
  mehrWeg(); navi.da = true; navi.folgt = false; merkeNavi(); if (!hand) klingle(); if (zustand === 'pause') halt(); document.body.classList.remove('geschoben');
  gewaehlt = null; zustand = 'bereit'; zeigeTab('navi'); geschoben = false; waehle(o, true); zeichne();
}
function naviWeiter() {
  if (navi.i >= navi.ids.length - 1) { naviEnde(true); return }
  Object.assign(navi, {i: navi.i + 1, da: false, ende: false, r: null, l: null, ab: 0, folgt: true, zoom: true, wartet: false}); merkeNavi(); entsperre(); geschoben = true;
  // Läuft die Geschichte noch, darf sie unterwegs zu Ende erzählt werden
  if (zustand !== 'spielt' && zustand !== 'pause') { halt(); gewaehlt = null; vonHand = false; knopf('bereit', T.was, 'play') }
  karte(null); zeigeTab('navi'); neuerWeg();
}
function naviWeg() { navi = null; ruhe = null; wachhalter?.release?.().catch(() => {}); document.body.classList.remove('geschoben') }
function naviEnde(fertig) {
  const n = navi, alt = n.davor || (!fertig && !n.direkt ? stand() : null); naviWeg(); ruhe = alt; merkeNavi(); if (zustand !== 'spielt' && zustand !== 'pause') { halt(); gewaehlt = null; vonHand = false; karte(null); knopf('bereit', T.was, 'play') }
  if (n.probe) { standort = 'offen'; if (letzte && setze(letzte)) folge(); else { ich = stadt.start.slice(); punkt.remove() } }
  if (fertig && !n.direkt) { ausflug.ids = []; planweg = null; merkeAusflug(); zeigeTab('karte'); melde(`That was your trip: ${n.ids.length} ${n.ids.length === 1 ? 'stop' : 'stops'}. Well done!`) } else zeigeTab(n.davor ? 'navi' : n.direkt ? 'karte' : 'tour');
}
const gkarte = o => `https://www.google.com/maps/dir/?api=1&destination=${eingang(o, ich).map(x => x.toFixed(6)).join(',')}&travelmode=${WIE[navi.art][2]}`;
function restWort() {
  const o = ort(navi.ids[navi.i]), r = navi.r, m = navi.ende ? weit(o) : r?.geo ? Math.max(0, r.m - (navi.l?.m || 0)) : weit(o) * WEG.ART[navi.art].umweg, min = r?.geo ? r.min * m / (r.m || 1) : m / WEG.ART[navi.art].tempo;
  return `${strecke(rund(m), true)} · about ${dauerWort(Math.max(1, min))} left`;
}
function blattNavi() {
  if (navi) {
    const o = ort(navi.ids[navi.i]);
    return `${navi.probe ? '<p class="hinweis">This is a preview, because you’re not there. Drag the blue dot along the line to try it.</p>' : ''}
<p class="marke">${navi.direkt ? 'On the way to' : `Stop ${navi.i + 1} of ${navi.ids.length}`}</p><h2>${esc(o.name)}</h2><p class="summe" id="rest">${restWort()}</p>
<div class="zwei"><button type="button" class="dunkel" data-a="bin">I’m here</button>${navi.i < navi.ids.length - 1 ? '<button type="button" class="hell" data-a="weiter">Skip</button>' : ''}<button type="button" class="hell" data-a="ende">End</button></div>
<p class="leise"><a href="${gkarte(o)}" target="_blank" rel="noopener">Open this way in Google Maps</a></p>`;
  }
  const l = halteVon(ausflug.ids), nah = orte.filter(o => !ausflug.ids.includes(o.id)).map(o => [o, standort === 'offen' ? -o.g - o.w : weit(o)]).sort((a, b) => a[1] - b[1]).slice(0, 12).map(x => x[0]);
  const alt = ruhe && halteVon(ruhe.ids);
  return `<h2>Navigate</h2>${alt ? `<p>You were on your way: ${ruhe.direkt ? '' : `stop ${ruhe.i + 1} of ${alt.length}, `}${esc(alt[ruhe.i].name)}.</p><button type="button" class="gross" data-a="fortsetzen">Continue</button>` : ''}
${l.length ? `<p class="summe"><b>Your trip</b> · ${l.length} ${l.length === 1 ? 'stop' : 'stops'} · about ${dauerWort(planzeit().min)}</p><button type="button" class="${alt ? 'hell' : 'gross'}" data-a="los">Start the trip</button>` : `${alt ? '' : '<p>Plan a trip first, or go straight to one place.</p>'}<button type="button" class="${alt ? 'hell' : 'gross'}" data-a="zuplan">Plan a trip</button>`}
<h3>Straight to one place</h3><ol class="halte">${nah.map(o => zeileOrt(o, knopfHin(o))).join('')}</ol>${DIENST}`;
}
$('tourweiter').addEventListener('click', e => { e.stopPropagation(); naviWeiter() });
$('tourende').addEventListener('click', e => { e.stopPropagation(); naviEnde(false) });

// ---------- Tippen im Blatt ----------
$('blatt').addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return; const {a, w} = b.dataset, o = w && ort(w), l = halteVon(ausflug.ids);
  const tu = {
    zeit() { ausflug.minuten = +w; merkeAusflug(); blatt() },
    thema() { ausflug.themen = !w ? [] : ausflug.themen.includes(w) ? ausflug.themen.filter(t => t !== w) : [...ausflug.themen, w]; merkeAusflug(); blatt() },
    art() { ausflug.art = w; if (w === 'car') ausflug.themen = ausflug.themen.filter(t => t !== 'B'); planweg = null; merkeAusflug(); if (l.length) setzeAusflug(w === 'car' ? l.filter(x => x.thema !== 'B') : l); else blatt() },
    vorschlag: schlageVor, einstellen() { einstellen = true; $('blatt').scrollTop = 0; blatt(); ueberblick() }, zurueckplan() { einstellen = false; blatt(); ueberblick() },
    leeren() { einstellen = false; setzeAusflug([]) }, raus() { setzeAusflug(l.filter(x => x !== o)) },
    tausch() { verworfen.add(w); const n = WEG.ersatz({orte, start: startPunkt(), halte: l, weg: o, art: ausflug.art, themen: ausflug.themen, gehoert, ohne: verworfen}); if (n) setzeAusflug(l.map(x => x === o ? n : x)); else { verworfen.clear(); melde('No other place fits in here.') } },
    zeig() { zeigeTab('karte'); waehle(o, true) }, zurkarte() { zeigeTab('karte') }, zuplan() { zeigeTab('tour') },
    zurnavi() { zeigeTab('navi') }, los() { if (l.length) starte(l.map(x => x.id), false) }, hin() { starte([w], true) }, fortsetzen() { const r = ruhe; ruhe = null; starte(r.ids, r.direkt, r) },
    bin() { ankunft(true) }, weiter() { naviWeiter() }, ende() { naviEnde(false) },
    herzweg() { herz.delete(w); merkeHerz(); blatt() }, herztour() { zeigeTab('tour'); einstellen = false; setzeAusflug(halteVon([...herz]).slice(0, 20)) }
  }[a]; tu?.();
});

// ---------- Der eine Knopf ----------
// Handys erlauben Ton nur direkt nach dem Tippen, darum läuft Stille, während der Standort gesucht wird
function stille() { ton.onplaying = ton.onpause = ton.onended = ton.onerror = null; ton.src = 'lib/still.mp3'; ton.play().catch(() => {}) }
$('los').addEventListener('click', () => {
  if (zustand === 'spielt') { ton.pause(); pausiert() }
  else if (zustand === 'pause') ton.play().catch(nurText);
  else if (zustand === 'sucht' && !gewaehlt && !danach) { danach = true; stille() }        // Suche läuft seit dem Start: danach abspielen
  else if (zustand === 'sucht') { if (mehrOffen) { halt(); knopf('bereit', T.hoeren, 'play'); maleMehr() } else if (gewaehlt) waehle(gewaehlt, true); else waehle(null, false) }
  else if (zustand === 'weiter') naviWeiter();
  else if (zustand === 'mehr') danachTat?.();
  else if (zustand === 'gelesen') fertigGehoert();
  else if (gewaehlt) start(mehrOffen ? gezeigt : null);
  else if (standort === 'offen') {
    finde(true); stille();
  }
  else { gehoert.clear(); merke(); waehle(bester(), false) }
});

$('zurueck').addEventListener('click', zurueck);

// ---------- Installieren ----------
// Android fragt direkt. Das iPhone erlaubt das keiner Webseite, dort zeigt der Knopf die Schritte.
const APPLE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1), ANDROID = /Android/.test(navigator.userAgent);
const alsApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let ohneInstall = false; try { ohneInstall = !!localStorage.getItem('sw-ohne-install') } catch {}
function zeigeInstall() { $('install').hidden = ohneInstall || alsApp() || !!$('feld').value.trim() || !(window.installFrage || APPLE || ANDROID) }
function nieMehr() { ohneInstall = true; try { localStorage.setItem('sw-ohne-install', '1') } catch {} zeigeInstall() }
addEventListener('installbar', zeigeInstall); addEventListener('appinstalled', () => { window.installFrage = null; ohneInstall = true; zeigeInstall() });
$('install').addEventListener('click', async () => {
  if (window.installFrage) {
    const f = window.installFrage; window.installFrage = null;        // jede Frage gilt nur einmal
    try { f.prompt(); if ((await f.userChoice)?.outcome === 'accepted') { ohneInstall = true } } catch {}
    return zeigeInstall();
  }
  const teilen = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M8 6.5 12 3l4 3.5M7 10H5v11h14V10h-2"/></svg>';
  $('schritte').innerHTML = (APPLE
    ? [`Tap <b>Share</b> ${teilen}. In newer Safari versions, tap <b>•••</b> first.`, 'Scroll down and tap <b>Add to Home Screen</b>.', 'Tap <b>Add</b>.']
    : ['Open the browser menu <b>⋮</b>.', 'Tap <b>Install app</b> or <b>Add to Home screen</b>.', 'Tap <b>Install</b>.']).map(t => `<li>${t}</li>`).join('');
  $('insttipp').textContent = `Can’t find it? Open this page in ${APPLE ? 'Safari' : 'Chrome'} and try again.`;
  $('anleitung').showModal();
});
$('instok').addEventListener('click', () => $('anleitung').close());
$('nieinst').addEventListener('click', () => { $('anleitung').close(); nieMehr() });
$('anleitung').addEventListener('click', e => { if (e.target === $('anleitung')) $('anleitung').close() });
zeigeInstall();
// Damit die App auch ohne Netz aufgeht
navigator.serviceWorker?.register('sw.js').catch(() => {});

zeigeInstall();
document.body.dataset.tab = 'karte';
try { setzeStadt(ersteStadt, await holeStadt(ersteStadt.id)) } catch (e) { console.error(e); kaputt(); return }
waehle(null, false); filtere('');
document.fonts?.ready.then(ordne);
// Der Standort wird gleich beim Öffnen gesucht. Beim ersten Mal fragt das Handy um Erlaubnis, dafür bleibt eine Minute Zeit.
finde(false, 60000);
})();
