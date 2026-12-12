#!/bin/sh
# Deploy the directory to a server that runs nginx (and certbot for TLS). Same command for every update.
#   deploy/deploy.sh root@<host> [ssh-port]
#   SSH="ssh -i ~/.ssh/key -o IdentitiesOnly=yes" deploy/deploy.sh ...   to pick the key (servers with fail2ban ban
#   after a few rejected keys from the agent)
# Copies two built files (tar over ssh, nothing to install on the server); needs Node 22+ on the server (an /opt/node-v22* install or `node` on PATH).
# Data in /var/lib/kadrum and the admin token in /etc/kadrum/env are created once and never touched again.
set -eu
SSH=${SSH:-ssh}
host=${1:?usage: deploy/deploy.sh root@<host> [ssh-port]}
port=${2:-22}
cd "$(dirname "$0")/.."
pnpm build
$SSH -p "$port" "$host" 'set -eu
  id kadrum >/dev/null 2>&1 || useradd --system --home /opt/kadrum --shell /usr/sbin/nologin kadrum
  mkdir -p /opt/kadrum /var/lib/kadrum /etc/kadrum
  chown kadrum:kadrum /var/lib/kadrum
  if [ ! -f /etc/kadrum/env ]; then
    umask 077
    echo "KADRUM_ADMIN_TOKEN=$(head -c 32 /dev/urandom | base64 | tr -d "/+=")" > /etc/kadrum/env
  fi'
tar -cf - -C packages/directory/dist kadrum-directory.mjs client.bundle.js -C ../../../deploy kadrum-directory.service nginx.conf |
  $SSH -p "$port" "$host" 'tar -xf - --no-same-owner -C /opt/kadrum'
$SSH -p "$port" "$host" 'set -eu
  node=$(ls -d /opt/node-v2[2-9]*/bin/node 2>/dev/null | sort -V | tail -1)
  node=${node:-$(command -v node)}
  sed "s#@NODE@#$node#" /opt/kadrum/kadrum-directory.service > /etc/systemd/system/kadrum-directory.service
  [ -f /etc/nginx/conf.d/kadrum.conf ] || cp /opt/kadrum/nginx.conf /etc/nginx/conf.d/kadrum.conf
  nginx -t 2>&1 | tail -1
  systemctl daemon-reload
  systemctl enable --quiet kadrum-directory
  systemctl restart kadrum-directory
  systemctl reload nginx
  sleep 1
  curl -fsS -o /dev/null -w "directory %{http_code}\n" http://127.0.0.1:4000/
  curl -fsS -o /dev/null -w "via nginx %{http_code}\n" --resolve kadrum.dev:443:127.0.0.1 https://kadrum.dev/'
