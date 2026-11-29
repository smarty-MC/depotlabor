import fc from 'fast-check';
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
} from '../geld';

const betragImSicherenBereich = fc.maxSafeInteger();
const nenner = fc.oneof(
  fc.integer({ min: 1, max: 1_000 }),
  fc.integer({ min: 1, max: 2 ** 31 - 1 }),
  fc.bigInt({ min: 1n, max: BigInt(Number.MAX_SAFE_INTEGER) }).map(Number),
);

const abs = (wert: bigint) => (wert < 0n ? -wert : wert);

/** Prüft ohne eigene Rundung: höchstens ein halber Cent daneben, genau halbe Cent weg von der Null. */
function pruefeGerundet(ergebnis: number, zaehler: bigint, nennerWert: bigint): void {
  expect(Number.isSafeInteger(ergebnis)).toBe(true);
  expect(Object.is(ergebnis, -0)).toBe(false);
  const r = BigInt(ergebnis);
  const doppelterAbstand = 2n * abs(zaehler - r * nennerWert);
  expect(doppelterAbstand <= nennerWert).toBe(true);
  if (doppelterAbstand === nennerWert) expect(abs(r) * nennerWert > abs(zaehler)).toBe(true);
}

describe('rundeKaufmaennisch – Eigenschaften', () => {
  it('liegt höchstens einen halben Cent neben dem exakten Wert und rundet halbe Cent weg von der Null', () => {
    fc.assert(
      fc.property(betragImSicherenBereich, nenner, (zaehler, n) => {
        pruefeGerundet(rundeKaufmaennisch(zaehler, n), BigInt(zaehler), BigInt(n));
      }),
    );
  });

  it('rundet genau halbe Cent immer weg von der Null', () => {
    const halbeCent = fc
      .tuple(fc.integer({ min: -1_000_000_000, max: 1_000_000_000 }), fc.integer({ min: 1, max: 1_000_000 }))
      .map(([ganz, haelfte]) => ({ ganz, zaehler: ganz * 2 * haelfte + (ganz < 0 ? -haelfte : haelfte), nenner: 2 * haelfte }));
    fc.assert(
      fc.property(halbeCent, ({ ganz, zaehler, nenner: n }) => {
        expect(rundeKaufmaennisch(zaehler, n)).toBe(ganz < 0 ? ganz - 1 : ganz + 1);
      }),
    );
  });

  it('ist symmetrisch zur Null', () => {
    fc.assert(
      fc.property(betragImSicherenBereich, nenner, (zaehler, n) => {
        expect(rundeKaufmaennisch(-zaehler, n) + rundeKaufmaennisch(zaehler, n)).toBe(0);
      }),
    );
  });
});

describe('anteil – Eigenschaften', () => {
  const betrag = fc.integer({ min: 0, max: 1_000_000_000 });
  const satz = fc.integer({ min: 0, max: 20_000 });

  it('fällt nie, wenn der Betrag steigt', () => {
    fc.assert(
      fc.property(betrag, betrag, satz, (a, b, s) => {
        const [klein, gross] = a <= b ? [a, b] : [b, a];
        expect(anteil(cent(klein), basispunkte(s))).toBeLessThanOrEqual(anteil(cent(gross), basispunkte(s)));
      }),
    );
  });

  it('ergibt bei 100 % den Betrag und bei 0 % null', () => {
    fc.assert(
      fc.property(betrag, (b) => {
        expect(anteil(cent(b), basispunkte(10_000))).toBe(b);
        expect(anteil(cent(b), basispunkte(0))).toBe(0);
      }),
    );
  });
});

describe('summeDerAnteile – Eigenschaften', () => {
  const MAX = BigInt(Number.MAX_SAFE_INTEGER);
  const teil = fc.record({
    betrag: fc.oneof(fc.integer({ min: -1_000_000_000, max: 1_000_000_000 }), betragImSicherenBereich),
    satz: fc.integer({ min: -20_000, max: 20_000 }),
  });

  it('liegt höchstens einen halben Cent neben der exakten Summe und hängt nicht von der Reihenfolge ab', () => {
    fc.assert(
      fc.property(fc.array(teil, { maxLength: 5 }), (roh) => {
        const teile = roh.map(({ betrag, satz }) => ({ betrag: cent(betrag), satz: basispunkte(satz) }));
        const umgedreht = [...teile].reverse();
        // Exakte Summe in Cent × Basispunkte; 10.000 Basispunkte sind ein ganzer Betrag.
        const exakt = roh.reduce((summe, { betrag, satz }) => summe + BigInt(betrag) * BigInt(satz), 0n);
        const passtSicher = abs(exakt) <= (MAX - 1n) * 10_000n;
        const passtSicherNicht = abs(exakt) > (MAX + 1n) * 10_000n;
        fc.pre(passtSicher || passtSicherNicht); // den schmalen Grenzstreifen dazwischen auslassen

        if (passtSicherNicht) {
          expect(() => summeDerAnteile(teile)).toThrow(RangeError);
          expect(() => summeDerAnteile(umgedreht)).toThrow(RangeError);
          return;
        }
        const ergebnis = summeDerAnteile(teile);
        pruefeGerundet(ergebnis, exakt, 10_000n);
        expect(summeDerAnteile(umgedreht)).toBe(ergebnis);
      }),
    );
  });
});

describe('Umrechnung – Eigenschaften', () => {
  // Unterhalb von 2^46 € liegen benachbarte Gleitkommazahlen weniger als einen Cent auseinander.
  const GRENZE_CENT = 7_036_874_417_766_400n;
  const centImEuroBereich = fc.bigInt({ min: -(GRENZE_CENT - 1n), max: GRENZE_CENT - 1n }).map(Number);

  /** Cent / 100 als Dezimaltext, wie String() ihn für die passende Gleitkommazahl zeigen muss. */
  function alsDezimaltext(betrag: number): string {
    const b = BigInt(betrag);
    const ohneVorzeichen = abs(b);
    const rest = ohneVorzeichen % 100n;
    const nachkomma = rest === 0n ? '' : `.${String(rest).padStart(2, '0').replace(/0$/, '')}`;
    return `${b < 0n ? '-' : ''}${ohneVorzeichen / 100n}${nachkomma}`;
  }

  it('liefert genau die Dezimalzahl Cent / 100', () => {
    fc.assert(
      fc.property(centImEuroBereich, (betrag) => {
        expect(String(centZuEuro(cent(betrag)))).toBe(alsDezimaltext(betrag));
      }),
    );
  });

  it('kommt von Cent über Euro verlustfrei zurück', () => {
    fc.assert(
      fc.property(centImEuroBereich, (betrag) => {
        expect(euroZuCent(centZuEuro(cent(betrag)))).toBe(betrag);
      }),
    );
  });
});

describe('formatiereEuro – Eigenschaften', () => {
  const muster = /^(-?)(0|[1-9]\d{0,2}(?:\.\d{3})*)(?:,(\d{2}))? €$/;

  it('zeigt jeden Betrag exakt im deutschen Format, Cent nur wenn nötig', () => {
    fc.assert(
      fc.property(betragImSicherenBereich, (betrag) => {
        const text = formatiereEuro(cent(betrag));
        const teile = muster.exec(text);
        expect(teile, text).not.toBeNull();
        const [, minus, euro, centText] = teile!;
        expect(centText === undefined).toBe(betrag % 100 === 0);
        const zurueck = BigInt(euro!.replaceAll('.', '')) * 100n + BigInt(centText ?? '0');
        expect(minus === '-' ? -zurueck : zurueck).toBe(BigInt(betrag));
      }),
    );
  });
});
