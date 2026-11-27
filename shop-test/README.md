# PullTopia Shop-Test

Öffentliche Testseite unter `/shop-test/`. Die Live-Startseite bleibt unverändert.

- Test-URL: https://pulltopia.github.io/pulltopia/shop-test/
- Umschalter **Shop | Discord**: Auswahl liegt in `localStorage`, Links mit `#shop` bzw. `#discord`.
- Produkte und Preise stehen in `products.json` (alle Einträge sind Beispielprodukte).
- Warenkorb liegt lokal im Browser. „Zur Kasse“ ruft den Worker auf, der Preise nur aus dem Katalog übernimmt.

## Checkout-Worker

- URL: https://pulltopia-shop-checkout.pulltopia.workers.dev
- Ohne Stripe-Schlüssel antwortet `POST /checkout` mit `Kasse im Testmodus` und löst keine Zahlung aus.
- CORS ist nur für `https://pulltopia.github.io` erlaubt.

Stripe-Testschlüssel später setzen (nur `sk_test_…`, niemals `sk_live_…`), im Ordner `shop-test/worker`:

```bash
npx wrangler secret put STRIPE_SECRET_KEY
```

Geheimnisse nicht ins Repository, nicht ins Frontend und nicht in den Chat legen.

AGB, Widerruf und Versand sind Platzhalter („Rechtstext folgt“).
