# fabs2901.github.io

## Meine Ausgaben

Holt Umsätze über Enable Banking (nur lesend) und wertet sie auf dem eigenen Computer aus.

1. [Node.js](https://nodejs.org) installieren (ab Version 18).
2. `start-windows.bat` oder `start-mac.command` doppelklicken. Unter Linux: `node bank/server.js`
3. Im Browser den Schritten unter „Deine Bank“ folgen.

Zugang und Buchungen liegen unverschlüsselt im Benutzerordner unter `.finanzen-app`, lesbar nur für das eigene Benutzerkonto. Sie gehören nie in dieses öffentliche Repository.

Tests: `node --test tests/logik.test.js`
