// Ausführen: node --test tests/logik.test.js
const test = require("node:test"), assert = require("node:assert");
const L = require("../finanzen/logik.js");
const st = (tx, o = {}) => ({ tx, konten: {}, regeln: {}, fix: {}, ...o });
const b = (d, c, p, t = "", a = "K") => ({ d, c, p, t, a });

test("Beträge und Daten", () => {
  for (const [s, c] of [["-1.234,56", -123456], ["1,234.56", 123456], ["12.50", 1250], ["1.234", 123400], ["9,90-", -990], ["−5,00 €", -500], ["+3", 300], ["-0,29", -29], ["abc", null], ["", null]])
    assert.equal(L.parseAmount(s), c, s);
  assert.equal(L.parseDate("24.12.2026"), "2026-12-24");
  assert.equal(L.parseDate("24.12.26"), "2026-12-24");
  assert.equal(L.parseDate("2026-12-24 10:00:00"), "2026-12-24");
  assert.equal(L.parseDate("31.02.2026"), null);
});
test("ELBA ohne Kopfzeile", () => {
  const { tx } = L.readStatement('24.11.2026;"Bezahlung Karte MC/HC3 MO 24.11. um 12:30 HOFER DANKT 0123 WELS 4600";24.11.2026;-12,34;EUR;24.11.2026 12:30:00:000\n25.11.2026;"Gehalt; November";25.11.2026;2.000,00;EUR;25.11.2026 12:30:00:000', "K");
  assert.deepEqual(tx.map((x) => x.c), [-1234, 200000]);
  assert.equal(L.classify(tx[0], L.payeeKey(tx[0]), {}), "lebensmittel");
  assert.equal(L.classify(tx[1], L.payeeKey(tx[1]), {}), "einnahme");
});
test("George, ING, DKB, N26, Revolut, Sparkasse, Soll/Haben", () => {
  const r = (s) => L.readStatement(s, "K").tx.map(({ d, c, p }) => [d, c, p]);
  assert.deepEqual(r('"Buchungsdatum","Partnername","Partner IBAN","Betrag","Währung","Buchungs-Info"\n"01.12.2026","Netflix","AT1","-14,99","EUR","Abo"'), [["2026-12-01", -1499, "Netflix"]]);
  assert.deepEqual(r("Umsatzanzeige;x;y\nIBAN;DE1;\n\nBuchung;Wertstellungsdatum;Auftraggeber/Empfänger;Buchungstext;Verwendungszweck;Saldo;Währung;Betrag;Währung\n01.12.2026;01.12.2026;REWE;Lastschrift;Danke;100,00;EUR;-5,00;EUR"), [["2026-12-01", -500, "REWE"]]);
  assert.deepEqual(r('"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)"\n"01.12.26";"01.12.26";"Gebucht";"Ich";"Lidl";"x";"Ausgang";"DE";"-7,10"\n"02.12.26";"";"Vorgemerkt";"Ich";"Lidl";"x";"Ausgang";"DE";"-7,10"'), [["2026-12-01", -710, "Lidl"]]);
  assert.deepEqual(r('"Booking Date","Value Date","Partner Name","Partner Iban",Type,"Payment Reference","Account Name","Amount (EUR)","Original Amount","Original Currency"\n2026-12-01,2026-12-01,Spotify,,Presentment,,Main,-11.99,-13.00,USD'), [["2026-12-01", -1199, "Spotify"]]);
  assert.deepEqual(r("Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\nCARD,Current,2026-12-01 10:00:00,2026-12-02 10:00:00,Bolt,-8.00,0.50,EUR,COMPLETED,10\nCARD,Current,2026-12-01 10:00:00,2026-12-02 10:00:00,Bolt,-8.00,0,USD,COMPLETED,10"), [["2026-12-02", -850, ""]]);
  assert.deepEqual(r('"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"Betrag";"Waehrung"\n"DE";"01.12.26";"01.12.26";"KARTE";"x";"EDEKA";"DE";"-3,33";"EUR"'), [["2026-12-01", -333, "EDEKA"]]);
  assert.deepEqual(r("Datum;Text;Soll;Haben\n01.12.2026;Miete;700,00;\n02.12.2026;Lohn;;900,00"), [["2026-12-01", -70000, ""], ["2026-12-02", 90000, ""]]);
  assert.throws(() => r("a;b;c\n1;2;3"));
});
test("Umlaute aus Windows-1252 und UTF-16", () => {
  assert.equal(L.decode(Uint8Array.from([0xfc]).buffer), "ü");
  assert.equal(L.decode(Uint8Array.from([0xff, 0xfe, 0xfc, 0]).buffer), "ü");
});
test("Überlappende Exporte zählen nicht doppelt, echte Doppelkäufe schon", () => {
  const e = [b("2026-01-01", -300, "Cafe"), b("2026-01-01", -300, "Cafe")];
  let m = L.mergeTx([], e); assert.equal(m.tx.length, 2);
  m = L.mergeTx(m.tx, [...e, b("2026-01-02", -1, "x")]);
  assert.deepEqual([m.tx.length, m.neu, m.doppelt], [3, 1, 2]);
});
test("Kategorien", () => {
  const k = (p, c = -100, t = "") => L.classify(b("", c, p, t), L.payeeKey(b("", c, p, t)), {});
  for (const [p, e] of [["Interspar", "lebensmittel"], ["Sparkasse Wels", "unklar"], ["Uber Eats", "essen"], ["Uber", "mobilitaet"], ["Steam", "spiele"], ["Irish Pub", "fortgehen"], ["Amazon Prime", "abo"], ["Amazon", "shopping"], ["Barbara Huber", "unklar"], ["Wiener Städtische Versicherung", "versicherung"], ["Kreditkarte Abrechnung", "unklar"]])
    assert.equal(k(p), e, p);
  assert.equal(k("Spar AG", 200000, "Gehalt"), "einnahme");
  assert.equal(k("PayPal", -100, "Ihr Einkauf bei Steam"), "spiele");
  assert.equal(L.payeeKey(b("", -1, "PayPal", "Ihr Einkauf bei Steam, 123")), "paypal steam");
});
test("Fixkosten: Rhythmus, zwei Abos beim selben Anbieter, Lebensmittel nie", () => {
  const tx = [];
  for (let m = 1; m <= 6; m++) {
    const mm = "2026-0" + m;
    tx.push(b(mm + "-01", -1000, "Firma X"), b(mm + "-15", -4000, "Firma X"), b(mm + "-10", -5000, "Spar"), b(mm + "-28", 1, "Zinsen"));
  }
  for (const d of ["2026-01-03", "2026-01-09", "2026-02-20", "2026-02-22"]) tx.push(b(d, -2000, "Laden Y"));
  const a = L.analyze(st(tx));
  assert.deepEqual(a.fix.map((f) => [f.name, f.proMonat, f.aktiv]), [["Firma X", 4000, true], ["Firma X", 1000, true]]);
  assert.equal(L.analyze(st(tx, { fix: { "firma x": false } })).fix.length, 0);
  assert.equal(L.summary(a, a.volle).fix, 5000);
});
test("Umbuchung zwischen eigenen Konten, Rückerstattung, halbe Monate", () => {
  const a = L.analyze(st([b("2026-01-01", -5000, "Max M"), b("2026-01-02", 5000, "Max M", "", "S"), b("2026-01-10", -3000, "Zalando"), b("2026-01-20", 1000, "Zalando"), b("2026-02-10", -100, "Hofer")]));
  assert.deepEqual(a.volle, ["2026-01"]);
  const s = L.summary(a, a.volle);
  assert.equal(s.aus, 2000); assert.equal(s.ein, 0); assert.equal(s.kat.shopping, 2000);
});
test("Beispieldaten ergeben Fixkosten, Tipps und Unklares", () => {
  const a = L.analyze(st(L.demo("2026-12-24")));
  assert.equal(a.volle.length, 6);
  for (const n of ["Netflix", "Spotify", "Hausverwaltung Muster", "Energie AG", "Clever Fit"]) assert.ok(a.fix.some((f) => f.name === n), n);
  assert.ok(L.tips(a, String).some((t) => t.titel === "Netflix ist teurer geworden"));
  assert.ok(L.unknowns(a).length >= 2);
  const n = L.kommende(a, 31);
  assert.deepEqual([n[0].d, n[0].name], ["2026-12-02", "Hausverwaltung Muster"]);
  assert.equal(n.length, a.fix.length - 1);
  const m = L.kommende(a, 400).find((x) => x.monate === 12);
  assert.deepEqual([m.name, m.d, m.proMonat, m.vermutet], ["Motorrad Versicherung Muster", "2027-08-09", 2650, true]);
});
test("Umsätze der Bankschnittstelle", () => {
  const u = (o) => ({ booking_date: "2026-12-01", transaction_amount: { amount: "14.99", currency: "EUR" }, credit_debit_indicator: "DBIT", status: "BOOK", ...o });
  const r = L.ausBank([u({ creditor: { name: "Netflix" }, remittance_information: ["SVWZ+Abo", "Dez"] }), u({ status: "PDNG" }), u({ transaction_amount: { amount: "5", currency: "USD" } }), u({ credit_debit_indicator: "CRDT", debtor: { name: "Firma" } })], "K");
  assert.deepEqual(r.tx.map((x) => [x.c, x.p, x.t]), [[-1499, "Netflix", "Abo · Dez"], [1499, "Firma", ""]]);
  assert.equal(r.fremdwaehrung, 1);
});
test("Neuer Abruf ersetzt den Zeitraum und behält Älteres", () => {
  const alt = [b("2026-03-10", -1, "vorläufig"), b("2026-03-01", -2, "x"), b("2026-01-01", -3, "alt"), b("2026-03-10", -9, "y", "", "B")];
  const m = L.ersetzeTx(alt, [b("2026-03-10", -1, "endgültig"), b("2026-03-12", -4, "neu")], "K", "2026-03-05");
  assert.deepEqual(m.tx.map((x) => x.p).sort(), ["alt", "endgültig", "neu", "x", "y"]);
  assert.equal(m.neu, 1);
  assert.equal(L.ersetzeTx(alt, [], "K", "2026-03-05").tx, alt);
});
test("Jährliche Zahlungen", () => {
  const f = (tx, o) => L.analyze(st([...tx, b("2026-12-20", -100, "Hofer")], o)).fix.map((x) => [x.name, x.rhythmus, x.proMonat, x.vermutet, x.aktiv]);
  const moto = b("2026-04-02", -36000, "Uniqa", "Polizze Motorrad");
  assert.deepEqual(f([moto]), [["Uniqa", "jährlich", 3000, true, true]]);
  // Andere Prämienstufe: gehört trotzdem zusammen, nur der neue Betrag zählt
  assert.deepEqual(f([b("2025-04-01", -60000, "Uniqa"), moto]), [["Uniqa", "jährlich", 3000, false, true]]);
  // Monatliche und jährliche Polizze beim selben Versicherer
  const mtl = ["08", "09", "10", "11", "12"].map((m) => b("2026-" + m + "-01", -2000, "Uniqa"));
  assert.deepEqual(f([moto, ...mtl]).map((x) => x[1]).sort(), ["jährlich", "monatlich"]);
  // Ganz neue Versicherung ohne Hinweis: abwarten; mit Stichwort sofort
  assert.deepEqual(f([b("2026-12-01", -36000, "Uniqa")]), []);
  assert.equal(f([b("2026-12-01", -36000, "Uniqa", "Jahresprämie")])[0][1], "jährlich");
  // Einzelner Einkauf nicht, außer man legt es selbst fest; Erkennung lässt sich umstellen
  const ding = b("2026-05-01", -12000, "Verein XY");
  assert.deepEqual(f([ding]), []);
  assert.deepEqual(f([ding], { fix: { "verein xy": "jährlich" } }), [["Verein XY", "jährlich", 1000, false, true]]);
  assert.equal(f([moto], { fix: { uniqa: "halbjährlich" } })[0][2], 6000);
  // Im Schnitt zählt der Monatsanteil, nicht die volle Summe im Zahlungsmonat
  const a = L.analyze(st([b("2026-03-01", -100, "Hofer"), moto, b("2026-06-30", -100, "Hofer")]));
  assert.equal(L.summary(a, a.basis, true).fix, 3000);
  assert.equal(L.summary(a, ["2026-04"]).fix, 36000);
});

test("Bis zum Gehalt: Fixes abziehen, Rest auf Tage verteilen", () => {
  const tx = [];
  for (const m of ["09", "10", "11", "12"]) tx.push(b("2026-" + m + "-21", 200000, "Firma", "Gehalt"), b("2026-" + m + "-01", -60000, "Miete"), b("2026-" + m + "-22", -10000, "Sparkonto", "Umbuchung"));
  tx.push(b("2026-12-23", -2000, "Hofer"));
  const s = st(tx, { staende: { K: 100000 } }), a = L.analyze(s), g = L.bisGehalt(a, L.kontostand(s), "2026-12-25");
  assert.deepEqual([g.ziel, g.tage, g.fix, g.frei, g.proTag], ["2027-01-21", 27, 60000, 40000, 1400]);
  assert.deepEqual(g.verlauf.slice(-5).map((x) => x.c), [112000, 102000, 100000, 100000, 100000]);
  assert.deepEqual([g.vorschau[0], g.vorschau[g.vorschau.length - 1]], [{ d: "2026-12-25", c: 100000 }, { d: "2027-01-21", c: 40000 }]);
  // Am 22. Jänner geht das Sparen ab, aber erst nach dem Gehalt
  assert.equal(a.sparraten.length, 1);
  // Gehalt überfällig: gilt ab morgen; ohne regelmäßigen Eingang zählt das Monatsende
  assert.equal(L.naechstesGehalt(a, "2027-01-23").d, "2027-01-24");
  const o = st(tx.filter((x) => x.c < 0), { staende: { K: 100000 } });
  assert.equal(L.bisGehalt(L.analyze(o), L.kontostand(o), "2026-12-25").ziel, "2027-01-01");
});
test("Kontostand: Sparkonto zählt nicht, eingetragener Stand läuft mit", () => {
  const s = st([b("2026-12-01", -500, "x"), b("2026-12-03", -700, "x")], { staende: { K: 10000, S: 99, X: null }, konten: { S: { spar: true } }, standAm: { K: "2026-12-01" } });
  assert.deepEqual(L.kontostand(s), { c: 9300, konten: ["K"] });
  assert.equal(L.kontostand(st([], { staende: {} })), null);
});
test("Preisverlauf über Jahre bleibt trotz starker Erhöhung eine Zahlung", () => {
  const p = [40000, 43000, 47000, 60000, 66000].map((c, i) => b(2022 + i + "-01-12", -c, "Auto Versicherung"));
  const a = L.analyze(st([...p, b("2026-12-20", -100, "Hofer")]));
  assert.equal(a.fix.length, 1);
  assert.deepEqual(L.jahre(a.fix[0].tx).map((x) => x.betrag), [40000, 43000, 47000, 60000, 66000]);
  assert.deepEqual(L.teurer(a).map((x) => [x.prozent, x.proJahr]), [[65, 26000]]);
  const j = L.jahresplan(a, "2027-01");
  assert.deepEqual([Object.keys(j).length, j["2027-01"][0].d, Object.values(j).flat().length], [12, "2027-01-12", 1]);
});
test("Geldfluss geht auf", () => {
  const s = st(L.demo("2026-12-25", true)), a = L.analyze(s), q = L.summary(a, ["2026-11"]), f = L.geldfluss(q);
  assert.ok(Math.abs(f.aus - q.aus) < 200); assert.equal(f.rest, f.ein - f.aus);
  assert.deepEqual(L.jahre(a.fix.find((x) => /^Autov/.test(x.name)).tx).map((x) => x.betrag), [61200, 64800, 68900, 74200]);
});
