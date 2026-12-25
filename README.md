# fabs2901.github.io

## Meine Ausgaben

Holt Umsätze über Enable Banking (nur lesend) und wertet sie auf dem eigenen Computer aus: was bis zum nächsten Gehalt pro Tag frei ist, wohin das Geld geht, welche jährlichen Zahlungen kommen und was über die Jahre teurer geworden ist.

1. [Node.js](https://nodejs.org) installieren (ab Version 18).
2. `start-windows.bat` oder `start-mac.command` doppelklicken. Unter Linux: `node bank/server.js`
3. Im Browser den Schritten unter „Deine Bank“ folgen.

Banken liefern oft nur einen begrenzten Zeitraum. Ältere Jahre lassen sich unter „Mehr“ als CSV-Kontoauszug dazulesen. Gleicher Kontoname wie bei der Bankverbindung, dann zählt aus der Datei nur, was die Bank nicht selbst liefert.

### Am Handy (Windows-PC)

1. [Tailscale](https://tailscale.com/download) auf PC und Handy installieren und mit demselben Konto anmelden.
2. App am PC starten, dann `handy-einrichten.bat` doppelklicken.
3. Die angezeigte Adresse (`https://….ts.net`) am Handy öffnen und zum Startbildschirm hinzufügen.

Der PC muss dafür eingeschaltet sein. Nicht `tailscale funnel` verwenden: Das wäre öffentlich, die App weist solche Zugriffe ab.
Rückgängig: `tailscale serve reset` und `meine-ausgaben.bat` aus dem Autostart-Ordner löschen.

Zugang und Buchungen liegen unverschlüsselt im Benutzerordner unter `.finanzen-app`, lesbar nur für das eigene Benutzerkonto. Sie gehören nie in dieses öffentliche Repository.

Schrift: Plus Jakarta Sans, Lizenz in `finanzen/schrift-lizenz.txt`.

Tests: `node --test tests/logik.test.js`
