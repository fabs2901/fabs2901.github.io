(function () {
  "use strict";
  const L = window.Logik, K = L.KATEGORIEN, $ = (id) => document.getElementById(id);
  const SPEICHER = "finanzen-verschluesselt";
  // staende: Kontostand je Konto. standAm: gesetzt, wenn er von Hand eingetragen ist. bankAb: ab wann die Bank selbst Umsätze liefert.
  const leer = () => ({ tx: [], konten: {}, regeln: {}, fix: {}, budget: {}, staende: {}, standAm: {}, bankAb: {} });
  let state = leer(), a = null, istDemo = false, schloss = null, anzahl = 50, kuerzen = {};
  let ansicht = "start", heute = "", kalMonat = "", kalTag = "", zahlung = null, standOffen = false;
  let uebersprungen = new Set(), letzteWahl = null;

  // Betrag vorne, Euro hinten, wie auf dem Kontoauszug
  const zahl = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), zahl0 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
  const mitMinus = (t) => t.replace("-", "−") + "\u00a0€";
  const eur = (c) => mitMinus(zahl.format(c / 100)), eur0 = (c) => mitMinus(zahl0.format(Math.round(c / 100) || 0));
  const plus = (c) => (c > 0 ? "+" : "") + eur(c);
  const datum = (d) => d.slice(8) + "." + d.slice(5, 7) + "." + d.slice(0, 4);
  const lokal = (d, o) => new Date(d + "T00:00:00Z").toLocaleDateString("de-AT", { timeZone: "UTC", ...o });
  const tagMonat = (d) => lokal(d, { day: "numeric", month: "long" });
  const monat = (m, kurz) => lokal(m + "-01", { month: kurz ? "short" : "long", year: kurz ? undefined : "numeric" });
  const jetzt = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };

  // Texte aus Bankdateien landen nur über textContent im DOM, nie als HTML.
  function el(tag, props, ...kinder) {
    const e = document.createElement(tag);
    for (const k in props || {}) {
      if (k === "on") for (const t in props.on) e.addEventListener(t, props.on[t]);
      else if (k === "style") Object.assign(e.style, props.style);
      else if (k in e) e[k] = props[k]; else e.setAttribute(k, props[k]);
    }
    e.append(...kinder.filter((x) => x !== null));
    return e;
  }
  const tabelle = (kopf, zeilen) => el("table", null,
    el("thead", null, el("tr", null, ...kopf.map((h) => el("th", { className: h.startsWith("#") ? "zahl" : "", scope: "col" }, h.replace("#", ""))))),
    el("tbody", null, ...zeilen));
  const td = (inhalt, cls) => el("td", { className: cls || "" }, ...[].concat(inhalt));
  function melde(text) {
    $("hinweis").replaceChildren(el("span", null, text || ""), el("button", { "aria-label": "Hinweis schließen", on: { click: () => melde("") } }, "×"));
    $("hinweis").hidden = !text;
  }

  /* ---------- Tooltip ---------- */
  function mitTip(e, text) {
    const zeig = (x, y) => {
      const t = $("tip"); t.textContent = text; t.hidden = false;
      t.style.left = Math.max(8, Math.min(x + 12, innerWidth - t.offsetWidth - 8)) + "px";
      t.style.top = Math.max(8, Math.min(y + 12, innerHeight - t.offsetHeight - 8)) + "px";
    };
    const weg = () => { $("tip").hidden = true; };
    e.addEventListener("pointermove", (v) => zeig(v.clientX, v.clientY));
    e.addEventListener("pointerdown", (v) => zeig(v.clientX, v.clientY));
    e.addEventListener("focus", () => { const r = e.getBoundingClientRect(); zeig(r.left, r.top); });
    e.addEventListener("pointerleave", weg); e.addEventListener("blur", weg);
    return e;
  }

  /* ---------- Verschlüsselt speichern (AES-GCM, Schlüssel per PBKDF2) ---------- */
  const b64 = (u) => { let s = ""; for (const x of new Uint8Array(u)) s += String.fromCharCode(x); return btoa(s); };
  const ub64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function schluessel(pw, salz) {
    const roh = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salz, iterations: 600000 }, roh, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  let reihe = Promise.resolve();
  let bankSpeicher = null; // gesetzt, wenn die Seite vom eigenen Programm kommt
  function sichern() {
    if (bankSpeicher) {
      if (istDemo) return reihe;
      const kopie = JSON.parse(JSON.stringify(state));
      return (reihe = reihe.then(() => bankSpeicher(kopie)).catch((e) => melde("Speichern hat nicht geklappt. " + e.message)));
    }
    if (!schloss || istDemo) return reihe;
    const s = schloss, klar = new TextEncoder().encode(JSON.stringify(state));
    // Nacheinander schreiben, damit nie ein älterer Stand einen neueren überschreibt.
    reihe = reihe.then(async () => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const d = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, s.key, klar);
      if (schloss === s) localStorage.setItem(SPEICHER, JSON.stringify({ salz: b64(s.salz), iv: b64(iv), d: b64(d) }));
    }).catch(() => melde("Speichern hat nicht geklappt. Deine letzten Änderungen gehen beim Schließen verloren."));
    return reihe;
  }

  /* ---------- Darstellung ---------- */
  const svg = (tag, props, ...kinder) => {
    const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in props || {}) e.setAttribute(k, props[k]);
    e.append(...kinder.filter((x) => x !== null));
    return e;
  };
  // Eine Zeile mit Name, Zusatz und Betrag; mit Ziel wird sie zum Knopf.
  function zeile(name, zusatz, betrag, o = {}) {
    return el(o.klick ? "button" : "div", { className: "zeile", ...(o.klick ? { on: { click: o.klick } } : {}) },
      el("span", null, el("strong", null, name), el("small", { className: o.offen ? "offen" : "" }, zusatz)), o.bild || null, el("b", { className: o.plus ? "plus" : "" }, betrag));
  }
  function katWahl(x, gewaehlt) {
    return el("select", { on: { change: (e) => { state.regeln[x.key] = e.target.value; geaendert(); } } },
      ...Object.entries(K).map(([k, n]) => el("option", { value: k, selected: k === gewaehlt }, k === "unklar" ? "Bitte wählen" : n)));
  }
  function rhythmusWahl(x, wert) {
    return el("select", { on: { change: (e) => { state.fix[x.key] = e.target.value || false; geaendert(); } } },
      ...[["", "nicht fix"], ...L.RHYTHMEN.map((r) => [r.name, r.name])].map(([v, n]) => el("option", { value: v, selected: v === wert }, n)));
  }
  function geaendert() { zeichnen(); sichern(); }

  const ANSICHTEN = ["start", "monat", "buchungen", "jahr", "mehr", "zuordnen", "zahlung"];
  const gehZu = (n) => { if (location.hash === "#" + n) wechsel(); else location.hash = n; };
  function wechsel() {
    ansicht = location.hash.slice(1);
    if (!ANSICHTEN.includes(ansicht) || (ansicht === "zahlung" && !zahlung)) ansicht = "start";
    if (ansicht === "zuordnen") { uebersprungen = new Set(); letzteWahl = null; }
    zeichnen(); scrollTo(0, 0);
  }
  addEventListener("hashchange", wechsel);

  function zeichnen() {
    a = L.analyze(state);
    const zu = !$("entsperren").hidden, da = a ? ansicht : "mehr";
    for (const n of ANSICHTEN) $("v-" + n).hidden = zu || n !== da;
    $("menue").hidden = !a || zu;
    for (const l of $("menue").children) {
      const n = { zuordnen: "start", zahlung: zahlung && zahlung.aus }[da] || da;
      if (l.hash === "#" + n) l.setAttribute("aria-current", "page"); else l.removeAttribute("aria-current");
    }
    $("loeschen").hidden = !a; $("loeschen").textContent = istDemo ? "Beispieldaten schließen" : "Alle Daten löschen";
    $("speichern").hidden = !a || istDemo || !!schloss || !!bankSpeicher;
    $("demo").hidden = !!a;
    $("konten").replaceChildren(...Object.keys(state.konten).map((k) => el("option", { value: k })));
    if (!a) return;
    // Bei alten Auszügen wäre eine Vorschau ab heute falsch: dann zählt der Tag der letzten Buchung.
    heute = jetzt();
    if (heute < a.bis || Date.parse(heute) - Date.parse(a.bis) > 35 * 864e5) heute = a.bis;
    const stand = L.kontostand(state);
    $("stand-neu").hidden = istDemo || !stand || !stand.konten.some((k) => state.standAm[k]);
    const alt = $("zeitraum").value, erstes = !$("zeitraum").options.length;
    $("zeitraum").replaceChildren(el("option", { value: "" }, a.basis.length > 1 ? "Schnitt aus " + a.basis.length + " vollen Monaten" : "Voller Monat"),
      ...[...a.monate].reverse().map((m) => el("option", { value: m }, monat(m) + (a.volle.includes(m) ? "" : " (unvollständig)"))));
    $("zeitraum").value = erstes ? a.monate[a.monate.length - 1] : a.monate.includes(alt) ? alt : "";
    const kf = $("kat-filter").value;
    $("kat-filter").replaceChildren(el("option", { value: "" }, "Alle"), ...Object.entries(K).map(([k, n]) => el("option", { value: k }, n)));
    $("kat-filter").value = kf;
    if (!a.monate.includes(kalMonat)) { kalMonat = a.monate[a.monate.length - 1]; kalTag = ""; }
    ({ start, monat: monatsseite, buchungen: buchungsseite, jahr: jahresseite, zahlung: zahlungsseite, zuordnen: zuordnenseite, mehr() {} })[da]();
  }

  /* ---------- Start ---------- */
  function katBalken(ziel, kat, max, klick) {
    ziel.replaceChildren(...kat.map(([k, v]) => el("button", { className: "balken", on: { click: () => klick(k) } }, el("span", null, k === "" ? "Alles andere" : K[k]),
      el("span", { className: "spur" }, el("i", { style: { width: v / max * 100 + "%" } })), el("span", { className: "zahl" }, eur0(v)))));
  }
  function start() {
    const stand = L.kontostand(state), m = a.monate[a.monate.length - 1], p = a.proMonat[m], aus = p.fix + p.variabel, offen = L.unknowns(a).length;
    const alt = heute !== jetzt(), g = stand ? L.bisGehalt(a, stand, heute) : null;
    // Ist jedes Konto ein Sparkonto, gibt es nichts auszuwerten: dann hier umstellen lassen.
    const namen = Object.keys(state.konten), nurSpar = namen.length > 0 && namen.every((k) => state.konten[k].spar);
    $("s-alltag").hidden = !nurSpar;
    $("s-alltag").replaceChildren(...(nurSpar ? namen : []).map((k) => el("button", { className: "haupt hell", on: { click: () => { state.konten[k] = { spar: false }; melde(""); geaendert(); } } }, namen.length > 1 ? k + " auswerten" : "Als Alltagskonto auswerten")));
    $("s-stand").hidden = nurSpar || (!!stand && !standOffen);
    const bis = g && (g.gehalt ? "bis zum Gehalt am " + tagMonat(g.ziel) : "bis zum Monatsende");
    if (nurSpar) {
      $("s-titel").textContent = "Noch kein Alltagskonto";
      $("s-text").textContent = "Die App behandelt dein Konto als reines Sparkonto und wertet deshalb keine Ausgaben aus. Ist es dein normales Konto, stell es hier um.";
    } else if (!g) {
      $("s-titel").textContent = "Wie viel ist noch frei?";
      $("s-text").textContent = "Trag einmal deinen Kontostand ein. Dann rechnet die App aus, wie viel du bis zum nächsten Gehalt pro Tag ausgeben kannst.";
    } else if (g.frei < 0) {
      $("s-titel").textContent = "Es fehlen " + eur0(-g.frei);
      $("s-text").textContent = bis + ", wenn alles Fixe abgebucht ist. Alltagsausgaben kommen noch dazu.";
    } else {
      $("s-titel").textContent = eur0(g.proTag) + " am Tag";
      $("s-text").textContent = "kannst du " + bis + " ausgeben. " + (g.fix ? (g.termine.some((t) => t.k === "umbuchung") ? "Fixe Zahlungen und Sparbeträge von " : "Fixe Zahlungen von ") + eur0(g.fix) + " sind schon abgezogen." : "Fixe Zahlungen sind bis dahin keine erwartet.");
    }
    if (alt) $("s-text").textContent += " Stand der letzten Buchung: " + datum(a.bis) + ".";
    const wert = (n, t) => el("span", null, n, el("b", null, t));
    $("s-zahlen").replaceChildren(...(stand ? [wert(stand.konten.length > 1 ? "Konten zusammen" : "Kontostand", eur(stand.c))] : []), wert("Eingang im " + lokal(m + "-01", { month: "long" }), eur0(p.ein)), wert("Ausgaben im " + lokal(m + "-01", { month: "long" }), eur0(aus)));
    $("s-kurve").replaceChildren(); if (g) kurve($("s-kurve"), g);
    $("s-zuordnen").hidden = !offen;
    $("s-zuordnen").textContent = offen === 1 ? "1 Empfänger zuordnen" : offen + " Empfänger zuordnen";
    const naechste = L.kommende(a, 400).filter((x) => x.d >= L.plusTage(heute, -5)), kurz = naechste.filter((x) => x.d <= L.plusTage(heute, 45)).slice(0, 4);
    const gross = naechste.find((x) => x.monate > 1 && !kurz.includes(x)); // die nächste seltene Zahlung nie übersehen
    if (gross) { if (kurz.length > 3) kurz.pop(); kurz.push(gross); }
    $("s-kommt").replaceChildren(...(kurz.length ? kurz.map((x) => zeile(x.name, tagMonat(x.d) + (x.monate > 1 ? ", " + x.rhythmus : ""), (x.monate > 1 ? "ca. " : "") + eur(x.c), { klick: () => zeigZahlung(x.key, x.fix) }))
      : [el("p", { className: "leise" }, "Sobald regelmäßige Zahlungen erkannt sind, siehst du hier, was als Nächstes abgebucht wird.")]));
    const kat = Object.entries(p.kat).filter(([, v]) => v >= 100).sort((x, y) => y[1] - x[1]);
    $("s-kat-titel").textContent = "Wofür dein Geld weggeht"; $("s-kat-unter").textContent = monat(m);
    const oben = kat.slice(0, 5), rest = kat.slice(5).reduce((s, x) => s + x[1], 0);
    if (rest) oben.push(["", rest]);
    katBalken($("s-kat"), oben, Math.max(1, ...oben.map((x) => x[1])), (k) => { if (k) zeigKategorie(k, m); else { $("zeitraum").value = m; gehZu("monat"); } });
    const t = L.teurer(a).slice(0, 4);
    $("s-teurer-karte").hidden = !t.length; $("s-teurer-titel").textContent = "Teurer geworden";
    $("s-teurer").replaceChildren(...t.map(teurerZeile));
  }
  function mini(f) {
    const j = L.jahre(f.tx).slice(-5), max = Math.max(...j.map((x) => x.betrag));
    return el("span", { className: "mini", "aria-hidden": "true" }, ...j.map((x) => el("i", { style: { height: x.betrag / max * 100 + "%" } })));
  }
  const teurerZeile = (t) => zeile(t.fix.name, eur0(t.fix.erster) + " → " + eur0(t.fix.betrag) + " seit " + t.fix.seit.slice(0, 4), "+" + t.prozent + "\u00a0%", { bild: mini(t.fix), klick: () => zeigZahlung(t.fix.key, t.fix) });

  // Kontostand als Stufen: links bis heute, rechts gestrichelt nur mit den fixen Abbuchungen
  function kurve(box, g) {
    const w = box.clientWidth, breit = w > 700, h = breit ? 280 : 215, ob = 44, un = 32, f = breit ? 15 : 13;
    const alle = g.verlauf.concat(g.vorschau), t0 = Date.parse(alle[0].d), t1 = Date.parse(g.ziel) || t0 + 1;
    const max = Math.max(100, ...alle.map((x) => x.c)), min = Math.min(0, ...alle.map((x) => x.c));
    const X = (d) => (Date.parse(d) - t0) / Math.max(1, t1 - t0) * w, Y = (c) => ob + (max - c) / (max - min) * (h - ob - un);
    const pfad = (l) => "M" + X(l[0].d) + " " + Y(l[0].c) + l.slice(1).map((x) => "H" + X(x.d).toFixed(1) + "V" + Y(x.c).toFixed(1)).join("");
    const flaeche = (l) => pfad(l) + "V" + Y(0) + "H" + X(l[0].d) + "Z";
    const text = (x, y, t, anker, farbe, dick) => svg("text", { x, y, "text-anchor": anker, "font-size": f, "font-weight": dick || 600, fill: farbe || "#fff" }, t);
    const punkt = (d, c, farbe) => svg("circle", { cx: X(d), cy: Y(c), r: 6, fill: farbe, stroke: "#123d2e", "stroke-width": 3 });
    const teile = [svg("path", { d: flaeche(g.verlauf), fill: "#8fe0b8", "fill-opacity": .26 }), svg("path", { d: flaeche(g.vorschau), fill: "#8fe0b8", "fill-opacity": .1 }),
      svg("path", { d: "M0 " + Y(0) + "H" + w, stroke: "#6d9685" }),
      svg("path", { d: pfad(g.verlauf), fill: "none", stroke: "#8fe0b8", "stroke-width": 3, "stroke-linejoin": "round" }),
      svg("path", { d: pfad(g.vorschau), fill: "none", stroke: "#8fe0b8", "stroke-width": 3, "stroke-dasharray": "3 6", "stroke-linecap": "round" })];
    const jetztC = g.vorschau[0].c, ende = g.vorschau[g.vorschau.length - 1], xh = X(heute), nahRechts = xh > w - 70;
    teile.push(svg("path", { d: "M" + xh + " " + (Y(jetztC) - 10) + "V" + Y(0), stroke: "#fff", "stroke-opacity": .5 }), punkt(heute, jetztC, "#fff"), text(xh, Y(jetztC) - 16, "Heute", nahRechts ? "end" : "middle"));
    if (!nahRechts) teile.push(punkt(g.ziel, ende.c, "#8fe0b8"), text(w, Y(ende.c) - 14, eur0(ende.c), "end"));
    // Die größte kommende Abbuchung benennen, wenn neben den anderen Beschriftungen Platz ist
    const gr = [...g.termine].sort((x, y) => y.c - x.c)[0];
    if (gr) {
      const vor = g.vorschau.filter((x) => x.d < gr.d).pop() || g.vorschau[0], nach = g.vorschau.find((x) => x.d === gr.d) || vor;
      const s = (breit ? gr.name.slice(0, 26) + " " : "") + eur0(-gr.c), lang = s.length * f * .6, x = Math.max(lang / 2, Math.min(w - lang / 2, X(gr.d))), y = Y(vor.c) - 12;
      const frei = (bx, by, bl) => Math.abs(x - bx) > (lang + bl) / 2 + 6 || Math.abs(y - by) > f + 5;
      teile.push(punkt(gr.d, nach.c, "#ffc98f"));
      if (frei(nahRechts ? xh - 22 : xh, Y(jetztC) - 16, 46) && frei(w - 26, Y(ende.c) - 14, 60)) teile.push(text(x, y, s, "middle", "#ffc98f"));
    }
    teile.push(text(0, h - 6, lokal(alle[0].d, { day: "numeric", month: "short" }), "start", "#b9d6c8", 400), text(w, h - 6, lokal(g.ziel, { day: "numeric", month: "short" }), "end", "#b9d6c8", 400));
    box.append(svg("svg", { class: "bild", viewBox: "0 0 " + w + " " + h, height: h, role: "img", "aria-label": "Kontostand seit " + tagMonat(alle[0].d) + ": heute " + eur(jetztC) + ", am " + tagMonat(g.ziel) + " nach allen fixen Abbuchungen " + eur(ende.c) }, ...teile));
  }

  /* ---------- Monat ---------- */
  const gewaehlt = () => ($("zeitraum").value ? [$("zeitraum").value] : a.basis);
  function monatsseite() {
    const z = $("zeitraum").value, s = L.summary(a, gewaehlt(), !z), f = L.geldfluss(s), wann = z ? lokal(z + "-01", { month: "long" }) : "";
    $("m-titel").textContent = f.rest >= 0 ? (z ? "Vom " + wann + " bleiben " : "Im Schnitt bleiben ") + eur0(f.rest) : (z ? "Im " + wann + " fehlen " : "Im Schnitt fehlen ") + eur0(-f.rest);
    $("m-text").textContent = "Eingang " + eur0(f.ein) + ", Ausgaben " + eur0(f.aus) + "." + (s.gespart > 100 ? " Weggelegt oder umgebucht: " + eur0(s.gespart) + "." : "") + (z && !a.volle.includes(z) ? " Der Monat ist noch nicht vollständig." : "");
    $("m-fluss").replaceChildren(); if (f.aus > 0) fluss($("m-fluss"), f);
    const kat = Object.entries(s.kat).filter(([, v]) => v >= 100).sort((x, y) => y[1] - x[1]);
    katBalken($("kategorien"), kat, kat.length ? kat[0][1] : 1, (k) => zeigKategorie(k, z));
    verlauf(); budget(); sparen();
  }

  // Flussbild: Eingang links, am PC die Gruppen in der Mitte, rechts die Kategorien
  function fluss(box, f) {
    const w = box.clientWidth, breit = w > 760, nb = breit ? 16 : 12, F = "#1b6b4c", A = "#7db99a", U = "#f0b94a";
    const gesamt = Math.max(f.ein, f.aus), k = (breit ? 340 : 300) / gesamt, abstand = breit ? 8 : 6, min = breit ? 26 : 38;
    const falten = (l, n) => (l.length <= n ? l : l.slice(0, n - 1).concat({ k: "", c: l.slice(n - 1).reduce((s, x) => s + x.c, 0) }));
    const ziele = [...falten(f.fix, 5).map((x) => ({ ...x, farbe: F })), ...falten(f.alltag, 7).map((x) => ({ ...x, farbe: A }))].map((x) => ({ ...x, name: x.k ? K[x.k] : x.farbe === F ? "Andere Fixkosten" : "Anderes im Alltag" }));
    if (f.rest >= 100) ziele.push({ c: f.rest, farbe: U, name: "Bleibt übrig", fett: true });
    let y = 0;
    for (const z of ziele) { z.h = Math.max(2, z.c * k); const platz = Math.max(min, z.h) + abstand; z.y = y + (platz - z.h) / 2; y += platz; }
    const h = Math.max(y, gesamt * k + 20), y0 = (h - gesamt * k) / 2, rx = breit ? Math.round(w * .74) : Math.round(w * .5), mx = Math.round(w * .34), formen = [], texte = [];
    const band = (x1, ya, x2, yb, dh, farbe, t) => { const m = (x1 + x2) / 2; formen.push(svg("path", { d: `M${x1} ${ya}C${m} ${ya} ${m} ${yb} ${x2} ${yb}V${yb + dh}C${m} ${yb + dh} ${m} ${ya + dh} ${x1} ${ya + dh}Z`, fill: farbe, "fill-opacity": .34 }, svg("title", null, t))); };
    const knoten = (x, yy, dh, farbe) => texte.push(svg("rect", { x, y: yy, width: nb, height: dh, rx: Math.min(3, dh / 2), fill: farbe }));
    const text = (x, yy, t, o = {}) => texte.push(svg("text", { x, y: yy, "font-size": o.s || 15, "font-weight": o.g || 500, fill: o.f || "#14291f", "text-anchor": o.a || "start" }, t));
    let ya = y0; const mitte = {};
    if (breit) {
      const gr = [["Fixkosten", f.fixSumme, F], ["Alltag", f.alltagSumme, A], ["Bleibt übrig", Math.max(0, f.rest), U]].filter((x) => x[1] >= 100);
      const luft = 44, hoehe = gr.reduce((s, x) => s + x[1] * k, 0) + luft * (gr.length - 1); let ym = (h - hoehe) / 2;
      for (const [n, c, farbe] of gr) {
        band(nb, ya, mx, ym, c * k, farbe, n + ": " + eur0(c)); knoten(mx, ym, c * k, farbe); mitte[farbe] = ym;
        text(mx + nb + 14, ym + c * k / 2 - 3, n, { s: 17, g: 700 }); text(mx + nb + 14, ym + c * k / 2 + 18, eur0(c), { s: 16 });
        ya += c * k; ym += c * k + luft;
      }
      text(nb + 14, h / 2 - 6, f.rest < 0 ? "Ausgaben" : "Eingang", { s: 17, g: 700 }); text(nb + 14, h / 2 + 20, eur0(gesamt), { s: 22, g: 700 });
    }
    for (const z of ziele) {
      const dh = z.c * k;
      if (breit) { band(mx + nb, mitte[z.farbe], rx, z.y, dh, z.farbe, z.name + ": " + eur0(z.c)); mitte[z.farbe] += dh; } else { band(nb, ya, rx, z.y, dh, z.farbe, z.name + ": " + eur0(z.c)); ya += dh; }
      knoten(rx, z.y, z.h, z.farbe);
      const m = z.y + z.h / 2;
      if (breit) { text(rx + nb + 14, m + 5, z.name, { g: z.fett ? 700 : 500 }); text(w, m + 5, eur0(z.c), { g: 700, a: "end" }); }
      else { text(rx + nb + 8, m - 2, z.name.length > 21 ? z.name.slice(0, 20) + "…" : z.name, { s: 13, g: 600 }); text(rx + nb + 8, m + 14, eur0(z.c), { s: 13, f: "#50645a" }); }
    }
    knoten(0, y0, gesamt * k, "#123d2e");
    box.append(svg("svg", { class: "bild", viewBox: `0 0 ${w} ${h}`, height: h, role: "img", "aria-label": "So teilt sich dein Geld auf: " + ziele.map((z) => z.name + " " + eur0(z.c)).join(", ") }, ...formen, ...texte));
  }

  function verlauf() {
    const ms = a.monate.slice(-12), p = (m) => ({ f: Math.max(0, a.proMonat[m].fix), v: Math.max(0, a.proMonat[m].variabel) });
    const max = Math.max(100, ...ms.map((m) => p(m).f + p(m).v)), roh = max / 4, z = 10 ** Math.floor(Math.log10(roh));
    const schritt = [1, 2, 2.5, 5, 10].map((x) => x * z).find((x) => x >= roh), oben = Math.ceil(max / schritt) * schritt;
    const linien = [];
    for (let y = 0; y <= oben; y += schritt) linien.push(el("div", { className: "linie" + (y ? "" : " null"), style: { bottom: y / oben * 100 + "%" } }, el("span", null, eur0(y))));
    $("verlauf").replaceChildren(el("div", { className: "plot" }, ...linien, el("div", { className: "saeulen" }, ...ms.map((m) => {
      const { f, v } = p(m), teil = (w, c) => (w > 0 ? el("i", { className: c, style: { height: w / oben * 100 + "%" } }) : null);
      const text = monat(m) + (a.volle.includes(m) ? "" : " (unvollständig)") + "\nFixkosten " + eur(a.proMonat[m].fix) + "\nVariabel " + eur(a.proMonat[m].variabel) + "\nZusammen " + eur(a.proMonat[m].fix + a.proMonat[m].variabel);
      return mitTip(el("div", { className: "saeule", tabIndex: 0, role: "img", "aria-label": text }, teil(v, "s2"), teil(f, "s1"), el("span", null, ms.length > 7 ? m.slice(5) : monat(m, true))), text);
    }))));
    $("verlauf-tab").replaceChildren(tabelle(["Monat", "#Einnahmen", "#Fixkosten", "#Variabel", "#Gesamt"], [...a.monate].reverse().map((m) => {
      const q = a.proMonat[m];
      return el("tr", null, td(monat(m) + (a.volle.includes(m) ? "" : " (unvollständig)")), ...[q.ein, q.fix, q.variabel, q.fix + q.variabel].map((x) => td(eur(x), "zahl")));
    })));
  }

  function budget() {
    const m = $("zeitraum").value || a.monate[a.monate.length - 1], kat = a.proMonat[m].kat, schnitt = L.summary(a, a.basis, true).kat;
    const l = Object.entries(state.budget).sort((x, y) => y[1] - x[1]);
    $("budget-unter").textContent = l.length ? monat(m) : "Leg fest, wie viel du pro Kategorie im Monat höchstens ausgeben willst.";
    $("budget").replaceChildren(...l.map(([k, max]) => {
      const ist = kat[k] || 0, rest = max - ist;
      return el("div", { className: "budget" }, el("span", null, el("strong", null, K[k]), " " + eur0(ist) + " von " + eur0(max)),
        el("span", { className: "zahl" }, rest < 0 ? "⚠ " + eur0(-rest) + " drüber" : "noch " + eur0(rest)),
        el("button", { "aria-label": "Budget für " + K[k] + " entfernen", on: { click: () => { delete state.budget[k]; geaendert(); } } }, "×"),
        el("div", { className: "messer" }, el("i", { style: { width: Math.max(0, Math.min(100, ist / max * 100)) + "%" } })));
    }));
    const alt = $("budget-kat").value;
    $("budget-kat").replaceChildren(...Object.entries(K).filter(([k]) => !L.KEINE_AUSGABE.has(k) && k !== "unklar").map(([k, n]) =>
      el("option", { value: k }, n + (schnitt[k] >= 100 ? " (sonst " + eur0(schnitt[k]) + ")" : ""))));
    $("budget-kat").value = alt || "essen";
  }

  function sparen() {
    const t = L.tips(a, eur);
    $("tipps").replaceChildren(...(t.length ? t.map((x) => el("div", { className: "tipp" },
      el("div", null, el("strong", null, x.titel), el("p", { className: "leise" }, x.text)),
      x.jahr ? el("div", null, el("strong", null, eur0(x.jahr)), el("small", null, "im Jahr")) : el("div", null, el("small", null, monat(x.monat)))))
      : [el("p", null, "Noch keine Auffälligkeiten. Mehr Monate und weniger unklare Buchungen machen die Hinweise besser.")]));
    const variabel = {};
    for (const x of a.eigen) if (!x.fix && !L.KEINE_AUSGABE.has(x.k) && a.basis.includes(x.d.slice(0, 7))) variabel[x.k] = (variabel[x.k] || 0) - x.c / a.basis.length;
    const top = Object.entries(variabel).filter(([k, v]) => k !== "unklar" && v >= 500).sort((x, y) => y[1] - x[1]).slice(0, 7);
    const summe = () => {
      const s = top.reduce((q, [k, v]) => q + v * (kuerzen[k] || 0) / 100, 0);
      $("rechner-summe").textContent = s ? "Du sparst " + eur0(s) + " im Monat, das sind " + eur0(s * 12) + " im Jahr." : "Schieb einen Regler nach rechts.";
    };
    $("rechner").replaceChildren(...top.map(([k, v]) => {
      const pz = el("span", { className: "zahl" }), be = el("span", { className: "zahl" });
      const zeig = () => { pz.textContent = "−" + (kuerzen[k] || 0) + " %"; be.textContent = eur0(v * (1 - (kuerzen[k] || 0) / 100)); };
      zeig();
      const regler = el("input", { type: "range", min: 0, max: 100, step: 5, "aria-label": K[k] + " kürzen in Prozent", on: { input: (e) => { kuerzen[k] = +e.target.value; zeig(); summe(); } } });
      regler.value = kuerzen[k] || 0;
      return el("div", { className: "regler" }, el("span", null, K[k]), regler, pz, be);
    }));
    summe();
  }

  /* ---------- Buchungen ---------- */
  function zeigKategorie(k, m) {
    $("kat-filter").value = k; $("suche").value = ""; kalTag = ""; if (m) kalMonat = m; anzahl = 50; nurMonat = !!m; gehZu("buchungen");
  }
  let nurMonat = true; // false: Suche oder Kategorie über alle Monate
  function buchungsseite() {
    const i = a.monate.indexOf(kalMonat), heuteM = heute.slice(0, 7);
    $("k-zurueck").disabled = i <= 0; $("k-vor").disabled = i >= a.monate.length - 1;
    $("k-titel").textContent = monat(kalMonat);
    const p = a.proMonat[kalMonat];
    $("k-summe").textContent = eur0(p.fix + p.variabel) + " ausgegeben, " + eur0(p.ein) + " eingegangen";
    const aus = {}, ein = {}, plan = {};
    for (const x of a.eigen) if (x.d.startsWith(kalMonat) && x.k !== "umbuchung") { if (x.k === "einnahme") ein[x.d] = true; else aus[x.d] = (aus[x.d] || 0) - x.c; }
    if (kalMonat === heuteM) for (const x of L.kommende(a, 40)) if (x.d > heute) plan[x.d] = (plan[x.d] || 0) + x.c;
    const [j, m] = kalMonat.split("-").map(Number), n = new Date(Date.UTC(j, m, 0)).getUTCDate(), vor = (new Date(Date.UTC(j, m - 1, 1)).getUTCDay() + 6) % 7;
    const max = Math.max(1, ...Object.values(aus), ...Object.entries(plan).filter(([d]) => d.startsWith(kalMonat)).map((x) => x[1])), zellen = [];
    for (let t = 1; t <= n; t++) {
      const d = kalMonat + "-" + String(t).padStart(2, "0"), v = aus[d] > 0 ? aus[d] : plan[d] || 0, geplant = !(aus[d] > 0) && plan[d];
      const g = v ? Math.max(geplant ? 13 : 7, Math.round(Math.sqrt(v / max) * 40)) : ein[d] ? 12 : 0;
      zellen.push(el("button", { className: d === jetzt() ? "heute" : "", "aria-pressed": String(d === kalTag), "aria-label": tagMonat(d) + (v ? ", " + eur(v) + (geplant ? " erwartet" : "") : ", keine Ausgaben") + (ein[d] ? ", Geldeingang" : ""),
        on: { click: () => { kalTag = kalTag === d ? "" : d; $("suche").value = ""; $("kat-filter").value = ""; nurMonat = true; anzahl = 50; buchungsseite(); } } },
      String(t), el("span", null, g ? el("i", { className: geplant ? "plan" : ein[d] ? "ein" : "", style: { width: g + "px", height: g + "px" } }) : "")));
    }
    $("kalender").replaceChildren(...["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((x) => el("span", null, x)), ...Array.from({ length: vor }, () => el("span")), ...zellen);
    liste(plan);
  }
  function liste(plan) {
    const q = L.norm($("suche").value), k = $("kat-filter").value, ganz = !!q || (!!k && !nurMonat);
    const l = a.list.filter((x) => (ganz || x.d.startsWith(kalTag || kalMonat)) && (!k || x.k === k) && (!q || L.norm(x.p + " " + x.t).includes(q)));
    $("b-titel").textContent = ganz ? (q ? "Suche" : K[k]) + " in allen Monaten" : (k ? K[k] + ", " : "") + (kalTag ? lokal(kalTag, { weekday: "long", day: "numeric", month: "long" }) : monat(kalMonat));
    $("b-alle").hidden = !kalTag && !k && !q;
    $("buch-info").textContent = l.length === 1 ? "1 Buchung" : l.length + " Buchungen" + (l.length ? ", Summe " + eur(l.reduce((s, x) => s + x.c, 0)) : "");
    const out = []; let tag = "";
    if (kalTag && !ganz && plan[kalTag]) for (const x of L.kommende(a, 40)) if (x.d === kalTag) out.push(zeile(x.name, "Kommt noch, " + x.rhythmus, "ca. " + eur(x.c), { klick: () => zeigZahlung(x.key, x.fix) }));
    for (const x of l.slice(0, anzahl)) {
      if (x.d !== tag && !kalTag) out.push(el("h3", { className: "tag" }, lokal(x.d, { weekday: "long", day: "numeric", month: "long", ...(ganz ? { year: "numeric" } : {}) })));
      tag = x.d;
      out.push(zeile(x.p || x.t.slice(0, 80) || "Ohne Text", x.k === "unklar" ? "Bitte zuordnen" : K[x.k] + (x.fix ? ", " + x.fix : ""), plus(x.c), { offen: x.k === "unklar", plus: x.c > 0, klick: () => zeigZahlung(x.key, a.fix.find((f) => f.tx.includes(x)), x) }));
    }
    $("buch").replaceChildren(...out);
    $("mehr").hidden = l.length <= anzahl;
  }

  /* ---------- Jahresplan ---------- */
  function jahresseite() {
    const plan = L.jahresplan(a, L.plusMonate(heute, 1).slice(0, 7)), selten = a.fix.filter((f) => f.aktiv && f.monate > 1), mtl = a.fix.filter((f) => f.aktiv && f.monate === 1);
    const summe = Object.values(plan).flat().reduce((s, x) => s + x.c, 0);
    $("j-titel").textContent = selten.length ? eur0(selten.reduce((s, f) => s + f.proMonat, 0)) + " im Monat zurücklegen" : "Dein Jahresplan";
    $("j-text").textContent = selten.length ? "Dann sind alle seltenen Zahlungen der nächsten zwölf Monate gedeckt, zusammen " + eur0(summe) + "." : "Sobald jährliche Zahlungen erkannt sind, siehst du hier, wann sie kommen und wie viel du dafür zurücklegen solltest.";
    $("j-raster").replaceChildren(el("div", { className: "raster" }, ...Object.entries(plan).map(([m, l]) => {
      const e = el("div", { className: l.length ? "voll" : "" }, monat(m, true) + (m.endsWith("-01") ? " " + m.slice(0, 4) : ""), l.length ? el("b", null, eur0(l.reduce((s, x) => s + x.c, 0))) : null);
      return l.length ? mitTip(e, l.map((x) => x.name + " " + eur(x.c)).join("\n")) : e;
    })));
    const wann = new Map(L.kommende(a, 420).map((x) => [x.fix, x.d]));
    const z = (f, zusatz, betrag) => zeile(f.name, zusatz, betrag, { bild: f.monate > 1 && f.tx.length > 1 ? mini(f) : null, klick: () => zeigZahlung(f.key, f) });
    selten.sort((x, y) => (wann.get(x) || "9") < (wann.get(y) || "9") ? -1 : 1);
    $("j-selten").replaceChildren(...(selten.length ? selten.map((f) => {
      const p = Math.round((f.betrag / f.erster - 1) * 100);
      return z(f, (wann.get(f) ? tagMonat(wann.get(f)) + ", " : "") + f.rhythmus + (f.vermutet ? ", vermutet" : f.tx.length > 1 ? (p > 0 ? ", " + p + " % teurer seit " + f.seit.slice(0, 4) : p < 0 ? ", " + -p + " % billiger seit " + f.seit.slice(0, 4) : ", gleich geblieben") : ""), "ca. " + eur0(f.betrag));
    }) : [el("p", { className: "leise" }, "Noch keine gefunden. Lies am besten Kontoauszüge aus mehreren Jahren ein.")]));
    $("j-fix-unter").textContent = mtl.length ? "Zusammen " + eur(mtl.reduce((s, f) => s + f.proMonat, 0)) + " im Monat" : "Dafür braucht die App Umsätze aus zwei bis drei Monaten.";
    $("j-fix").replaceChildren(...mtl.map((f) => z(f, K[f.k], eur(f.proMonat))));
    const alt = a.fix.filter((f) => !f.aktiv);
    $("j-alt-karte").hidden = !alt.length;
    $("j-alt").replaceChildren(...alt.map((f) => z(f, "zuletzt " + datum(f.zuletzt), eur(f.betrag))));
  }

  /* ---------- Eine Zahlung mit Verlauf ---------- */
  function zeigZahlung(key, fix, x) { zahlung = { key, seit: fix && fix.seit, betrag: fix && fix.betrag, x, aus: ansicht === "zahlung" ? zahlung.aus : ansicht }; gehZu("zahlung"); }
  function zahlungsseite() {
    // Zwei Abos beim selben Anbieter haben denselben Empfänger: der Beginn unterscheidet sie.
    const gleiche = a.fix.filter((q) => q.key === zahlung.key), f = gleiche.find((q) => q.seit === zahlung.seit && q.betrag === zahlung.betrag) || (zahlung.seit || gleiche.length === 1 ? gleiche[0] : null);
    const tx = (f ? f.tx : a.list.filter((q) => q.key === zahlung.key)).slice().sort((p, q) => (p.d < q.d ? 1 : -1));
    if (!tx.length) return gehZu("start");
    const x = tx[0], ein = !f && x.c > 0, raus = tx.filter((q) => (ein ? q.c > 0 : q.c < 0)).map((q) => (ein ? { ...q, c: -q.c } : q)), j = L.jahre(raus).slice(-6), wert = f ? "betrag" : "summe", summe = raus.reduce((s, q) => s - q.c, 0);
    $("z-name").textContent = f ? f.name : x.p || x.t.slice(0, 80) || "Ohne Text";
    const erst = j[0], letzt = j[j.length - 1], diff = f && j.length > 1 ? letzt.betrag - erst.betrag : 0;
    if (f && j.length > 1) {
      $("z-gross").textContent = diff ? eur0(Math.abs(diff)) + (diff > 0 ? " teurer" : " billiger") : "Gleich geblieben";
      $("z-text").textContent = diff ? "als " + erst.jahr + ", das sind " + Math.abs(Math.round(diff / erst.betrag * 100)) + " % " + (diff > 0 ? "mehr" : "weniger") + (f.monate === 1 ? " im Monat" : "") : "seit " + erst.jahr;
    } else {
      $("z-gross").textContent = eur(f ? f.betrag : summe);
      $("z-text").textContent = f ? f.rhythmus + (f.vermutet ? ", vermutet" : "") : (ein ? "bekommen" : "ausgegeben") + " in " + (raus.length === 1 ? "1 Buchung" : raus.length + " Buchungen");
    }
    const max = Math.max(1, ...j.map((q) => q[wert]));
    $("z-balken").replaceChildren(...(j.length > 1 ? [el("p", { className: "leise" }, f ? "Betrag je Abbuchung" : "Summe je Jahr"), el("div", { className: "preise" }, ...j.map((q, i) => {
      const p = i && f ? (q.betrag / j[i - 1].betrag - 1) * 100 : 0;
      return el("div", null, p ? (p > 0 ? "+" : "−") + Math.abs(p).toFixed(1).replace(".", ",") + " %" : "\u00a0", el("b", null, eur0(q[wert])), el("i", { style: { height: Math.max(2, q[wert] / max * 170) + "px" } }), q.jahr);
    }))] : []));
    const naechste = f && L.kommende(a, 420).find((q) => q.fix === f);
    $("z-werte").replaceChildren(...(f ? [zeile("Bisher bezahlt", "seit " + tagMonat(f.seit) + " " + f.seit.slice(0, 4), eur(summe))] : []), ...(naechste ? [zeile("Nächste Zahlung", tagMonat(naechste.d) + " " + naechste.d.slice(0, 4), "ca. " + eur(naechste.c))] : []));
    const spar = state.konten[x.a] && state.konten[x.a].spar;
    $("z-wahl").replaceChildren(...(spar ? [] : [el("label", null, "Kategorie für diesen Empfänger", katWahl(x, x.k)),
      ...(ein || L.KEINE_AUSGABE.has(x.k) ? [] : [el("label", null, "Rhythmus", rhythmusWahl(x, f ? f.rhythmus : ""))])]));
    $("z-liste").replaceChildren(...tx.slice(0, 60).map((q) => zeile(datum(q.d), [q.t.slice(0, 120), q.a].filter(Boolean).join(" · "), plus(q.c), { plus: q.c > 0 })));
  }

  /* ---------- Zuordnen: eins nach dem anderen ---------- */
  function zuordnenseite() {
    const alle = L.unknowns(a), offen = alle.filter((x) => !uebersprungen.has(x.key)), x = offen[0], ziel = $("zu-inhalt");
    const zurueck = letzteWahl ? el("button", { className: "zurueck", on: { click: () => { delete state.regeln[letzteWahl.key]; letzteWahl = null; geaendert(); } } }, letzteWahl.name.slice(0, 30) + " ist jetzt „" + K[letzteWahl.k] + "“. Rückgängig") : null;
    if (!x) {
      ziel.replaceChildren(...[el("h1", null, alle.length ? "Fertig für jetzt" : "Alles zugeordnet"), el("p", null, alle.length ? alle.length + " hast du übersprungen." : "Die App merkt sich deine Auswahl für das nächste Mal."), zurueck, el("a", { className: "haupt knopf", href: "#start" }, "Zum Start")].filter(Boolean));
      return;
    }
    const nimm = (k) => { state.regeln[x.key] = k; letzteWahl = { key: x.key, name: x.name || "Ohne Text", k }; geaendert(); };
    // Die Kategorien, die du am häufigsten brauchst, stehen als Knöpfe bereit.
    const oft = {}; for (const q of a.eigen) if (q.c < 0 && !q.fix && q.k !== "unklar") oft[q.k] = (oft[q.k] || 0) + 1;
    const knoepfe = [...new Set([...Object.keys(oft).sort((p, q) => oft[q] - oft[p]), "lebensmittel", "essen", "shopping", "mobilitaet", "freizeit", "gesundheit"])].slice(0, 6);
    const rest = el("select", { "aria-label": "Andere Kategorie", on: { change: (e) => nimm(e.target.value) } }, el("option", { value: "" }, "Andere Kategorie …"), ...Object.entries(K).filter(([k]) => k !== "unklar" && !knoepfe.includes(k)).map(([k, n]) => el("option", { value: k }, n)));
    ziel.replaceChildren(...[el("div", null, el("p", { className: "leise" }, "Noch " + offen.length), el("h1", null, x.name || "Ohne Text"), el("p", { className: "gross" }, eur(-x.summe)),
      el("p", { className: "leise" }, (x.anzahl === 1 ? "1 Buchung am " : x.anzahl + " Buchungen, zuletzt am ") + tagMonat(x.zuletzt) + (x.beispiel && x.beispiel !== x.name ? " · " + x.beispiel.slice(0, 120) : ""))),
      zurueck, el("div", { className: "wahl" }, ...knoepfe.map((k) => el("button", { on: { click: () => nimm(k) } }, K[k]))), rest,
      el("p", { className: "leise" }, "Gilt für alle Buchungen dieses Empfängers, auch künftige."), el("button", { on: { click: () => { uebersprungen.add(x.key); zuordnenseite(); } } }, "Überspringen")].filter(Boolean));
  }

  /* ---------- Bedienung ---------- */
  $("datei").addEventListener("change", async (e) => {
    const dateien = [...e.target.files], konto = $("konto").value.trim() || "Girokonto", spar = $("art").value === "spar", msg = [];
    if (istDemo) { state = leer(); istDemo = false; }
    let gelesen = false;
    for (const f of dateien) {
      try {
        const r = L.readStatement(L.decode(await f.arrayBuffer()), konto);
        if (!r.tx.length) throw new Error("keine Buchungen gefunden");
        // Ab hier liefert die Bank selbst. Ihre Texte lauten anders, darum zählt aus der Datei nur, was davor liegt.
        const ab = state.bankAb[konto], frisch = ab ? r.tx.filter((x) => x.d < ab) : r.tx;
        const m = L.mergeTx(state.tx, frisch), u = r.uebersprungen; gelesen = true;
        state.tx = m.tx; if (!ab) state.konten[konto] = { spar };
        msg.push(f.name + ": " + m.neu + " neue Buchungen" + (m.doppelt ? ", " + m.doppelt + " schon vorhanden" : "") +
          (frisch.length < r.tx.length ? ", " + (r.tx.length - frisch.length) + " ausgelassen, weil deine Bank sie ab " + datum(ab) + " selbst liefert" : "") +
          (u.waehrung ? ", " + u.waehrung + " in Fremdwährung ausgelassen" : "") + (u.offen ? ", " + u.offen + " offene oder stornierte ausgelassen" : "") +
          (u.unlesbar ? ", " + u.unlesbar + " Zeilen ohne Datum oder Betrag ausgelassen" : "") + ".");
      } catch (err) {
        msg.push(f.name + " konnte nicht gelesen werden: " + err.message + ". Ist es ein CSV-Export der Umsätze?");
      }
    }
    e.target.value = "";
    geaendert(); melde(msg.join("\n"));
    if (gelesen) gehZu("start");
  });
  $("demo").addEventListener("click", () => {
    state = leer(); state.tx = L.demo(jetzt(), true); state.konten.Beispielkonto = { spar: false }; state.staende.Beispielkonto = 98450;
    istDemo = true; melde("Das sind erfundene Beispieldaten. Unter „Mehr“ kannst du sie wieder schließen."); gehZu("start");
  });
  $("loeschen").addEventListener("click", () => {
    if (!istDemo) {
      if (!confirm("Alle Buchungen, Zuordnungen und gespeicherten Daten in diesem Browser löschen?")) return;
      localStorage.removeItem(SPEICHER); schloss = null;
    }
    const warDemo = istDemo;
    state = leer(); istDemo = false; kuerzen = {}; zahlung = null; $("pw-neu").hidden = true; zeichnen(); melde("");
    if (warDemo && window.App.nachDemo) window.App.nachDemo();
    else if (bankSpeicher) sichern();
  });
  $("s-stand").addEventListener("submit", (e) => {
    e.preventDefault();
    const c = L.parseAmount($("s-euro").value);
    if (c === null) return melde("Schreib den Kontostand bitte als Zahl, zum Beispiel 1.284,50.");
    const konten = Object.keys(state.konten).filter((k) => !state.konten[k].spar), k = konten.find((q) => state.standAm[q]) || konten.find((q) => typeof state.staende[q] !== "number");
    if (!k) return melde("Dafür fehlt ein Alltagskonto. Lies zuerst einen Kontoauszug ein.");
    state.staende[k] = c; state.standAm[k] = heute; standOffen = false; $("s-stand").reset(); melde(""); geaendert();
  });
  $("stand-neu").addEventListener("click", () => { standOffen = true; gehZu("start"); });
  $("zeitraum").addEventListener("change", monatsseite);
  const blaettern = (n) => () => { kalMonat = a.monate[a.monate.indexOf(kalMonat) + n]; kalTag = ""; $("suche").value = ""; nurMonat = true; anzahl = 50; buchungsseite(); };
  $("k-zurueck").addEventListener("click", blaettern(-1)); $("k-vor").addEventListener("click", blaettern(1));
  $("suche").addEventListener("input", () => { anzahl = 50; kalTag = ""; buchungsseite(); });
  $("kat-filter").addEventListener("change", () => { anzahl = 50; kalTag = ""; nurMonat = true; buchungsseite(); });
  $("b-alle").addEventListener("click", () => { $("suche").value = ""; $("kat-filter").value = ""; kalTag = ""; nurMonat = true; anzahl = 50; buchungsseite(); });
  $("mehr").addEventListener("click", () => { anzahl += 100; buchungsseite(); });
  $("z-zurueck").addEventListener("click", () => gehZu(zahlung ? zahlung.aus : "start"));
  $("budget-plus").addEventListener("click", () => {
    const e = Math.round(Number($("budget-euro").value) * 100);
    if (!(e > 0)) return $("budget-euro").focus();
    state.budget[$("budget-kat").value] = e; $("budget-euro").value = ""; geaendert();
  });
  // Die Bilder sind auf die Fensterbreite gezeichnet; nur bei geänderter Breite neu, denn am Handy ändert sich beim Scrollen die Höhe.
  let breite = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== breite && a && (ansicht === "start" || ansicht === "monat")) { breite = innerWidth; zeichnen(); } });

  $("speichern").addEventListener("click", () => { $("pw-neu").hidden = false; $("pw1").focus(); });
  $("pw-ab").addEventListener("click", () => { $("pw-neu").reset(); $("pw-neu").hidden = true; });
  $("pw-neu").addEventListener("submit", async (e) => {
    e.preventDefault();
    if ($("pw1").value !== $("pw2").value) return melde("Die beiden Passwörter sind nicht gleich.");
    const salz = crypto.getRandomValues(new Uint8Array(16));
    schloss = { salz, key: await schluessel($("pw1").value, salz) };
    $("pw-neu").reset(); $("pw-neu").hidden = true; $("speichern").hidden = true;
    melde("Verschlüsselt gespeichert. Änderungen werden ab jetzt automatisch mitgespeichert.");
    await sichern();
  });
  function gesperrt(ja) { $("entsperren").hidden = !ja; zeichnen(); }
  $("entsperren").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const g = JSON.parse(localStorage.getItem(SPEICHER)), salz = ub64(g.salz), key = await schluessel($("pw-auf").value, salz);
      const klar = await crypto.subtle.decrypt({ name: "AES-GCM", iv: ub64(g.iv) }, key, ub64(g.d));
      state = Object.assign(leer(), JSON.parse(new TextDecoder().decode(klar)));
      schloss = { salz, key }; $("entsperren").reset(); gesperrt(false); melde("");
    } catch (err) { melde("Das Passwort stimmt nicht."); $("pw-auf").select(); }
  });
  $("verwerfen").addEventListener("click", () => {
    if (!confirm("Ohne Passwort sind die gespeicherten Daten nicht lesbar. Löschen und neu anfangen?")) return;
    localStorage.removeItem(SPEICHER); gesperrt(false); melde("");
  });
  window.App = {
    el, melde,
    stand: () => (istDemo ? leer() : state),
    uebernehmen(neu, nurAnzeigen) { state = Object.assign(leer(), neu); istDemo = false; zeichnen(); if (!nurAnzeigen) sichern(); },
    sparkonto(konto, spar) { if (istDemo) return; state.konten[konto] = { spar }; geaendert(); },
    speicher(fn) { bankSpeicher = fn; $("entsperren").hidden = true; zeichnen(); },
  };
  ansicht = ANSICHTEN.includes(location.hash.slice(1)) && location.hash !== "#zahlung" ? location.hash.slice(1) : "start";
  gesperrt(!!localStorage.getItem(SPEICHER));
})();
