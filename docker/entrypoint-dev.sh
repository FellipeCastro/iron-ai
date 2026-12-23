#!/bin/sh
# Entrypoint dos containers de desenvolvimento (app, migrate, trigger).
#
# O node_modules vive num volume nomeado, criado a partir da imagem. Quando o package-lock.json montado muda
# (git pull, npm install no host), as dependências do volume ficam velhas: aqui elas são reinstaladas antes do
# comando. O hash do último lock instalado fica no próprio volume.
#
# Só o serviço `migrate` costuma chegar aqui com o lock novo: `app` e `trigger` esperam ele terminar
# (depends_on), então dois `npm ci` não rodam ao mesmo tempo no mesmo volume.
set -eu

STAMP=/app/node_modules/.package-lock.sha256
current=$(sha256sum /app/package-lock.json | cut -d' ' -f1)
installed=$(cat "$STAMP" 2>/dev/null || true)

if [ "$installed" != "$current" ]; then
  echo "[entrypoint] package-lock.json mudou: rodando npm ci no volume de node_modules..."
  npm ci --no-audit --no-fund
  echo "$current" > "$STAMP"
fi

exec "$@"
