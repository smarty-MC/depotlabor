/**
 * Geld im Rechenkern: Beträge sind ganze Cent, Sätze ganze Basispunkte (100 Basispunkte = 1 %).
 *
 * Gerundet wird nur in diesem Modul, an einer Stelle (`rundeBruch`), und zwar kaufmännisch auf
 * volle Cent: Ab einem halben Cent wird weg von der Null gerundet (0,5 → 1, −0,5 → −1), darunter
 * zur Null hin. Zwischenwerte rechnet das Modul exakt als BigInt. Ergebnisse liegen im sicheren
 * Ganzzahlbereich von JavaScript (±9.007.199.254.740.991 Cent). Euro als Gleitkommazahl gehen nur
 * bis unter 2^46 € (70.368.744.177.664 €); darüber liegen benachbarte Gleitkommazahlen mehr als
 * einen Cent auseinander. Was nicht hineinpasst, wirft einen RangeError, statt still ungenau zu werden.
 */

declare const centMarke: unique symbol;
declare const basispunkteMarke: unique symbol;

/** Betrag in ganzen Cent. Entsteht über `cent()` oder eine andere Funktion dieses Moduls. */
export type Cent = number & { readonly [centMarke]: true };

/** Satz in ganzen Basispunkten: 10.000 Basispunkte = 100 %. Entsteht über `basispunkte()`. */
export type Basispunkte = number & { readonly [basispunkteMarke]: true };

/** Ein Betrag und der Satz, der davon genommen wird, z. B. eine Stufe der Grundzulage. */
export interface Anteil {
  readonly betrag: Cent;
  readonly satz: Basispunkte;
}

const BASISPUNKTE_FUER_100_PROZENT = 10_000n;
const GROESSTER_SICHERER_WERT = BigInt(Number.MAX_SAFE_INTEGER);

/** Ab hier liegen benachbarte Gleitkommazahlen 1/64 € auseinander, also mehr als einen Cent. */
const GRENZE_EURO_ALS_ZAHL = 2 ** 46;
const GRENZE_CENT_ALS_EURO = GRENZE_EURO_ALS_ZAHL * 100;

function pruefeGanzzahl(wert: number, was: string): void {
  if (!Number.isSafeInteger(wert)) {
    throw new RangeError(`${was} muss eine ganze Zahl zwischen ±${Number.MAX_SAFE_INTEGER} sein, ist aber ${wert}.`);
  }
}

/** Die einzige Rundungsstelle: `zaehler / nenner` kaufmännisch auf eine ganze Zahl, exakt. `nenner` > 0. */
function rundeBruch(zaehler: bigint, nenner: bigint): bigint {
  const betrag = zaehler < 0n ? -zaehler : zaehler;
  const ganz = betrag / nenner; // BigInt-Division schneidet zur Null hin ab
  const rest = betrag % nenner;
  const gerundet = 2n * rest >= nenner ? ganz + 1n : ganz;
  return zaehler < 0n ? -gerundet : gerundet;
}

function alsCent(wert: bigint, was: string): Cent {
  if (wert > GROESSTER_SICHERER_WERT || wert < -GROESSTER_SICHERER_WERT) {
    throw new RangeError(`${was} liegt mit ${wert} Cent außerhalb von ±${Number.MAX_SAFE_INTEGER} Cent.`);
  }
  return cent(Number(wert));
}

/** Ganze Zahl als Cent. Wirft bei Bruchteilen, NaN, Unendlich und außerhalb des sicheren Bereichs; −0 wird 0. */
export function cent(wert: number): Cent {
  pruefeGanzzahl(wert, 'Ein Betrag in Cent');
  return (wert === 0 ? 0 : wert) as Cent;
}

/** Ganze Zahl als Basispunkte, z. B. `basispunkte(2_500)` für 25 %. Prüft wie `cent()`. */
export function basispunkte(wert: number): Basispunkte {
  pruefeGanzzahl(wert, 'Ein Satz in Basispunkten');
  return (wert === 0 ? 0 : wert) as Basispunkte;
}

/**
 * Rundet den Bruch `zaehler / nenner` (in Cent) kaufmännisch auf volle Cent.
 *
 * @example rundeKaufmaennisch(2_500, 10_000) // 0,25 Cent → 0
 * @example rundeKaufmaennisch(-25, 10) // −2,5 Cent → −3
 */
export function rundeKaufmaennisch(zaehler: number, nenner: number): Cent {
  pruefeGanzzahl(zaehler, 'Der Zähler');
  pruefeGanzzahl(nenner, 'Der Nenner');
  if (nenner <= 0) throw new RangeError(`Der Nenner muss größer als 0 sein, ist aber ${nenner}.`);
  return alsCent(rundeBruch(BigInt(zaehler), BigInt(nenner)), 'Das gerundete Ergebnis');
}

/**
 * Summe von Betrag × Satz über alle Teile, einmal kaufmännisch auf volle Cent gerundet.
 * Gerundet wird erst die Summe, nicht jeder Teil. Die Reihenfolge der Teile spielt keine Rolle.
 */
export function summeDerAnteile(teile: readonly Anteil[]): Cent {
  let zaehler = 0n; // Einheit: Cent × Basispunkte, exakt
  for (const { betrag, satz } of teile) {
    pruefeGanzzahl(betrag, 'Ein Betrag in Cent');
    pruefeGanzzahl(satz, 'Ein Satz in Basispunkten');
    zaehler += BigInt(betrag) * BigInt(satz);
  }
  return alsCent(rundeBruch(zaehler, BASISPUNKTE_FUER_100_PROZENT), 'Die Summe der Anteile');
}

/** Betrag × Satz, kaufmännisch auf volle Cent gerundet. */
export function anteil(betrag: Cent, satz: Basispunkte): Cent {
  return summeDerAnteile([{ betrag, satz }]);
}

/**
 * Euro als Zahl in Cent, kaufmännisch auf volle Cent gerundet.
 *
 * Gerundet wird die Dezimalzahl, die JavaScript für den Wert anzeigt (`String(euro)`): 1.005 ergibt
 * 101 Cent, obwohl der Binärwert knapp darunter liegt. Bei Eingaben mit höchstens 15 signifikanten
 * Stellen ist das genau die eingegebene Zahl. Ab 2^46 € wirft die Funktion.
 */
export function euroZuCent(euro: number): Cent {
  if (!Number.isFinite(euro) || Math.abs(euro) >= GRENZE_EURO_ALS_ZAHL) {
    throw new RangeError(`Ein Betrag in Euro muss endlich und kleiner als ±${GRENZE_EURO_ALS_ZAHL} € sein, ist aber ${euro}.`);
  }

  const text = String(Math.abs(euro));
  // Exponentschreibweise gibt es unterhalb der Grenze nur für Beträge unter 0,000001 €: 0 Cent.
  if (text.includes('e')) return cent(0);

  const [ganzeEuro = '0', nachkomma = ''] = text.split('.');
  // Zehntelcent aus den ersten drei Nachkommastellen; spätere Stellen ändern die Rundung nicht.
  const zehntelcent = BigInt(ganzeEuro) * 1_000n + BigInt(nachkomma.padEnd(3, '0').slice(0, 3));
  const betrag = rundeBruch(zehntelcent, 10n);
  return alsCent(euro < 0 ? -betrag : betrag, `${euro} €`);
}

/**
 * Cent als Euro-Zahl, z. B. für ein Zahlenfeld (`<input type="number">`). Nicht damit weiterrechnen:
 * Gerechnet wird in Cent. Ab 2^46 € wirft die Funktion, weil die Zahl dort keine Cent mehr trägt.
 */
export function centZuEuro(betrag: Cent): number {
  pruefeGanzzahl(betrag, 'Ein Betrag in Cent');
  if (Math.abs(betrag) >= GRENZE_CENT_ALS_EURO) {
    throw new RangeError(`${betrag} Cent passen nicht genau in eine Euro-Zahl, die Grenze ist ±${GRENZE_CENT_ALS_EURO} Cent.`);
  }
  return betrag / 100;
}

const ganzeEuroFormat = new Intl.NumberFormat('de-DE', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const euroMitCentFormat = new Intl.NumberFormat('de-DE', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Betrag für die Anzeige, z. B. „540 €“, „1.800 €“ oder „360,01 €“: Cent nur, wenn welche da sind.
 * Zwischen Zahl und „€“ steht ein geschütztes Leerzeichen.
 */
export function formatiereEuro(betrag: Cent): string {
  pruefeGanzzahl(betrag, 'Ein Betrag in Cent');
  const vorzeichen = betrag < 0 ? '-' : '';
  const ohneVorzeichen = Math.abs(betrag);
  const centStellen = ohneVorzeichen % 100;
  const euro = (ohneVorzeichen - centStellen) / 100;
  // Als Dezimaltext übergeben, damit Intl exakt formatiert und nichts über Gleitkomma läuft.
  if (centStellen === 0) return ganzeEuroFormat.format(`${vorzeichen}${euro}` as Intl.StringNumericLiteral);
  const dezimal = `${vorzeichen}${euro}.${String(centStellen).padStart(2, '0')}`;
  return euroMitCentFormat.format(dezimal as Intl.StringNumericLiteral);
}
