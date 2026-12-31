// street.wise: Karte, Standort, Auswahl, Vorlesen
// Alles, was zu einer Stadt gehört, steht in stadt.json, orte.json, geschichten-en.json und den Ordnern
// m (Kartenbilder, durchgezählt in der Reihenfolge von stadt.json) und audio (eine MP3 je Ort, Zeiten in audio/zeiten.json)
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
  andersWo: () => `You’re not ${stadt.gegend} right now`, andersWoText: 'No problem. Tap any place on the map and listen from where you are.',
  ich: 'Your position', ichZiehen: 'Your position, draggable'
};

// ---------- Regeln der Auswahl ----------
const NAEHE = 60;                           // Punkte für Nähe. Dazu kommen Geschichte (g, bis 25) und Bedeutung (w, bis 15)

const lade = async datei => { const r = await fetch(datei); if (!r.ok) throw Error(datei); return r.json() };
let stadt, orte, texte, zeiten;
try { [stadt, orte, texte, zeiten] = await Promise.all(['stadt.json', 'orte.json', 'geschichten-en.json', 'audio/zeiten.json'].map(lade)) }
catch { $('karte').hidden = false; $('titel').textContent = 'street.wise'; $('text').textContent = T.fehler; $('los').onclick = () => location.reload(); return }

// Eine Stadt zu Fuß und eine mit dem Auto brauchen andere Maße, darum kann stadt.json sie ändern
const UMKREISE = stadt.umkreise || [150, 400, 1000];      // Meter, der Reihe nach
const FERN = stadt.fern || 150;                           // ab hier sagt die Stimme zuerst, in welcher Richtung der Ort liegt
const ENTFERNUNG = stadt.entfernung !== false;            // false: Geschichten ohne Entfernung, weder gesprochen noch geschrieben
const LEISTE = stadt.leiste || UMKREISE.at(-1);           // ab hier steht der Vorschlag mit Entfernung in einer schmalen Leiste
const MERKER = 'gehoert' + (stadt.kurz ? '-' + stadt.kurz : '');

// Standort: 'offen' (noch nicht gefragt), 'echt' (vom Gerät) oder 'gezogen' (Punkt von Hand gesetzt)
let standort = 'offen', ich = stadt.start.slice(), gehoert = new Set();
try { gehoert = new Set(JSON.parse(localStorage.getItem(MERKER) || '[]')) } catch {}
const merke = () => { try { localStorage.setItem(MERKER, JSON.stringify([...gehoert])) } catch {} };

const KX = 111320 * Math.cos(stadt.start[0] * Math.PI / 180), KY = 111200;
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
  return innen && zu ? 0 : d;
}
const himmel = o => { const [x, y] = xy(o.pos); return Math.round(Math.atan2(x, y) / (Math.PI / 4) + 8) % 8 }, richtung = o => T.himmel[himmel(o)];
const rund = m => meilen() ? m : m < 100 ? Math.round(m / 5) * 5 : m < 1000 ? Math.round(m / 10) * 10 : Math.round(m / 100) * 100;
// Filter: '' alles, sonst ein Thema (G, A, K, E, B). Er gilt auch für den Vorschlag des Knopfs.
const ALLE = orte;
let filter = '';
const passt = o => !filter || (o.thema || 'B') === filter;
function bester() {
  const orte = ALLE.filter(o => filter === 'B' && bars.length || passt(o));
  for (const lim of UMKREISE) {
    const k = orte.filter(o => !gehoert.has(o.id)).map(o => ({o, d: weit(o)})).filter(x => x.d <= lim)
      .map(x => ({...x, p: NAEHE * (1 - x.d / lim) + x.o.g + x.o.w})).sort((a, b) => b.p - a.p);
    if (k.length) return k[0].o;
  }
  // Weit weg von allem: Gibt es im größten Umkreis gar keinen Ort, zählt der nächste überhaupt
  if (orte.some(o => weit(o) <= UMKREISE.at(-1))) return null;
  return orte.filter(o => !gehoert.has(o.id)).sort((a, b) => weit(a) - weit(b))[0] || null;
}

// ---------- Karte ----------
const grenzen = L.latLngBounds(...stadt.grenzen);
const map = L.map('map', {center: ich, zoom: stadt.zoom, minZoom: stadt.zoomMin, maxZoom: 19, zoomControl: false, maxBounds: grenzen.pad(.12), maxBoundsViscosity: .8, attributionControl: false});
L.control.attribution({prefix: false}).addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors').addTo(map);
// Rund um die Orte gibt es feine Kacheln, dazwischen gröbere. Wo eine feine fehlt, wird die nächstgröbere vergrößert gezeigt.
let nr = 0;
const da = Object.fromEntries(Object.entries(stadt.kacheln).map(([z, l]) => [z, new Map(l.split(' ').map(k => [k, ++nr]))]));
new (L.GridLayer.extend({createTile(c, fertigGeladen) {
  const f = document.createElement('div'), s = stadt.kachel; let {x, y, z} = c, n = 1;
  while (z > 11 && !da[z]?.has(x + '_' + y)) { x >>= 1; y >>= 1; z--; n *= 2 }
  f.style.overflow = 'hidden';
  const bildNr = da[z]?.get(x + '_' + y);
  if (!bildNr) { setTimeout(() => fertigGeladen(null, f)); return f }
  const b = new Image(); b.alt = ''; b.onload = () => fertigGeladen(null, f); b.onerror = e => fertigGeladen(e, f);
  Object.assign(b.style, {position: 'absolute', width: s * n + 'px', height: s * n + 'px', left: -(c.x - x * n) * s + 'px', top: -(c.y - y * n) * s + 'px', maxWidth: 'none'});
  b.src = `m/${bildNr}.webp`; f.append(b); return f;
}}))({tileSize: stadt.kachel, minZoom: stadt.zoomMin, maxZoom: 19, bounds: grenzen, keepBuffer: 1}).addTo(map);

const SYMBOL = {
  G: '<path d="M4 21h16M5 9l7-5 7 5zM7 9v9M12 9v9M17 9v9"/>',
  A: '<path d="M4 21V11a8 8 0 0 1 16 0v10M9 21v-8a3 3 0 0 1 6 0v8M3 21h18"/>',
  K: '<path d="M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.9 6.4 20l1.3-6.2L3 9.5l6.3-.7z"/>',
  E: '<path d="M7 3h10l-1 7a4 4 0 0 1-8 0zM12 14v7M8 21h8"/>',
  B: '<path d="M6 8h9v12H6zM15 11h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2M6 8a2.5 2.5 0 0 1 1-4.5 3.5 3.5 0 0 1 6 0A2.5 2.5 0 0 1 15 8M9 12v4M12 12v4"/>'
};
let gewaehlt = null, vonHand = false;
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
for (const o of orte) {
  o.m = L.marker(o.pos, {icon: L.divIcon({className: o.thema === 'B' ? 'ort bar' : 'ort', iconSize: null, html: `<div><i><svg viewBox="0 0 24 24" aria-hidden="true">${SYMBOL[o.thema]}</svg></i><b>${esc(o.name)}</b></div>`}), alt: o.name, riseOnHover: true}).addTo(map);
  o.m.on('click', e => tippe(o, e));
  o.m.on('keypress', e => { if (e.originalEvent.key === 'Enter') tippe(o, e) });
  o.m.getElement()?.setAttribute('aria-label', o.name);
}
const punkt = L.marker(ich, {draggable: true, autoPan: true, zIndexOffset: 500, alt: T.ich, icon: L.divIcon({className: 'ich', iconSize: [64, 64]})});
// Silvestergruß: Craft-Beer-Bars von Wegbier. Antippen zählt herunter, die laufende Geschichte spielt weiter.
// Gibt es nur, wenn in stadt.json "gruss": true steht. Sonst sind Bars normale Orte mit Geschichte (Thema B).
const bars = stadt.gruss ? await lade('bars.json').catch(() => []) : [];
for (const b of bars) {
  Object.assign(b, {rand: [b.pos], g: 14, w: 8});
  b.m = L.marker(b.pos, {icon: L.divIcon({className: 'ort bar', iconSize: null, html: `<div><i><svg viewBox="0 0 24 24" aria-hidden="true">${SYMBOL.B}</svg></i><b>${esc(b.name)}</b></div>`}), alt: b.name, riseOnHover: true}).addTo(map);
  b.m.getElement()?.setAttribute('aria-label', b.name);
  b.m.on('click', e => tippe(b, e));
  b.m.on('keypress', e => { if (e.originalEvent.key === 'Enter') tippe(b, e) });
}
let grussUhr = 0;
function gruss(b) {
  clearInterval(grussUhr); let i = 0; geschoben = true;        // sonst schiebt die laufende Geschichte die Karte wieder weg
  const e = document.createElement('div'), p = document.createElement('p');
  // Der ganze Text steht von Anfang an da, nur unsichtbar. So hat die Blase sofort ihre volle Größe.
  const teile = ['3…', '2…', '1…', 'Happy New Year!!! ❤️'].map((t, n) => Object.assign(document.createElement('span'), {textContent: t, className: n ? 'spaeter' : ''}));
  p.append(teile[0], ' ', teile[1], ' ', teile[2], document.createElement('br'), teile[3]); p.setAttribute('aria-label', '3, 2, 1, Happy New Year!');
  e.append(Object.assign(document.createElement('b'), {textContent: b.name}), p);
  const breit = Math.min(250, innerWidth - 80);
  const blase = L.popup({className: 'gruss', offset: [0, -14], closeButton: false, minWidth: breit, maxWidth: breit, autoPan: false}).setLatLng(b.pos).setContent(e).openOn(map);
  blase.once('remove', () => { clearInterval(grussUhr); document.body.classList.remove('eng') });
  freiraum(blase.getElement());
  grussUhr = setInterval(() => { teile[++i].className = ''; if (i === 3) clearInterval(grussUhr) }, 800);
}
// Schiebt die Karte so, dass die Blase ganz zwischen Filterleiste, Standort-Knopf und Textkarte passt
function freiraum(e) {
  map.stop(); const r = e.getBoundingClientRect(), rand = 12; let unten = $(($('karte').hidden ? 'los' : 'karte')).getBoundingClientRect().top - rand;
  let oben = $('mitte').getBoundingClientRect().bottom + rand; if (unten - oben < r.height + 14) {
    // Sehr kleines Display: Textkarte und Standort-Knopf machen kurz Platz
    document.body.classList.add('eng'); oben = $('oben').getBoundingClientRect().bottom; unten = $('los').getBoundingClientRect().top - rand;
  }
  const x = r.left < rand ? r.left - rand : r.right > innerWidth - rand ? r.right - innerWidth + rand : 0;
  const y = r.top < oben ? r.top - oben : r.bottom > unten ? Math.min(r.bottom - unten, r.top - oben) : 0;
  if (x || y) map.panBy([x, y], {animate: true, duration: .25});
}
function zeigePunkt(art) {
  standort = art; punkt.setLatLng(ich); if (!map.hasLayer(punkt)) punkt.addTo(map);
  if (art === 'echt') punkt.dragging.disable(); else punkt.dragging.enable();
  punkt.getElement()?.classList.toggle('fest', art === 'echt');
  punkt.getElement()?.classList.remove('platzhalter');
  punkt.getElement()?.setAttribute('aria-label', art === 'echt' ? T.ich : T.ichZiehen);
}
punkt.on('dragend', () => { const p = punkt.getLatLng(); ich = [p.lat, p.lng]; standort = 'gezogen'; genau = 0; punkt.getElement()?.classList.remove('platzhalter'); if (zustand === 'bereit') waehle(bester(), false) });

// Kein Ort verschwindet: Wo Platz ist, steht er mit Symbol und Name, sonst als kleiner Punkt.
function ordne() {
  const z = map.getZoom(), belegt = [], me = map.project(ich, z), punkte = [], symbole = [];
  const stelle = new Map([...orte, ...bars].filter(passt).map(o => [o, map.project(o.pos, z)]));
  if (map.hasLayer(punkt)) { belegt.push([me.x - 18, me.y - 18, me.x + 18, me.y + 18]); symbole.push({x: me.x, y: me.y, k: 13}) }
  const rang = o => (o === gewaehlt ? 1e4 : 0) - (gehoert.has(o.id) ? 10 : 0) + o.g + o.w - weit(o) / (UMKREISE[0] / 6);
  for (const o of [...orte, ...bars].sort((a, b) => rang(b) - rang(a))) {
    const e = o.m.getElement(); if (!e) continue;
    if (!passt(o) && o !== gewaehlt) { e.classList.add('zu'); e.classList.remove('sel', 'mini'); e.tabIndex = -1; continue }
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
    const mini = lage === undefined; if (bars.includes(o)) o.m.setZIndexOffset(-500);
    e.classList.remove('zu'); e.classList.toggle('mini', mini); e.tabIndex = 0;
    if (mini) { o.m.setZIndexOffset(-800); punkte.push({e, x: p.x, y: p.y, dx: 0, dy: 0}) } else symbole.push({x: p.x, y: p.y, k: k - 2});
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
// Tippen: Steht der Name schon da, öffnet sich die Geschichte (bei den Bars der Gruß). Ein Punkt zeigt zuerst seinen Namen, der zweite Tipp öffnet sie.
let benannt = null;
const oeffneOrt = o => { nenne(null); if (bars.includes(o)) gruss(o); else waehle(o, true) };
function tippe(o, e) {
  const mini = q => q.m.getElement()?.classList.contains('mini'), t = e.originalEvent;
  let n = o; const schrift = t?.target.closest?.('b');
  // Punkte liegen oft dicht zusammen oder halb unter einem Namen: es zählt der, der dem Finger am nächsten ist
  if (t?.clientX !== undefined && (mini(o) ? !schrift : schrift)) {
    const weg = q => { const r = q.m.getElement().querySelector('i').getBoundingClientRect(); return Math.hypot(r.left + r.width / 2 - t.clientX, r.top + r.height / 2 - t.clientY) };
    const [q, d] = [...orte, ...bars].filter(mini).map(q => [q, weg(q)]).sort((a, b) => a[1] - b[1])[0] || []; if (q && (mini(o) || d < 10)) n = q;
  }
  if (!mini(n) || n === benannt) oeffneOrt(n); else nenne(n);
}
function nenne(o) {
  if (benannt && benannt !== o) { const e = benannt.m.getElement(); e?.classList.remove('name', 'drunter'); if (e?.classList.contains('mini')) benannt.m.setZIndexOffset(-800) }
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
  const y = Math.max(90, oben), c = map.unproject(map.project(o.pos, z).add([0, h / 2 - y]), z);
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
  $('los').classList.toggle('laeuft', aktiv || z === 'sucht'); $('los').classList.toggle('sucht', z === 'sucht');
  $('los').classList.toggle('breit', z !== 'bereit'); $('zurueck').hidden = !aktiv;
  if (!aktiv) { $('voll').style.width = ''; $('zeit').textContent = '' }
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
function karte(titel, absaetze, quellen, lesen) {
  $('karte').classList.toggle('lesen', !!lesen);
  if (titel === null) { $('karte').hidden = true; return }
  $('karte').hidden = weg; $('titel').textContent = titel; delete $('titel').dataset.weit; $('karte').classList.toggle('mitwo', !!lesen && ENTFERNUNG);
  $('text').replaceChildren(...absaetze.map(a => Object.assign(document.createElement('p'), {textContent: a}))); $('text').scrollTop = 0;
  const q = $('quellen'); q.hidden = !quellen?.length;
  if (quellen?.length) {
    q.replaceChildren(T.quellen);
    quellen.forEach(([n, u], i) => { if (!/^https?:\/\//.test(u)) return; if (i) q.append(', '); q.append(Object.assign(document.createElement('a'), {textContent: n, href: u, target: '_blank', rel: 'noopener'})) });
  }
  groesse();
}
const wo = o => { if (standort === 'offen') return T.bereit; const d = weit(o); return d < 8 ? T.da : T.weg(rund(d), richtung(o)) };
function waehle(o, hand) {
  if (hand && o === gewaehlt && zustand !== 'bereit') { oeffne(); return }
  halt(); klein = false; gewaehlt = o; vonHand = hand; if (hand) nenne(null); ordne();
  if (!o) { if (standort === 'offen') { knopf('bereit', T.was, 'play'); karte(null) } else { knopf('bereit', T.vorn, 'neu'); karte(T.was, [T.alles]) } return }
  knopf('bereit', hand ? T.hoeren : T.was, 'play');
  const voll = () => karte(o.name, [...(ENTFERNUNG ? [wo(o)] : []), ...texte[o.id].text], texte[o.id].quellen, true);
  if (hand) { voll(); zeige(o) }
  // Weit weg: nur eine schmale Leiste, damit man sich selbst auf der Karte sieht. Antippen öffnet den Text.
  else if (weit(o) > LEISTE) { klein = true; voll(); $('titel').dataset.weit = '\u00a0· ' + strecke(rund(weit(o)), true) }
  else karte(null);
}
// Der nächste Vorschlag. Ohne Standort gibt es keinen, dann fragt der Knopf erst danach.
const naechster = () => standort === 'offen' ? null : bester();
function halt() { lauf++; weg = false; clearInterval(uhr); clearTimeout(geduld); ton.pause() }

// ---------- Standort ----------
const rahmen = L.latLngBounds(...stadt.grenzen);
let wache = null;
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
    if (p.coords.accuracy <= GENAU || !rahmen.contains([p.coords.latitude, p.coords.longitude])) ende(() => ja(p));
  }, nicht = e => { if (e.code === 1 && !fertig) ende(() => nein(e)) }, wie = {enableHighAccuracy: true, maximumAge: 0};
  w = navigator.geolocation.watchPosition(neu, nicht, wie); navigator.geolocation.getCurrentPosition(neu, nicht, wie);
});
let genau = 0, mitgehen = false;            // Genauigkeit in Metern; ob die Karte dem Punkt folgt
const kreis = L.circle(ich, {radius: 0, stroke: true, color: '#1257d6', weight: 1.5, opacity: .5, fillOpacity: .12, interactive: false});
map.on('dragstart', () => { mitgehen = false });
const grob = () => `Your phone only gives a rough position, within about ${strecke(rund(genau))}. For the exact spot, turn on “Precise Location” for your browser, or go outside.`;
// Die feinen Kartenbilder gibt es nur rund um die Orte. Weiter draußen nur so nah heran, wie die Karte scharf ist.
const scharf = pos => { for (let z = stadt.zoom; z > 13; z--) { const p = map.project(pos, z).divideBy(stadt.kachel).floor(); if (da[z]?.has(p.x + '_' + p.y)) return z } return 13 };
function zentriere() {
  mitgehen = true;
  if (genau > GROB) map.fitBounds(L.latLng(ich).toBounds(genau * 2), {maxZoom: stadt.zoom}); else { const z = scharf(ich); map.setView(ich, z < stadt.zoom ? z : Math.max(z, map.getZoom())) }
}
function setze(p) {
  const neu = [p.coords.latitude, p.coords.longitude]; if (!rahmen.contains(neu)) return false;
  ich = neu; genau = p.coords.accuracy || 0; zeigePunkt('echt'); kreis.setLatLng(ich).setRadius(genau);
  if (genau > GENAU) kreis.addTo(map); else kreis.remove();
  return true;
}
// Folgt dem Standort. Der Vorschlag wechselt nur, solange nichts läuft und nichts von Hand gewählt ist.
function folge() {
  if (wache !== null) return; let zuletzt = ich;
  wache = navigator.geolocation.watchPosition(p => {
    if (standort !== 'echt' || p.coords.accuracy > Math.max(GROB, genau)) return;
    const vorher = genau; if (!setze(p)) return; if (vorher > GROB && genau <= GROB) $('meldung').hidden = true;
    if (map.distance(zuletzt, ich) < 20 && !(vorher > GROB && genau <= GROB)) return; zuletzt = ich;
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
    // Inzwischen selbst einen Ort angetippt: nur den Punkt setzen, sonst nichts ändern
    if (id !== lauf) { if (standort === 'offen' && setze(p)) { folge(); ordne() } return }
    if (!setze(p)) { knopf('bereit', T.was, 'play'); karte(T.andersWo(), [T.andersWoText]); return }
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
  if (i !== zeile) { zeile = i; karte(gewaehlt.name, [zeilen[i]], aktuell.quellen); if (!geschoben) zeige(gewaehlt) }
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
function fertigGehoert() { clearInterval(uhr); gehoert.add(gewaehlt.id); merke(); waehle(naechster(), false) }
function nurText() { halt(); klein = false; knopf('gelesen', T.was, 'play'); karte(gewaehlt.name, [T.stumm, ...zeilen], aktuell.quellen); zeige(gewaehlt) }

function start() {
  const o = gewaehlt; geschoben = false; if (!vonHand) klein = false; halt(); const id = lauf; aktuell = texte[o.id]; marken = zeiten[o.id];
  const d = standort === 'offen' ? 0 : weit(o), fern = ENTFERNUNG && d > FERN, h = fern ? himmel(o) : 0;
  vorlauf = fern ? zeiten.hinweis[h] : 0; zeile = -1;
  zeilen = [...(fern ? [T.fern(rund(d), richtung(o))] : []), ...aktuell.text];
  karte(o.name, [zeilen[0]], aktuell.quellen); zeige(o); knopf('sucht', T.laedt, 'stopp');
  const ab = n => { spur = n; ton.src = n ? `audio/${o.id}.mp3` : `audio/hint-${h}.mp3`; ton.play().catch(e => { if (id === lauf && e?.name !== 'AbortError') nurText() }) };
  ton.onplaying = () => { if (id === lauf) spielt() };
  // Anruf, Kopfhörer raus oder Pause auf dem Sperrbildschirm
  ton.onpause = () => { if (id === lauf && !ton.ended) pausiert() };
  ton.onended = () => { if (id === lauf) spur ? fertigGehoert() : ab(1) };
  ton.onerror = () => { if (id === lauf) nurText() };
  geduld = setTimeout(() => { if (id === lauf && zustand === 'sucht') nurText() }, 20000);
  ab(fern ? 0 : 1);
  if (navigator.mediaSession && self.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({title: o.name, artist: 'street.wise', album: stadt.name, artwork: [{src: new URL('lib/icon-512.png', location.href).href, sizes: '512x512', type: 'image/png'}]});
}

// ---------- Suche, Filter, Standort-Knopf ----------
const THEMEN = [['', 'All'], ['G', 'History'], ['A', 'Architecture & art'], ['K', 'Curious'], ['E', 'Food & drink'], ['B', 'Bars 🍻']];
function filtere(f) {
  filter = f; for (const b of $('filter').children) b.setAttribute('aria-pressed', b.dataset.f === f);
  map.closePopup();
  if (zustand === 'bereit' && !vonHand && standort !== 'offen') { const v = map.getCenter(), z = map.getZoom(); waehle(bester(), false); map.setView(v, z, {animate: false}) } else ordne();
}
for (const [f, t] of THEMEN) {
  const b = Object.assign(document.createElement('button'), {type: 'button', textContent: t}); b.dataset.f = f;
  b.onclick = () => { filtere(f); b.scrollIntoView({block: 'nearest', inline: 'nearest'}) }; $('filter').append(b);
}
// Sucht im Namen und im Namen vor Ort, ohne Rücksicht auf Umlaute und ß
const glatt = s => String(s || '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[^a-z0-9 ]/g, '');
const ae = s => s.replace(/[äöüÄÖÜ]/g, c => c.toLowerCase().normalize('NFD')[0] + 'e');
const kartei = [...orte, ...bars].map(o => ({o, n: glatt(o.name), alle: (t => glatt(t) + ' ' + glatt(ae(t)))([o.name, o.lokal, o.wiki].join(' '))}));
let gefunden = [];
function suche() {
  const w = glatt($('feld').value).trim(); $('leer').hidden = !$('feld').value; $('treffer').hidden = !w; $('filter').hidden = $('mitte').hidden = !!w; zeigeInstall();
  if (!w) { gefunden = []; return }
  const teile = w.split(/ +/), rang = x => x.n.startsWith(w) ? 0 : (' ' + x.n).includes(' ' + w) ? 1 : 2;
  gefunden = kartei.filter(x => teile.every(t => x.alle.includes(t))).sort((a, b) => rang(a) - rang(b) || a.n.localeCompare(b.n)).slice(0, 12).map(x => x.o);
  $('treffer').replaceChildren(...gefunden.map(o => {
    const b = document.createElement('button'); b.type = 'button';
    b.append(Object.assign(document.createElement('span'), {textContent: o.name}), Object.assign(document.createElement('small'), {textContent: standort === 'offen' ? THEMEN.find(t => t[0] === (o.thema || 'B'))[1] : strecke(rund(weit(o)), true)}));
    b.onclick = () => nimm(o); return b;
  }));
  if (!gefunden.length) $('treffer').append(Object.assign(document.createElement('p'), {textContent: 'No place found. Try another name.'}));
}
function zu() { $('feld').value = ''; $('feld').blur(); suche() }
function nimm(o) {
  zu(); if (!passt(o)) filtere('');
  if (o.thema) waehle(o, true); else { map.setView(o.pos, Math.max(stadt.zoom, map.getZoom()), {animate: false}); gruss(o) }
}
$('feld').addEventListener('input', suche);
$('feld').addEventListener('keydown', e => { if (e.key === 'Escape') zu() });
$('suche').addEventListener('submit', e => { e.preventDefault(); if (gefunden[0]) nimm(gefunden[0]) });
$('leer').addEventListener('click', () => { zu(); $('feld').focus() });
map.on('dragstart', () => { if (!$('treffer').hidden) zu(); else $('feld').blur() });
map.on('click', () => {
  if (!$('treffer').hidden) return zu(); $('feld').blur();
  if (benannt) return nenne(null);
  if (!$('karte').hidden) { klein = true; groesse() }
});
$('schliessen').addEventListener('click', e => { e.stopPropagation(); schliesse() });
$('karte').addEventListener('click', () => { if (klein) oeffne() });

let meldUhr = 0;
function melde(t) { $('meldung').textContent = t; $('meldung').hidden = false; clearTimeout(meldUhr); meldUhr = setTimeout(() => { $('meldung').hidden = true }, 7000) }
$('mitte').addEventListener('click', async () => {
  const knopf = $('mitte'); if (knopf.classList.contains('sucht')) return;
  $('meldung').hidden = true; geschoben = true;
  if (standort === 'echt' && genau <= GROB) { zentriere(); return }        // der Standort läuft schon mit
  knopf.classList.add('sucht');
  try {
    if (!setze(await hole())) { melde(`${T.andersWo()}. Tap any place on the map and listen from where you are.`); return }
    folge(); if (zustand === 'bereit' && !vonHand) waehle(bester(), false); else ordne();
    zentriere(); if (genau > GROB) melde(grob());
  } catch (e) { melde(e?.code === 1 ? 'I can’t see where you are. Allow location for this page in your browser settings.' : 'I couldn’t find your position. Try again outside.') }
  finally { knopf.classList.remove('sucht') }
});

// ---------- Der eine Knopf ----------
// Handys erlauben Ton nur direkt nach dem Tippen, darum läuft Stille, während der Standort gesucht wird
function stille() { ton.onplaying = ton.onpause = ton.onended = ton.onerror = null; ton.src = 'audio/still.mp3'; ton.play().catch(() => {}) }
$('los').addEventListener('click', () => {
  if (zustand === 'spielt') { ton.pause(); pausiert() }
  else if (zustand === 'pause') ton.play().catch(nurText);
  else if (zustand === 'sucht' && !gewaehlt && !danach) { danach = true; stille() }        // Suche läuft seit dem Start: danach abspielen
  else if (zustand === 'sucht') { if (gewaehlt) waehle(gewaehlt, true); else waehle(null, false) }
  else if (zustand === 'gelesen') fertigGehoert();
  else if (gewaehlt) start();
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

waehle(null, false); filtere('');
document.fonts?.ready.then(ordne);
// Der Standort wird gleich beim Öffnen gesucht. Beim ersten Mal fragt das Handy um Erlaubnis, dafür bleibt eine Minute Zeit.
finde(false, 60000);
})();
