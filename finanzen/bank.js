/* Bankanbindung. Nur aktiv, wenn die Seite vom eigenen Programm (bank/server.js) kommt. */
(function () {
  "use strict";
  if (document.documentElement.dataset.bank !== "ja") return;
  const L = window.Logik, app = window.App, $ = (id) => document.getElementById(id), el = app.el;
  let info = null, liste = [], laeuft = false, version = null;

  async function ruf(weg, inhalt) {
    let r;
    try {
      r = await fetch("/api/" + weg, { method: inhalt ? "POST" : "GET", headers: { "X-Finanzen": "1", "Content-Type": "application/json" }, body: inhalt ? JSON.stringify(inhalt) : undefined });
    } catch (e) { throw new Error("Das Programm auf deinem Computer läuft nicht mehr. Starte es bitte neu."); }
    const j = await r.json();
    if (!r.ok) throw Object.assign(new Error(j.fehler), { code: j.code });
    return j;
  }
  // Sperrt den Knopf während der Anfrage und zeigt Fehler an.
  const mit = (knopf, fn) => async (e) => {
    if (e) e.preventDefault();
    knopf.disabled = true; app.melde("");
    try { await fn(); } catch (err) { app.melde(err.message); }
    knopf.disabled = false;
  };

  function zeige() {
    $("bank").hidden = false;
    $("b-einrichten").hidden = info.eingerichtet;
    $("b-verbinden").hidden = !info.eingerichtet;
    $("b-abrufen").hidden = !info.banken.length;
    $("b-zurueck").textContent = info.zurueck;
    $("b-neu").open = !info.banken.length;
    const erstes = info.banken.flatMap((b) => b.konten).find((k) => !alsSpar(k));
    // Alte Auszüge gehören zum selben Konto, sonst wären es zwei.
    if (erstes && $("konto").value === "Girokonto") $("konto").value = erstes.konto;
    const st = app.stand();
    $("b-stand").textContent = st.abgerufen ? "Zuletzt abgerufen: " + new Date(st.abgerufen).toLocaleString("de-AT", { dateStyle: "short", timeStyle: "short" }) : "";
    $("b-liste").replaceChildren(...info.banken.map((b) => {
      const tage = b.gueltigBis ? Math.floor((Date.parse(b.gueltigBis) - Date.now()) / 864e5) : null;
      const weg = el("button", null, "Trennen");
      weg.addEventListener("click", mit(weg, async () => { if (!confirm("Verbindung zu " + b.name + " trennen? Bereits abgerufene Buchungen bleiben erhalten.")) return; info = await ruf("trennen", { id: b.id }); for (const k of b.konten) delete st.staende[k.konto]; app.uebernehmen(st); zeige(); }));
      return el("div", { className: "tipp" }, el("div", null, el("strong", null, b.name),
        el("p", { className: "leise" }, tage === null ? "" : tage < 0 ? "Freigabe abgelaufen. Bitte unten neu verbinden." : "Freigabe gilt noch " + tage + " Tage."),
        ...b.konten.map((k) => {
          const spar = st.konten[k.konto] ? st.konten[k.konto].spar : alsSpar(k);
          return el("label", { className: "haken" }, el("input", { type: "checkbox", checked: spar, on: { change: (e) => { app.sparkonto(k.konto, e.target.checked); } } }), k.konto + " nur als Sparkonto behandeln (Ausgaben nicht auswerten)");
        })), el("div", null, weg));
    }));
  }

  // Manche Banken melden auch ein normales Konto als Sparkonto. Das einzige Konto wird immer ausgewertet.
  const alsSpar = (k) => k.spar && info.banken.some((b) => b.konten.some((x) => !x.spar));

  async function abrufen() {
    if (laeuft) return;
    laeuft = true; $("b-abrufen").disabled = true; $("b-abrufen").textContent = "Umsätze werden geholt …";
    try {
      const st = app.stand(), von = {};
      for (const x of st.tx) if (!von[x.a] || x.d > von[x.a]) von[x.a] = x.d;
      // Zwei Wochen überlappend, weil Banken manche Umsätze nachträglich buchen.
      for (const k in von) von[k] = new Date(Math.max(Date.parse(von[k]) - 14 * 864e5, Date.now() - 365 * 864e5)).toISOString().slice(0, 10);
      const r = await ruf("abrufen", { von });
      let neu = 0, fremd = 0;
      for (const k of r.konten) {
        const b = L.ausBank(k.umsaetze, k.konto), m = L.ersetzeTx(st.tx, b.tx, k.konto, k.von);
        st.tx = m.tx; neu += m.neu; fremd += b.fremdwaehrung;
        // Ab dem ersten Tag, den die Bank liefert, zählen ihre Umsätze; ältere dürfen aus Kontoauszügen kommen.
        for (const x of b.tx) if (!st.bankAb[k.konto] || x.d < st.bankAb[k.konto]) st.bankAb[k.konto] = x.d;
        if (k.stand !== null) { st.staende[k.konto] = k.stand; delete st.standAm[k.konto]; }
        if (!st.konten[k.konto]) st.konten[k.konto] = { spar: alsSpar(k) };
      }
      if (r.konten.length) st.abgerufen = new Date().toISOString();
      app.uebernehmen(st);
      app.melde([neu + (neu === 1 ? " neue Buchung." : " neue Buchungen.") + (fremd ? " " + fremd + " in Fremdwährung ausgelassen." : ""), ...r.fehler].join("\n"));
    } catch (e) { app.melde(e.message); }
    laeuft = false; $("b-abrufen").disabled = false; $("b-abrufen").textContent = "Jetzt aktualisieren";
    zeige();
  }

  function banknamen() {
    const q = L.norm($("b-suche").value), t = liste.filter((b) => L.norm(b.name).includes(q));
    $("b-bank").replaceChildren(...(t.length ? t.map((b) => el("option", { value: b.name }, b.name)) : [el("option", { value: "" }, "Keine Bank gefunden")]));
  }
  async function ladeListe() {
    $("b-bank").replaceChildren(el("option", { value: "" }, "Wird geladen …"));
    try { liste = (await ruf("bankliste", { land: $("b-land").value })).banken; }
    catch (e) { liste = []; app.melde(e.message); }
    // Sparkassen zuerst; dahinter alphabetisch.
    const s = (b) => (/sparkasse|erste bank/i.test(b.name) ? 0 : 1);
    liste.sort((x, y) => s(x) - s(y) || x.name.localeCompare(y.name, "de"));
    banknamen();
  }

  app.nachDemo = () => neuLaden().catch((e) => app.melde(e.message));

  const senden = (f) => f.querySelector("button.haupt");
  $("b-einrichten").addEventListener("submit", mit(senden($("b-einrichten")), async () => {
    info = await ruf("einrichten", { appId: $("b-id").value, pem: await $("b-pem").files[0].text() });
    $("b-einrichten").reset(); zeige(); await ladeListe();
  }));
  $("b-land").addEventListener("change", ladeListe);
  $("b-suche").addEventListener("input", banknamen);
  $("b-los").addEventListener("click", mit($("b-los"), async () => {
    const b = liste.find((x) => x.name === $("b-bank").value);
    if (!b) throw new Error("Wähle zuerst deine Bank aus.");
    $("b-link").href = (await ruf("verbinden", b)).url;
    $("b-link").textContent = "Bei " + b.name + " anmelden";
    $("b-schritt2").hidden = false; $("b-link").focus();
  }));
  $("b-schritt2").addEventListener("submit", mit(senden($("b-schritt2")), async () => {
    info = await ruf("bestaetigen", { adresse: $("b-adresse").value });
    $("b-schritt2").reset(); $("b-schritt2").hidden = true; zeige(); await abrufen();
  }));
  $("b-abrufen").addEventListener("click", abrufen);

  async function neuLaden() {
    info = await ruf("status"); version = info.version;
    if (info.daten) app.uebernehmen(info.daten, true);
    zeige();
  }
  app.speicher(async (st) => {
    try { version = (await ruf("daten", { ...st, version })).version; }
    catch (e) {
      if (e.code !== "konflikt") throw e;
      await neuLaden();
      throw new Error(e.message + " Du siehst jetzt den neuesten Stand. Wiederhole bitte deine letzte Änderung.");
    }
  });
  // Beim Zurückkehren zur App den Stand des anderen Geräts übernehmen.
  document.addEventListener("visibilitychange", async () => {
    if (document.hidden || laeuft || !info) return;
    try { if ((await ruf("status")).version !== version) await neuLaden(); } catch (e) { app.melde(e.message); }
  });
  (async () => {
    try {
      await neuLaden();
      if (info.eingerichtet) ladeListe();
      const alt = app.stand().abgerufen;
      if (info.banken.length && (!alt || Date.now() - Date.parse(alt) > 8 * 36e5)) await abrufen();
    } catch (e) { app.melde(e.message); }
  })();
})();
