// Rechteck-Rechnung der Fuesse-Messung (Fund F4), kein Produktcode. Reines Node, kein Browser.
// Kaestchen sind [x, y, Breite, Hoehe]. Die Rechnung ist exakt (Koordinatenverdichtung, keine Stichprobe):
// aus allen Kanten der betrachteten Rechtecke entsteht ein Gitter, jede Gitterzelle ist entweder ganz gedeckt oder gar nicht.
// Selbstprobe (von Hand gerechnete Faelle): node scripts/messung/fuesse-geometrie.mjs --selbsttest

const rechteckOk = (r) => Array.isArray(r) && r.length === 4 && r.every((v) => Number.isFinite(v)) && r[2] > 0 && r[3] > 0;

// Gitterzellen von `ziel`, die von keinem Rechteck aus `andere` gedeckt sind. Rueckgabe: { fehlend (Flaeche), zellen: [[x,y,b,h], ...] }.
export function unbedeckt(ziel, andere) {
  const [zx, zy, zb, zh] = ziel;
  const x1 = zx + zb;
  const y1 = zy + zh;
  const nahe = andere.filter(rechteckOk).filter(([x, y, b, h]) => x < x1 && x + b > zx && y < y1 && y + h > zy);
  const xs = new Set([zx, x1]);
  const ys = new Set([zy, y1]);
  for (const [x, y, b, h] of nahe) {
    for (const v of [x, x + b]) if (v > zx && v < x1) xs.add(v);
    for (const v of [y, y + h]) if (v > zy && v < y1) ys.add(v);
  }
  const xl = [...xs].sort((a, b) => a - b);
  const yl = [...ys].sort((a, b) => a - b);
  const zellen = [];
  let fehlend = 0;
  for (let i = 0; i < xl.length - 1; i++) {
    for (let j = 0; j < yl.length - 1; j++) {
      const mx = (xl[i] + xl[i + 1]) / 2;
      const my = (yl[j] + yl[j + 1]) / 2;
      const gedeckt = nahe.some(([x, y, b, h]) => mx > x && mx < x + b && my > y && my < y + h);
      if (!gedeckt) {
        const b = xl[i + 1] - xl[i];
        const h = yl[j + 1] - yl[j];
        fehlend += b * h;
        zellen.push([xl[i], yl[j], b, h]);
      }
    }
  }
  return { fehlend, zellen };
}

// Fuehrt waagerecht benachbarte Zellen mit gleicher Zeile und senkrecht gleich hohe Streifen zu groesseren Kaestchen zusammen (nur fuer die Anzeige).
export function fasseZellen(zellen) {
  let liste = zellen.map((z) => [...z]);
  let geaendert = true;
  while (geaendert) {
    geaendert = false;
    outer: for (let i = 0; i < liste.length; i++) {
      for (let j = i + 1; j < liste.length; j++) {
        const [ax, ay, ab, ah] = liste[i];
        const [bx, by, bb, bh] = liste[j];
        if (ay === by && ah === bh && (ax + ab === bx || bx + bb === ax)) {
          liste[i] = [Math.min(ax, bx), ay, ab + bb, ah];
          liste.splice(j, 1);
          geaendert = true;
          break outer;
        }
        if (ax === bx && ab === bb && (ay + ah === by || by + bh === ay)) {
          liste[i] = [ax, Math.min(ay, by), ab, ah + bh];
          liste.splice(j, 1);
          geaendert = true;
          break outer;
        }
      }
    }
  }
  return liste;
}

// Flaeche der Vereinigung aller Rechtecke.
export function vereinigungsFlaeche(rechtecke) {
  const liste = rechtecke.filter(rechteckOk);
  if (liste.length === 0) return 0;
  const xs = [...new Set(liste.flatMap(([x, , b]) => [x, x + b]))].sort((a, b) => a - b);
  let summe = 0;
  for (let i = 0; i < xs.length - 1; i++) {
    const mx = (xs[i] + xs[i + 1]) / 2;
    const streifen = liste.filter(([x, , b]) => mx > x && mx < x + b).map(([, y, , h]) => [y, y + h]).sort((a, b) => a[0] - b[0]);
    let hoehe = 0;
    let ende = -Infinity;
    for (const [von, bis] of streifen) {
      if (von > ende) { hoehe += bis - von; ende = bis; } else if (bis > ende) { hoehe += bis - ende; ende = bis; }
    }
    summe += hoehe * (xs[i + 1] - xs[i]);
  }
  return summe;
}

// Deckung von `ziel` durch die Vereinigung von `andere` in Prozent (0 bis 100).
export function deckungProzent(ziel, andere) {
  return (100 * (ziel[2] * ziel[3] - unbedeckt(ziel, andere).fehlend)) / (ziel[2] * ziel[3]);
}

// Flaeche der Schnittmenge zweier Kaestchen.
export function schnitt(a, b) {
  const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
  const h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
  return w > 0 && h > 0 ? w * h : 0;
}

export function selbsttest() {
  const fehler = [];
  const gleich = (name, ist, soll) => { if (Math.abs(ist - soll) > 1e-9) fehler.push(`${name}: ist ${ist}, soll ${soll}`); };
  // 1. Zwei aneinanderstossende Flaechen decken genau: [0,0,10,10] gegen [0,0,5,10] und [5,0,5,10]: fehlend 0.
  gleich('aneinander gedeckt', unbedeckt([0, 0, 10, 10], [[0, 0, 5, 10], [5, 0, 5, 10]]).fehlend, 0);
  // 2. Ein Pixel Luecke: [0,0,5,10] und [6,0,4,10]: die Spalte x 5 bis 6 fehlt, 10 Pixel.
  const l = unbedeckt([0, 0, 10, 10], [[0, 0, 5, 10], [6, 0, 4, 10]]);
  gleich('ein Pixel Luecke Flaeche', l.fehlend, 10);
  if (JSON.stringify(l.zellen) !== JSON.stringify([[5, 0, 1, 10]])) fehler.push(`ein Pixel Luecke Zelle: ${JSON.stringify(l.zellen)}`);
  // 3. Ueberlappung zaehlt einmal: [0,0,6,6] und [3,3,6,6]: 36 + 36 - 9 = 63.
  gleich('Vereinigung mit Ueberlappung', vereinigungsFlaeche([[0, 0, 6, 6], [3, 3, 6, 6]]), 63);
  // 4. Deckung 50 Prozent: [0,0,10,10] gegen [0,0,10,5].
  gleich('Deckung halb', deckungProzent([0, 0, 10, 10], [[0, 0, 10, 5]]), 50);
  // 5. Ein Rechteck, das die Mitte hohl laesst (vier Rahmenstuecke): Loch 2 mal 2 = 4 fehlt.
  gleich('Rahmen mit Loch', unbedeckt([0, 0, 10, 10], [[0, 0, 10, 4], [0, 6, 10, 4], [0, 4, 4, 2], [6, 4, 4, 2]]).fehlend, 4);
  // 6. Ziel liegt ausserhalb aller anderen: ganz fehlend.
  gleich('ausserhalb', unbedeckt([0, 0, 4, 4], [[10, 10, 5, 5]]).fehlend, 16);
  // 7. Zusammenfassen: die zwei Streifen aus Fall 2 plus Luecke lassen eine Zelle; zwei benachbarte Zellen werden eins.
  if (JSON.stringify(fasseZellen([[0, 0, 1, 2], [1, 0, 3, 2]])) !== JSON.stringify([[0, 0, 4, 2]])) fehler.push('fasseZellen');
  gleich('Schnitt', schnitt([0, 0, 4, 4], [2, 2, 4, 4]), 4);
  return fehler;
}

if (process.argv.includes('--selbsttest') && (process.argv[1] ?? '').endsWith('fuesse-geometrie.mjs')) {
  const f = selbsttest();
  console.log(f.length ? `Selbsttest ROT: ${f.join('; ')}` : 'Selbsttest gruen (8 Faelle)');
  process.exit(f.length ? 1 : 0);
}
