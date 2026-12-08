// Hilfe fuer die Firefox-Tests der Einstellungsseite (E9d, Nacht 7.12.2026): ein Schalter ist dort `button[role=switch]` mit `aria-checked`, gesperrt `aria-disabled`
// (kein Kontrollkaestchen, kein `label.schalter`); die Videos sind die Auswahl `select#video-zonen`. `isSelected()` gilt fuer Knoepfe nicht. Die Funktionen
// lesen den Zustand an `aria-checked` und bedienen den Knopf mit einem echten WebDriver-Klick (so wie die Person), nachdem der Reiter offen und das Ziel im Bild ist.

import { By } from 'selenium-webdriver';
import { oeffneReiterFuer } from './reiter-hilfe.mjs';

// Das Ziel in die Mitte des Bildes: die klebende Leiste oben soll es nicht verdecken.
const insBild = (driver, el) => driver.executeScript(`arguments[0].scrollIntoView({ block: 'center' })`, el);

// Ist der Schalter an (aria-checked="true")? Ersetzt `isSelected()` und `.checked`.
export async function schalterAn(driver, css) {
  await oeffneReiterFuer(driver, css);
  return (await driver.findElement(By.css(css)).getAttribute('aria-checked')) === 'true';
}

// Ist der Schalter gesperrt (aria-disabled="true")? Ersetzt `.disabled` und `!isEnabled()`.
export async function schalterGesperrt(driver, css) {
  await oeffneReiterFuer(driver, css);
  return (await driver.findElement(By.css(css)).getAttribute('aria-disabled')) === 'true';
}

// Ein Klick auf den Knopf (stellt um, auch wenn er gesperrt ist: dann aendert sich nichts).
export async function klickeSchalter(driver, css) {
  await oeffneReiterFuer(driver, css);
  const k = await driver.findElement(By.css(css));
  await insBild(driver, k);
  await k.click();
}

// Stellt den Schalter auf `an`: klickt nur, wenn `aria-checked` nicht schon den Wert hat (wie das alte `checked = x` mit change).
export async function stelleSchalter(driver, css, an) {
  if ((await schalterAn(driver, css)) !== an) await klickeSchalter(driver, css);
}

// Die Auswahl (select): Wert setzen und change ausloesen.
export async function waehleAuswahl(driver, css, wert) {
  await oeffneReiterFuer(driver, css);
  await driver.executeScript(`const e = document.querySelector(arguments[0]); e.value = arguments[1]; e.dispatchEvent(new Event('change', { bubbles: true }));`, css, wert);
}

// Ein echter Klick auf eine Karte (Label) oder einen Chip: das Ziel steht vorher in der Mitte des Bildes, der klebende Kopf oben verdeckt es nicht.
export async function klickeKarte(driver, css) {
  await oeffneReiterFuer(driver, css);
  const k = await driver.findElement(By.css(css));
  await insBild(driver, k);
  await k.click();
}
