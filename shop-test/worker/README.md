# PullTopia Shop-Checkout (Test)

Kostenlose Cloudflare-Worker-Funktion für Stripe Checkout im **Testmodus**.

- Es dürfen nur `sk_test_…`-Schlüssel verwendet werden, nie `sk_live_`.
- Geheimnisse nur in `.dev.vars` oder als Worker-Secret, niemals im Frontend oder ins Repository.
- Preise kommen ausschließlich aus `products.json` (bzw. der Kopie `catalog.json`), nie aus dem Browser.
- Standard ist `CHECKOUT_MODE=mock` (keine echte Stripe-Sitzung).

Lokal:

1. `cp .dev.vars.example .dev.vars`
2. Optional einen Stripe-Testschlüssel eintragen und `CHECKOUT_MODE=stripe_test` setzen.
3. `npm install` und `npm run dev`
4. Shop-Testseite unter `http://127.0.0.1:4173/shop-test/` öffnen.

Ohne Cloudflare-Konto bleibt die öffentliche Testseite auf „Kasse im Testmodus“.
