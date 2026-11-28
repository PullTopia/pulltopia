# PullTopia Shop-Checkout (Test)

Kostenlose Cloudflare-Worker-Funktion unter:

https://pulltopia-shop-checkout.pulltopia.workers.dev

- Mit gesetztem `sk_test_`-Schlüssel erzeugt `POST /checkout` eine echte Stripe-Test-Sitzung (locale `de`, Preise nur aus dem Katalog, Hinweis „Testkasse – es wird kein Geld abgebucht“). Ohne Schlüssel bleibt die Antwort `Kasse im Testmodus`.
- Preise kommen ausschließlich aus `products.json` (live über `CATALOG_URL`) bzw. der Kopie `catalog.json`, nie aus dem Browser.
- CORS nur für `https://pulltopia.github.io`.
- Es dürfen nur `sk_test_…`-Schlüssel verwendet werden, nie `sk_live_`.
- Geheimnisse nur mit `wrangler secret` (oder lokal in `.dev.vars`), niemals im Frontend oder ins Repository.

Stripe-Testschlüssel später setzen, in diesem Ordner:

```bash
npx wrangler secret put STRIPE_SECRET_KEY
```

Lokal:

1. `cp .dev.vars.example .dev.vars`
2. `npm install` und `npm run dev`
3. Shop-Testseite unter `http://127.0.0.1:4173/shop-test/` öffnen (lokal hat der öffentliche Worker kein CORS für localhost).

## Kundenkonten (optional)

Speicher: Cloudflare D1 `pulltopia-shop-accounts` (kostenloser Plan, Binding `DB`). Schema in `migrations/`:

```bash
npx wrangler d1 migrations apply pulltopia-shop-accounts --remote
```

Endpunkte (CORS nur `https://pulltopia.github.io`):

- `GET /auth/config` – ob Discord-Anmeldung aktiv ist
- `POST /auth/register`, `POST /auth/login` – E-Mail + Passwort, Antwort enthält ein Sitzungstoken
- `POST /auth/logout`, `POST /auth/exchange` (Einmal-Code nach Discord-Rückkehr)
- `GET /auth/discord/start`, `GET /auth/discord/callback` – Discord OAuth2 (Scope `identify`)
- `GET /account`, `DELETE /account`, `GET /account/orders`, `PUT|DELETE /account/address`, `PUT /account/wishlist`

Sicherheit:

- Passwörter: PBKDF2-SHA256, 100.000 Iterationen (Maximum in Workers), 16-Byte-Salt pro Nutzer, Vergleich in konstanter Zeit.
- Sitzungen: 32 zufällige Bytes, in D1 nur als SHA-256-Hash, Ablauf nach 7 Tagen; Browser hält das Token nur in `sessionStorage`.
- Rate-Limits in D1: Login 8 Versuche je E-Mail und 30 je IP pro 15 Minuten, Registrierung 10 je IP pro Stunde.
- Allgemeine Fehlermeldungen (keine Auskunft, ob eine E-Mail existiert).
- Discord: `state` (10 Min., einmalig) gegen CSRF; nach der Rückkehr nur ein 60-Sekunden-Einmal-Code im `#`-Teil der URL, nie das Token.
- Checkout mit Anmeldung: `metadata.account_ref` + `customer_email` an Stripe (nur Testmodus), Bestellreferenz in D1.

Discord aktivieren (Owner):

1. Discord Developer Portal → bestehende PullTopia-Anwendung → OAuth2 → Redirects: `https://pulltopia-shop-checkout.pulltopia.workers.dev/auth/discord/callback` hinzufügen.
2. Application ID in `wrangler.toml` bei `DISCORD_CLIENT_ID` eintragen (öffentlich).
3. Client Secret nur so setzen: `npx wrangler secret put DISCORD_CLIENT_SECRET`, dann `npx wrangler deploy`.
