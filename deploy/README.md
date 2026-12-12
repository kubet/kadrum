# kadrum.dev

Directory on `kadrum.dev`, games on `play.kadrum.dev` (separate origin), Caddy for TLS, one systemd service, JSON data in `/var/lib/kadrum`.

1. DNS (Namecheap → Advanced DNS): A records `@`, `play`, `www` → the VPS IP.
2. On the VPS, once: `sh setup.sh` (copy it over first). Prints where the admin token is.
3. From a checkout: `deploy/deploy.sh root@<vps>`. Same command for every update.
4. Publish games: `KADRUM_TOKEN=<admin token> kadrum publish <export> --directory https://kadrum.dev --creator "<name>"`.

Back up `/var/lib/kadrum` (builds and listings) and each publisher's `~/.kadrum/key.pem` (owns their names).
