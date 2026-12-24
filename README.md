# fabs2901.github.io

## Meine Ausgaben

Holt Umsätze über Enable Banking (nur lesend) und wertet sie auf dem eigenen Computer aus.

1. [Node.js](https://nodejs.org) installieren (ab Version 18).
2. `start-windows.bat` oder `start-mac.command` doppelklicken. Unter Linux: `node bank/server.js`
3. Im Browser den Schritten unter „Deine Bank“ folgen.

### Am Handy (Windows-PC)

1. [Tailscale](https://tailscale.com/download) auf PC und Handy installieren und mit demselben Konto anmelden.
2. App am PC starten, dann `handy-einrichten.bat` doppelklicken.
3. Die angezeigte Adresse (`https://….ts.net`) am Handy öffnen und zum Startbildschirm hinzufügen.

Der PC muss dafür eingeschaltet sein. Nicht `tailscale funnel` verwenden: Das wäre öffentlich, die App weist solche Zugriffe ab.
Rückgängig: `tailscale serve reset` und `meine-ausgaben.bat` aus dem Autostart-Ordner löschen.

Zugang und Buchungen liegen unverschlüsselt im Benutzerordner unter `.finanzen-app`, lesbar nur für das eigene Benutzerkonto. Sie gehören nie in dieses öffentliche Repository.

Tests: `node --test tests/logik.test.js`
