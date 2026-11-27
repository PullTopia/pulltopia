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
