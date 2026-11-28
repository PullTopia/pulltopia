import catalogFallback from "../catalog.json";
import { handleAccount, userFromRequest, recordOrder } from "./accounts.js";

const json = (status, body, origin) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...corsHeaders(origin),
    },
  });

function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || "https://pulltopia.github.io")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function pickOrigin(req, env) {
  const origin = req.headers.get("Origin") || "";
  const allow = allowedOrigins(env);
  if (origin && allow.includes(origin)) return origin;
  return "";
}

function corsHeaders(origin) {
  const headers = {
    "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS",
    "access-control-allow-headers": "content-type, authorization",
    "access-control-max-age": "600",
    vary: "Origin",
  };
  if (origin) headers["access-control-allow-origin"] = origin;
  return headers;
}

async function loadCatalog(env) {
  if (env.CATALOG_URL) {
    try {
      const res = await fetch(env.CATALOG_URL, { cf: { cacheTtl: 0 } });
      if (res.ok) return await res.json();
    } catch {
      /* fallback below */
    }
  }
  return catalogFallback;
}

function validateItems(catalog, items) {
  if (!Array.isArray(items) || !items.length) {
    throw new Error("Warenkorb ist leer.");
  }
  if (items.length > 30) throw new Error("Zu viele Positionen.");
  const products = catalog.products || [];
  const lines = [];
  for (const raw of items) {
    const id = String(raw && raw.id ? raw.id : "");
    const qty = Number(raw && raw.qty);
    const p = products.find((x) => x.id === id);
    if (!p) throw new Error("Unbekanntes Produkt.");
    if (p.status === "sold_out") throw new Error(`${p.name} ist ausverkauft.`);
    const unit = Number(p.priceCents);
    const purchasable = Number.isInteger(unit) && unit > 0 && p.status !== "preview";
    if (!purchasable) {
      throw new Error(`${p.name} ist noch nicht lieferbar.`);
    }
    if (!Number.isInteger(qty) || qty < 1 || qty > 10) {
      throw new Error("Ungültige Menge.");
    }
    if (p.status !== "preorder" && qty > p.stock) {
      throw new Error(`Nicht genug Bestand für ${p.name}.`);
    }
    lines.push({
      id: p.id,
      name: p.name,
      example: !!p.example,
      quantity: qty,
      unit_amount: unit,
    });
  }
  return lines;
}

function mockPage(lines, taxNote) {
  const sum = lines.reduce((s, l) => s + l.unit_amount * l.quantity, 0);
  const fmt = (c) =>
    (c / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
  const rows = lines
    .map(
      (l) =>
        `<li>${l.quantity} × ${escapeHtml(l.name)} — ${fmt(l.unit_amount * l.quantity)}</li>`
    )
    .join("");
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kasse im Testmodus · PullTopia</title>
<style>
body{margin:0;background:#09090f;color:#eef2ff;font:16px/1.5 system-ui,sans-serif;padding:2rem 1rem}
main{max-width:32rem;margin:0 auto;background:#14101f;border:1px solid #2c2440;border-radius:18px;padding:1.3rem 1.2rem}
.tag{display:inline-block;background:#3b1020;color:#fecdd3;border:1px solid #f472b6;border-radius:999px;padding:.2rem .6rem;font-size:.75rem;font-weight:800}
h1{font-size:1.3rem}
.note{color:#9aa3b8;font-size:.9rem}
.sub{display:flex;justify-content:space-between;font-weight:800}
a{color:#22d3ee}
</style></head>
<body><main>
<p class="tag">Kasse im Testmodus · keine echte Zahlung</p>
<h1>Stripe-Testkasse (Mock)</h1>
<p>Diese Seite simuliert eine Checkout-Sitzung. Es wurde kein Stripe-Live-Schlüssel verwendet und es wird nichts abgebucht.</p>
<ul>${rows}</ul>
<p class="sub"><span>Summe</span><span>${fmt(sum)}</span></p>
<p class="note">${escapeHtml(taxNote || "§ 19 UStG: Kein Ausweis der Umsatzsteuer")}</p>
<p><a href="javascript:history.back()">Zurück zum Shop-Test</a></p>
</main></body></html>`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

function formBody(obj, prefix = "") {
  const parts = [];
  const add = (key, val) => {
    if (val == null) return;
    if (typeof val === "object" && !Array.isArray(val)) {
      for (const [k, v] of Object.entries(val)) add(`${key}[${k}]`, v);
    } else {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(val))}`);
    }
  };
  for (const [k, v] of Object.entries(obj)) {
    if (Array.isArray(v)) {
      v.forEach((item, i) => add(`${k}[${i}]`, item));
    } else add(k, v);
  }
  return parts.join("&");
}

const TEST_NOTICE = "Testkasse – es wird kein Geld abgebucht";
const TAX_NOTE = "§ 19 UStG: Kein Ausweis der Umsatzsteuer";
const SHIP_NOTE = "Versand und Lieferzeiten: Platzhalter, Rechtstext folgt.";

function withCheckoutReturn(raw, fallback, status) {
  const base = safeReturnUrl(raw, fallback);
  try {
    const u = new URL(base);
    const hash = u.hash || "#shop";
    u.hash = "";
    u.searchParams.set("checkout", status);
    if (status === "success") {
      const q = u.search ? u.search + "&" : "?";
      return `${u.origin}${u.pathname}${q}session_id={CHECKOUT_SESSION_ID}${hash}`;
    }
    return `${u.origin}${u.pathname}${u.search}${hash}`;
  } catch {
    return fallback;
  }
}

async function createStripeSession(env, lines, successUrl, cancelUrl, taxNote, shippingNote, user) {
  const key = String(env.STRIPE_SECRET_KEY || "");
  if (!key) throw new Error("Kein Stripe-Testschlüssel gesetzt.");
  if (key.startsWith("sk_live")) throw new Error("Live-Schlüssel sind hier nicht erlaubt.");
  if (!key.startsWith("sk_test_")) throw new Error("Nur Stripe-Testschlüssel (sk_test_) sind erlaubt.");

  const line_items = lines.map((l) => ({
    quantity: l.quantity,
    price_data: {
      currency: "eur",
      unit_amount: l.unit_amount,
      product_data: {
        name: l.name,
        description: [
          l.example ? "Beispielprodukt." : null,
          TEST_NOTICE + ".",
          taxNote || TAX_NOTE,
          shippingNote || SHIP_NOTE,
        ].filter(Boolean).join(" "),
      },
    },
  }));

  const body = formBody({
    mode: "payment",
    success_url: successUrl,
    cancel_url: cancelUrl,
    locale: "de",
    line_items,
    custom_text: {
      submit: { message: `${TEST_NOTICE}. ${taxNote || TAX_NOTE}. ${shippingNote || SHIP_NOTE}` },
    },
    metadata: {
      shop: "pulltopia-shop-test",
      test: "true",
      ...(user ? { account_ref: user.id } : {}),
    },
    ...(user && user.email ? { customer_email: user.email } : {}),
  });

  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body,
  });
  const data = await res.json();
  if (!res.ok || !data.url) {
    throw new Error("Stripe-Testkasse konnte nicht erzeugt werden.");
  }
  if (data.livemode === true) {
    throw new Error("Unerwarteter Live-Modus, Abbruch.");
  }
  return data;
}

function safeReturnUrl(raw, fallback) {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return fallback;
    if (
      u.hostname === "pulltopia.github.io" ||
      u.hostname === "127.0.0.1" ||
      u.hostname === "localhost"
    ) {
      return u.toString();
    }
  } catch {
    /* ignore */
  }
  return fallback;
}

export default {
  async fetch(req, env) {
    const origin = pickOrigin(req, env);
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    const url = new URL(req.url);

    const accountRes = await handleAccount(req, env, url, json, origin);
    if (accountRes) return accountRes;

    if (req.method === "GET" && (url.pathname === "/health" || url.pathname === "/")) {
      const key = String(env.STRIPE_SECRET_KEY || "");
      const stripeTest = key.startsWith("sk_test_");
      return json(200, { ok: true, mode: "test", stripe: stripeTest }, origin);
    }

    if (req.method === "POST" && (url.pathname === "/checkout" || url.pathname === "/create-checkout")) {
      try {
        const input = await req.json();
        const catalog = await loadCatalog(env);
        const lines = validateItems(catalog, input.items);
        const totalCents = lines.reduce((s, l) => s + l.unit_amount * l.quantity, 0);
        const key = String(env.STRIPE_SECRET_KEY || "");
        const fallback = "https://pulltopia.github.io/pulltopia/shop-test/#shop";
        const taxNote = catalog.taxNote || TAX_NOTE;
        const shippingNote = catalog.shippingNote || SHIP_NOTE;
        const successUrl = withCheckoutReturn(input.successPath, fallback, "success");
        const cancelUrl = withCheckoutReturn(input.cancelPath, fallback, "cancel");

        if (!key) {
          return json(200, {
            mode: "test",
            message: "Kasse im Testmodus",
            detail: "Es wird keine Zahlung ausgeführt. Stripe ist noch nicht verbunden.",
            taxNote,
            shippingNote,
            lines,
            totalCents,
          }, origin);
        }

        if (key.startsWith("sk_live") || !key.startsWith("sk_test_")) {
          return json(400, { error: "Nur Stripe-Testschlüssel sind hier erlaubt." }, origin);
        }

        let user = null;
        try { user = await userFromRequest(req, env); } catch { user = null; }
        const session = await createStripeSession(env, lines, successUrl, cancelUrl, taxNote, shippingNote, user);
        if (user) {
          try { await recordOrder(env, user, session.id, totalCents, lines); } catch { /* Gastkasse bleibt nutzbar */ }
        }
        return json(200, {
          url: session.url,
          mode: "test",
          livemode: false,
          message: "Kasse im Testmodus",
          detail: TEST_NOTICE,
          taxNote,
          shippingNote,
          lines,
          totalCents,
        }, origin);
      } catch (err) {
        return json(400, { error: err && err.message ? err.message : "Fehler" }, origin);
      }
    }

    return json(404, { error: "Nicht gefunden" }, origin);
  },
};
