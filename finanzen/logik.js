/* Auswertungslogik ohne DOM – läuft im Browser (window.Logik) und in Node (Tests). */
(function (root) {
  "use strict";

  const KATEGORIEN = {
    wohnen: "Wohnen & Energie", versicherung: "Versicherungen", telefon: "Handy & Internet",
    abo: "Abos & Streaming", kredit: "Kredite & Raten", lebensmittel: "Lebensmittel",
    essen: "Essen gehen & Lieferdienst", fortgehen: "Fortgehen & Trinken", spiele: "Spiele",
    shopping: "Shopping", mobilitaet: "Auto & Mobilität", gesundheit: "Gesundheit & Körper",
    freizeit: "Freizeit & Reisen", gebuehren: "Bankgebühren & Zinsen", bargeld: "Bargeld",
    sonstiges: "Sonstiges", unklar: "Unklar",
    einnahme: "Einnahmen", umbuchung: "Sparen & Umbuchung",
  };
  const KEINE_AUSGABE = new Set(["einnahme", "umbuchung"]);
  const NIE_FIX = new Set(["lebensmittel", "essen", "fortgehen", "bargeld"]);
  const FIX_TYPISCH = new Set(["wohnen", "versicherung", "telefon", "abo", "kredit"]);

  // Reihenfolge zählt: der erste Treffer gewinnt. Muster laufen auf norm()-Text (klein, ohne Umlaute).
  const REGELN = [
    ["umbuchung", /\b(sparkonto|sparplan|sparbuch|umbuchung|eigenuebertrag|uebertrag auf|tagesgeld|bausparen|bausparer|bausparkasse|trade republic|flatex|scalable capital|bitpanda|to pocket|dauerauftrag sparen|ansparen|sparen)\b/],
    ["essen", /\b(uber ?eats)\b/],
    ["abo", /\b(amazon prime|prime video|amzn ?prime|playstation plus|google one|youtube premium)\b/],
    ["spiele", /\b(steam|steamgames|steampowered|valve|playstation|sony interactive|nintendo|xbox|epic games|riot games|blizzard|battle\.?net|ea games|electronic arts|ubisoft|roblox|supercell|twitch|gamestop|instant gaming|g2a|eneba|kinguin|bet365|bwin|tipico|win2day|admiral|lotterien|lotto|casino|interwetten)\b/],
    ["abo", /\b(netflix|spotify|disney ?plus|disney\+|dazn|sky|paramount|wow tv|crunchyroll|audible|apple\.com\/bill|itunes|icloud|openai|chatgpt|anthropic|claude\.ai|adobe|canva|microsoft 365|dropbox|patreon|onlyfans|abo|abonnement|zeitung|kronen zeitung|der standard|orf beitrag|orf-beitrag|rundfunkbeitrag)\b/],
    ["telefon", /\b(a1 telekom|a1 austria|a1\.net|magenta|t-mobile|telekom|hutchison|drei austria|spusu|hot telekom|yesss|bob|lidl connect|liwest|vodafone|telefonica|o2|1&1|congstar|internet|mobilfunk)\b/],
    ["versicherung", /\b(\w*versicherung\w*|uniqa|allianz|generali|wiener staedtische|wuestenrot|zuerich vers\w*|helvetia|donau vers\w*|merkur vers\w*|ergo|huk|axa|vav|muki|hdi|grawe|nuernberger|zurich|polizze\w*|haftpflicht\w*|kasko|oeamtc|adac|arboe)\b/],
    ["wohnen", /\b(miete|mietzins|kaltmiete|warmmiete|betriebskosten|hausverwaltung|wohnbau\w*|genossenschaft|wohnungs\w*|gemeindeabgaben|grundsteuer|strom|energie\w*|stadtwerke|wien energie|energie ag|eww|verbund|linz ag|netz ooe|evn|kelag|fernwaerme|erdgas|heizung|e\.on|vattenfall)\b/],
    ["kredit", /\b(kredit(?!karte)\w*|darlehen|leasing|ratenzahlung|santander|klarna rate\w*|bnpl|annuitaet)\b/],
    ["gebuehren", /\b(kontofuehrung\w*|kontogebuehr\w*|bankgebuehr\w*|sollzinsen|ueberziehung\w*|kartengebuehr\w*|jahresgebuehr|entgelt|spesen|mahngebuehr\w*|abschluss|kest)\b/],
    ["bargeld", /\b(bankomat\w*|bargeld\w*|geldautomat\w*|geldausgabe\w*|behebung|barbehebung|auszahlung|atm|cash withdrawal)\b/],
    ["lebensmittel", /\b(spar|eurospar|interspar|hofer|aldi|lidl|billa|penny|mpreis|unimarkt|nah ?& ?frisch|adeg|rewe|edeka|netto|kaufland|norma|metro|transgourmet|baeckerei|baecker|baeck\w*|backwerk|stroeck|anker|resch ?& ?frisch|fleischhauerei|metzgerei|supermarkt|denns|alnatura|gurkerl|felber)\b/],
    ["essen", /\b(mc ?donald'?s?|burger ?king|kfc|subway|domino'?s?|vapiano|nordsee|starbucks|dean ?& ?david|lieferando|mjam|foodora|wolt|pizz\w*|kebap|kebab|doener|sushi|restaurant|ristorante|gasthaus|gasthof|wirtshaus|imbiss|grill|cafe|kaffee\w*|coffee|bistro|kantine|osteria|trattoria|burger\w*|schnitzel\w*|eis\w*salon|gelateria|swing kitchen|le burger|l'osteria)\b/],
    ["fortgehen", /\b(bar|pub|club|disco|diskothek|nachtclub|lounge|beisl|brauhaus|braeu\w*|brauerei|cocktail\w*|heuriger|shisha|festival|zeltfest|vinothek|weinbar|getraenke\w*|irish|tabak\w*|trafik)\b/],
    ["mobilitaet", /\b(omv|shell|bp|eni|agip|jet tank\w*|avanti|turmoel|aral|esso|total ?energies|tankstelle|tanken|diskont tank\w*|oebb|westbahn|wiener linien|linz linien|deutsche bahn|db vertrieb|flixbus|flixtrain|uber|bolt|taxi|tier mobility|lime|asfinag|vignette|parken|parkhaus|parkgarage|garage|apcoa|easypark|handyparken|klimaticket|autohaus|werkstatt|kfz\w*|reifen\w*|forstinger|atu|oebb-ticket\w*|tesla)\b/],
    ["gesundheit", /\b(apotheke\w*|dm|dm-?drogerie|bipa|rossmann|mueller|arzt|aerzt\w*|zahnarzt|ordination|dr\.|therapie|physio\w*|friseur|frisoer|barber\w*|optik\w*|fielmann|pearle|fitness\w*|fitinn|clever fit|mcfit|john harris|gym|urban sports|krankenhaus|klinikum)\b/],
    ["freizeit", /\b(kino|cineplexx|star movie|hollywood megaplex|cinestar|theater|museum|konzert|oeticket|eventim|ticketmaster|booking\.com|booking|airbnb|hotel|hostel|ryanair|austrian airlines|lufthansa|wizz ?air|easyjet|eurowings|tui|reisebuero|therme|freibad|hallenbad|skigebiet|bergbahn\w*|verein|thalia|weltbild)\b/],
    ["shopping", /\b(amazon|amzn|zalando|about you|h ?& ?m|zara|c ?& ?a|primark|new yorker|peek ?& ?cloppenburg|ebay|willhaben|vinted|temu|shein|aliexpress|media ?markt|saturn|apple store|cyberport|e-?tec|ikea|xxxlutz|moebelix|moemax|kika|leiner|jysk|obi|hornbach|bauhaus|baumarkt|hagebau|hellweg|lagerhaus|action|tedi|kik|woolworth|libro|pagro|intersport|hervis|decathlon|sports ?direct|gigasport|deichmann|humanic|otto|universal versand|tk ?maxx|douglas|notino|snipes|foot ?locker|nike|adidas)\b/],
  ];
  const LOHN = /\b(gehalt|lohn|bezuege|entgeltabrechnung|salary|payroll|pension|arbeitslosengeld|familienbeihilfe|kindergeld|stipendium|finanzamt)\b/;

  function norm(s) {
    return String(s || "").toLowerCase()
      .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  }

  /* ---------- CSV ---------- */
  function decode(buffer) {
    const b = new Uint8Array(buffer);
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
    try { return new TextDecoder("utf-8", { fatal: true }).decode(b); }
    catch (e) { return new TextDecoder("windows-1252").decode(b); }
  }

  function parseCSV(text) {
    text = text.replace(/^\ufeff/, "");
    const probe = text.split(/\r?\n/).slice(0, 40);
    let delim = ";", best = -1;
    for (const d of [";", "\t", ","]) {
      // Zeilen mit mindestens drei Feldern zählen; bei Gleichstand gewinnt ; vor Tab vor Komma.
      const n = probe.filter((l) => l.split(d).length >= 3).length;
      if (n > best) { best = n; delim = d; }
    }
    const rows = [];
    let row = [], f = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
        else f += c;
      } else if (c === '"' && f.trim() === "") { q = true; f = ""; }
      else if (c === delim) { row.push(f.trim()); f = ""; }
      else if (c === "\n") { row.push(f.trim()); rows.push(row); row = []; f = ""; }
      else if (c !== "\r") f += c;
    }
    if (f || row.length) { row.push(f.trim()); rows.push(row); }
    return rows.filter((r) => r.some((x) => x !== ""));
  }

  function parseDate(s) {
    s = String(s || "").trim();
    let m, y, mo, d;
    if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/))) [, y, mo, d] = m;
    else if ((m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4}|\d{2})(?: .*)?$/))) [, d, mo, y] = m;
    else return null;
    y = +y < 100 ? 2000 + +y : +y; mo = +mo; d = +d;
    const t = new Date(Date.UTC(y, mo - 1, d));
    if (t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
    return t.toISOString().slice(0, 10);
  }

  /* Betrag als ganze Cent, sonst null */
  function parseAmount(s) {
    s = String(s || "").replace(/[\s\u00a0'’]/g, "").replace(/[−–]/g, "-").replace(/€|EUR/gi, "");
    if (!/^[+-]?[\d.,]+[+-]?$/.test(s) || !/\d/.test(s)) return null;
    const neg = s.startsWith("-") || s.endsWith("-");
    s = s.replace(/[+-]/g, "");
    const k = s.lastIndexOf(","), p = s.lastIndexOf(".");
    if (k >= 0 && p >= 0) s = k > p ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
    else if (k >= 0) s = s.replace(",", ".");
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
    const n = Number(s);
    return Number.isFinite(n) ? Math.round(n * 100) * (neg ? -1 : 1) : null;
  }

  function findColumns(rows) {
    const istDatum = (h) => /^(buchung|datum|date)$|buchungsdatum|buchungstag|booking date|completed date|transaktionsdatum|umsatzdatum/.test(h);
    const istBetrag = (h) => !/original|fremd|saldo|balance|urspruenglich/.test(h) && /^(betrag|amount|umsatz)\b/.test(h);
    for (let i = 0; i < Math.min(rows.length, 40); i++) {
      const h = rows[i].map(norm);
      const date = h.findIndex(istDatum);
      const amount = h.findIndex(istBetrag);
      const soll = h.findIndex((x) => /^(soll|belastung|debit)\b(?!\/)/.test(x) );
      const haben = h.findIndex((x) => /^(haben|gutschrift|credit)\b/.test(x));
      if (date < 0 || (amount < 0 && (soll < 0 || haben < 0))) continue;
      const payee = [], text = [];
      h.forEach((x, j) => {
        if (/iban|bic|konto|account|kennung|glaeubiger|mandat/.test(x)) return;
        if (/partnername|partner name|^payee|empfaenger|auftraggeber|beguenstigter|zahlungsbeteiligter|zahlungspflichtige|^name\b|haendler|merchant/.test(x)) payee.push(j);
        else if (/verwendungszweck|buchungstext|buchungs-?info|buchungsdetails|reference|referenz|description|beschreibung|^text$|^details$|umsatztext|zahlungsgrund/.test(x)) text.push(j);
      });
      return {
        start: i + 1, date, amount, soll, haben, payee, text,
        empf: h.findIndex((x) => /^zahlungsempfaenger/.test(x)),
        kz: h.findIndex((x) => x === "soll/haben" || x === "s/h"),
        cur: h.findIndex((x) => /^(waehrung|currency)$/.test(x)),
        state: h.findIndex((x) => /^(state|status)$/.test(x)),
        fee: h.findIndex((x) => /^(fee|gebuehr)$/.test(x)),
      };
    }
    // Ohne Kopfzeile (z. B. Raiffeisen ELBA): Spalten am Inhalt erkennen.
    const probe = rows.slice(0, 50), width = Math.max(0, ...probe.map((r) => r.length));
    const anteil = (j, fn) => probe.filter((r) => fn(r[j])).length / (probe.length || 1);
    let date = -1, amount = -1, cur = -1, text = -1, len = 0;
    for (let j = 0; j < width; j++) {
      if (anteil(j, parseDate) > 0.9) { if (date < 0) date = j; continue; }
      if (anteil(j, (x) => /^[+-]?[\d.]+,\d{2}$|^[+-]?[\d,]+\.\d{2}$/.test(x || "")) > 0.9) { if (amount < 0) amount = j; continue; }
      if (anteil(j, (x) => /^[A-Z]{3}$/.test(x || "")) > 0.9) { cur = j; continue; }
      const l = probe.reduce((s, r) => s + (r[j] || "").length, 0);
      if (l > len) { len = l; text = j; }
    }
    if (date < 0 || amount < 0 || text < 0) return null;
    return { start: 0, date, amount, soll: -1, haben: -1, payee: [], text: [text], empf: -1, kz: -1, cur, state: -1, fee: -1 };
  }

  /* CSV-Text -> { tx, uebersprungen } ; tx: {d: Datum, c: Cent, p: Partner, t: Text, a: Konto} */
  function readStatement(csv, konto) {
    const rows = parseCSV(csv), col = findColumns(rows);
    if (!col) throw new Error("Datum- oder Betragsspalte nicht gefunden");
    const tx = [], uebersprungen = { waehrung: 0, offen: 0, unlesbar: 0 };
    for (const r of rows.slice(col.start)) {
      const d = parseDate(r[col.date]);
      let c;
      if (col.amount >= 0) c = parseAmount(r[col.amount]);
      else {
        const s = parseAmount(r[col.soll]), h = parseAmount(r[col.haben]);
        c = s === null && h === null ? null : Math.abs(h || 0) - Math.abs(s || 0);
      }
      if (col.state >= 0 && /pending|reverted|declined|failed|vorgemerkt|storniert/.test(norm(r[col.state]))) { uebersprungen.offen++; continue; }
      if (!d || c === null) { uebersprungen.unlesbar++; continue; }
      if (col.cur >= 0 && r[col.cur] && !/^(EUR|€)$/i.test(r[col.cur])) { uebersprungen.waehrung++; continue; }
      if (col.kz >= 0 && /^s/i.test(r[col.kz] || "")) c = -Math.abs(c);
      if (col.fee >= 0) c -= Math.abs(parseAmount(r[col.fee]) || 0);
      if (c === 0) continue;
      const namen = col.payee.map((j) => r[j]).filter(Boolean);
      const p = (c < 0 && col.empf >= 0 && r[col.empf]) || namen[0] || "";
      const t = [...new Set(col.text.map((j) => r[j]).filter(Boolean))].join(" · ");
      tx.push({ d, c, p, t, a: konto });
    }
    return { tx, uebersprungen };
  }

  /* Überlappende Exporte: gleiche Buchung im selben Konto nur einmal; echte Doppelkäufe bleiben. */
  function mergeTx(alt, neu) {
    const key = (x) => [x.a, x.d, x.c, norm(x.p), norm(x.t)].join("|");
    const da = new Map();
    for (const x of alt) da.set(key(x), (da.get(key(x)) || 0) + 1);
    const out = alt.slice();
    let doppelt = 0;
    for (const x of neu) {
      const k = key(x), n = da.get(k) || 0;
      if (n > 0) { da.set(k, n - 1); doppelt++; } else out.push(x);
    }
    out.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
    return { tx: out, neu: neu.length - doppelt, doppelt };
  }

  /* Umsätze der Bankschnittstelle (Enable Banking) -> tx; nur gebuchte, nur Euro */
  function ausBank(umsaetze, konto) {
    const tx = [];
    let fremdwaehrung = 0;
    for (const u of umsaetze) {
      if (u.status && u.status !== "BOOK") continue;
      const b = u.transaction_amount || {}, d = parseDate(u.booking_date || u.value_date || u.transaction_date);
      if (b.currency !== "EUR") { fremdwaehrung++; continue; }
      const roh = Math.round(Number(b.amount) * 100);
      if (!d || !roh) continue;
      const c = u.credit_debit_indicator === "DBIT" ? -Math.abs(roh) : u.credit_debit_indicator === "CRDT" ? Math.abs(roh) : roh;
      const t = [].concat(u.remittance_information || []).map((s) => String(s).replace(/^(EREF|KREF|MREF|CRED|SVWZ|ABWA|IBAN|BIC)\+/, "").trim()).filter(Boolean).join(" · ");
      tx.push({ d, c, p: ((c < 0 ? u.creditor : u.debtor) || {}).name || "", t: t || u.note || (u.bank_transaction_code || {}).description || "", a: konto });
    }
    return { tx, fremdwaehrung };
  }

  /* Der abgerufene Zeitraum ersetzt den gespeicherten. Liefert die Bank weniger weit zurück, bleibt Älteres erhalten. */
  function ersetzeTx(alt, frisch, konto, von) {
    const f = frisch.filter((x) => x.d >= von);
    if (!f.length) return { tx: alt, neu: 0 };
    const ab = f.reduce((m, x) => (x.d < m ? x.d : m), f[0].d);
    const bleibt = alt.filter((x) => x.a !== konto || x.d < ab);
    const tx = bleibt.concat(f).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
    return { tx, neu: Math.max(0, tx.length - alt.length) };
  }

  /* ---------- Einordnen ---------- */
  const FUELL = new Set(("bezahlung karte kartenzahlung zahlung pos mo di mi do fr sa so um uhr lastschrift sepa dankt sagt danke basislastschrift " +
    "ueberweisung dauerauftrag gutschrift onlinebanking elba visa mastercard maestro debit debitcard mc hc kauf einkauf vom am bei ihr " +
    "gmbh ag kg og co se ltd inc sarl s.a.r.l. e.u. at de aut deu nr filiale fil auftraggeber empfaenger verwendungszweck zahlungsreferenz und der die das von an fuer").split(" "));

  function payeeKey(x) {
    const p = norm(x.p), t = norm(x.t);
    let basis = p || t, vor = "";
    if (/paypal/.test(p + " " + t)) {
      const m = t.match(/(?:einkauf bei|paypal ?\*)\s*([^,·/]+)/) || p.match(/paypal ?\*\s*(.+)/);
      vor = "paypal"; basis = m ? m[1] : "";
    }
    const w = basis.replace(/[*,;:·"()|]/g, " ").split(/[\s/]+/)
      .filter((y) => y && !/\d/.test(y) && !FUELL.has(y) && /[a-z]/.test(y));
    return [vor, ...w.slice(0, 3)].filter(Boolean).join(" ") || basis.slice(0, 30) || "ohne text";
  }

  function classify(x, key, regeln) {
    if (Object.prototype.hasOwnProperty.call(regeln, key)) {
      return regeln[key];
    }
    const s = norm(x.p + " " + x.t);
    if (x.c > 0 && LOHN.test(s)) return "einnahme";
    // Erst der Name des Partners, dann der ganze Text – ein Name ist verlässlicher als ein Verwendungszweck.
    for (const feld of x.p ? [norm(x.p), s] : [s]) {
      for (const [k, re] of REGELN) if (re.test(feld)) return k;
    }
    return x.c > 0 ? "einnahme" : "unklar";
  }

  const tage = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const monatVon = (d) => d.slice(0, 7);
  const RHYTHMEN = [
    { name: "monatlich", monate: 1, von: 24, bis: 38, min: 3 },
    { name: "vierteljährlich", monate: 3, von: 80, bis: 101, min: 3 },
    { name: "halbjährlich", monate: 6, von: 170, bis: 195, min: 3 },
    { name: "jährlich", monate: 12, von: 330, bis: 400, min: 2 },
  ];

  const JAHR = RHYTHMEN[3];
  const JAEHRLICH = /\b(jaehrlich\w*|jahrespraemie|jahresbeitrag|jahresgebuehr|jahresabo|jahreskarte|jahresrechnung|jahresvignette|mitgliedsbeitrag|kfz-?steuer|klimaticket)\b/;

  function eintrag(c, r, ende, vermutet) {
    const last = c[c.length - 1];
    return {
      key: last.key, name: last.p || last.key, k: last.k, rhythmus: r.name, monate: r.monate, vermutet: !!vermutet,
      betrag: -last.c, proMonat: Math.round(-last.c / r.monate), erster: -c[0].c, seit: c[0].d, zuletzt: last.d, tx: c,
      aktiv: tage(last.d, ende) <= r.bis + 7,
    };
  }

  /* Steigt ein Preis im Lauf der Jahre stark, zerfällt die Zahlung in mehrere Gruppen. Schließt eine zeitlich an die andere an, ist es dieselbe. */
  function verkette(fix, ende) {
    const out = [];
    for (const f of [...fix].sort((x, y) => (x.seit < y.seit ? -1 : 1))) {
      const r = RHYTHMEN.find((q) => q.name === f.rhythmus);
      const vor = out.findIndex((g) => { const t = tage(g.zuletzt, f.seit); return g.key === f.key && g.rhythmus === f.rhythmus && t >= r.von && t <= r.bis; });
      if (vor < 0) out.push(f); else out[vor] = eintrag(out[vor].tx.concat(f.tx), r, ende);
    }
    return out;
  }

  /* nurKat: statt Ausgaben nur diese Kategorie prüfen, z. B. regelmäßiges Sparen */
  function findRecurring(list, ende, nurKat) {
    const gruppen = new Map(), out = [];
    for (const x of list) {
      if (x.c >= 0 || (nurKat ? x.k !== nurKat : KEINE_AUSGABE.has(x.k) || NIE_FIX.has(x.k))) continue;
      if (!gruppen.has(x.key)) gruppen.set(x.key, []);
      gruppen.get(x.key).push(x);
    }
    for (const g of gruppen.values()) {
      // Ähnliche Beträge bündeln, damit z. B. zwei Abos beim selben Anbieter getrennt bleiben.
      const cluster = [], einzeln = [];
      for (const x of [...g].sort((a, b) => b.c - a.c)) {
        const c = cluster[cluster.length - 1];
        if (c && -x.c <= -c[0].c * 1.25) c.push(x); else cluster.push([x]);
      }
      for (const c of cluster) {
        c.sort((a, b) => (a.d < b.d ? -1 : 1));
        if (c.length < 2) { einzeln.push(c[0]); continue; }
        const gaps = c.slice(1).map((x, i) => tage(c[i].d, x.d));
        const m = median(gaps);
        const r = RHYTHMEN.find((q) => m >= q.von && m <= q.bis);
        if (!r) continue;
        const typisch = FIX_TYPISCH.has(c[0].k);
        if (c.length < (typisch ? 2 : r.min) || gaps.filter((q) => q >= r.von && q <= r.bis).length / gaps.length < 0.7) continue;
        // Zwei zufällige Einkäufe im Jahresabstand sind noch keine Fixkosten.
        if (r === JAHR && !typisch && -c[c.length - 1].c > -c[0].c * 1.1) continue;
        out.push(eintrag(c, r, ende));
      }
      // Jahreszahlungen, deren Betrag sich stark geändert hat (z. B. andere Prämienstufe), und solche, die erst einmal vorkamen.
      einzeln.sort((a, b) => (a.d < b.d ? -1 : 1));
      while (einzeln.length) {
        const c = [einzeln.shift()], stichwort = JAEHRLICH.test(norm(c[0].p + " " + c[0].t));
        if (!stichwort && !FIX_TYPISCH.has(c[0].k)) continue;
        for (let i = 0; i < einzeln.length; i++) {
          const abstand = tage(c[c.length - 1].d, einzeln[i].d);
          if (abstand >= JAHR.von && abstand <= JAHR.bis) c.push(einzeln.splice(i--, 1)[0]);
        }
        // Eine neue Versicherung könnte auch monatlich sein: ohne Stichwort erst abwarten, ob eine zweite Abbuchung folgt.
        if (c.length > 1 || stichwort || (c[0].k === "versicherung" && tage(c[0].d, ende) > 38)) out.push(eintrag(c, JAHR, ende, c.length < 2));
      }
    }
    return verkette(out, ende);
  }

  function monatsListe(von, bis) {
    const out = [];
    let [y, m] = von.split("-").map(Number);
    for (;;) {
      const s = y + "-" + String(m).padStart(2, "0");
      if (s > bis) return out;
      out.push(s);
      if (++m > 12) { m = 1; y++; }
    }
  }

  /* state: { tx, konten: {name: {spar}}, regeln: {key: kategorie}, fix: {key: bool} } */
  function analyze(state) {
    const list = state.tx.map((x) => {
      const key = payeeKey(x);
      const spar = state.konten[x.a] && state.konten[x.a].spar;
      return { ...x, key, k: spar ? "umbuchung" : classify(x, key, state.regeln), fix: false };
    });
    if (!list.length) return null;

    // Gleicher Betrag raus aus einem und rein in ein anderes eigenes Konto = Umbuchung.
    const frei = list.filter((x) => (x.k === "unklar" || x.k === "einnahme") && !(x.key in state.regeln));
    const rein = frei.filter((x) => x.c > 0);
    const benutzt = new Set();
    for (const a of frei) {
      if (a.c >= 0) continue;
      const b = rein.find((y) => !benutzt.has(y) && y.a !== a.a && y.c === -a.c && Math.abs(tage(a.d, y.d)) <= 3);
      if (b) { benutzt.add(b); a.k = b.k = "umbuchung"; }
    }

    const daten = list.map((x) => x.d).sort();
    const von = daten[0], bis = daten[daten.length - 1];
    const monate = monatsListe(monatVon(von), monatVon(bis));
    let volle = monate.filter((m, i) =>
      !(i === 0 && +von.slice(8) > 5) && !(i === monate.length - 1 && +bis.slice(8) < 25));
    if (!volle.length) volle = monate;
    const basis = volle.slice(-12); // Durchschnitte über höchstens das letzte Jahr

    const eigen = list.filter((x) => !(state.konten[x.a] && state.konten[x.a].spar));
    let fix = findRecurring(eigen, bis).filter((f) => state.fix[f.key] !== false);
    // Was du selbst festlegst, gilt vor der Erkennung: true = fix, sonst der Name des Rhythmus.
    for (const key of Object.keys(state.fix)) {
      const wahl = state.fix[key], r = RHYTHMEN.find((q) => q.name === wahl) || (wahl ? RHYTHMEN[0] : null);
      if (!r) continue;
      const da = fix.filter((f) => f.key === key);
      if (da.length) {
        if (wahl !== true) fix = fix.map((f) => (f.key === key ? eintrag(f.tx, r, bis) : f));
        continue;
      }
      const g = eigen.filter((x) => x.key === key && x.c < 0 && !KEINE_AUSGABE.has(x.k)).sort((a, b) => (a.d < b.d ? -1 : 1));
      if (!g.length) continue;
      const e = eintrag(g, r, bis);
      // Monatliche Zahlungen mit wechselndem Betrag zählen mit ihrem Schnitt.
      if (r.monate === 1 && g.length > 1) e.proMonat = Math.round(-g.filter((x) => basis.includes(monatVon(x.d))).reduce((s, x) => s + x.c, 0) / basis.length) || e.proMonat;
      fix.push(e);
    }
    fix.sort((a, b) => b.proMonat - a.proMonat);
    for (const f of fix) for (const x of f.tx) x.fix = f.rhythmus;

    const proMonat = {};
    for (const m of monate) proMonat[m] = { ein: 0, fix: 0, variabel: 0, gespart: 0, kat: {}, katVar: {} };
    for (const x of eigen) {
      const m = proMonat[monatVon(x.d)];
      if (x.k === "einnahme") m.ein += x.c;
      else if (x.k === "umbuchung") m.gespart -= x.c;
      else { m[x.fix ? "fix" : "variabel"] -= x.c; m.kat[x.k] = (m.kat[x.k] || 0) - x.c; if (!x.fix) m.katVar[x.k] = (m.katVar[x.k] || 0) - x.c; }
    }
    return { list, eigen, von, bis, monate, volle, basis, fix, proMonat, sparraten: findRecurring(eigen, bis, "umbuchung") };
  }

  /* Summe bzw. Monatsschnitt über die gewählten Monate. verteilt: seltene Fixkosten zählen mit ihrem Monatsanteil. */
  function summary(a, monate, verteilt) {
    const n = monate.length, s = { ein: 0, fix: 0, variabel: 0, gespart: 0, kat: {}, katVar: {} };
    for (const m of monate) {
      const p = a.proMonat[m];
      for (const f of ["ein", "fix", "variabel", "gespart"]) s[f] += p[f] / n;
      for (const w of ["kat", "katVar"]) for (const k in p[w]) s[w][k] = (s[w][k] || 0) + p[w][k] / n;
    }
    if (verteilt) for (const f of a.fix) {
      if (!f.aktiv || f.monate === 1) continue;
      const diff = f.proMonat + f.tx.filter((x) => monate.includes(monatVon(x.d))).reduce((q, x) => q + x.c, 0) / n;
      s.fix += diff; s.kat[f.k] = (s.kat[f.k] || 0) + diff;
    }
    s.aus = s.fix + s.variabel;
    return s;
  }

  const plusTage = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
  function plusMonate(d, n, tag) {
    const [y, m, t] = d.split("-").map(Number), letzter = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m - 1 + n, Math.min(tag || t, letzter))).toISOString().slice(0, 10);
  }
  const termin = (f, d) => ({ d, key: f.key, name: f.name, k: f.k, c: f.betrag, monate: f.monate, proMonat: f.proMonat, rhythmus: f.rhythmus, vermutet: f.vermutet, fix: f });

  /* Erwartete Fixkosten in den Tagen nach der letzten Buchung */
  function kommende(a, spanne) {
    const bis = plusTage(a.bis, spanne);
    return a.fix.filter((f) => f.aktiv).map((f) => termin(f, plusMonate(f.zuletzt, f.monate))).filter((x) => x.d <= bis).sort((x, y) => (x.d < y.d ? -1 : 1));
  }

  /* Alle Termine seltener Zahlungen (nicht monatlich) in den zwölf Monaten ab dem Monat "ab" (JJJJ-MM) */
  function jahresplan(a, ab) {
    const monate = monatsListe(ab, monatVon(plusMonate(ab + "-01", 11))), out = Object.fromEntries(monate.map((m) => [m, []]));
    for (const f of a.fix) {
      if (!f.aktiv || f.monate === 1) continue;
      for (let i = 1; i <= 24 / f.monate; i++) {
        const d = plusMonate(f.zuletzt, i * f.monate);
        if (out[monatVon(d)]) out[monatVon(d)].push(termin(f, d));
      }
    }
    return out;
  }

  /* Größter regelmäßiger Eingang und wann er das nächste Mal kommt */
  function naechstesGehalt(a, heute) {
    const g = new Map();
    for (const x of a.eigen) if (x.c >= 30000 && x.k === "einnahme") { if (!g.has(x.key)) g.set(x.key, []); g.get(x.key).push(x); }
    let best = null;
    for (const l of g.values()) {
      l.sort((x, y) => (x.d < y.d ? -1 : 1));
      const letzte = l.slice(-6), last = l[l.length - 1];
      if (letzte.length < 2 || tage(last.d, a.bis) > 45) continue;
      // 13. und 14. Gehalt kommen zusätzlich: kurze Abstände stören nicht, solange der Monatsrhythmus überwiegt.
      const m = median(letzte.slice(1).map((x, i) => tage(letzte[i].d, x.d)).filter((t) => t >= 20));
      if (!(m >= 24 && m <= 38)) continue;
      const c = median(letzte.map((x) => x.c));
      if (!best || c > best.c) best = { c, last, tag: Math.round(median(letzte.slice(-3).map((x) => +x.d.slice(8)))) };
    }
    if (!best) return null;
    let d = plusMonate(best.last.d, 1, best.tag);
    while (d < plusTage(heute, -5)) d = plusMonate(d, 1, best.tag);
    // Ein paar Tage Verspätung sind normal: dann ist es jeden Tag fällig.
    return { d: d <= heute ? plusTage(heute, 1) : d, c: best.c, name: best.last.p || best.last.key };
  }

  /* Kontostand der Alltagskonten. Von Hand eingetragene Stände (standAm) laufen mit den späteren Buchungen mit. */
  function kontostand(state) {
    const konten = Object.keys(state.staende).filter((k) => typeof state.staende[k] === "number" && !(state.konten[k] && state.konten[k].spar));
    if (!konten.length) return null;
    let c = 0;
    for (const k of konten) {
      const am = (state.standAm || {})[k];
      c += state.staende[k] + (am ? state.tx.filter((x) => x.a === k && x.d > am).reduce((s, x) => s + x.c, 0) : 0);
    }
    return { c, konten };
  }

  /* Was bis zum nächsten Gehalt (sonst bis Monatsende) frei ist, samt Verlauf des Kontostands */
  function bisGehalt(a, stand, heute, rueckblick) {
    const gehalt = naechstesGehalt(a, heute);
    let ziel = gehalt ? gehalt.d : plusMonate(monatVon(heute) + "-01", 1);
    const termine = [];
    for (const f of [...a.fix, ...a.sparraten]) {
      if (!f.aktiv) continue;
      for (let i = 1; i <= 3; i++) {
        const d = plusMonate(f.zuletzt, i * f.monate);
        // Seit Kurzem überfällig heißt: noch nicht gebucht. Länger überfällig: wohl ausgelassen.
        if (d < plusTage(heute, -5)) continue;
        if (d < ziel) termine.push({ ...termin(f, d), d: d <= heute ? plusTage(heute, 1) : d });
      }
    }
    for (const t of termine) if (t.d >= ziel) t.d = heute;
    termine.sort((x, y) => (x.d < y.d ? -1 : 1));
    const fix = termine.reduce((s, x) => s + x.c, 0), frei = stand.c - fix, n = Math.max(1, tage(heute, ziel));
    const von = [plusTage(heute, -(rueckblick || 25)), a.von].sort()[1], verlauf = [];
    const proTag = {};
    for (const x of a.list) if (stand.konten.includes(x.a)) proTag[x.d] = (proTag[x.d] || 0) + x.c;
    let c = stand.c;
    for (let d = heute; d >= von; d = plusTage(d, -1)) { verlauf.unshift({ d, c }); c -= proTag[d] || 0; }
    c = stand.c - termine.filter((t) => t.d <= heute).reduce((s, t) => s + t.c, 0);
    const vorschau = [{ d: heute, c }];
    for (let d = plusTage(heute, 1); d <= ziel; d = plusTage(d, 1)) { for (const t of termine) if (t.d === d) c -= t.c; vorschau.push({ d, c }); }
    return { gehalt, ziel, tage: n, termine, fix, frei, proTag: Math.floor(frei / n / 100) * 100, verlauf, vorschau };
  }

  /* Je Jahr: wie oft, wie viel zusammen und der zuletzt bezahlte Einzelbetrag */
  function jahre(tx) {
    const m = new Map();
    for (const x of [...tx].sort((p, q) => (p.d < q.d ? -1 : 1))) {
      const y = x.d.slice(0, 4), e = m.get(y) || { jahr: y, anzahl: 0, summe: 0, betrag: 0 };
      e.anzahl++; e.summe -= x.c; e.betrag = -x.c; m.set(y, e);
    }
    return [...m.values()];
  }

  /* Laufende Zahlungen, deren Preis gestiegen ist: stärkste Erhöhung in Euro pro Jahr zuerst */
  function teurer(a) {
    return a.fix.filter((f) => f.aktiv && f.tx.length > 1 && f.betrag - f.erster >= 100 && f.betrag > f.erster * 1.03)
      .map((f) => ({ fix: f, prozent: Math.round((f.betrag / f.erster - 1) * 100), proJahr: Math.round((f.betrag - f.erster) * 12 / f.monate) }))
      .sort((x, y) => y.proJahr - x.proJahr);
  }

  /* Aufteilung für das Flussbild. rest < 0: es wurde mehr ausgegeben als eingenommen. */
  function geldfluss(s) {
    const teil = (fn) => Object.keys(s.kat).map((k) => ({ k, c: Math.round(fn(k)) })).filter((x) => x.c >= 100).sort((x, y) => y.c - x.c);
    const fix = teil((k) => s.kat[k] - (s.katVar[k] || 0)), alltag = teil((k) => s.katVar[k] || 0);
    const sum = (l) => l.reduce((q, x) => q + x.c, 0), aus = sum(fix) + sum(alltag);
    return { fix, alltag, fixSumme: sum(fix), alltagSumme: sum(alltag), aus, ein: Math.round(s.ein), rest: Math.round(s.ein) - aus };
  }

  function unknowns(a) {
    const g = new Map();
    for (const x of a.eigen) {
      if (x.k !== "unklar") continue;
      const e = g.get(x.key) || { key: x.key, name: x.p || x.t, beispiel: x.t, summe: 0, anzahl: 0, zuletzt: x.d };
      e.summe -= x.c; e.anzahl++; if (x.d > e.zuletzt) e.zuletzt = x.d;
      g.set(x.key, e);
    }
    return [...g.values()].sort((x, y) => y.summe - x.summe);
  }

  function tips(a, eur) {
    const out = [], n = a.basis.length;
    const voll = a.eigen.filter((x) => a.basis.includes(monatVon(x.d)) && x.c < 0);
    const abos = a.fix.filter((f) => f.aktiv && f.k === "abo");
    if (abos.length) {
      const s = abos.reduce((q, f) => q + f.proMonat, 0);
      out.push({ titel: abos.length === 1 ? "1 laufendes Abo" : abos.length + " laufende Abos", jahr: s * 12,
        text: abos.map((f) => f.name + " " + eur(f.proMonat)).join(", ") + " im Monat. Welche davon nutzt du wirklich?" });
    }
    for (const f of a.fix) {
      if (f.aktiv && (f.tx.length > 2 || f.monate === 12) && f.betrag - f.erster >= 100 && f.betrag > f.erster * 1.03)
        out.push({ titel: f.name + " ist teurer geworden", jahr: Math.round((f.betrag - f.erster) * f.proMonat / f.betrag * 12),
          text: "Von " + eur(f.erster) + " auf " + eur(f.betrag) + ". Ein Anbieter- oder Tarifvergleich kann sich lohnen." });
    }
    for (const [k, was] of [["essen", "Essen gehen & Lieferdienst"], ["fortgehen", "Fortgehen & Trinken"], ["spiele", "Spiele"]]) {
      const g = voll.filter((x) => x.k === k && !x.fix);
      const s = -g.reduce((q, x) => q + x.c, 0);
      if (g.length / n >= 2 && s / n >= 2000)
        out.push({ titel: was + ": jedes vierte Mal auslassen", jahr: Math.round(s / n / 4 * 12),
          text: "Du zahlst dafür rund " + Math.round(g.length / n) + "-mal im Monat, im Schnitt " + eur(Math.round(s / g.length)) + "." });
    }
    const geb = -voll.filter((x) => x.k === "gebuehren").reduce((q, x) => q + x.c, 0) / n;
    if (geb >= 100) out.push({ titel: "Bankgebühren & Zinsen", jahr: Math.round(geb * 12), text: "Rund " + eur(Math.round(geb)) + " im Monat. Es gibt Konten ohne Kontoführungsgebühr." });
    out.sort((x, y) => y.jahr - x.jahr);

    if (n >= 3) {
      const letzter = a.basis[n - 1], davor = a.basis.slice(Math.max(0, n - 4), n - 1);
      for (const k of Object.keys(a.proMonat[letzter].katVar)) {
        const jetzt = a.proMonat[letzter].katVar[k], sonst = davor.reduce((q, m) => q + (a.proMonat[m].katVar[k] || 0), 0) / davor.length;
        if (k !== "unklar" && sonst > 0 && jetzt - sonst >= 3000 && jetzt > sonst * 1.25)
          out.push({ titel: KATEGORIEN[k] + " zuletzt höher als sonst", monat: letzter,
            text: eur(jetzt) + " statt sonst " + eur(Math.round(sonst)) + " im Monat." });
      }
    }
    return out;
  }

  /* Erfundene Beispieldaten: sechs volle Monate vor dem übergebenen Datum.
     lang: vier Jahre bis heute, mit jährlichen Zahlungen, die teurer werden */
  function demo(heute, lang) {
    const tx = [], jetzt = new Date(heute + "T00:00:00Z");
    let seed = 7;
    const zufall = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = lang ? 47 : 6; i >= (lang ? 0 : 1); i--) {
      const m = new Date(Date.UTC(jetzt.getUTCFullYear(), jetzt.getUTCMonth() - i, 1)).toISOString().slice(0, 7);
      const add = (tag, euro, p, t) => tx.push({ d: m + "-" + String(tag).padStart(2, "0"), c: Math.round(euro * 100), p, t: t || "", a: "Beispielkonto" });
      const oft = (n, min, max, namen) => { for (let j = 0; j < n; j++) add(1 + Math.floor(zufall() * 28), -(min + zufall() * (max - min)), namen[Math.floor(zufall() * namen.length)]); };
      add(1, 2350, "Musterfirma GmbH", "Gehalt"); add(2, -690, "Hausverwaltung Muster", "Miete");
      add(3, -78, "Energie AG", "Strom Teilbetrag"); add(5, -64.9, "Uniqa Versicherung", "KFZ Prämie");
      add(8, i > 3 ? -12.99 : -14.99, "Netflix"); add(12, -11.99, "Spotify"); add(15, -24.9, "Magenta Telekom"); add(17, -29.9, "Clever Fit");
      add(28, -200, "Eigenes Sparkonto", "Umbuchung"); add(28, -6.5, "Meine Bank", "Kontoführung");
      oft(9, 12, 65, ["Hofer", "Spar", "Billa", "Lidl"]); oft(6, 9, 34, ["Lieferando", "Pizzeria Roma", "McDonald's"]);
      oft(4, 12, 48, ["Irish Pub", "Bar Central", "Club Nachtschicht"]); oft(2, 10, 60, ["Steam", "PlayStation Store"]);
      oft(2, 40, 65, ["OMV Tankstelle"]); oft(2, 15, 90, ["Amazon", "Zalando"]); oft(2, 12, 70, ["M. Beispiel", "SumUp Musterhandel"]);
      add(20, -60, "Bankomat Behebung");
      if (lang) {
        const j = 3 - Math.floor(i / 12);
        if (i % 12 === 11) add(12, -[612, 648, 689, 742][j], "Autoversicherung Muster", "Jahresprämie");
        if (i % 12 === 9) add(4, -[184, 191, 203, 219][j], "Motorradversicherung Muster", "Jahresprämie");
        if (i % 12 === 2) add(6, -[149, 155, 161, 168][j], "Haushaltsversicherung Muster", "Jahresprämie");
        if (i % 12 === 7) add(10, -84, "Sportverein Muster", "Mitgliedsbeitrag");
      } else if (i === 4) add(9, -318, "Motorrad Versicherung Muster", "Prämie");
    }
    return tx.filter((x) => x.d <= heute).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
  }

  root.Logik = { RHYTHMEN, KATEGORIEN, KEINE_AUSGABE, norm, decode, parseCSV, parseDate, parseAmount, readStatement, mergeTx, ausBank, ersetzeTx, payeeKey, classify, analyze, summary, kommende, jahresplan, naechstesGehalt, kontostand, bisGehalt, jahre, teurer, geldfluss, plusTage, plusMonate, unknowns, tips, demo };
  if (typeof module !== "undefined") module.exports = root.Logik;
})(typeof window !== "undefined" ? window : globalThis);
