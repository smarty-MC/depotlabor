import { describe, expect, it } from 'vitest';
import {
  anteil,
  basispunkte,
  cent,
  centZuEuro,
  euroZuCent,
  formatiereEuro,
  rundeKaufmaennisch,
  summeDerAnteile,
  type Basispunkte,
  type Cent,
} from '../geld';

// Intl setzt zwischen Betrag und Euro-Zeichen ein geschütztes Leerzeichen.
const NBSP = ' ';

describe('cent', () => {
  it.each([0, 1, -1, 36_001, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER])('nimmt die ganze Zahl %s an', (wert) => {
    expect(cent(wert)).toBe(wert);
  });

  it('macht aus -0 eine 0', () => {
    expect(cent(-0)).toBe(0);
  });

  it.each([
    0.5,
    360.01,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
    Number.MIN_SAFE_INTEGER - 1,
  ])('lehnt %s ab', (wert) => {
    expect(() => cent(wert)).toThrow(RangeError);
  });
});

describe('basispunkte', () => {
  it.each([0, 2_500, 5_000, 10_000, -150])('nimmt %s Basispunkte an', (wert) => {
    expect(basispunkte(wert)).toBe(wert);
  });

  it('macht aus -0 eine 0', () => {
    expect(basispunkte(-0)).toBe(0);
  });

  it.each([12.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])('lehnt %s ab', (wert) => {
    expect(() => basispunkte(wert)).toThrow(RangeError);
  });
});

describe('rundeKaufmaennisch', () => {
  it.each([
    // [Zähler, Nenner, erwartete Cent]
    [100, 1, 100],
    [24, 10, 2],
    [25, 10, 3], // ein halber Cent rundet auf
    [26, 10, 3],
    [-1, 1, -1],
    [-1, 2, -1], // −0,5 Cent: weg von der Null
    [-24, 10, -2],
    [-25, 10, -3],
    [-26, 10, -3],
    [2_500, 10_000, 0], // 0,01 € × 25 % = 0,25 Cent
    [4_999, 10_000, 0],
    [5_000, 10_000, 1],
    [7_500, 10_000, 1],
    [0, 7, 0],
    // Exakt 1,4999999999999999 Cent; als Gleitkomma-Division wären es 1,5 und damit 2.
    [7_500_000_000_000_001, 5_000_000_000_000_001, 1],
    [Number.MAX_SAFE_INTEGER - 2, 2, 4_503_599_627_370_495], // 4.503.599.627.370.494,5 Cent
    [Number.MAX_SAFE_INTEGER, 1, Number.MAX_SAFE_INTEGER],
    [Number.MIN_SAFE_INTEGER, 1, Number.MIN_SAFE_INTEGER],
    [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, 1],
    [1, Number.MAX_SAFE_INTEGER, 0],
  ])('%s / %s ergibt %s Cent', (zaehler, nenner, erwartet) => {
    expect(rundeKaufmaennisch(zaehler, nenner)).toBe(erwartet);
  });

  it('liefert bei kleinen negativen Bruchteilen 0 statt -0', () => {
    expect(rundeKaufmaennisch(-4, 10)).toBe(0);
  });

  it.each([
    [2.5, 10],
    [Number.NaN, 1],
    [Number.MAX_SAFE_INTEGER + 1, 1],
    [1, 0],
    [1, -10],
    [1, 2.5],
    [1, Number.NaN],
    [1, Number.POSITIVE_INFINITY],
  ])('lehnt %s / %s ab', (zaehler, nenner) => {
    expect(() => rundeKaufmaennisch(zaehler, nenner)).toThrow(RangeError);
  });

  it('sagt beim Nenner 0, was falsch ist', () => {
    expect(() => rundeKaufmaennisch(1, 0)).toThrow('Der Nenner muss größer als 0 sein, ist aber 0.');
  });
});

describe('anteil', () => {
  it.each([
    // [Betrag in Cent, Satz in Basispunkten, erwartete Cent]
    [36_000, 5_000, 18_000], // 50 % von 360,00 €
    [1, 2_500, 0], // 25 % von 0,01 € = 0,25 Cent
    [2, 2_500, 1], // 25 % von 0,02 € = 0,5 Cent
    [3, 2_500, 1], // 0,75 Cent
    [180_000, 10_000, 180_000], // 100 %
    [12_345, 0, 0],
    [-2, 2_500, -1],
    [-1, 2_500, 0],
    // Betrag × Satz liegt über 2^53, das Ergebnis in Cent passt trotzdem.
    [900_719_925_475, 10_000, 900_719_925_475],
    [Number.MAX_SAFE_INTEGER, 2, 1_801_439_850_948], // 1.801.439.850.948,1982 Cent
  ])('%s Cent × %s Basispunkte ergibt %s Cent', (betrag, satz, erwartet) => {
    expect(anteil(cent(betrag), basispunkte(satz))).toBe(erwartet);
  });

  it('lehnt Ergebnisse außerhalb des sicheren Ganzzahlbereichs ab', () => {
    expect(() => anteil(cent(Number.MAX_SAFE_INTEGER), basispunkte(20_000))).toThrow(RangeError);
  });

  // Ein Typ-Cast umgeht die Prüfung von cent() und basispunkte(); anteil prüft trotzdem.
  it.each([1.5, 2 ** 60, Number.NaN])('lehnt den Betrag %s ab', (betrag) => {
    // Satz 1: 2^60 Cent × 1 Basispunkt ergäbe ein Ergebnis im sicheren Bereich, nur die Prüfung lehnt ab.
    expect(() => anteil(betrag as Cent, basispunkte(1))).toThrow(RangeError);
  });

  it.each([0.5, 2.5, 2 ** 60, Number.NaN])('lehnt den Satz %s ab', (satz) => {
    expect(() => anteil(cent(2), satz as Basispunkte)).toThrow(RangeError);
  });
});

describe('summeDerAnteile', () => {
  it('rundet erst die Summe, nicht jeden Teil', () => {
    // Je Teil 0,5 Cent: einzeln gerundet wären es 2 Cent, zusammen ist es genau 1 Cent.
    const teile = [
      { betrag: cent(1), satz: basispunkte(5_000) },
      { betrag: cent(1), satz: basispunkte(5_000) },
    ];
    expect(summeDerAnteile(teile)).toBe(1);
  });

  it('rechnet zwei Stufen mit 50 % und 25 %', () => {
    const stufen = (zweiteStufe: number) => [
      { betrag: cent(36_000), satz: basispunkte(5_000) },
      { betrag: cent(zweiteStufe), satz: basispunkte(2_500) },
    ];
    expect(summeDerAnteile(stufen(144_000))).toBe(54_000);
    expect(summeDerAnteile(stufen(1))).toBe(18_000); // 180 € + 0,25 Cent
    expect(summeDerAnteile(stufen(2))).toBe(18_001); // 180 € + 0,5 Cent
  });

  it('ergibt 0 Cent ohne Teile', () => {
    expect(summeDerAnteile([])).toBe(0);
  });

  it('rechnet exakt, auch wenn Zwischenwerte über 2^53 liegen', () => {
    // 3.002.399.751.585.327 × 3 − 9.007.199.254.740.981 = 15.000 Cent × Basispunkte = 1,5 Cent
    const kleineSumme = [
      { betrag: cent(-9_007_199_254_740_981), satz: basispunkte(1) },
      { betrag: cent(3_002_399_751_585_327), satz: basispunkte(3) },
    ];
    expect(summeDerAnteile(kleineSumme)).toBe(2);

    const grosseSumme = [
      { betrag: cent(Number.MAX_SAFE_INTEGER), satz: basispunkte(1) },
      { betrag: cent(548), satz: basispunkte(1) },
      { betrag: cent(-41_786_540), satz: basispunkte(1) },
    ];
    expect(summeDerAnteile(grosseSumme)).toBe(900_719_921_295); // 900.719.921.295,4999 Cent
  });

  it('hängt nicht von der Reihenfolge der Teile ab', () => {
    const teile = [
      { betrag: cent(Number.MAX_SAFE_INTEGER), satz: basispunkte(1) },
      { betrag: cent(1), satz: basispunkte(1) },
      { betrag: cent(-2), satz: basispunkte(1) },
    ];
    expect(summeDerAnteile(teile)).toBe(900_719_925_474);
    expect(summeDerAnteile([...teile].reverse())).toBe(900_719_925_474);
  });

  it('lehnt Ergebnisse außerhalb des sicheren Ganzzahlbereichs ab', () => {
    const teile = [
      { betrag: cent(Number.MAX_SAFE_INTEGER), satz: basispunkte(10_000) },
      { betrag: cent(1), satz: basispunkte(10_000) },
    ];
    expect(() => summeDerAnteile(teile)).toThrow(RangeError);
    expect(() => summeDerAnteile(teile)).toThrow(
      'Die Summe der Anteile liegt mit 9007199254740992 Cent außerhalb von ±9007199254740991 Cent.',
    );
  });
});

describe('euroZuCent', () => {
  it.each([
    [0, 0],
    [1_800, 180_000],
    [6_840, 684_000],
    [360.01, 36_001],
    [0.1 + 0.2, 30], // 0.30000000000000004
    [1.005, 101], // gerundet wird die Dezimalzahl 1,005, nicht der Binärwert 1,00499…
    [2.675, 268],
    [1.004, 100],
    [0.005, 1],
    [0.0049, 0],
    [-1.005, -101],
    [-25, -2_500],
    [0.000_000_1, 0], // als Text „1e-7“
    [12_345_678_901.23, 1_234_567_890_123],
    [70_368_744_177_663.99, 7_036_874_417_766_399], // knapp unter der Grenze von 2^46 €
  ])('%s € sind %s Cent', (euro, erwartet) => {
    expect(euroZuCent(euro)).toBe(erwartet);
  });

  it.each([-0, -0.004, -0.000_000_1])('macht aus %s € 0 Cent, nicht -0', (euro) => {
    expect(euroZuCent(euro)).toBe(0);
  });

  it.each([
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    2 ** 46, // ab hier liegen benachbarte Gleitkommazahlen 1/64 € auseinander
    -(2 ** 46),
    70_368_744_177_664.125,
    90_071_992_547_409,
    1e21,
    -1e21,
    1.234e21,
    -1.234e21,
  ])('lehnt %s € ab', (euro) => {
    expect(() => euroZuCent(euro)).toThrow(RangeError);
  });
});

describe('centZuEuro', () => {
  it.each([
    [0, 0],
    [180_000, 1_800],
    [36_001, 360.01],
    [35, 0.35],
    [1, 0.01],
    [-5, -0.05],
    [7_036_874_417_766_399, 70_368_744_177_663.99], // knapp unter der Grenze von 2^46 €
  ])('%s Cent sind %s €', (betrag, erwartet) => {
    expect(centZuEuro(cent(betrag))).toBe(erwartet);
  });

  it.each([7_036_874_417_766_400, -7_036_874_417_766_400, 0.5])('lehnt %s Cent ab', (betrag) => {
    expect(() => centZuEuro(betrag as Cent)).toThrow(RangeError);
  });
});

describe('formatiereEuro', () => {
  it.each([
    [0, '0'],
    [1, '0,01'],
    [1_000, '10'],
    [18_050, '180,50'],
    [36_001, '360,01'],
    [54_000, '540'],
    [100_000, '1.000'],
    [180_000, '1.800'],
    [684_000, '6.840'],
    [-1, '-0,01'],
    [-2_500, '-25'],
    [12_345_678_912, '123.456.789,12'],
    [Number.MAX_SAFE_INTEGER, '90.071.992.547.409,91'],
  ])('zeigt %s Cent als „%s €“', (betrag, erwartet) => {
    expect(formatiereEuro(cent(betrag))).toBe(`${erwartet}${NBSP}€`);
  });

  it('zeigt -0 Cent ohne Minus', () => {
    expect(formatiereEuro(cent(-0))).toBe(`0${NBSP}€`);
  });

  it('lehnt Beträge ab, die keine ganzen Cent sind', () => {
    expect(() => formatiereEuro(0.5 as Cent)).toThrow(RangeError);
  });
});
