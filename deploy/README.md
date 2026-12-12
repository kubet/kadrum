# kadrum.dev

Static games only: an upload is a folder of files served as is, and nothing a creator uploads runs on the server.

Runs on the Verse server (152.53.17.56, SSH port 2269) next to versemesh.org: nginx in front, certbot for TLS, one systemd service (`kadrum-directory`, user `kadrum`), JSON data in `/var/lib/kadrum`.

1. DNS (Namecheap → kadrum.dev → Advanced DNS): A records `@`, `play`, `www` → `152.53.17.56`.
2. `SSH="ssh -i ~/.ssh/id_ed25519 -o IdentitiesOnly=yes -o IdentityAgent=none" deploy/deploy.sh root@152.53.17.56 2269`: same command for every update. (Only that key is authorized; offering others trips fail2ban.)
3. TLS, once DNS resolves: `certbot --nginx -d kadrum.dev -d www.kadrum.dev -d play.kadrum.dev` on the server.
4. Publish: `KADRUM_TOKEN=<token from /etc/kadrum/env> kadrum publish <export> --directory https://kadrum.dev --creator "<name>"`.

Back up `/var/lib/kadrum` (builds, listings, events) and each publisher's `~/.kadrum/key.pem` (it owns their names).
