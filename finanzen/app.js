(function () {
  "use strict";
  const L = window.Logik, K = L.KATEGORIEN, $ = (id) => document.getElementById(id);
  const SPEICHER = "finanzen-verschluesselt";
  const leer = () => ({ tx: [], konten: {}, regeln: {}, fix: {}, budget: {}, staende: {} });
  let state = leer(), a = null, istDemo = false, schloss = null, anzahl = 50, kuerzen = {};

  const nf = new Intl.NumberFormat("de-AT", { style: "currency", currency: "EUR" });
  const nf0 = new Intl.NumberFormat("de-AT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  const eur = (c) => nf.format(c / 100), eur0 = (c) => nf0.format(Math.round(c / 100) || 0);
  const datum = (d) => d.slice(8) + "." + d.slice(5, 7) + "." + d.slice(0, 4);
  const monat = (m, kurz) => new Date(m + "-01T00:00:00Z").toLocaleDateString("de-AT", { month: kurz ? "short" : "long", year: kurz ? undefined : "numeric", timeZone: "UTC" });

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
  function melde(text) { $("hinweis").textContent = text || ""; $("hinweis").hidden = !text; }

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
  function katWahl(x, gewaehlt) {
    return el("select", { "aria-label": "Kategorie für " + (x.name || x.p || x.t), on: { change: (e) => { state.regeln[x.key] = e.target.value; geaendert(); } } },
      ...Object.entries(K).map(([k, n]) => el("option", { value: k, selected: k === gewaehlt }, k === "unklar" ? "Bitte wählen" : n)));
  }
  function geaendert() { zeichnen(); sichern(); }

  function zeichnen() {
    a = L.analyze(state);
    $("auswertung").hidden = !a;
    $("loeschen").hidden = !a; $("loeschen").textContent = istDemo ? "Beispieldaten schließen" : "Alle Daten löschen";
    $("speichern").hidden = !a || istDemo || !!schloss || !!bankSpeicher;
    $("demo").hidden = !!a;
    $("konten").replaceChildren(...Object.keys(state.konten).map((k) => el("option", { value: k })));
    if (!a) return;
    const alt = $("zeitraum").value;
    $("zeitraum").replaceChildren(el("option", { value: "" }, a.basis.length > 1 ? "Schnitt aus " + a.basis.length + " vollen Monaten" : "Voller Monat"),
      ...[...a.monate].reverse().map((m) => el("option", { value: m }, monat(m) + (a.volle.includes(m) ? "" : " (unvollständig)"))));
    $("zeitraum").value = a.monate.includes(alt) ? alt : "";
    const kf = $("kat-filter").value;
    $("kat-filter").replaceChildren(el("option", { value: "" }, "Alle"), ...Object.entries(K).map(([k, n]) => el("option", { value: k }, n)));
    $("kat-filter").value = kf;
    ueberblick(); verlauf(); budget(); kommend(); unklar(); fixkosten(); sparen(); buchungen();
  }

  const gewaehlt = () => ($("zeitraum").value ? [$("zeitraum").value] : a.basis);

  function ueberblick() {
    const schnitt = !$("zeitraum").value, s = L.summary(a, gewaehlt(), schnitt);
    const kachel = (name, wert, unter) => el("div", { className: "kachel" }, el("span", null, name), el("b", null, wert), el("span", null, unter));
    const anteil = (x) => (s.aus > 0 ? Math.round(x / s.aus * 100) + " % der Ausgaben" : "");
    const uebrig = s.ein - s.aus;
    $("kacheln").replaceChildren(
      kachel("Ausgaben" + (schnitt ? " pro Monat" : ""), eur0(s.aus), s.ein ? "bei " + eur0(s.ein) + " Einnahmen" : "keine Einnahmen erkannt"),
      kachel("Davon Fixkosten", eur0(s.fix), anteil(s.fix)),
      kachel("Davon variabel", eur0(s.variabel), anteil(s.variabel)),
      kachel(uebrig < 0 ? "Fehlbetrag" : "Bleibt übrig", eur0(Math.abs(uebrig)), s.gespart > 0 ? "davon " + eur0(s.gespart) + " weggelegt oder umgebucht" : "Einnahmen minus Ausgaben"),
      ...Object.entries(state.staende).filter(([, c]) => c !== null).map(([n, c]) => kachel("Kontostand", eur(c), n)));
    $("kat-unter").textContent = (schnitt ? "Schnitt pro Monat" : monat($("zeitraum").value)) + ". Tippe auf eine Kategorie, um die Buchungen zu sehen.";
    const kat = Object.entries(s.kat).filter(([, v]) => v >= 1).sort((x, y) => y[1] - x[1]), max = kat.length ? kat[0][1] : 1;
    $("kategorien").replaceChildren(...kat.map(([k, v]) => mitTip(el("button", { className: "balken", on: { click: () => {
      $("kat-filter").value = k; $("suche").value = ""; anzahl = 50; buchungen(); $("buchungen").scrollIntoView({ behavior: "smooth" });
    } } }, el("span", null, K[k]), el("span", { className: "spur" }, el("i", { style: { width: v / max * 100 + "%" } })), el("span", { className: "zahl" }, eur0(v))),
    K[k] + "\n" + eur(v) + " · " + Math.round(v / s.aus * 100) + " %")));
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

  function kommend() {
    const l = L.kommende(a, 31), selten = L.kommende(a, 400).filter((x) => x.monate > 1);
    const zeile = (x) => el("div", { className: "tipp" }, el("div", null, x.name, el("small", null, "um den " + datum(x.d) + (x.monate > 1 ? " · " + (x.vermutet ? "vermutlich " : "") + x.rhythmus : ""))), el("div", null, eur(x.c)));
    $("kommend-unter").textContent = l.length ? "In den 31 Tagen nach der letzten Buchung erwartet: " + eur(l.reduce((s, x) => s + x.c, 0)) + "." : "Sobald Fixkosten erkannt sind, siehst du hier, was als Nächstes abgebucht wird.";
    $("kommend").replaceChildren(...l.map(zeile), ...(selten.length ? [
      el("h3", null, "Jährliche und andere seltene Zahlungen"),
      el("p", { className: "leise" }, "Leg dafür " + eur(selten.reduce((s, x) => s + x.proMonat, 0)) + " im Monat zurück, dann trifft dich keine unerwartet."), ...selten.map(zeile)] : []));
  }

  function rhythmusWahl(x, wert) {
    return el("select", { "aria-label": "Rhythmus von " + (x.name || x.p || x.t), on: { change: (e) => { state.fix[x.key] = e.target.value || false; geaendert(); } } },
      ...[["", "nicht fix"], ...L.RHYTHMEN.map((r) => [r.name, r.name])].map(([v, n]) => el("option", { value: v, selected: v === wert }, n)));
  }

  function unklar() {
    const u = L.unknowns(a);
    $("unklar-karte").hidden = !u.length;
    $("unklar").replaceChildren(tabelle(["Empfänger", "#Anzahl", "#Summe", "Kategorie"], u.map((x) =>
      el("tr", null, td([x.name || "Ohne Text", el("small", null, "zuletzt " + datum(x.zuletzt) + (x.beispiel && x.beispiel !== x.name ? " · " + x.beispiel.slice(0, 90) : ""))], "name"),
        td(String(x.anzahl), "zahl"), td(eur(x.summe), "zahl"), td(katWahl(x, "unklar"))))));
  }

  function fixkosten() {
    const sum = a.fix.filter((f) => f.aktiv).reduce((s, f) => s + f.proMonat, 0);
    const zeilen = a.fix.map((f) => el("tr", { className: f.aktiv ? "" : "alt" },
      td([f.name, el("small", null, K[f.k] + (f.aktiv ? "" : " · zuletzt " + datum(f.zuletzt) + ", vermutlich beendet") + (f.vermutet ? " · bisher einmal abgebucht, Rhythmus vermutet" : ""))], "name"),
      td(rhythmusWahl(f, f.rhythmus)), td(eur(f.betrag), "zahl"), td(f.aktiv ? eur(f.proMonat) : "–", "zahl")));
    zeilen.push(el("tr", null, td(el("strong", null, "Laufende Fixkosten")), td(""), td(""), td(el("strong", null, eur(sum)), "zahl")));
    $("fix").replaceChildren(a.fix.length ? tabelle(["Zahlung", "Rhythmus", "#Betrag", "#Pro Monat"], zeilen)
      : el("p", null, "Noch keine regelmäßigen Zahlungen erkannt. Dafür braucht die App Umsätze aus mindestens zwei bis drei Monaten."));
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

  function buchungen() {
    const q = L.norm($("suche").value), k = $("kat-filter").value, z = $("zeitraum").value;
    const l = a.list.filter((x) => (!z || x.d.startsWith(z)) && (!k || x.k === k) && (!q || L.norm(x.p + " " + x.t).includes(q)));
    $("buch-info").textContent = l.length + " Buchungen" + (z ? " im " + monat(z) : "") + ", Summe " + eur(l.reduce((s, x) => s + x.c, 0));
    $("buch").replaceChildren(tabelle(["Datum", "Buchung", "#Betrag", "Kategorie", "Fixkosten"], l.slice(0, anzahl).map((x) => {
      const spar = state.konten[x.a] && state.konten[x.a].spar;
      return el("tr", null, td(datum(x.d)), td([x.p || x.t.slice(0, 120), el("small", null, [x.p ? x.t.slice(0, 120) : "", x.a].filter(Boolean).join(" · "))], "name"), td(eur(x.c), "zahl"),
        td(spar ? K.umbuchung : katWahl(x, x.k)),
        td(x.c < 0 && !spar && !L.KEINE_AUSGABE.has(x.k) ? rhythmusWahl(x, x.fix) : ""));
    })));
    $("mehr").hidden = l.length <= anzahl;
  }

  /* ---------- Bedienung ---------- */
  $("datei").addEventListener("change", async (e) => {
    const dateien = [...e.target.files], konto = $("konto").value.trim() || "Girokonto", spar = $("art").value === "spar", msg = [];
    if (istDemo) { state = leer(); istDemo = false; }
    for (const f of dateien) {
      try {
        const r = L.readStatement(L.decode(await f.arrayBuffer()), konto);
        if (!r.tx.length) throw new Error("keine Buchungen gefunden");
        const m = L.mergeTx(state.tx, r.tx), u = r.uebersprungen;
        state.tx = m.tx; state.konten[konto] = { spar };
        msg.push(f.name + ": " + m.neu + " neue Buchungen" + (m.doppelt ? ", " + m.doppelt + " schon vorhanden" : "") +
          (u.waehrung ? ", " + u.waehrung + " in Fremdwährung ausgelassen" : "") + (u.offen ? ", " + u.offen + " offene oder stornierte ausgelassen" : "") +
          (u.unlesbar ? ", " + u.unlesbar + " Zeilen ohne Datum oder Betrag ausgelassen" : "") + ".");
      } catch (err) {
        msg.push(f.name + " konnte nicht gelesen werden: " + err.message + ". Ist es ein CSV-Export der Umsätze?");
      }
    }
    e.target.value = "";
    geaendert(); melde(msg.join("\n"));
  });
  $("demo").addEventListener("click", () => {
    state = leer(); state.tx = L.demo(new Date().toISOString().slice(0, 10)); state.konten.Beispielkonto = { spar: false };
    istDemo = true; zeichnen(); melde("Das sind erfundene Beispieldaten. Sobald du eine eigene CSV-Datei einliest, verschwinden sie.");
  });
  $("loeschen").addEventListener("click", () => {
    if (!istDemo) {
      if (!confirm("Alle Buchungen, Zuordnungen und gespeicherten Daten in diesem Browser löschen?")) return;
      localStorage.removeItem(SPEICHER); schloss = null;
    }
    const warDemo = istDemo;
    state = leer(); istDemo = false; kuerzen = {}; $("pw-neu").hidden = true; zeichnen(); melde("");
    if (bankSpeicher && !warDemo) sichern();
  });
  $("zeitraum").addEventListener("change", () => { anzahl = 50; ueberblick(); budget(); buchungen(); });
  for (const id of ["suche", "kat-filter"]) $(id).addEventListener("input", () => { anzahl = 50; buchungen(); });
  $("budget-plus").addEventListener("click", () => {
    const e = Math.round(Number($("budget-euro").value) * 100);
    if (!(e > 0)) return $("budget-euro").focus();
    state.budget[$("budget-kat").value] = e; $("budget-euro").value = ""; geaendert();
  });
  $("mehr").addEventListener("click", () => { anzahl += 100; buchungen(); });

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
  function gesperrt(ja) { $("entsperren").hidden = !ja; $("import").hidden = ja; }
  $("entsperren").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const g = JSON.parse(localStorage.getItem(SPEICHER)), salz = ub64(g.salz), key = await schluessel($("pw-auf").value, salz);
      const klar = await crypto.subtle.decrypt({ name: "AES-GCM", iv: ub64(g.iv) }, key, ub64(g.d));
      state = Object.assign(leer(), JSON.parse(new TextDecoder().decode(klar)));
      schloss = { salz, key }; $("entsperren").reset(); gesperrt(false); melde(""); zeichnen();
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
    speicher(fn) { bankSpeicher = fn; $("entsperren").hidden = true; $("import").hidden = true; },
  };
  gesperrt(!!localStorage.getItem(SPEICHER));
})();
