# PullTopia Shop-Test

Öffentliche Testseite unter `/shop-test/`. Die Live-Startseite bleibt unverändert.

- Test-URL: https://pulltopia.github.io/pulltopia/shop-test/
- Umschalter **Shop | Discord**: Auswahl liegt in `localStorage`, Links mit `#shop` bzw. `#discord`.
- Die sichtbaren Artikel sind eine Vorschau auf bestellte, noch nicht eingetroffene Produkte (kein Preis, nicht kaufbar). Der Worker lehnt sie ohne Katalogpreis ab.
- Warenkorb liegt lokal im Browser. „Zur Kasse“ ruft den Worker auf, der Preise nur aus dem Katalog übernimmt.
- Produktseite unter `#produkt/<id>` (Klick auf eine Karte, Zurück-Button und Browser-Zurück, Deep-Link). Preise bleiben serverseitig im Worker gültig.

- Beim ersten Besuch erscheint ein flacher Ladebildschirm: das runde gekrönte PullTopia-P dreht sich in 2D, darunter die Wortmarke PULLTOPIA, der Untertitel TRADING CARDS und ein Verlaufsbalken (ca. 1,7 s), danach weicher Übergang in den Shop. Klick, Tippen oder eine Taste überspringt. Unter `prefers-reduced-motion` entfällt die Drehung. Die Markierung liegt in `localStorage` (`pulltopia-shop-test-intro-v2`); nach Stripe-Rückkehr und beim nächsten Besuch erscheint der Loader nicht. Er blockiert Warenkorb, Kasse und Seiteninhalt nicht.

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

## Kundenkonto (optional, Test)

- Personen-Symbol oben rechts neben dem Warenkorb öffnet `#konto` (eigener History-Eintrag, startet oben, Zurück funktioniert). Gastbestellung bleibt ohne Konto möglich.
- Anmelden/Registrieren mit E-Mail + Passwort (mind. 10 Zeichen). „Mit Discord anmelden“ ist vorbereitet und zeigt „Discord-Anmeldung folgt in Kürze“, bis `DISCORD_CLIENT_ID` und das Secret `DISCORD_CLIENT_SECRET` im Worker gesetzt sind.
- Kontobereich: Profil, Bestellungen (Stripe-Testsitzungen, die angemeldet gestartet wurden), Lieferadresse (speichern/bearbeiten/löschen), Merkliste (Herz auf Karten und Produktseite; angemeldet im Konto gespeichert, sonst lokal im Browser), Abmelden, Konto löschen.
- Sitzung: zufälliges Token nur in `sessionStorage` (Tab schließen = abgemeldet), wird als `Authorization: Bearer` gesendet. Keine Drittanbieter-Cookies (Safari würde sie zwischen github.io und workers.dev blockieren).
- Hinweis im Kontobereich: „Testseite – bitte keine echten Daten eingeben.“ und Platzhalter „Datenschutz (folgt)“.
- Noch nicht enthalten: Bestätigungs-E-Mail und Passwort-Zurücksetzen (kein Maildienst).
