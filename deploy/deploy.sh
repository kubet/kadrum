#!/bin/sh
# Build here, copy to the server, install runtime dependencies there, restart. Data in /var/lib/kadrum is untouched.
#   deploy/deploy.sh root@<vps>
set -eu
host=${1:?usage: deploy/deploy.sh root@<vps>}
cd "$(dirname "$0")/.."
pnpm build
rsync -az --delete \
  --exclude .git --exclude node_modules --exclude 'eval/results' --exclude directory-data --exclude .kadrum \
  ./ "$host:/opt/kadrum/"
ssh "$host" 'set -eu
  chown -R kadrum:kadrum /opt/kadrum
  cd /opt/kadrum
  sudo -u kadrum env COREPACK_ENABLE_DOWNLOAD_PROMPT=0 pnpm install --frozen-lockfile --prod --ignore-scripts
  install -m 644 deploy/kadrum-directory.service /etc/systemd/system/kadrum-directory.service
  install -m 644 deploy/Caddyfile /etc/caddy/Caddyfile
  systemctl daemon-reload
  systemctl enable --now caddy kadrum-directory
  systemctl restart kadrum-directory
  systemctl reload caddy
  sleep 1
  curl -fsS -o /dev/null -w "directory %{http_code}\n" http://127.0.0.1:4000/'
