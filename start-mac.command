#!/bin/sh
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "Bitte zuerst Node.js installieren: https://nodejs.org"; exit 1; }
exec node bank/server.js
