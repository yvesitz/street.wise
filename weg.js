// street.wise: Rechnen für Ausflug und Navigation. Nichts hier kennt die Seite, darum lässt es sich einzeln prüfen.
// Punkte sind [Breite, Länge], Längen Meter, Zeiten Minuten, wenn nichts anderes dabeisteht.
window.WEG = (() => {
const DIENST = 'https://routing.openstreetmap.de/routed-';
// tempo: Meter je Minute, umweg: wie viel länger Straßen sind als die Luftlinie, extra: Minuten je Halt (Schloss, Parkplatz),
// da: ab hier ist man angekommen, daneben: so weit neben der Linie beginnt der falsche Weg
const ART = {
  foot: {tempo: 75, umweg: 1.3, extra: 0, da: 25, daneben: 30, zoom: 17},
  bike: {tempo: 230, umweg: 1.3, extra: 1, da: 30, daneben: 35, zoom: 16},
  car: {tempo: 500, umweg: 1.4, extra: 4, da: 60, daneben: 50, zoom: 15}
};
// So lange bleibt man: zuhören und schauen. In Bars, beim Essen und bei den blauen Orten mit mehreren Themen länger
const BLEIBT = {B: 25, E: 15}, bleibt = o => o.mehr ? 25 : BLEIBT[o.thema] || 7;
// M: die blauen Orte. Ein Ort mit „ausflug“: false wird nie von selbst vorgeschlagen (die Insel: dorthin fährt nur manchmal ein Boot)
const mag = (o, themen) => !themen.length || themen.includes(o.thema) || (!!o.mehr && themen.includes('M')), vonSelbst = o => o.ausflug !== false;
const weite = (a, b) => Math.hypot((a[1] - b[1]) * 111320 * Math.cos(a[0] * Math.PI / 180), (a[0] - b[0]) * 111200);
const fahrt = (a, b, art) => weite(a, b) * ART[art].umweg / ART[art].tempo;

// ---------- Reihenfolge: kurzer Weg vom Start durch alle Halte, ohne Rückweg ----------
const laenge = (start, l) => l.reduce((s, o, i) => s + weite(i ? l[i - 1].pos : start, o.pos), 0);
function sortiere(start, halte) {
  const rest = halte.slice(), l = []; let p = start;
  while (rest.length) { let b = 0; rest.forEach((o, i) => { if (weite(p, o.pos) < weite(p, rest[b].pos)) b = i }); p = rest[b].pos; l.push(rest.splice(b, 1)[0]) }
  for (let besser = true, n = 0; besser && n < 60; n++) {
    besser = false; const jetzt = laenge(start, l);
    for (let i = 0; i < l.length && !besser; i++) for (let j = i; j < l.length && !besser; j++) {
      if (j > i) { const v = [...l.slice(0, i), ...l.slice(i, j + 1).reverse(), ...l.slice(j + 1)]; if (laenge(start, v) < jetzt - 1) { l.splice(0, l.length, ...v); besser = true; break } }
      if (i !== j) for (const [a, b] of [[i, j], [j, i]]) { const v = l.slice(), [o] = v.splice(a, 1); v.splice(b, 0, o); if (laenge(start, v) < jetzt - 1) { l.splice(0, l.length, ...v); besser = true; break } }
    }
  }
  return l;
}
const dauer = (start, l, art) => l.reduce((s, o, i) => s + fahrt(i ? l[i - 1].pos : start, o.pos, art) + ART[art].extra + bleibt(o), 0);

// ---------- Vorschlag: möglichst gute Orte in der Zeit, ohne weite Umwege ----------
// naehe: wie stark ein Umweg zählt. Mit viel Zeit lieber weiter zu den besten Orten. Bleibt zu viel Zeit übrig, geht es noch weiter hinaus,
// aber nur, wenn es sich lohnt: mehr Zeit an den Orten, nicht bloß ein längerer Weg. Sind alle Halte vergeben, dürfen es auch bessere weiter weg sein.
const hoechstens = minuten => Math.max(8, Math.min(18, Math.round(minuten / 12)));
function schlageVor(w) {
  let beste = [], lang = 0, viel = 0;
  for (const naehe of [1, .5, .25, 0].map(x => x * Math.min(1, 110 / w.minuten + .1))) {
    const l = plane(w, naehe), d = dauer(w.start, l, w.art), v = l.reduce((s, o) => s + bleibt(o), 0), voll = l.length >= (w.max || hoechstens(w.minuten));
    if (v > viel || (voll && v === viel && d > lang)) { beste = l; lang = d; viel = v } if (d > w.minuten * .84) break;
  }
  return beste;
}
function plane({orte, start, minuten, art, themen, gehoert, zufall = Math.random, max = hoechstens(minuten)}, naehe) {
  const gemischt = !themen.length, grenze = {B: gemischt ? (art === 'car' ? 0 : Math.floor(minuten / 120)) : 99, E: gemischt ? Math.floor(minuten / 90) : 99};
  const k = orte.filter(o => vonSelbst(o) && mag(o, themen)).filter(o => !(o.thema === 'B' && art === 'car'))
    .map(o => ({o, wert: (o.g + o.w) ** 1.6 * (gehoert?.has(o.id) ? .25 : 1) * (.75 + .5 * zufall())}));
  let l = [];
  for (;;) {
    if (l.length >= max) break;
    const jetzt = dauer(start, l, art), je = t => l.filter(o => o.thema === t).length; let best = null;
    // Gemischt heißt gemischt: je öfter ein Thema schon dabei ist, desto weniger zählt der nächste Ort davon
    const bunt = Object.fromEntries('GAKEB'.split('').map(t => [t, gemischt ? (t === 'E' || t === 'B' ? 1.6 : 1) / (1 + .4 * je(t)) : 1]));
    for (const {o, wert} of k) {
      if (l.includes(o) || (grenze[o.thema] !== undefined && je(o.thema) >= grenze[o.thema])) continue;
      for (let i = 0; i <= l.length; i++) {
        const v = [...l.slice(0, i), o, ...l.slice(i)], d = dauer(start, v, art); if (d > minuten) continue;
        const q = wert * bunt[o.thema] / (d - jetzt) ** naehe; if (!best || q > best.q) best = {q, v};
      }
    }
    if (!best) break; l = sortiere(start, best.v);
    if (dauer(start, l, art) > dauer(start, best.v, art)) l = best.v;
  }
  return l;
}
// Ersatz für einen Halt: das Beste, was nicht viel mehr Zeit kostet
function ersatz({orte, start, halte, weg, art, themen, gehoert, ohne}) {
  const rest = halte.filter(o => o !== weg), soll = dauer(start, halte, art) + 6, gemischt = !themen.length; let best = null;
  for (const o of orte) {
    if (halte.includes(o) || ohne.has(o.id) || (o.thema === 'B' && (art === 'car' || (gemischt && weg.thema !== 'B'))) || !vonSelbst(o) || !(mag(o, themen) || o.thema === weg.thema)) continue;
    for (let i = 0; i <= rest.length; i++) {
      const d = dauer(start, [...rest.slice(0, i), o, ...rest.slice(i)], art); if (d > soll) continue;
      const q = (o.g + o.w) * (gehoert?.has(o.id) ? .4 : 1) - Math.max(0, d - soll + 6) * 1.5 - weite(o.pos, weg.pos) / 150; if (!best || q > best.q) best = {q, o};
    }
  }
  return best?.o || null;
}

// ---------- Echter Weg über Straßen, vom freien Dienst der OpenStreetMap-Gemeinschaft ----------
// Dorthin gehen nur die Punkte des Wegs. Höchstens eine Anfrage je Sekunde, so will es der Dienst.
const gemerkt = new Map(); let dran = Promise.resolve();
const runde = p => p.map(x => +x.toFixed(5));
function frage(pfad) {
  const r = dran.then(async () => {
    for (let v = 0; ; v++) {
      const ab = new AbortController(), t = setTimeout(() => ab.abort(), 9000);
      try {
        const a = await fetch(DIENST + pfad, {signal: ab.signal, credentials: 'omit', referrerPolicy: 'origin'}); if (a.status === 400) return null; if (!a.ok) throw Error(a.status);
        const j = await a.json(); return j.routes?.[0] ? j : null;
      } catch (e) { if (v >= 1) return null; await new Promise(f => setTimeout(f, 1500)) } finally { clearTimeout(t) }
    }
  });
  dran = r.then(() => new Promise(f => setTimeout(f, 1000))); return r;
}
// Liefert {geo, cum, schritte, teile, m, min} oder null, wenn es keinen Weg gibt oder der Dienst nicht antwortet
async function route(punkte, art) {
  const s = art + ':' + punkte.map(p => runde([p[1], p[0]]).join(',')).join(';'); if (gemerkt.has(s)) return gemerkt.get(s);
  const j = await frage(`${art}/route/v1/driving/${s.split(':')[1]}?overview=full&geometries=geojson&steps=true&continue_straight=true`);
  const r = j && lies(j.routes[0]); if (r) { gemerkt.set(s, r); if (gemerkt.size > 60) gemerkt.delete(gemerkt.keys().next().value) } return r;
}
const winkel = (a, b) => ((b - a + 540) % 360) - 180;
function lies(ro) {
  const geo = ro.geometry.coordinates.map(c => [c[1], c[0]]), cum = [0], schritte = [], teile = [];
  for (let i = 1; i < geo.length; i++) cum.push(cum[i - 1] + weite(geo[i - 1], geo[i]));
  let ab = 0;
  ro.legs.forEach((lg, t) => {
    const von = ab;
    for (const s of lg.steps) {
      const m = s.maneuver, ort = [m.location[1], m.location[0]]; let bi = ab, bd = Infinity;
      for (let q = ab; q < geo.length; q++) { const d = weite(ort, geo[q]); if (d < bd) { bd = d; bi = q } if (d > bd + 300) break }
      ab = bi; const vor = schritte.at(-1), name = s.name || '';
      // dieselbe Straße mit leichter Kurve ist keine Ansage wert
      if (['new name', 'continue'].includes(m.type) && vor && vor.name === name && /^(straight|slight )/.test(m.modifier || 'straight')) continue;
      const dreht = !/^(depart|arrive|roundabout|rotary)/.test(m.type);
      // Gehweg wechseln oder an einer Ecke queren kommt als zwei, drei Abbiegungen auf wenigen Metern. Das ist eine oder keine
      if (dreht && vor?.dreht && vor.teil === t && cum[bi] - cum[vor.ende] < 18) {
        vor.ende = bi; vor.name = name || vor.name; const n = winkel(vor.b0, m.bearing_after), g = Math.abs(n);
        if (g < 30) vor.flach = true; else Object.assign(vor, {flach: false, art: 'turn', wohin: (g < 60 ? 'slight ' : g > 125 ? 'sharp ' : '') + (n > 0 ? 'right' : 'left')}); continue;
      }
      if (vor?.flach) schritte.pop();
      schritte.push({art: m.type, wohin: m.modifier || '', ausfahrt: m.exit, name, teil: t, i: bi, ende: bi, dreht, b0: m.bearing_before});
    }
    teile.push({von, bis: ab, m: lg.distance, min: lg.duration / 60});
  });
  return {geo, cum, schritte, teile, m: ro.distance, min: ro.duration / 60};
}
// Wo auf dem Weg bin ich? Sucht ein Stück voraus, damit ein Weg, der sich kreuzt, nicht ans Ende springt.
function lage(r, p, ab = 0, frei = false) {
  const kx = 111320 * Math.cos(p[0] * Math.PI / 180), basis = r.cum[ab] || 0; let b = {i: ab, neben: Infinity, m: basis, bei: r.geo[ab]};
  for (let q = frei ? 0 : Math.max(0, ab - 8); q < r.geo.length - 1; q++) {
    if (!frei && r.cum[q] - basis > 500) break;
    const ax = (r.geo[q][1] - p[1]) * kx, ay = (r.geo[q][0] - p[0]) * 111200, dx = (r.geo[q + 1][1] - r.geo[q][1]) * kx, dy = (r.geo[q + 1][0] - r.geo[q][0]) * 111200, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < b.neben - .001) b = {i: t === 1 ? q + 1 : q, neben: d, m: r.cum[q] + t * (r.cum[q + 1] - r.cum[q]), bei: [r.geo[q][0] + t * (r.geo[q + 1][0] - r.geo[q][0]), r.geo[q][1] + t * (r.geo[q + 1][1] - r.geo[q][1])]};
  }
  if (!frei && b.neben > 40) { const a = lage(r, p, 0, true); if (a.neben < b.neben - 20) return a }
  return b;
}
// Der Punkt der Außenwand, der p am nächsten liegt: dorthin führt der Weg, nicht in die Mitte des Hauses
function anRand(rand, p) {
  const kx = 111320 * Math.cos(p[0] * Math.PI / 180); let b = rand[0], bd = weite(p, rand[0]);
  for (let i = 0; i < rand.length - 1; i++) {
    const [a, c] = [rand[i], rand[i + 1]], ax = (a[1] - p[1]) * kx, ay = (a[0] - p[0]) * 111200, dx = (c[1] - a[1]) * kx, dy = (c[0] - a[0]) * 111200, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < bd) { bd = d; b = [a[0] + t * (c[0] - a[0]), a[1] + t * (c[1] - a[1])] }
  }
  return b;
}
return {anRand, ART, bleibt, weite, fahrt, sortiere, dauer, schlageVor, ersatz, route, lies, lage};
})();
