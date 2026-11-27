# PullTopia Shop-Test

Öffentliche Testseite unter `/shop-test/`. Die Live-Startseite bleibt unverändert.

- Test-URL: https://pulltopia.github.io/pulltopia/shop-test/
- Umschalter **Shop | Discord**: Auswahl liegt in `localStorage`, Links mit `#shop` bzw. `#discord`.
- Produkte und Preise stehen in `products.json` (alle Einträge sind Beispielprodukte).
- Warenkorb liegt lokal im Browser. „Zur Kasse“ ruft den Worker auf, der Preise nur aus dem Katalog übernimmt.

- Beim ersten Besuch dreht sich kurz das gekrönte PullTopia-P (3D, Neon) und blendet nach etwa 1,7 Sekunden aus. Ein Klick, Tippen oder eine Taste überspringt die Animation. Unter `prefers-reduced-motion` gibt es nur ein kurzes Ein-/Ausblenden, keine Drehung. Die Markierung liegt in `localStorage` (`pulltopia-shop-test-intro-seen`); nach Stripe-Rückkehr und beim nächsten Besuch erscheint die Intro nicht. Sie blockiert Warenkorb, Kasse und Seiteninhalt nicht.

## Checkout-Worker

- URL: https://pulltopia-shop-checkout.pulltopia.workers.dev
- `POST /checkout` erzeugt eine Stripe-Checkout-Sitzung im Testmodus (kein Live-Modus, keine echte Abbuchung). Ohne Schlüssel bleibt die Antwort `Kasse im Testmodus`.
- CORS ist nur für `https://pulltopia.github.io` erlaubt.

Stripe-Testschlüssel später setzen (nur `sk_test_…`, niemals `sk_live_…`), im Ordner `shop-test/worker`:

```bash
npx wrangler secret put STRIPE_SECRET_KEY
```

Geheimnisse nicht ins Repository, nicht ins Frontend und nicht in den Chat legen.

AGB, Widerruf und Versand sind Platzhalter („Rechtstext folgt“).
