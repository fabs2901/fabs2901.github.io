#!/usr/bin/env node
/* Läuft nur auf dem eigenen Computer: holt Umsätze über Enable Banking (PSD2, nur lesend) und zeigt die App an.
   Schlüssel und Kontodaten liegen in ~/.finanzen-app und nie im Repository. Keine Abhängigkeiten, Node ab 18. */
"use strict";
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os"), crypto = require("crypto");
const { spawn } = require("child_process");

const PORT = 8734;
const API = process.env.FINANZEN_API || "https://api.enablebanking.com";
const ORDNER = process.env.FINANZEN_ORDNER || path.join(os.homedir(), ".finanzen-app");
const APP = path.join(__dirname, "..", "finanzen");
// Enable Banking verlangt https. Hier antwortet niemand per https: man kopiert die Adresse aus der Browserzeile in die App.
const ZURUECK = "https://localhost:" + PORT + "/zurueck";
const DATEIEN = { "/": ["index.html", "text/html"], "/stil.css": ["stil.css", "text/css"], "/app.js": ["app.js", "text/javascript"], "/bank.js": ["bank.js", "text/javascript"], "/logik.js": ["logik.js", "text/javascript"],
  "/manifest.json": ["manifest.json", "application/manifest+json"], "/schrift.woff2": ["schrift.woff2", "font/woff2"], "/icon.png": ["icon.png", "image/png"] };

class Fehler extends Error { constructor(text, code) { super(text); this.code = code; } }

/* ---------- Ablage ---------- */
fs.mkdirSync(ORDNER, { recursive: true, mode: 0o700 });
const lies = (name, sonst) => {
  let s;
  try { s = fs.readFileSync(path.join(ORDNER, name), "utf8"); }
  catch (e) { if (e.code === "ENOENT") return sonst; throw e; }
  return JSON.parse(s);
};
function schreib(name, wert) {
  const ziel = path.join(ORDNER, name);
  fs.writeFileSync(ziel + ".neu", JSON.stringify(wert), { mode: 0o600 });
  fs.renameSync(ziel + ".neu", ziel);
}
let zugang = lies("zugang.json", null);   // { appId, pem }
let banken = lies("banken.json", []);     // [{ id, name, land, gueltigBis, konten: [{ uid, konto, spar }] }]
let version = crypto.randomUUID();         // ändert sich mit jedem Speichern der Buchungen
let offen = null;                          // laufende Bankfreigabe { state, name, land }

/* ---------- Enable Banking ---------- */
function jwt(z) {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"), jetzt = Math.floor(Date.now() / 1000);
  const s = b({ typ: "JWT", alg: "RS256", kid: z.appId }) + "." + b({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat: jetzt, exp: jetzt + 3600 });
  return s + "." + crypto.createSign("RSA-SHA256").update(s).sign(z.pem).toString("base64url");
}
async function eb(methode, pfad, inhalt, z = zugang) {
  if (!z) throw new Fehler("Die Verbindung zu Enable Banking ist noch nicht eingerichtet.");
  let r;
  try {
    r = await fetch(API + pfad, { method: methode, signal: AbortSignal.timeout(90000),
      headers: { Authorization: "Bearer " + jwt(z), Accept: "application/json", ...(inhalt ? { "Content-Type": "application/json" } : {}) },
      body: inhalt ? JSON.stringify(inhalt) : undefined });
  } catch (e) { throw new Fehler("Enable Banking ist gerade nicht erreichbar. Prüfe deine Internetverbindung."); }
  const text = await r.text();
  let j = {};
  try { j = text ? JSON.parse(text) : {}; } catch (e) { /* Fehlerseite ohne JSON */ }
  if (r.ok) return j;
  const code = typeof j.error === "string" ? j.error : "", meldung = String(j.message || r.status).slice(0, 300);
  if (r.status === 429 || code === "ASPSP_RATE_LIMIT_EXCEEDED") throw new Fehler("Die Bank erlaubt nur wenige Abrufe am Tag. Versuch es später oder morgen wieder.", "limit");
  if (/^(EXPIRED|CLOSED|REVOKED)_SESSION$|^SESSION_DOES_NOT_EXIST$/.test(code)) throw new Fehler("Die Freigabe ist abgelaufen. Verbinde die Bank bitte neu.", "abgelaufen");
  if (r.status === 403 && /not active/i.test(meldung)) throw new Fehler("Deine Anwendung ist bei Enable Banking noch nicht aktiv. Klick dort auf „Activate by linking accounts“ und verknüpfe dein Konto.");
  if (r.status === 401) throw new Fehler("Enable Banking lehnt den Zugang ab. Passen Anwendungs-ID und Schlüsseldatei zusammen?");
  throw new Fehler("Enable Banking meldet einen Fehler: " + meldung);
}

async function umsaetze(uid, von) {
  const alle = [], q = new URLSearchParams({ date_from: von });
  // Weit zurückliegende Zeiträume lehnen manche Banken ab; "longest" liefert dann so viel wie möglich.
  if (Date.now() - Date.parse(von) > 80 * 864e5) q.set("strategy", "longest");
  for (let i = 0; i < 200; i++) {
    const r = await eb("GET", "/accounts/" + encodeURIComponent(uid) + "/transactions?" + q);
    alle.push(...(r.transactions || []));
    // Auch leere Seiten können eine Fortsetzung haben.
    if (!r.continuation_key) return alle;
    if (r.continuation_key === q.get("continuation_key")) break;
    q.set("continuation_key", r.continuation_key);
  }
  throw new Fehler("Die Bank hat die Umsätze nicht vollständig geliefert. Versuch es später noch einmal.");
}

// Gebuchter Stand vor verfügbarem Betrag, denn der enthält oft den Überziehungsrahmen.
function kontostand(liste) {
  const euro = (liste || []).filter((b) => b.balance_amount && b.balance_amount.currency === "EUR");
  for (const typ of ["CLBD", "ITBD", "XPCD", "CLAV", "ITAV"]) {
    const b = euro.find((x) => x.balance_type === typ);
    if (b && Number.isFinite(Number(b.balance_amount.amount))) return Math.round(Number(b.balance_amount.amount) * 100);
  }
  return null;
}

/* ---------- Schnittstelle für die App ---------- */
const status = () => ({ eingerichtet: !!zugang, zurueck: ZURUECK, banken });
const wege = {
  "GET /api/status": async () => ({ ...status(), daten: lies("daten.json", null), version }),
  "POST /api/daten": async (b) => { if (!b || !Array.isArray(b.tx)) throw new Fehler("Ungültige Daten."); 
    // PC und Handy können gleichzeitig offen sein: ein veralteter Stand darf keinen neueren überschreiben.
    if (b.version !== version) throw new Fehler("Die Daten wurden inzwischen auf einem anderen Gerät geändert.", "konflikt");
    const { version: _, ...daten } = b;
    schreib("daten.json", daten); version = crypto.randomUUID();
    return { version };
  },
  "POST /api/einrichten": async (b) => {
    const z = { appId: String(b.appId || "").trim(), pem: String(b.pem || "") };
    try { crypto.createPrivateKey(z.pem); } catch (e) { throw new Fehler("Das ist keine gültige Schlüsseldatei. Gesucht ist die .pem-Datei, die Enable Banking heruntergeladen hat."); }
    const a = await eb("GET", "/application", null, z);
    if (Array.isArray(a.redirect_urls) && !a.redirect_urls.includes(ZURUECK)) throw new Fehler("Trag bei Enable Banking als Redirect URL genau das ein: " + ZURUECK);
    zugang = z; schreib("zugang.json", z);
    return status();
  },
  "POST /api/bankliste": async (b) => {
    const land = b.land === "DE" ? "DE" : "AT", r = await eb("GET", "/aspsps?country=" + land);
    return { banken: (r.aspsps || []).filter((x) => !x.psu_types || x.psu_types.includes("personal")).map((x) => ({ name: x.name, land: x.country, dauer: x.maximum_consent_validity })) };
  },
  "POST /api/verbinden": async (b) => {
    const tag = 86400, dauer = Math.min(Number(b.dauer) > 0 ? Number(b.dauer) : 90 * tag, 180 * tag);
    const state = crypto.randomUUID();
    const r = await eb("POST", "/auth", {
      access: { valid_until: new Date(Date.now() + (dauer - 60) * 1000).toISOString() },
      aspsp: { name: String(b.name), country: b.land === "DE" ? "DE" : "AT" }, state, redirect_url: ZURUECK, psu_type: "personal" });
    if (!/^https:\/\//.test(r.url || "")) throw new Fehler("Enable Banking hat keine Adresse für die Anmeldung geliefert.");
    offen = { state, name: String(b.name), land: b.land };
    return { url: r.url };
  },
  "POST /api/bestaetigen": async (b) => {
    let u;
    try { u = new URL(String(b.adresse).trim()); } catch (e) { throw new Fehler("Kopiere bitte die ganze Adresse. Sie beginnt mit " + ZURUECK); }
    const p = u.searchParams;
    if (!offen || p.get("state") !== offen.state) throw new Fehler("Diese Adresse gehört nicht zur laufenden Anmeldung. Starte die Verbindung bitte neu.");
    if (p.get("error")) throw new Fehler("Die Bank hat die Freigabe nicht erteilt: " + (p.get("error_description") || p.get("error")).slice(0, 200));
    if (!p.get("code")) throw new Fehler("In der Adresse fehlt der Freigabecode. Kopiere bitte die ganze Adresse.");
    const s = await eb("POST", "/sessions", { code: p.get("code") });
    const namen = new Set();
    const konten = (s.accounts || []).filter((a) => a.uid).map((a) => {
      const nr = (a.account_id && (a.account_id.iban || (a.account_id.other && a.account_id.other.identification))) || a.identification_hash || a.uid;
      let konto = offen.name + " " + (a.product || a.name || "Konto") + " …" + String(nr).slice(-4);
      while (namen.has(konto)) konto += "′";
      namen.add(konto);
      return { uid: a.uid, konto, spar: a.cash_account_type === "SVGS" };
    });
    if (!konten.length) throw new Fehler("Die Bank hat kein Konto freigegeben. Ist es bei Enable Banking unter „Linked accounts“ verknüpft?");
    // Erneuerte Freigabe ersetzt die alte für dieselben Konten.
    banken = banken.map((x) => ({ ...x, konten: x.konten.filter((k) => !namen.has(k.konto)) })).filter((x) => x.konten.length);
    banken.push({ id: s.session_id, name: offen.name, land: offen.land, gueltigBis: (s.access && s.access.valid_until) || null, konten });
    schreib("banken.json", banken); offen = null;
    return status();
  },
  "POST /api/abrufen": async (b) => {
    const konten = [], fehler = [];
    for (const bank of banken) for (const k of bank.konten) {
      const von = /^\d{4}-\d{2}-\d{2}$/.test((b.von || {})[k.konto]) ? b.von[k.konto] : new Date(Date.now() - 760 * 864e5).toISOString().slice(0, 10);
      try {
        const u = await umsaetze(k.uid, von);
        // Der Kontostand ist ein Extra: fehlt er, bleiben die Umsätze trotzdem brauchbar.
        let stand = null;
        try { stand = kontostand((await eb("GET", "/accounts/" + encodeURIComponent(k.uid) + "/balances")).balances); } catch (e) { if (!(e instanceof Fehler)) throw e; }
        konten.push({ konto: k.konto, spar: k.spar, von, umsaetze: u, stand });
      } catch (e) { if (!(e instanceof Fehler)) throw e; fehler.push(k.konto + ": " + e.message); }
    }
    return { konten, fehler };
  },
  "POST /api/trennen": async (b) => {
    const x = banken.find((y) => y.id === b.id);
    if (!x) throw new Fehler("Diese Verbindung gibt es nicht mehr.");
    try { await eb("DELETE", "/sessions/" + encodeURIComponent(x.id)); } catch (e) { if (e.code !== "abgelaufen") throw e; }
    banken = banken.filter((y) => y !== x); schreib("banken.json", banken);
    return status();
  },
};

const server = http.createServer(async (req, res) => {
  const antwort = (code, typ, inhalt) => { res.writeHead(code, { "Content-Type": typ + (/^(font|image)/.test(typ) ? "" : "; charset=utf-8"), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY" }); res.end(inhalt); };
  const json = (code, o) => antwort(code, "application/json", JSON.stringify(o));
  // Nur die eigene Seite darf zugreifen: Host-Prüfung gegen DNS-Rebinding, eigener Header gegen fremde Webseiten.
  // Vom Handy kommt die Anfrage über "tailscale serve". Das setzt den Login-Header selbst und entfernt gefälschte;
  // bei öffentlichem Zugriff (Funnel) fehlt er, dann bleibt die Tür zu.
  const lokal = ["localhost:" + PORT, "127.0.0.1:" + PORT].includes(req.headers.host);
  const tailnet = /^[a-z0-9.-]+\.ts\.net$/i.test(req.headers.host || "") && !!req.headers["tailscale-user-login"];
  if (!lokal && !tailnet) return antwort(403, "text/plain", "Nicht erlaubt");
  const pfad = req.url.split("?")[0];
  if (!pfad.startsWith("/api/")) {
    const d = req.method === "GET" && DATEIEN[pfad];
    if (!d) return antwort(404, "text/plain", "Nicht gefunden");
    let s = fs.readFileSync(path.join(APP, d[0]));
    if (pfad === "/") s = s.toString("utf8").replaceAll("connect-src 'none'", "connect-src 'self'").replace("<html ", '<html data-bank="ja" ');
    return antwort(200, d[1], s);
  }
  if (req.headers["x-finanzen"] !== "1") return json(403, { fehler: "Nicht erlaubt" });
  const weg = wege[req.method + " " + pfad];
  if (!weg) return json(404, { fehler: "Nicht gefunden" });
  try {
    const teile = []; let n = 0;
    for await (const t of req) { n += t.length; if (n > 50e6) throw new Fehler("Zu viele Daten."); teile.push(t); }
    json(200, await weg(n ? JSON.parse(Buffer.concat(teile).toString("utf8")) : {}));
  } catch (e) {
    if (!(e instanceof Fehler)) console.error(e);
    json(400, { fehler: e instanceof Fehler ? e.message : "Unerwarteter Fehler. Details stehen im Fenster des Programms.", code: e.code });
  }
});
server.on("error", (e) => { console.error(e.code === "EADDRINUSE" ? "Das Programm läuft schon: http://localhost:" + PORT : e.message); process.exit(1); });
server.listen(PORT, "127.0.0.1", () => {
  const url = "http://localhost:" + PORT;
  console.log("Meine Ausgaben: " + url + "\nZum Beenden dieses Fenster schließen.");
  if (process.env.FINANZEN_OHNE_BROWSER) return;
  const [cmd, args] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
});
