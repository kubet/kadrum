#!/bin/sh
# One-time machine setup on Debian/Ubuntu, as root: Node 22, pnpm, Caddy, a `kadrum` user, service units.
# Before running: DNS A records for kadrum.dev, play.kadrum.dev, www.kadrum.dev point at this machine
# (Caddy fetches the certificates when it starts). Then run deploy/deploy.sh from a checkout.
set -eu
apt-get update -qq
apt-get install -y -qq caddy curl ca-certificates rsync
if ! node -v 2>/dev/null | grep -qE '^v2[2-9]'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y -qq nodejs
fi
corepack enable
id kadrum >/dev/null 2>&1 || useradd --system --home /opt/kadrum --shell /usr/sbin/nologin kadrum
mkdir -p /opt/kadrum /var/lib/kadrum /etc/kadrum
chown kadrum:kadrum /opt/kadrum /var/lib/kadrum
if [ ! -f /etc/kadrum/env ]; then
  echo "KADRUM_ADMIN_TOKEN=$(head -c 32 /dev/urandom | base64 | tr -d '/+=')" > /etc/kadrum/env
  chmod 600 /etc/kadrum/env
fi
echo "admin token is in /etc/kadrum/env"
