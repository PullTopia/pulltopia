# PullTopia Shop-Test

Öffentliche Testseite unter `/shop-test/`. Die Live-Startseite bleibt unverändert.

- Produkte und Preise stehen in `products.json` (alle Einträge sind Beispielprodukte).
- Umschalter **Shop | Discord**: Auswahl liegt in `localStorage`, Links mit `#shop` bzw. `#discord`.
- Warenkorb liegt lokal im Browser. „Zur Kasse“ spricht eine Serverless-Funktion an, die Preise nur aus dem Katalog übernimmt.
- Ohne verbundenen Worker bleibt die Kasse im Testmodus (keine Zahlung).
- AGB, Widerruf und Versand sind Platzhalter („Rechtstext folgt“).
- Keine Stripe-Geheimnisse in diesem Ordner.
