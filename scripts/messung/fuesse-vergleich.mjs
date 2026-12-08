// Vergleich Vorher gegen Nachher der Fuesse-Messung (Fund F4), kein Produktcode, reines Node, kein Browser.
// Aufruf: node scripts/messung/fuesse-vergleich.mjs --vorher <json[,json...]> --nachher <json[,json...]> [--md <datei>]
// Die Ergebnisdateien kommen von scripts/messung/fuesse.mjs (Teile testbilder, reihe-a, takt, auch mehrere Dateien mit Komma, dann gleicher Browser).
// Ausgabe: Markdown (Deutsch ohne Umlaute) auf die Standardausgabe und, mit --md, in die Datei. Rueckgabewert 1, wenn es Verstoesse gibt.
//   1 SICHERHEIT: (a) jeder Vorher-Treffer unveraendert im Nachher (Zone, bedeckt, score, box); (b) jede Vorher-Flaeche von der Vereinigung der
//     Nachher-Flaechen gedeckt (exakt, ganze Pixel; Flaechen mit `balken` zaehlen nur bei identischer Nachher-Flaeche oder wenn ihre `box` ganz in
//     achsenparallelen Flaechen ohne `balken` liegt); (c) Satz S0 bitgleich.
//   2 FUESSE: feet-Treffer je Gruppe, neue Treffer mit Kennzahlen, Zuwachs der gedeckten Flaeche.  3 REIHE A: Deckung der Sohlen.  4 DAUER.
// Selbsttest (Selbstvergleich, null Verstoesse und null neue Treffer erwartet):
//   node scripts/messung/fuesse-vergleich.mjs --vorher E.json --nachher E.json      (E.json: ein Ergebnis von fuesse.mjs)
//   node scripts/messung/fuesse-vergleich.mjs --selbsttest                            (Rechnung der Deckung, Probefaelle von Hand gerechnet)
import { readFileSync, writeFileSync } from 'node:fs';
import { argumente, median, perzentil, rund } from './hilfe.mjs';
import { deckungProzent, fasseZellen, schnitt, selbsttest, unbedeckt, vereinigungsFlaeche } from './fuesse-geometrie.mjs';

const args = argumente();
const SAETZE = ['S1', 'S1v', 'S0', 'S25', 'SB'];
const dez = (v, st = 1) => (v === null || v === undefined || Number.isNaN(v) ? 'n/a' : String(rund(v, st)).replace('.', ','));
const kasten = (b) => `[${b.map((v) => rund(v, 2)).join(', ')}]`;

function lade(spec) {
  const aus = { bilder: {}, takt: null, meta: [] };
  for (const datei of spec.split(',')) {
    const j = JSON.parse(readFileSync(datei, 'utf8'));
    aus.meta.push(j.meta);
    Object.assign(aus.bilder, j.bilder ?? {});
    if (j.takt) aus.takt = j.takt;
  }
  return aus;
}

const treffKey = (t) => JSON.stringify([t.zone, t.bedeckt, t.score, t.box]);
const flKey = (f) => JSON.stringify([f.zone, f.box, f.behandlung ?? null, f.balken ?? null]);
const achsenparallel = (f) => !f.balken;

function gruppeVon(k, b) {
  if (k.startsWith('reihe-a/')) return 'Reihe A (Fassungen)';
  if (k.startsWith('testbilder/sfw/')) return 'sfw';
  if (!b.soll) return 'nsfw ohne Eintrag';
  if (b.soll.sichtbar.includes('feet')) return 'Soll feet sichtbar';
  if (b.soll.bedeckt.includes('feet')) return 'Soll feet bedeckt';
  return 'Eintrag ohne feet';
}
const GRUPPEN = ['Soll feet sichtbar', 'Soll feet bedeckt', 'Eintrag ohne feet', 'nsfw ohne Eintrag', 'sfw', 'Reihe A (Fassungen)'];

const feetTreffer = (s) => (s?.ok ? s.treffer.filter((t) => t.zone === 'feet') : []);

function auswerten(V, N) {
  const out = [];
  const p = (z = '') => out.push(z);
  const schluessel = Object.keys(V.bilder).sort();
  const fehlen = schluessel.filter((k) => !N.bilder[k]);

  // ---------- 1 SICHERHEIT ----------
  const verstoesse = [];
  const filter = { erst: 0, neu: 0, reihenfolge: 0 };
  const filterListe = [];
  const sbFlaechen = [];
  const zaehl = Object.fromEntries(SAETZE.map((s) => [s, { bilder: 0, a: 0, b: 0, c: 0, fehler: 0 }]));
  for (const k of schluessel) {
    for (const satz of SAETZE) {
      const v = V.bilder[k].saetze[satz];
      if (!v) continue;
      const n = N.bilder[k]?.saetze?.[satz];
      zaehl[satz].bilder++;
      if (!v.ok || !n?.ok) { if (v.ok !== n?.ok) { zaehl[satz].fehler++; verstoesse.push({ k, satz, art: 'Fehler', text: `ok vorher ${v.ok}, nachher ${n?.ok ?? 'fehlt'}` }); } continue; }
      // (a) verschaerft: die Vorher-Liste steht unveraendert und in gleicher Reihenfolge am Anfang der Nachher-Liste.
      v.treffer.forEach((t, i) => {
        const o = n.treffer[i];
        if (!o || treffKey(o) !== treffKey(t)) { zaehl[satz].a++; verstoesse.push({ k, satz, art: 'a Treffer fehlt, geaendert oder verschoben', text: `Platz ${i}: ${t.zone} ${t.bedeckt ? 'bedeckt' : 'sichtbar'} Wert ${dez(t.score, 3)} Kaestchen ${kasten(t.box)}; nachher dort ${o ? `${o.zone} ${dez(o.score, 3)} ${kasten(o.box)}` : 'nichts'}` }); }
      });
      // (b) Schwelle als Filter (im Nachher allein): S25 = S1 gefiltert mit quelle yunet oder score ab 0,25.
      if (satz === 'S25') {
        const s1 = N.bilder[k]?.saetze?.S1;
        if (s1?.ok) {
          const erwartet = s1.treffer.filter((t) => t.quelle === 'yunet' || t.score >= 0.25);
          const ist = new Set(n.treffer.map(treffKey));
          const soll = new Set(erwartet.map(treffKey));
          const vorherS1 = new Set((V.bilder[k].saetze.S1?.treffer ?? []).map(treffKey));
          const abw = [...erwartet.filter((t) => !ist.has(treffKey(t))).map((t) => ['fehlt in S25', t]), ...n.treffer.filter((t) => !soll.has(treffKey(t))).map((t) => ['zuviel in S25', t])];
          const reihenfolgeAbw = abw.length === 0 && JSON.stringify(erwartet.map(treffKey)) !== JSON.stringify(n.treffer.map(treffKey));
          for (const [art, t] of abw) {
            const erst = vorherS1.has(treffKey(t));
            filter[erst ? 'erst' : 'neu']++;
            filterListe.push({ k, art: `b Filter: ${art}`, text: `${t.zone} Wert ${dez(t.score, 3)} Kaestchen ${kasten(t.box)}, ${erst ? 'stammt aus dem ersten Durchgang (steht im Vorher-S1, Rundungsfall an der Schwelle)' : 'NEUER Treffer'}` });
          }
          if (reihenfolgeAbw) { filter.reihenfolge++; filterListe.push({ k, art: 'b Filter: Reihenfolge', text: 'gleiche Treffer, andere Reihenfolge' }); }
        }
      }
      const rechtecke = n.flaechen.filter(achsenparallel).map((f) => f.box);
      const nachherFl = new Set(n.flaechen.map(flKey));
      for (const f of v.flaechen) {
        let fehlend = null;
        if (f.balken) {
          if (nachherFl.has(flKey(f))) continue;
          fehlend = unbedeckt(f.box, rechtecke);
        } else fehlend = unbedeckt(f.box, rechtecke);
        if (fehlend.fehlend > 0) {
          zaehl[satz].b++;
          verstoesse.push({ k, satz, art: f.balken ? 'b Balkenflaeche nicht gedeckt' : 'b Flaeche nicht gedeckt', text: `${f.zone} Kaestchen ${kasten(f.box)}, ungedeckt ${dez(fehlend.fehlend, 0)} Pixel, zum Beispiel ${fasseZellen(fehlend.zellen).slice(0, 3).map(kasten).join(' ')}` });
        }
      }
      if (satz === 'SB') {
        const vorherFl = new Set(v.flaechen.map(flKey));
        const sichtbareFeet = n.treffer.filter((t) => t.zone === 'feet' && !t.bedeckt).map((t) => t.box);
        for (const f of n.flaechen.filter((x) => x.zone === 'feet' && !vorherFl.has(flKey(x)))) {
          const erklaert = sichtbareFeet.some((b) => schnitt(f.box, b) > 0);
          sbFlaechen.push({ k, f, erklaert });
          if (!erklaert) { zaehl[satz].b2 = (zaehl[satz].b2 ?? 0) + 1; verstoesse.push({ k, satz, art: 'c SB neue feet-Flaeche ohne nicht-bedeckten feet-Treffer', text: `Kaestchen ${kasten(f.box)}` }); }
        }
      }
      if (satz === 'S0' && JSON.stringify([v.treffer, v.flaechen]) !== JSON.stringify([n.treffer, n.flaechen])) { zaehl[satz].c++; verstoesse.push({ k, satz, art: 'c S0 nicht bitgleich', text: `Treffer ${v.treffer.length} gegen ${n.treffer.length}, Flaechen ${v.flaechen.length} gegen ${n.flaechen.length}` }); }
    }
  }
  p('## 1 Sicherheit');
  p('');
  if (fehlen.length) p(`Bilder im Vorher, die im Nachher fehlen: ${fehlen.length} (${fehlen.slice(0, 5).join(', ')}${fehlen.length > 5 ? ', ...' : ''}). Sie zaehlen als Verstoss.\n`);
  for (const k of fehlen) verstoesse.push({ k, satz: '-', art: 'Bild fehlt im Nachher', text: '' });
  p('| Satz | Bild-Satz-Paare | (a) Treffer fehlt oder geaendert | (b) Flaeche nicht gedeckt | (c) S0 nicht bitgleich | ok-Abweichung |');
  p('|---|---|---|---|---|---|');
  for (const s of SAETZE) if (zaehl[s].bilder) p(`| ${s} | ${zaehl[s].bilder} | ${zaehl[s].a} | ${zaehl[s].b} | ${s === 'S0' ? zaehl[s].c : 'n/a'} | ${zaehl[s].fehler} |`);
  p('');
  p('Schwelle als Filter im Nachher (S25 gleich S1 gefiltert mit quelle yunet oder score ab 0,25): '
    + `Abweichungen aus dem ersten Durchgang (Rundungsfall, kein Fund dieser Aenderung) ${filter.erst}, neue Treffer ${filter.neu}, nur Reihenfolge ${filter.reihenfolge}.`);
  p('');
  for (const x of filterListe) verstoesse.push({ k: x.k, satz: 'S25', art: x.art, text: x.text });
  p(`SB (feet an, bedeckt aus): neue feet-Flaechen im Nachher ${sbFlaechen.length}, davon durch einen nicht-bedeckten feet-Treffer erklaert ${sbFlaechen.filter((x) => x.erklaert).length}, ohne Erklaerung ${sbFlaechen.filter((x) => !x.erklaert).length} (muss 0 sein).`);
  p('');
  p(`Verstoesse gesamt: ${verstoesse.length} (Ziel 0).`);
  p('');
  if (verstoesse.length) {
    p('| Datei | Satz | Art | Stelle |');
    p('|---|---|---|---|');
    for (const x of verstoesse) p(`| ${x.k} | ${x.satz} | ${x.art} | ${x.text} |`);
    p('');
  }
  const hatS0 = schluessel.some((k) => V.bilder[k].saetze.S0);
  if (!hatS0) p('Hinweis: Satz S0 fehlt in den Dateien, (c) nicht geprueft.\n');

  // ---------- 2 FUESSE ----------
  p('## 2 Fuesse');
  p('');
  const neue = []; // { k, satz, t, gruppe, anteil, ueber, zone, wert }
  const proGruppe = Object.fromEntries(GRUPPEN.map((g) => [g, { bilder: 0, vorher: 0, nachher: 0, bilderNeu: 0, bilderNeuEcht: 0, neu: 0, neuEcht: 0, bilderMit1: 0, bilderMit2: 0, bilderMit3: 0 }]));
  const jeSatzFeet = Object.fromEntries(SAETZE.map((s) => [s, { vorher: 0, nachher: 0, neu: 0, neuBedeckt: 0, neuEcht: 0, bilderNeuEcht: 0, bilderNeu: 0 }]));
  for (const k of schluessel) {
    const g = gruppeVon(k, V.bilder[k]);
    const nb = N.bilder[k];
    if (!nb) continue;
    proGruppe[g].bilder++;
    for (const satz of SAETZE) {
      const v = V.bilder[k].saetze[satz];
      const n = nb.saetze?.[satz];
      if (!v?.ok || !n?.ok) continue;
      const vf = feetTreffer(v);
      const nf = feetTreffer(n);
      jeSatzFeet[satz].vorher += vf.length;
      jeSatzFeet[satz].nachher += nf.length;
      const vorherSchluessel = new Set(v.treffer.map(treffKey));
      const neuHier = nf.filter((t) => !vorherSchluessel.has(treffKey(t)));
      const info = neuHier.map((t) => {
        let best = { ueber: 0, zone: '-', wert: null, feet: false };
        let ueberFeet = 0;
        for (const o of v.treffer) {
          const sc = schnitt(t.box, o.box) / (t.box[2] * t.box[3]);
          if (sc > best.ueber) best = { ueber: sc, zone: o.zone, wert: o.score, feet: o.zone === 'feet' };
          if (o.zone === 'feet') ueberFeet = Math.max(ueberFeet, sc);
        }
        // Doppelung: das neue Kaestchen liegt mindestens zur Haelfte auf einem bestehenden feet-Treffer (derselbe Fuss, anderes Kaestchen).
        return { k, satz, t, g, anteil: (100 * t.box[2] * t.box[3]) / (n.breite * n.hoehe), ...best, ueberFeet, echt: ueberFeet < 0.5 };
      });
      const echtHier = info.filter((x) => x.echt);
      jeSatzFeet[satz].neu += neuHier.length;
      jeSatzFeet[satz].neuEcht += echtHier.length;
      jeSatzFeet[satz].neuBedeckt += neuHier.filter((t) => t.bedeckt).length;
      if (neuHier.length) jeSatzFeet[satz].bilderNeu++;
      if (echtHier.length) jeSatzFeet[satz].bilderNeuEcht++;
      if (satz === 'S1') {
        proGruppe[g].vorher += vf.length;
        proGruppe[g].nachher += nf.length;
        if (neuHier.length) proGruppe[g].bilderNeu++;
        if (echtHier.length) proGruppe[g].bilderNeuEcht++;
        proGruppe[g].neu += neuHier.length;
        proGruppe[g].neuEcht += echtHier.length;
        const anz = vf.length;
        if (anz === 1) proGruppe[g].bilderMit1++;
        else if (anz === 2) proGruppe[g].bilderMit2++;
        else if (anz >= 3) proGruppe[g].bilderMit3++;
      }
      neue.push(...info);
    }
  }
  p('feet-Treffer je Satz (alle Bilder zusammen):');
  p('');
  p('| Satz | vorher | nachher | neue Treffer | davon echt neu (unter 50 % auf bestehendem feet-Treffer) | davon Klasse bedeckt | Bilder mit neuen Treffern | Bilder mit echt neuen Treffern |');
  p('|---|---|---|---|---|---|---|---|');
  for (const s of SAETZE) if (zaehl[s].bilder) p(`| ${s} | ${jeSatzFeet[s].vorher} | ${jeSatzFeet[s].nachher} | ${jeSatzFeet[s].neu} | ${jeSatzFeet[s].neuEcht} | ${jeSatzFeet[s].neuBedeckt} | ${jeSatzFeet[s].bilderNeu} | ${jeSatzFeet[s].bilderNeuEcht} |`);
  p('');
  p('feet-Treffer je Gruppe, Satz S1 (Gruppe nach Soll, Reihe A als eigene Gruppe):');
  p('');
  p('| Gruppe | Bilder | feet vorher | feet nachher | neue feet-Treffer | davon echt neu | Bilder mit neuen | Bilder mit echt neuen | Bilder mit 1 / 2 / 3+ feet-Treffern vorher |');
  p('|---|---|---|---|---|---|---|---|---|');
  for (const g of GRUPPEN) { const x = proGruppe[g]; if (x.bilder) p(`| ${g} | ${x.bilder} | ${x.vorher} | ${x.nachher} | ${x.neu} | ${x.neuEcht} | ${x.bilderNeu} | ${x.bilderNeuEcht} | ${x.bilderMit1} / ${x.bilderMit2} / ${x.bilderMit3} |`); }
  p('');
  const neuVorrang = neue.filter((x) => x.satz !== 'S0');
  p(`Neue feet-Treffer (nicht im Vorher, alle Saetze ausser S0): ${neuVorrang.length}, davon im Satz S1: ${neuVorrang.filter((y) => y.satz === 'S1').length}. Die Einzeltabelle zeigt nur Satz S1 (die anderen Saetze haben dieselben Kaestchen, S25 und SB sind Teilmengen).`);
  p('');
  if (neuVorrang.length) {
    p('| Datei | Satz | Gruppe | Wert | Kaestchen | bedeckt | Anteil Bildflaeche % | groesste Ueberdeckung mit bestehendem Treffer | Hinweis |');
    p('|---|---|---|---|---|---|---|---|---|');
    for (const x of neuVorrang.filter((y) => y.satz === 'S1')) {
      const hinweis = x.ueber >= 0.3 && !x.feet ? 'Verdacht Fehltreffer (liegt auf einer anderen Zone)' : x.feet && x.ueber >= 0.5 ? 'ueberdeckt bestehenden feet-Treffer' : x.ueber === 0 ? 'liegt frei, kein bestehender Treffer darunter' : '';
      p(`| ${x.k} | ${x.satz} | ${x.g} | ${dez(x.t.score, 3)} | ${kasten(x.t.box)} | ${x.t.bedeckt ? 'ja' : 'nein'} | ${dez(x.anteil, 2)} | ${dez(100 * x.ueber, 0)} % mit ${x.zone}${x.wert !== null ? ` (${dez(x.wert, 3)})` : ''} | ${hinweis} |`);
    }
    p('');
    const gross = neuVorrang.filter((x) => x.anteil > 10 && x.satz === 'S1');
    p(`Neue Kaestchen mit mehr als 10 Prozent der Bildflaeche: ${gross.length}${gross.length ? ` (${gross.map((x) => `${x.k} ${x.satz} ${dez(x.anteil, 1)} %`).join('; ')})` : ''}.`);
    const nichtFuss = neuVorrang.filter((x) => x.satz === 'S1' && x.echt && x.ueber > 0 && !x.feet);
    const jeZone = {};
    for (const x of nichtFuss) jeZone[x.zone] = (jeZone[x.zone] ?? 0) + 1;
    p(`Echt neue Treffer (S1), die auf einem Nicht-Fuss-Treffer liegen (Ueberdeckung ueber 0): ${nichtFuss.length} (je Zone: ${JSON.stringify(jeZone)}); davon mit mindestens 30 Prozent Ueberdeckung: ${nichtFuss.filter((x) => x.ueber >= 0.3).length}.`);
    p('');
    const stufen = [[0.1, 0.15], [0.15, 0.2], [0.2, 0.3], [0.3, 0.5], [0.5, 1.01]];
    p('Verteilung der Werte der neuen Treffer (Satz S1):');
    p('');
    p('| Wert von | bis | Anzahl |');
    p('|---|---|---|');
    for (const [a, b] of stufen) p(`| ${dez(a, 2)} | ${dez(Math.min(b, 1), 2)} | ${neuVorrang.filter((x) => x.satz === 'S1' && x.t.score >= a && x.t.score < b).length} |`);
    p('');
  }
  // Zuwachs der gedeckten Flaeche je Bild (S1)
  const zuwachs = [];
  for (const k of schluessel) {
    const v = V.bilder[k].saetze.S1;
    const n = N.bilder[k]?.saetze?.S1;
    if (!v?.ok || !n?.ok) continue;
    const a = vereinigungsFlaeche(v.flaechen.map((f) => f.box));
    const b = vereinigungsFlaeche(n.flaechen.map((f) => f.box));
    const bild = n.breite * n.hoehe;
    zuwachs.push({ k, vorher: (100 * a) / bild, nachher: (100 * b) / bild, plus: (100 * (b - a)) / bild });
  }
  const mehr = zuwachs.filter((z) => z.plus > 0).sort((a, b) => b.plus - a.plus);
  p(`Zuwachs der gedeckten Flaeche (Vereinigung aller Flaechen, Prozent der Bildflaeche, Satz S1): ${mehr.length} von ${zuwachs.length} Bildern mit Zuwachs; Median der Zuwaechse ${dez(median(mehr.map((z) => z.plus)), 2)} Punkte, groesster ${dez(mehr[0]?.plus ?? 0, 2)} Punkte.`);
  p('');
  if (mehr.length) {
    p('| Datei | gedeckt vorher % | gedeckt nachher % | Zuwachs (Punkte) |');
    p('|---|---|---|---|');
    for (const z of mehr) p(`| ${z.k} | ${dez(z.vorher, 2)} | ${dez(z.nachher, 2)} | ${dez(z.plus, 2)} |`);
    p('');
  }

  // ---------- 3 REIHE A ----------
  const mitSohlen = schluessel.filter((k) => V.bilder[k].sohlen);
  p('## 3 Reihe A: Deckung der Sohlen');
  p('');
  if (!mitSohlen.length) p('Keine Reihe-A-Daten in den Dateien.\n');
  else {
    p('Deckung der Sohle in Prozent: T = Vereinigung der feet-Treffer ohne Rand, F = Vereinigung aller Flaechen mit Rand. Sohlen-Kaestchen auf das Arbeitsbild umgerechnet (Faktor Arbeitsbreite durch Fassungsbreite).');
    p('');
    p('Zusammenfassung Schwelle 0,10 (S1) und 0,25 (S25), T = Treffer ohne Rand, F = Flaechen mit Rand, jeweils vorher / nachher in Prozent:');
    p('');
    p('| Fassung | Sohle | Sohlen-Kaestchen (Fassung) | T 0,10 | T 0,25 | F 0,10 | F 0,25 |');
    p('|---|---|---|---|---|---|---|');
    for (const k of mitSohlen) {
      const zeile = (seite, sk, satz) => {
        const v = V.bilder[k].saetze[satz];
        const n = N.bilder[k]?.saetze?.[satz];
        if (!v?.ok || !n?.ok) return ['n/a', 'n/a'];
        const f = v.breite / V.bilder[k].fassungBreite;
        const r = sk.map((x) => x * f);
        const t = (z) => dez(deckungProzent(r, feetTreffer(z).map((x) => x.box)), 0);
        const fl = (z) => dez(deckungProzent(r, z.flaechen.map((x) => x.box)), 0);
        return [`${t(v)} / ${t(n)}`, `${fl(v)} / ${fl(n)}`];
      };
      for (const [seite, sk] of Object.entries(V.bilder[k].sohlen)) {
        const a = zeile(seite, sk, 'S1');
        const b = zeile(seite, sk, 'S25');
        p(`| ${k.replace('reihe-a/', '')} | ${seite} | ${kasten(sk)} | ${a[0]} | ${b[0]} | ${a[1]} | ${b[1]} |`);
      }
    }
    p('');
    const satzListe = SAETZE.filter((s) => V.bilder[mitSohlen[0]].saetze[s]);
    for (const satz of satzListe) {
      p(`Satz ${satz}:`);
      p('');
      p('| Fassung | Sohle | T vorher % | T nachher % | F vorher % | F nachher % |');
      p('|---|---|---|---|---|---|');
      for (const k of mitSohlen) {
        const v = V.bilder[k].saetze[satz];
        const n = N.bilder[k]?.saetze?.[satz];
        if (!v?.ok || !n?.ok) continue;
        const f = v.breite / V.bilder[k].fassungBreite;
        for (const [seite, sk] of Object.entries(V.bilder[k].sohlen)) {
          const r = sk.map((x) => x * f);
          const t = (z) => deckungProzent(r, feetTreffer(z).map((x) => x.box));
          const fl = (z) => deckungProzent(r, z.flaechen.map((x) => x.box));
          p(`| ${k.replace('reihe-a/', '')} | ${seite} | ${dez(t(v), 0)} | ${dez(t(n), 0)} | ${dez(fl(v), 0)} | ${dez(fl(n), 0)} |`);
        }
      }
      p('');
    }
  }

  // ---------- 4 DAUER ----------
  p('## 4 Dauer');
  p('');
  const mitFeet = new Set(schluessel.filter((k) => feetTreffer(V.bilder[k].saetze.S1).length > 0));
  p('Median und p90 aller Einzelmessungen (alle Laeufe zusammen) in ms. Gruppe nach feet-Treffern des Vorher in S1.');
  p('');
  p('| Satz | Gruppe | Bilder | inf vorher Median / p90 | inf nachher Median / p90 | gesamt vorher Median / p90 | gesamt nachher Median / p90 |');
  p('|---|---|---|---|---|---|---|');
  const sammle = (D, satz, k, feld) => (D.bilder[k]?.saetze?.[satz]?.msAlle ?? []).map((m) => m[feld]);
  for (const satz of ['S1', 'S1v', 'S0']) {
    for (const [name, filter] of [['mit feet-Treffer', (k) => mitFeet.has(k)], ['ohne feet-Treffer', (k) => !mitFeet.has(k)]]) {
      const ks = schluessel.filter((k) => V.bilder[k].saetze[satz]?.ok && N.bilder[k]?.saetze?.[satz]?.ok && filter(k));
      if (!ks.length) continue;
      const w = (D, feld) => { const l = ks.flatMap((k) => sammle(D, satz, k, feld)); return `${dez(median(l), 1)} / ${dez(perzentil(l, 0.9), 1)}`; };
      p(`| ${satz} | ${name} | ${ks.length} | ${w(V, 'inf')} | ${w(N, 'inf')} | ${w(V, 'gesamt')} | ${w(N, 'gesamt')} |`);
    }
  }
  p('');
  p('Achtung Last: Vorher und Nachher liefen bei unterschiedlicher Rechnerlast (Protokolle in der Warteschlange, Nachher meist deutlich hoeher); absolute Zeiten sind nicht vergleichbar. Lastunabhaengig: Modelllaeufe je Bild = ms.inf nachher geteilt durch ms.inf vorher (Median der Laeufe, Satz S1v), gerundet; ein Lauf ist der erste Durchgang, jeder weitere ein Ausschnitt.');
  p('');
  const laeufeVerteilung = {};
  for (const k of schluessel) {
    const a = sammle(V, 'S1v', k, 'inf');
    const b = sammle(N, 'S1v', k, 'inf');
    if (!a.length || !b.length) continue;
    const r = Math.max(1, Math.round(median(b) / median(a)));
    const g = mitFeet.has(k) ? 'mit feet-Treffer' : 'ohne feet-Treffer';
    laeufeVerteilung[g] ??= {};
    laeufeVerteilung[g][r] = (laeufeVerteilung[g][r] ?? 0) + 1;
  }
  p('| Gruppe | geschaetzte Modelllaeufe je Bild: Zahl der Bilder |');
  p('|---|---|');
  for (const [g, v] of Object.entries(laeufeVerteilung)) p(`| ${g} | ${Object.entries(v).sort((x, y) => x[0] - y[0]).map(([r, n]) => `${r} Laeufe: ${n}`).join(', ')} |`);
  p('');
  p('Differenz `ms.inf` nachher minus vorher je Bild (Median der Laeufe, Satz S1 und S1v), Bilder mit feet-Treffer im Vorher (S1):');
  p('');
  const differenz = (satz, k) => {
    const a = sammle(V, satz, k, 'inf');
    const b = sammle(N, satz, k, 'inf');
    return a.length && b.length ? median(b) - median(a) : null;
  };
  p('| Datei | feet vorher | Differenz inf S1 (ms) | Differenz inf S1v (ms) |');
  p('|---|---|---|---|');
  const verteilung = { '1': [], '2': [], '3+': [] };
  for (const k of schluessel.filter((x) => mitFeet.has(x))) {
    const n = feetTreffer(V.bilder[k].saetze.S1).length;
    const d1 = differenz('S1', k);
    const d2 = differenz('S1v', k);
    if (d1 !== null) verteilung[n >= 3 ? '3+' : String(n)].push(d1);
    p(`| ${k} | ${n} | ${dez(d1, 1)} | ${dez(d2, 1)} |`);
  }
  p('');
  p('Verteilung der Differenz (S1) fuer Bilder mit feet-Treffer im Vorher:');
  p('');
  p('| feet-Treffer vorher | Bilder | Median | Minimum | p90 | Maximum |');
  p('|---|---|---|---|---|---|');
  for (const [g, l] of Object.entries(verteilung)) if (l.length) p(`| ${g} | ${l.length} | ${dez(median(l), 1)} | ${dez(Math.min(...l), 1)} | ${dez(perzentil(l, 0.9), 1)} | ${dez(Math.max(...l), 1)} |`);
  const ohneD = schluessel.filter((x) => !mitFeet.has(x)).map((x) => differenz('S1', x)).filter((x) => x !== null);
  p(`Bilder ohne feet-Treffer im Vorher (S1): ${ohneD.length}, Differenz Median ${dez(median(ohneD), 1)}, p90 ${dez(perzentil(ohneD, 0.9), 1)}, Maximum ${dez(ohneD.length ? Math.max(...ohneD) : null, 1)}.`);
  p('');
  if (V.takt || N.takt) {
    p('Takt (Video-Weg, S1v, vorrang, nacheinander): Wanduhr je Pruefung, Warmlauf = die ersten drei je Bild getrennt, Messung = die uebrigen.');
    p('');
    const vk = V.takt?.messung ?? {};
    const nk = N.takt?.messung ?? {};
    if (V.takt && N.takt && JSON.stringify(V.takt.auswahl?.schluessel) !== JSON.stringify(N.takt.auswahl?.schluessel)) p('ACHTUNG: Vorher und Nachher haben nicht dieselben Taktbilder.\n');
    p('| Bild | feet-Treffer je Pruefung (vorher / nachher) | Wanduhr Median / p90 vorher | Wanduhr Median / p90 nachher | inf Median vorher / nachher | gesamt Median vorher / nachher | warte Median vorher / nachher | Warmlauf Wanduhr Median vorher / nachher |');
    p('|---|---|---|---|---|---|---|---|');
    for (const k of new Set([...Object.keys(vk), ...Object.keys(nk)])) {
      const a = vk[k];
      const b = nk[k];
      const z = (x, f, g) => (x ? dez(x.messung[f][g], 1) : 'n/a');
      p(`| ${k} | ${a?.feetTrefferJePruefung.join(',') ?? 'n/a'} / ${b?.feetTrefferJePruefung.join(',') ?? 'n/a'} | ${z(a, 'wanduhr', 'median')} / ${z(a, 'wanduhr', 'p90')} | ${z(b, 'wanduhr', 'median')} / ${z(b, 'wanduhr', 'p90')} | ${z(a, 'inf', 'median')} / ${z(b, 'inf', 'median')} | ${z(a, 'gesamt', 'median')} / ${z(b, 'gesamt', 'median')} | ${z(a, 'warte', 'median')} / ${z(b, 'warte', 'median')} | ${a ? dez(a.warmlauf.wanduhr.median, 1) : 'n/a'} / ${b ? dez(b.warmlauf.wanduhr.median, 1) : 'n/a'} |`);
    }
    p('');
  }
  return { text: out.join('\n'), verstoesse: verstoesse.length, neu: neuVorrang.length };
}

function haupt() {
  if (args.selbsttest) {
    const f = selbsttest();
    console.log(f.length ? `Selbsttest ROT: ${f.join('; ')}` : 'Selbsttest der Deckungsrechnung gruen');
    return f.length ? 1 : 0;
  }
  if (typeof args.vorher !== 'string' || typeof args.nachher !== 'string') {
    console.error('Aufruf: node scripts/messung/fuesse-vergleich.mjs --vorher <json> --nachher <json> [--md <datei>]');
    return 2;
  }
  const V = lade(args.vorher);
  const N = lade(args.nachher);
  const kopf = [
    '# Fuesse F4: Vergleich Vorher gegen Nachher',
    '',
    `Vorher: ${V.meta.map((m) => `${m.browser} ${m.version}, Bau ${m.bauZeit}, Commit ${String(m.gitCommit).slice(0, 7)}, ${m.datum}`).join(' | ')}`,
    `Nachher: ${N.meta.map((m) => `${m.browser} ${m.version}, Bau ${m.bauZeit}, Commit ${String(m.gitCommit).slice(0, 7)}, ${m.datum}`).join(' | ')}`,
    '',
  ];
  const r = auswerten(V, N);
  const text = `${kopf.join('\n')}\n${r.text}\n`;
  console.log(text);
  if (typeof args.md === 'string') writeFileSync(args.md, text);
  console.log(`Verstoesse: ${r.verstoesse}, neue feet-Treffer: ${r.neu}`);
  return r.verstoesse > 0 ? 1 : 0;
}

process.exit(haupt());
