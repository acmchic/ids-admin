#!/usr/bin/env bash
# Builds next to the running release, so admin is only offline while it restarts.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

start_admin() {
  pm2 delete admin >/dev/null 2>&1 || true
  pm2 start npm --name admin -- start
}

# Installing is slow and only needed when the dependency files changed.
if [ ! -f node_modules/.package-lock.json ] || [ package.json -nt node_modules/.package-lock.json ] \
  || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  npm install --no-audit --no-fund
fi
npx prisma generate

rm -rf .next.candidate
NEXT_DIST_DIR=.next.candidate npm run build
[ -f .next.candidate/BUILD_ID ] || { echo "Build produced no BUILD_ID; admin left untouched." >&2; exit 1; }

rm -rf .next.rollback
if [ -d .next ]; then mv .next .next.rollback; fi
mv .next.candidate .next
start_admin

for _ in $(seq 1 20); do
  if curl --fail --silent --max-time 5 --output /dev/null http://127.0.0.1:3002/login; then
    pm2 save >/dev/null
    echo "Admin deployed. Previous build: .next.rollback"
    exit 0
  fi
  sleep 2
done

echo "New admin build is not answering; restoring the previous one." >&2
if [ -d .next.rollback ]; then
  mv .next .next.candidate
  mv .next.rollback .next
  start_admin
fi
exit 1
