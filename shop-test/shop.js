(() => {
  const MODE_KEY = "pulltopia-shop-test-mode";
  const CART_KEY = "pulltopia-shop-test-cart";
  const LANGS = { de: "Deutsch", en: "Englisch", jp: "Japanisch", kr: "Koreanisch", cn: "Chinesisch" };
  const CATS = { pokemon: "Pokémon", vorschau: "Vorschau" };

  const $ = (id) => document.getElementById(id);

  const INTRO_KEY = "pulltopia-shop-test-intro-v2";
  const INTRO_SESSION_KEY = "pulltopia-shop-test-intro-session";

  if ("scrollRestoration" in history) {
    try { history.scrollRestoration = "manual"; } catch { /* ignore */ }
  }

  let shopScrollY = 0;
  let productEntryFromShop = false;
  let ignoringPop = false;
  let scrollPinTimers = [];

  function scrollWindow(y) {
    const top = Math.max(0, Number(y) || 0);
    const html = document.documentElement;
    const body = document.body;
    if (html) html.scrollTop = top;
    if (body) body.scrollTop = top;
    try { window.scrollTo({ top, left: 0, behavior: "instant" }); } catch { /* ignore */ }
    window.scrollTo(0, top);
  }

  function shopGridVisible() {
    const shop = $("shop-view");
    const detail = $("detail-view");
    return !!(shop && !shop.hidden && (!detail || detail.hidden));
  }

  function rememberShopScroll() {
    if (shopGridVisible()) shopScrollY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
  }

  function clearScrollPins() {
    scrollPinTimers.forEach((id) => clearTimeout(id));
    scrollPinTimers = [];
  }

  function pinScroll(y, extra = {}) {
    const top = Math.max(0, Number(y) || 0);
    clearScrollPins();
    const run = () => scrollWindow(top);
    run();
    requestAnimationFrame(() => {
      run();
      requestAnimationFrame(run);
    });
    [50, 100, 200, 400].forEach((ms) => {
      scrollPinTimers.push(window.setTimeout(run, ms));
    });
    if (extra.onImages) {
      extra.onImages.forEach((img) => {
        if (img && !img.complete) img.addEventListener("load", run, { once: true });
      });
    }
    if (extra.onAnimEl) {
      extra.onAnimEl.addEventListener("animationend", run, { once: true });
    }
  }

  function afterViewSwap(mode, productId) {
    if (mode === "konto") {
      pinScroll(0);
    } else if (mode === "shop" && productId) {
      const view = $("detail-view");
      pinScroll(0, {
        onImages: view ? [...view.querySelectorAll("img")] : [],
        onAnimEl: view,
      });
    } else if (mode === "shop") {
      pinScroll(shopScrollY);
    }
  }

  function navUrl(mode, productId) {
    if (productId) return `#produkt/${encodeURIComponent(productId)}`;
    if (mode === "konto") return "#konto";
    return mode === "discord" ? "#discord" : "#shop";
  }

  function navState(mode, productId) {
    if (productId) return { view: "product", id: productId };
    if (mode === "konto") return { view: "konto" };
    return { view: mode === "discord" ? "discord" : "shop" };
  }

  function stateFromHash() {
    const { mode, productId } = modeFromHash();
    return navState(mode, productId);
  }

  function statesEqual(a, b) {
    if (!a || !b) return false;
    return a.view === b.view && (a.id || null) === (b.id || null);
  }

  function withNavLock(fn) {
    ignoringPop = true;
    try { fn(); } finally {
      requestAnimationFrame(() => { ignoringPop = false; });
    }
  }

  function commitNav(mode, productId, replace) {
    const state = navState(mode, productId);
    const url = navUrl(mode, productId);
    withNavLock(() => {
      if (replace) history.replaceState(state, "", url);
      else history.pushState(state, "", url);
    });
  }

  function markIntroSeen() {
    try { sessionStorage.setItem(INTRO_SESSION_KEY, "1"); } catch { /* ignore */ }
    document.documentElement.classList.remove("has-intro", "is-intro-ready");
  }

  function setupIntro() {
    const root = document.documentElement;
    const el = $("shop-intro");
    const noop = { notifyLoaded() {} };
    if (!el) return noop;
    if (!root.classList.contains("has-intro")) {
      el.hidden = true;
      el.setAttribute("aria-hidden", "true");
      return noop;
    }

    el.hidden = false;
    el.setAttribute("aria-hidden", "false");
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "PullTopia");
    el.setAttribute("aria-modal", "true");

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let seenSession = false;
    try { seenSession = sessionStorage.getItem(INTRO_SESSION_KEY) === "1"; } catch { /* ignore */ }
    const minMs = reduce ? (seenSession ? 300 : 500) : (seenSession ? 400 : 1500);
    const fadeMs = reduce ? 350 : 550;
    const fill = el.querySelector(".loader-bar-fill");
    let closed = false;
    let loaded = false;
    let started = false;
    let startedAt = 0;
    let fadeTimer = 0;
    let closeTimer = 0;

    const closeIntro = () => {
      if (closed) return;
      closed = true;
      window.clearTimeout(fadeTimer);
      window.clearTimeout(closeTimer);
      if (fill) fill.style.transform = "scaleX(1)";
      el.classList.add("is-leaving");
      closeTimer = window.setTimeout(() => {
        el.hidden = true;
        el.setAttribute("aria-hidden", "true");
        el.removeAttribute("role");
        el.removeAttribute("aria-modal");
        el.removeEventListener("click", skip);
        el.removeEventListener("touchend", skip);
        document.removeEventListener("keydown", skip);
        markIntroSeen();
      }, fadeMs);
    };

    const maybeClose = () => {
      if (closed || !started || !loaded) return;
      if (performance.now() - startedAt < minMs) return;
      closeIntro();
    };

    const pumpBar = () => {
      if (closed || !fill) return;
      const t = performance.now() - startedAt;
      let p;
      if (!loaded) p = Math.min(0.9, (t / Math.max(minMs, 1)) * 0.9);
      else p = Math.min(1, t / Math.max(minMs, 1));
      fill.style.transform = `scaleX(${p})`;
      if (p < 1 || !loaded) requestAnimationFrame(pumpBar);
      else maybeClose();
    };

    const skip = (e) => {
      if (closed) return;
      if (e && e.type === "keydown") {
        if (e.key === "Shift" || e.key === "Control" || e.key === "Alt" || e.key === "Meta") return;
      }
      closeIntro();
    };

    el.addEventListener("click", skip);
    el.addEventListener("touchend", skip, { passive: true });
    document.addEventListener("keydown", skip);

    const start = () => {
      if (closed || started) return;
      started = true;
      startedAt = performance.now();
      root.classList.add("is-intro-ready");
      if (fill) {
        fill.style.transition = "none";
        fill.style.transform = "scaleX(0)";
      }
      requestAnimationFrame(pumpBar);
      window.setTimeout(maybeClose, minMs + 16);
    };

    const img = el.querySelector(".loader-emblem img");
    if (img && !img.complete) {
      img.addEventListener("load", start, { once: true });
      img.addEventListener("error", start, { once: true });
      window.setTimeout(start, 400);
    } else {
      start();
    }

    return {
      notifyLoaded() {
        loaded = true;
        maybeClose();
      },
    };
  }

  const config = window.PULLTOPIA_SHOP_CONFIG || {};
  let catalog = { products: [], taxNote: "§ 19 UStG: Kein Ausweis der Umsatzsteuer", shippingNote: "" };
  let filter = { cat: "all", lang: "all", avail: "all", q: "", sort: "neu" };
  let iframeLoaded = false;

  const euro = (cents) =>
    (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });

  const loadCart = () => {
    try {
      const raw = JSON.parse(localStorage.getItem(CART_KEY) || "{}");
      return raw && typeof raw === "object" ? raw : {};
    } catch {
      return {};
    }
  };
  const saveCart = (cart) => localStorage.setItem(CART_KEY, JSON.stringify(cart));

  const product = (id) => catalog.products.find((p) => p.id === id);

  const cartCount = () => Object.values(loadCart()).reduce((s, n) => s + Number(n || 0), 0);

  const syncCount = () => {
    const n = cartCount();
    const el = $("cart-count");
    el.hidden = n < 1;
    el.textContent = String(n);
  };

  const hasPrice = (p) => Number.isInteger(p.priceCents) && p.priceCents > 0;

  const languageBadge = (p) => {
    if (!p) return "";
    if (p.language === "cn") return `<span class="lang-badge">Sprache: Chinesisch (vereinfacht)</span>`;
    if (p.language === "pending") return `<span class="lang-badge pending">Sprache: wird geprüft</span>`;
    if (LANGS[p.language]) return `<span class="lang-badge">Sprache: ${LANGS[p.language]}</span>`;
    return "";
  };

  const badge = (p) => {
    if (p.status === "preview") return `<span class="badge preview">Vorschau</span>`;
    if (p.status === "sold_out") return `<span class="badge out">Ausverkauft</span>`;
    if (p.status === "preorder") return `<span class="badge pre">Vorbestellung</span>`;
    if (p.stock > 0 && p.stock < 10) return `<span class="badge stock">Nur noch ${p.stock}</span>`;
    return p.stock > 0 ? `<span class="badge stock">Auf Lager</span>` : "";
  };

  const priceBlock = (p) => {
    if (!hasPrice(p)) {
      return `<div class="price pending">Preis folgt</div>
      <div class="tax">${catalog.taxNote}</div>`;
    }
    const sale = p.compareAtCents && p.compareAtCents > p.priceCents;
    return `<div class="price">${sale ? `<s>${euro(p.compareAtCents)}</s>` : ""}${euro(p.priceCents)}</div>
      <div class="tax">${catalog.taxNote}</div>`;
  };

  const canAdd = (p) => p && hasPrice(p) && p.status !== "sold_out" && p.status !== "preview";

  const escapeHtml = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]));

  const productMax = (p) => (p.status === "preorder" ? 10 : Math.max(0, Number(p.stock) || 0));

  const checkIcon = `<svg class="chk" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M6 10.2 8.6 13l5.4-6.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  const lupeIcon = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 20 20" stroke-linecap="round"/></svg>`;

  function stockLine(p) {
    if (p.status === "preview") {
      return `<p class="stock-line"><span class="dot wait" aria-hidden="true"></span><span>Noch nicht lieferbar</span></p>`;
    }
    if (p.status === "sold_out") {
      return `<p class="stock-line"><span class="dot out" aria-hidden="true"></span><span>Ausverkauft <span class="ex-mark" style="display:inline">Beispielstatus</span></span></p>`;
    }
    if (p.status === "preorder") {
      return `<p class="stock-line"><span class="dot pre" aria-hidden="true"></span><span>Vorbestellung <span class="ex-mark" style="display:inline">Beispielstatus</span></span></p>`;
    }
    const label = p.stock > 0 && p.stock < 10 ? `Nur noch ${p.stock} (Beispielbestand)` : "Auf Lager (Beispielbestand)";
    return `<p class="stock-line"><span class="dot ok" aria-hidden="true"></span><span>${label}</span></p>`;
  }

  function closeLightbox() {
    const box = $("product-lightbox");
    if (!box) return;
    box.hidden = true;
    box.setAttribute("aria-hidden", "true");
  }

  function openLightbox(src, alt) {
    const box = $("product-lightbox");
    const img = $("lightbox-img");
    if (!box || !img) return;
    img.src = src;
    img.alt = alt || "";
    box.hidden = false;
    box.setAttribute("aria-hidden", "false");
    const closeBtn = box.querySelector("[data-close='lightbox']");
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }

  function syncDetailTotals(p) {
    const view = $("detail-view");
    if (!view || !p) return;
    const max = Math.max(1, productMax(p) || 1);
    let qty = Math.max(1, Number(view.dataset.qty || 1));
    if (canAdd(p)) qty = Math.min(max, qty);
    else qty = 1;
    view.dataset.qty = String(qty);
    const val = $("detail-qty-val");
    if (val) val.textContent = String(qty);
    const minus = view.querySelector("[data-detail-qty='-1']");
    const plus = view.querySelector("[data-detail-qty='1']");
    if (minus) minus.disabled = qty <= 1 || !canAdd(p);
    if (plus) plus.disabled = qty >= max || !canAdd(p);
    const label = canAdd(p)
      ? `In den Warenkorb – ${euro(p.priceCents * qty)}`
      : p.status === "preview" || !hasPrice(p) ? "Noch nicht lieferbar" : "Ausverkauft";
    view.querySelectorAll("[data-add-detail]").forEach((btn) => {
      btn.textContent = label;
      btn.disabled = !canAdd(p);
    });
  }

  function addToCart(id, qty = 1) {
    const p = product(id);
    if (!canAdd(p)) return;
    const cart = loadCart();
    const next = (cart[id] || 0) + qty;
    const max = p.status === "preorder" ? 10 : Math.max(1, p.stock);
    cart[id] = Math.min(max, next);
    saveCart(cart);
    syncCount();
  }

  function setQty(id, qty) {
    const cart = loadCart();
    const p = product(id);
    if (!p || qty <= 0) {
      delete cart[id];
    } else {
      const max = p.status === "preorder" ? 10 : Math.max(1, p.stock);
      cart[id] = Math.min(max, qty);
    }
    saveCart(cart);
    syncCount();
    renderCart();
  }

  function matches(p) {
    const { cat, lang, avail, q } = filter;
    if (cat === "vorschau" && !(p.tags || []).includes("vorschau") && p.status !== "preview") return false;
    else if (cat === "neuheit" && !(p.tags || []).includes("neuheit")) return false;
    else if (cat === "vorbestellung" && p.status !== "preorder" && !(p.tags || []).includes("vorbestellung")) return false;
    else if (cat === "sale" && !(p.tags || []).includes("sale") && !(p.compareAtCents > p.priceCents)) return false;
    else if (["pokemon", "onepiece", "yugioh", "dragonball"].includes(cat) && p.category !== cat) return false;
    if (lang !== "all" && p.language !== lang) return false;
    if (avail !== "all" && p.status !== avail) return false;
    if (q) {
      const hay = `${p.name} ${p.description} ${CATS[p.category] || ""} ${LANGS[p.language] || ""}`.toLowerCase();
      if (!hay.includes(q.toLowerCase())) return false;
    }
    return true;
  }

  function sorted(list) {
    const arr = list.slice();
    if (filter.sort === "price-asc") arr.sort((a, b) => (a.priceCents ?? Infinity) - (b.priceCents ?? Infinity));
    else if (filter.sort === "price-desc") arr.sort((a, b) => (b.priceCents ?? -Infinity) - (a.priceCents ?? -Infinity));
    else if (filter.sort === "name") arr.sort((a, b) => a.name.localeCompare(b.name, "de"));
    else arr.sort((a, b) => Number((b.tags || []).includes("neuheit")) - Number((a.tags || []).includes("neuheit")));
    return arr;
  }

  function cardHtml(p) {
    const sale = (p.tags || []).includes("sale") || (p.compareAtCents > p.priceCents);
    const disabled = !canAdd(p);
    return `<article class="card" data-id="${p.id}">
      <div class="pic-wrap">
        <a class="pic" href="#produkt/${encodeURIComponent(p.id)}" aria-label="${p.name}">
          <img src="${p.image}" alt="">
          ${badge(p)}
          ${sale ? `<span class="badge sale">Sale</span>` : ""}
        </a>
        ${wishBtn(p.id)}
      </div>
      <div class="body">
        <p class="meta">${CATS[p.category] || p.category}</p>
        <h2><a href="#produkt/${encodeURIComponent(p.id)}">${p.name}</a></h2>
        ${languageBadge(p)}
        ${priceBlock(p)}
        ${stockLine(p)}
        <div class="actions">
          <button class="btn" type="button" data-add="${p.id}" ${disabled ? "disabled" : ""}>${disabled ? (p.status === "preview" || !hasPrice(p) ? "Noch nicht lieferbar" : "Ausverkauft") : "In den Warenkorb"}</button>
        </div>
      </div>
    </article>`;
  }

  function renderGrid() {
    const list = sorted(catalog.products.filter(matches));
    $("grid").innerHTML = list.map(cardHtml).join("");
    $("result-meta").textContent = `${list.length} Artikel`;
    $("empty").hidden = list.length > 0;
    document.querySelectorAll(".chip").forEach((c) => {
      c.setAttribute("aria-pressed", String(c.dataset.cat === filter.cat));
    });
  }

  function renderDetail(id) {
    const p = product(id);
    if (!p) {
      setMode("shop");
      return;
    }
    $("shop-view").hidden = true;
    $("discord-view").hidden = true;
    const view = $("detail-view");
    view.hidden = false;
    document.body.classList.add("is-detail");
    const sale = (p.tags || []).includes("sale") || (p.compareAtCents > p.priceCents);
    const disabled = !canAdd(p);
    const catLabel = CATS[p.category] || p.category;
    const info = catalog.infoBox || {};
    const exampleLabel = escapeHtml(info.exampleLabel || "Beispieltext");
    const delivery = escapeHtml(p.deliveryTime || catalog.shippingNote || "Lieferzeit folgt");
    const name = escapeHtml(p.name);
    const alt = p.status === "preview" ? name : `${name} (Beispielprodukt)`;
    const crumbs = $("crumbs");
    if (crumbs) {
      crumbs.innerHTML = `
        <a href="#shop">Startseite</a>
        <span aria-hidden="true">/</span>
        <a href="#shop" data-crumb-cat="${escapeHtml(p.category)}">${escapeHtml(catLabel)}</a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">${name}</span>`;
    }
    view.dataset.productId = p.id;
    view.dataset.qty = "1";
    view.classList.remove("is-in");
    $("detail").innerHTML = `
      <div class="detail-media">
        <div class="detail-pic">
          <img src="${escapeHtml(p.image)}" alt="${alt}">
          ${badge(p)}
          ${sale ? `<span class="badge sale">Sale</span>` : ""}
          <button type="button" class="zoom-btn" data-zoom="${escapeHtml(p.image)}" data-zoom-alt="${alt}" aria-label="Bild vergrößern">${lupeIcon}</button>
          ${wishBtn(p.id, "detail")}
        </div>
      </div>
      <div class="detail-copy">
        <p class="meta">${escapeHtml(catLabel)}</p>
        <h1>${name}</h1>
        ${languageBadge(p)}
        <p class="detail-price${hasPrice(p) ? "" : " pending"}">${hasPrice(p) ? `${sale ? `<s>${euro(p.compareAtCents)}</s>` : ""}${euro(p.priceCents)}` : "Preis folgt"}</p>
        <p class="detail-tax">${escapeHtml(catalog.taxNote)}${hasPrice(p) ? " · zzgl. Versandkosten" : ""}</p>
        ${stockLine(p)}
        <div class="detail-qty" role="group" aria-label="Menge">
          <button type="button" data-detail-qty="-1" aria-label="Weniger" ${disabled ? "disabled" : ""}>−</button>
          <span id="detail-qty-val">1</span>
          <button type="button" data-detail-qty="1" aria-label="Mehr" ${disabled ? "disabled" : ""}>+</button>
        </div>
        <button class="btn-cart" type="button" data-add-detail="${escapeHtml(p.id)}" ${disabled ? "disabled" : ""}>${disabled ? (p.status === "preview" || !hasPrice(p) ? "Noch nicht lieferbar" : "Ausverkauft") : `In den Warenkorb – ${euro(p.priceCents)}`}</button>
        <div class="info-box">
          <ul>
            <li>${checkIcon}<span>${escapeHtml(info.original || "Original & versiegelt")}<span class="ex-mark">${exampleLabel}</span></span></li>
            <li>${checkIcon}<span>${escapeHtml(info.packaging || "Sicher verpackt")}<span class="ex-mark">${exampleLabel}</span></span></li>
            <li>${checkIcon}<span>Lieferzeit: ${delivery}<span class="ex-mark">Beispiel, kein echter Versand</span></span></li>
          </ul>
        </div>
        <p class="detail-note">${escapeHtml(p.description || "Dies ist ein Beispielprodukt. Es gibt keinen echten Lagerbestand und keinen Verkauf.")}</p>
      </div>`;
    const sticky = $("detail-sticky");
    if (sticky) {
      sticky.hidden = false;
      sticky.innerHTML = `<button class="btn-cart" type="button" data-add-detail="${escapeHtml(p.id)}" ${disabled ? "disabled" : ""}>${disabled ? (p.status === "preview" || !hasPrice(p) ? "Noch nicht lieferbar" : "Ausverkauft") : `In den Warenkorb – ${euro(p.priceCents)}`}</button>`;
    }
    syncDetailTotals(p);
    requestAnimationFrame(() => {
      scrollWindow(0);
      requestAnimationFrame(() => {
        scrollWindow(0);
        view.classList.add("is-in");
      });
    });
    view.querySelectorAll("img").forEach((img) => {
      if (!img.complete) img.addEventListener("load", () => scrollWindow(0), { once: true });
    });
  }

  function renderCart() {
    const cart = loadCart();
    const ids = Object.keys(cart);
    const body = $("cart-body");
    const foot = $("cart-foot");
    if (!ids.length) {
      body.innerHTML = `<p class="cart-empty">Dein Warenkorb ist noch leer.</p>`;
      foot.innerHTML = "";
      return;
    }
    let subtotal = 0;
    body.innerHTML = ids
      .map((id) => {
        const p = product(id);
        if (!p) return "";
        const qty = cart[id];
        subtotal += p.priceCents * qty;
        return `<div class="cart-row">
          <img src="${p.image}" alt="">
          <div>
            <strong>${p.name}</strong>
            <div class="meta">${p.status === "preview" ? "Vorschau" : "Beispielprodukt"}${hasPrice(p) ? ` · ${euro(p.priceCents)}` : " · Preis folgt"}</div>
            <div class="qty">
              <button type="button" data-qty="${id}" data-d="-1" aria-label="Weniger">−</button>
              <span>${qty}</span>
              <button type="button" data-qty="${id}" data-d="1" aria-label="Mehr">+</button>
              <button type="button" class="ghost" data-remove="${id}">Entfernen</button>
            </div>
          </div>
          <div>${euro(p.priceCents * qty)}</div>
        </div>`;
      })
      .join("");
    foot.innerHTML = `
      <div class="sub"><span>Zwischensumme</span><span>${euro(subtotal)}</span></div>
      <p class="note">${catalog.taxNote}</p>
      <p class="note">${catalog.shippingNote}</p>
      <button type="button" class="btn" id="to-checkout">Zur Kasse</button>`;
  }

  function openCart() {
    $("cart-drawer").hidden = false;
    $("cart-open").setAttribute("aria-expanded", "true");
    renderCart();
  }
  function closeCart() {
    $("cart-drawer").hidden = true;
    $("cart-open").setAttribute("aria-expanded", "false");
  }

  function checkoutUrl() {
    const configured = (config.checkoutUrl || "").trim();
    if (configured) return configured.replace(/\/$/, "");
    const host = location.hostname;
    if (host === "localhost" || host === "127.0.0.1") return "http://127.0.0.1:8787";
    return "";
  }

  async function goCheckout() {
    const cart = loadCart();
    const items = Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => ({ id, qty }));
    if (!items.length) return;
    const url = checkoutUrl();
    const bodyEl = $("co-body");
    $("checkout-modal").hidden = false;
    $("co-title").textContent = "Kasse im Testmodus";
    if (!url) {
      bodyEl.innerHTML = renderLocalCheckout(items);
      return;
    }
    bodyEl.innerHTML = `<p class="note">Verbinde die Test-Kasse …</p>`;
    try {
      const res = await fetch(`${url}/checkout`, {
        method: "POST",
        headers: { "content-type": "application/json", ...authHeaders() },
        body: JSON.stringify({ items, successPath: location.origin + location.pathname + "#shop", cancelPath: location.origin + location.pathname + "#shop" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Kasse nicht erreichbar");
      if (data.url) {
        bodyEl.innerHTML = `<span class="mode-tag">Testkasse – es wird kein Geld abgebucht</span>
          <p class="note">Weiter zur Stripe-Testkasse …</p>`;
        location.href = data.url;
        return;
      }
      if (data.mode === "test" || data.message === "Kasse im Testmodus") {
        bodyEl.innerHTML = renderTestCheckout(data);
        return;
      }
      throw new Error(data.error || "Kasse nicht erreichbar");
    } catch (err) {
      bodyEl.innerHTML = `<span class="mode-tag">Kasse im Testmodus</span>
        <p>Die Kasse konnte gerade nicht erreicht werden. Es wurde keine Zahlung ausgelöst.</p>
        <p class="note">${err && err.message ? err.message : ""}</p>
        <button type="button" class="btn ghost" data-close="checkout">Schließen</button>`;
    }
  }

  function renderTestCheckout(data) {
    const lines = Array.isArray(data.lines) ? data.lines : [];
    const rows = lines
      .map((l) => `<li>${l.quantity} × ${l.name} — ${euro(l.unit_amount * l.quantity)}</li>`)
      .join("");
    const sum = Number.isInteger(data.totalCents)
      ? data.totalCents
      : lines.reduce((s, l) => s + l.unit_amount * l.quantity, 0);
    return `<span class="mode-tag">${data.message || "Kasse im Testmodus"}</span>
      <p>${data.detail || "Es wird <strong>keine Zahlung</strong> ausgeführt."}</p>
      <ul>${rows}</ul>
      <div class="sub"><span>Summe</span><span>${euro(sum)}</span></div>
      <p class="note">${data.taxNote || catalog.taxNote}</p>
      <p class="note">${data.shippingNote || catalog.shippingNote || ""}</p>
      <button type="button" class="btn ghost" data-close="checkout">Schließen</button>`;
  }

  function renderLocalCheckout(items) {
    let sum = 0;
    const rows = items
      .map(({ id, qty }) => {
        const p = product(id);
        if (!p) return "";
        sum += p.priceCents * qty;
        return `<li>${qty} × ${p.name} — ${euro(p.priceCents * qty)}</li>`;
      })
      .join("");
    return `<span class="mode-tag">Kasse im Testmodus</span>
      <p>Es wird <strong>keine Zahlung</strong> ausgeführt. Stripe ist noch nicht verbunden.</p>
      <ul>${rows}</ul>
      <div class="sub"><span>Summe</span><span>${euro(sum)}</span></div>
      <p class="note">${catalog.taxNote}</p>
      <p class="note">${catalog.shippingNote}</p>
      <button type="button" class="btn ghost" data-close="checkout">Schließen</button>`;
  }

  function productIdFromHash(hash) {
    const m = hash.match(/^(?:shop\/)?produkt\/([^/?#]+)$/);
    return m ? decodeURIComponent(m[1]) : null;
  }

  function modeFromHash() {
    const hash = (location.hash || "").replace(/^#/, "");
    if (hash === "discord" || hash.startsWith("discord")) return { mode: "discord", productId: null };
    if (hash === "konto" || hash.startsWith("konto")) return { mode: "konto", productId: null };
    const pid = productIdFromHash(hash);
    if (pid) return { mode: "shop", productId: pid };
    if (hash === "shop" || hash.startsWith("shop")) return { mode: "shop", productId: null };
    const stored = localStorage.getItem(MODE_KEY);
    return { mode: stored === "discord" ? "discord" : "shop", productId: null };
  }


  function ensureIframe() {
    if (iframeLoaded) return;
    const frame = $("discord-frame");
    frame.src = "../index.html";
    iframeLoaded = true;
  }

  function applyMode(mode, productId, animate) {
    if (mode !== "konto") localStorage.setItem(MODE_KEY, mode);
    $("tab-shop").setAttribute("aria-selected", String(mode === "shop"));
    $("tab-discord").setAttribute("aria-selected", String(mode === "discord"));
    const accBtn = $("account-open");
    if (accBtn) accBtn.setAttribute("aria-current", mode === "konto" ? "page" : "false");
    const accView = $("account-view");
    if (accView) accView.hidden = mode !== "konto";
    const swap = () => {
      if (mode === "konto") {
        $("shop-view").hidden = true;
        $("detail-view").hidden = true;
        $("discord-view").hidden = true;
        document.body.classList.remove("is-detail", "is-discord");
        document.body.classList.add("is-shop");
        const sticky = $("detail-sticky");
        if (sticky) sticky.hidden = true;
        closeLightbox();
        closeCart();
        renderAccount();
      } else if (mode === "discord") {
        $("shop-view").hidden = true;
        $("detail-view").hidden = true;
        document.body.classList.remove("is-detail");
        const sticky = $("detail-sticky");
        if (sticky) sticky.hidden = true;
        closeLightbox();
        $("discord-view").hidden = false;
        ensureIframe();
        document.body.classList.add("is-discord");
        document.body.classList.remove("is-shop");
      } else if (productId) {
        $("discord-view").hidden = true;
        document.body.classList.add("is-shop");
        document.body.classList.remove("is-discord");
        renderDetail(productId);
      } else {
        $("discord-view").hidden = true;
        $("detail-view").hidden = true;
        document.body.classList.remove("is-detail");
        const sticky = $("detail-sticky");
        if (sticky) sticky.hidden = true;
        closeLightbox();
        $("shop-view").hidden = false;
        document.body.classList.add("is-shop");
        document.body.classList.remove("is-discord");
      }
    };
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!animate || reduce) {
      swap();
      afterViewSwap(mode, productId);
      return;
    }
    const wipe = $("wipe");
    wipe.hidden = false;
    wipe.className = "wipe on";
    setTimeout(() => {
      swap();
      afterViewSwap(mode, productId);
      wipe.className = "wipe on out";
      setTimeout(() => {
        wipe.className = "wipe";
        wipe.hidden = true;
      }, 360);
    }, 280);
  }

  function setMode(mode, opts = {}) {
    const productId = opts.productId || null;
    const animate = opts.animate !== false;
    const fromPop = !!opts.fromPop;

    if (!fromPop) {
      const cur = history.state || {};
      if (mode === "konto") {
        if (cur.view !== "konto") {
          rememberShopScroll();
          commitNav(mode, null, false);
        }
        productEntryFromShop = false;
      } else if (cur.view === "konto") {
        commitNav(mode, productId, false);
        productEntryFromShop = false;
      } else if (mode === "shop" && !productId) {
        if (cur.view === "product" && productEntryFromShop) {
          history.back();
          return;
        }
        commitNav(mode, null, cur.view !== "product");
        productEntryFromShop = false;
      } else if (productId) {
        if (shopGridVisible() || cur.view === "shop" || !cur.view) {
          rememberShopScroll();
          commitNav(mode, productId, false);
          productEntryFromShop = true;
        } else if (cur.view === "product" && cur.id !== productId) {
          commitNav(mode, productId, false);
        } else {
          rememberShopScroll();
          commitNav(mode, productId, true);
        }
      } else {
        commitNav(mode, productId, true);
        productEntryFromShop = false;
      }
    }

    applyMode(mode, productId, animate);
  }

  function applyState(state) {
    const st = state && state.view ? state : stateFromHash();
    if (st.view === "shop") productEntryFromShop = false;
    else if (st.view === "product") productEntryFromShop = true;
    if (st.view === "discord") setMode("discord", { animate: false, fromPop: true });
    else if (st.view === "konto") setMode("konto", { animate: false, fromPop: true });
    else setMode("shop", { productId: st.id || null, animate: false, fromPop: true });
  }


  function prefersReducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function setupShowcase() {
    const products = (catalog.products || []).slice();
    setupFeat(products);
    setupTurn(products);
    setupSoonCta();
    setupNewsletter();
  }

  function setupSoonCta() {
    const cta = $("soon-cta");
    if (!cta) return;
    cta.addEventListener("click", () => {
      const target = $("katalog");
      if (!target) return;
      target.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
      const q = $("q");
      if (q) q.focus({ preventScroll: true });
    });
  }

  function setupNewsletter() {
    const form = $("news-form");
    if (!form || form.dataset.bound) return;
    form.dataset.bound = "1";
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const note = $("news-note");
      if (note) {
        note.hidden = false;
        note.setAttribute("role", "status");
      }
      const email = $("news-email");
      if (email) email.value = "";
      return false;
    });
  }

  function setupFeat(products) {
    const track = $("feat-track");
    const dots = $("feat-dots");
    const viewport = $("feat-viewport");
    const root = $("feat");
    if (!track || !dots || !viewport || !products.length) return;
    const n = products.length;
    const reduce = prefersReducedMotion();

    const cardHtml = (p, real, clone) => {
      const href = `#produkt/${encodeURIComponent(p.id)}`;
      const price = hasPrice(p) ? `<p class="price">${euro(p.priceCents)}</p>` : `<p class="price pending">Preis folgt</p>`;
      return `<article class="feat-card" data-feat-id="${escapeHtml(p.id)}" data-real-index="${real}"${clone ? ' data-clone="1"' : ""}>
        <a href="${href}" draggable="false">
          <img src="${escapeHtml(p.image)}" alt="${clone ? "" : escapeHtml(p.name)}">
          <h2>${escapeHtml(p.name)}</h2>
          ${languageBadge(p)}
          ${price}
        </a>
      </article>`;
    };

    const copies = [];
    for (let set = 0; set < 3; set++) {
      products.forEach((p, real) => copies.push(cardHtml(p, real, set !== 1)));
    }
    track.innerHTML = copies.join("");
    dots.innerHTML = products.map((p, idx) =>
      `<button type="button" class="feat-dot" data-feat-dot="${idx}" aria-label="Artikel ${idx + 1} von ${n}: ${escapeHtml(p.name)}"></button>`
    ).join("");

    const cards = Array.from(track.children);
    const dotEls = Array.from(dots.children);
    let index = n;
    let dragging = false;
    let startX = 0;
    let lastX = 0;
    let startT = 0;
    let moved = false;
    let wrapping = false;
    let autoTimer = 0;
    let idleTimer = 0;
    const STEP_MS = 4000;
    const IDLE_MS = 6000;

    const realIndex = (i) => ((i % n) + n) % n;

    const announce = () => {
      const status = $("feat-status");
      const p = products[realIndex(index)];
      if (status && p) status.textContent = `Artikel ${realIndex(index) + 1} von ${n}: ${p.name}`;
    };

    const layout = (animate) => {
      const activeReal = realIndex(index);
      cards.forEach((card, i) => {
        const on = i === index;
        card.classList.toggle("is-active", on);
        card.setAttribute("aria-hidden", on ? "false" : "true");
      });
      dotEls.forEach((d, i) => d.setAttribute("aria-current", i === activeReal ? "true" : "false"));
      const card = cards[index];
      if (!card) return;
      track.classList.toggle("is-animating", !!animate && !reduce);
      const vp = viewport.getBoundingClientRect();
      const current = getTranslate(track);
      const cr = card.getBoundingClientRect();
      const next = current + (vp.left + vp.width / 2) - (cr.left + cr.width / 2);
      track.style.transform = `translateX(${next}px)`;
      announce();
    };

    const jumpTo = (i) => {
      index = i;
      track.classList.remove("is-animating");
      track.style.transition = "none";
      layout(false);
      void track.offsetWidth;
      track.style.transition = "";
      wrapping = false;
    };

    const normalize = () => {
      if (index >= 2 * n) jumpTo(index - n);
      else if (index < n) jumpTo(index + n);
      else wrapping = false;
    };

    const go = (i, animate = true) => {
      if (wrapping && animate) return;
      index = i;
      const needsWrap = index >= 2 * n || index < n;
      if (animate && !reduce && needsWrap) wrapping = true;
      layout(animate && !reduce);
      if (!animate || reduce) normalize();
    };

    const goToReal = (r, animate = true) => {
      const target = ((r % n) + n) % n;
      const cands = [target, target + n, target + 2 * n];
      let best = cands[0];
      cands.forEach((c) => {
        if (Math.abs(c - index) < Math.abs(best - index)) best = c;
      });
      go(best, animate);
    };

    const stopAuto = () => {
      window.clearTimeout(autoTimer);
      autoTimer = 0;
    };

    const startAuto = () => {
      stopAuto();
      if (reduce) return;
      if (document.visibilityState === "hidden") return;
      const vis = viewport.getBoundingClientRect();
      if (vis.bottom < 0 || vis.top > (window.innerHeight || 0)) return;
      autoTimer = window.setTimeout(() => {
        go(index + 1);
        startAuto();
      }, STEP_MS);
    };

    const bumpIdle = () => {
      stopAuto();
      window.clearTimeout(idleTimer);
      if (reduce) return;
      idleTimer = window.setTimeout(() => startAuto(), IDLE_MS);
    };

    track.addEventListener("transitionend", (e) => {
      if (e.target !== track) return;
      if (e.propertyName && e.propertyName !== "transform") return;
      normalize();
    });

    ["feat-prev", "feat-next"].forEach((id) => {
      const btn = $(id);
      if (!btn) return;
      btn.addEventListener("pointerdown", (e) => e.stopPropagation());
      btn.addEventListener("click", () => {
        go(id === "feat-prev" ? index - 1 : index + 1);
        bumpIdle();
      });
    });
    dots.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-feat-dot]");
      if (!btn) return;
      goToReal(Number(btn.getAttribute("data-feat-dot")));
      bumpIdle();
    });
    track.addEventListener("click", (e) => {
      if (moved) {
        e.preventDefault();
        return;
      }
      const card = e.target.closest(".feat-card");
      if (!card) return;
      const i = cards.indexOf(card);
      if (i >= 0 && i !== index) {
        e.preventDefault();
        go(i);
        bumpIdle();
      }
    });

    const onDown = (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.target.closest(".feat-nav, .feat-dot, button")) return;
      dragging = true;
      moved = false;
      wrapping = false;
      startX = lastX = e.clientX;
      startT = getTranslate(track);
      track.classList.remove("is-animating");
      stopAuto();
      window.clearTimeout(idleTimer);
    };
    const onMove = (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 6) {
        if (!moved) {
          try { viewport.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
        }
        moved = true;
      }
      lastX = e.clientX;
      if (moved) track.style.transform = `translateX(${startT + dx}px)`;
    };
    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      const dx = lastX - startX;
      if (dx > 50) go(index - 1);
      else if (dx < -50) go(index + 1);
      else go(index);
      bumpIdle();
      if (moved) window.setTimeout(() => { moved = false; }, 0);
    };
    viewport.addEventListener("pointerdown", onDown);
    viewport.addEventListener("pointermove", onMove);
    viewport.addEventListener("pointerup", onUp);
    viewport.addEventListener("pointercancel", onUp);

    viewport.setAttribute("tabindex", "0");
    viewport.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") { e.preventDefault(); go(index - 1); bumpIdle(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); go(index + 1); bumpIdle(); }
      else if (e.key === "Home") { e.preventDefault(); goToReal(0); bumpIdle(); }
      else if (e.key === "End") { e.preventDefault(); goToReal(n - 1); bumpIdle(); }
    });

    const hoverRoot = root || viewport;
    hoverRoot.addEventListener("mouseenter", () => { stopAuto(); window.clearTimeout(idleTimer); });
    hoverRoot.addEventListener("mouseleave", bumpIdle);
    hoverRoot.addEventListener("focusin", () => { stopAuto(); window.clearTimeout(idleTimer); });
    hoverRoot.addEventListener("focusout", (e) => {
      if (!hoverRoot.contains(e.relatedTarget)) bumpIdle();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        stopAuto();
        window.clearTimeout(idleTimer);
      } else bumpIdle();
    });
    if ("IntersectionObserver" in window) {
      let wasOff = false;
      const io = new IntersectionObserver((entries) => {
        const on = entries.some((en) => en.isIntersecting);
        if (!on) {
          wasOff = true;
          stopAuto();
          window.clearTimeout(idleTimer);
        } else if (wasOff) {
          wasOff = false;
          bumpIdle();
        }
      }, { threshold: 0.35 });
      io.observe(viewport);
    }

    const ro = new ResizeObserver(() => layout(false));
    ro.observe(viewport);
    requestAnimationFrame(() => {
      jumpTo(n);
      if (!reduce) startAuto();
    });
  }

  function getTranslate(el) {
    const matrix = getComputedStyle(el).transform;
    if (!matrix || matrix === "none") return 0;
    const m = matrix.match(/matrix\(([^)]+)\)/);
    if (m) return parseFloat(m[1].split(",")[4]);
    const t = matrix.match(/translateX\(([-0-9.]+)px\)/);
    return t ? parseFloat(t[1]) : 0;
  }

  function setupTurn(products) {
    const row = $("turn-row");
    if (!row || !products.length) return;
    row.innerHTML = products.map((p) => `
      <figure class="turn-item">
        <div class="turn-stage">
          <div class="box3d" tabindex="0" data-box-id="${escapeHtml(p.id)}" aria-label="${escapeHtml(p.name)} drehen. Ziehen oder Pfeiltasten.">
            <div class="box3d-face front"><img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}"></div>
            <div class="box3d-face back" aria-hidden="true"></div>
            <div class="box3d-face left" aria-hidden="true"></div>
            <div class="box3d-face right" aria-hidden="true"></div>
            <div class="box3d-face top" aria-hidden="true"></div>
            <div class="box3d-face bottom" aria-hidden="true"></div>
          </div>
        </div>
        <figcaption><a href="#produkt/${encodeURIComponent(p.id)}">${escapeHtml(p.name)}</a></figcaption>
      </figure>`).join("");

    const boxes = Array.from(row.querySelectorAll(".box3d"));
    boxes.forEach((box) => {
      box._angle = 18 + Math.random() * 24;
      box.style.setProperty("--ry", box._angle + "deg");
    });

    let dragging = null;
    let lastX = 0;
    const reduce = prefersReducedMotion();
    let visible = true;

    boxes.forEach((box) => {
      box.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        dragging = box;
        lastX = e.clientX;
        box.classList.add("is-drag");
        box.setPointerCapture(e.pointerId);
        e.preventDefault();
      });
      box.addEventListener("pointermove", (e) => {
        if (dragging !== box) return;
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        box._angle += dx * 0.55;
        box.style.setProperty("--ry", box._angle + "deg");
      });
      const end = () => {
        if (dragging !== box) return;
        dragging = null;
        box.classList.remove("is-drag");
      };
      box.addEventListener("pointerup", end);
      box.addEventListener("pointercancel", end);
      box.addEventListener("keydown", (e) => {
        if (e.key === "ArrowLeft") { e.preventDefault(); box._angle -= 22; box.style.setProperty("--ry", box._angle + "deg"); }
        else if (e.key === "ArrowRight") { e.preventDefault(); box._angle += 22; box.style.setProperty("--ry", box._angle + "deg"); }
      });
    });

    const prev = $("turn-prev");
    const next = $("turn-next");
    if (prev) prev.addEventListener("click", () => row.scrollBy({ left: -220, behavior: reduce ? "auto" : "smooth" }));
    if (next) next.addEventListener("click", () => row.scrollBy({ left: 220, behavior: reduce ? "auto" : "smooth" }));

    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((entries) => {
        visible = entries.some((en) => en.isIntersecting);
      }, { threshold: 0.15 });
      io.observe(row);
    }

    if (!reduce) {
      let last = performance.now();
      const tick = (now) => {
        const dt = Math.min(32, now - last);
        last = now;
        if (visible && document.visibilityState !== "hidden") {
          boxes.forEach((box) => {
            if (dragging === box || box.matches(":hover") || document.activeElement === box) return;
            box._angle += dt * 0.012;
            box.style.setProperty("--ry", box._angle + "deg");
          });
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  }

  /* ---------- Kundenkonto (optional) ---------- */
  const SESSION_KEY = "pulltopia-shop-test-session";
  const initialHash = location.hash || "";
  const WISH_KEY = "pulltopia-shop-test-wishlist";
  const acct = {
    token: null,
    user: null,
    address: null,
    wishlist: [],
    orders: null,
    loaded: false,
    loading: false,
    discord: false,
    tab: "login",
    editAddress: false,
    confirmDelete: false,
    flash: "",
    flashKind: "info",
  };
  try { acct.token = sessionStorage.getItem(SESSION_KEY) || null; } catch { acct.token = null; }

  const heartIcon = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.4C1.4 7.6 3.6 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.6 3.1 4.3 6.6-1.8 4.8-9.3 9.4-9.3 9.4Z" fill="var(--heart-fill,none)" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
  const personIcon = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8.2" r="3.8"/><path d="M4.5 20.2c1.2-3.8 4.2-5.7 7.5-5.7s6.3 1.9 7.5 5.7"/></svg>`;
  const chatIcon = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4.5 3.5V17H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"/><circle cx="9" cy="11" r="1" fill="currentColor"/><circle cx="15" cy="11" r="1" fill="currentColor"/></svg>`;

  function setToken(t) {
    acct.token = t || null;
    try {
      if (t) sessionStorage.setItem(SESSION_KEY, t);
      else sessionStorage.removeItem(SESSION_KEY);
    } catch { /* ignore */ }
  }

  function authHeaders() {
    return acct.token ? { authorization: `Bearer ${acct.token}` } : {};
  }

  async function api(path, opts = {}) {
    const base = checkoutUrl();
    if (!base) throw new Error("Kundenkonten sind gerade nicht erreichbar.");
    const init = { method: opts.method || "GET", headers: { ...authHeaders() } };
    if (opts.body !== undefined) {
      init.headers["content-type"] = "application/json";
      init.body = JSON.stringify(opts.body);
    }
    let res;
    try {
      res = await fetch(base + path, init);
    } catch {
      throw new Error("Keine Verbindung. Bitte versuche es gleich noch einmal.");
    }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && acct.token && !path.startsWith("/auth/")) {
      logoutLocal();
      acct.flash = "Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.";
      acct.flashKind = "info";
    }
    if (!res.ok) {
      const err = new Error(data.error || "Da ist etwas schiefgelaufen.");
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function loadLocalWish() {
    try {
      const raw = JSON.parse(localStorage.getItem(WISH_KEY) || "[]");
      return Array.isArray(raw) ? raw.filter((x) => typeof x === "string").slice(0, 200) : [];
    } catch {
      return [];
    }
  }
  function saveLocalWish(list) {
    try { localStorage.setItem(WISH_KEY, JSON.stringify(list)); } catch { /* ignore */ }
  }
  function wishList() {
    return acct.user ? acct.wishlist : loadLocalWish();
  }
  function isWished(id) {
    return wishList().includes(id);
  }

  function wishBtn(id, cls = "") {
    const on = isWished(id);
    return `<button type="button" class="wish ${cls}" data-wish="${escapeHtml(id)}" aria-pressed="${on}" aria-label="${on ? "Von der Merkliste entfernen" : "Auf die Merkliste"}">${heartIcon}</button>`;
  }

  function syncWishButtons() {
    const list = wishList();
    document.querySelectorAll("[data-wish]").forEach((b) => {
      const on = list.includes(b.getAttribute("data-wish"));
      b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", on ? "Von der Merkliste entfernen" : "Auf die Merkliste");
    });
  }

  async function toggleWish(id) {
    if (!id) return;
    const list = wishList().slice();
    const i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1);
    else list.push(id);
    if (acct.user) {
      const before = acct.wishlist;
      acct.wishlist = list;
      syncWishButtons();
      if (accountVisible()) renderAccount();
      try {
        const r = await api("/account/wishlist", { method: "PUT", body: { ids: list } });
        acct.wishlist = r.wishlist || list;
      } catch {
        acct.wishlist = before;
      }
    } else {
      saveLocalWish(list);
    }
    syncWishButtons();
    if (accountVisible()) renderAccount();
  }

  function syncAccountButton() {
    const btn = $("account-open");
    if (!btn) return;
    const on = !!acct.user;
    btn.classList.toggle("is-in", on);
    const label = btn.querySelector(".acc-label");
    if (label) label.textContent = on ? "Mein Konto" : "Anmelden";
    btn.setAttribute("aria-label", on ? "Mein Konto" : "Anmelden oder registrieren");
  }

  function accountVisible() {
    const v = $("account-view");
    return !!(v && !v.hidden);
  }

  function logoutLocal() {
    setToken(null);
    acct.user = null;
    acct.address = null;
    acct.wishlist = [];
    acct.orders = null;
    acct.loaded = false;
    acct.editAddress = false;
    acct.confirmDelete = false;
    syncAccountButton();
    syncWishButtons();
  }

  async function loadAccount() {
    if (!acct.token) {
      acct.loaded = true;
      return;
    }
    acct.loading = true;
    try {
      const data = await api("/account");
      acct.user = data.user;
      acct.address = data.address;
      acct.wishlist = data.wishlist || [];
      // lokale Merkliste beim ersten Laden übernehmen
      const local = loadLocalWish();
      const merged = [...new Set([...acct.wishlist, ...local])];
      if (local.length && merged.length !== acct.wishlist.length) {
        try {
          const r = await api("/account/wishlist", { method: "PUT", body: { ids: merged } });
          acct.wishlist = r.wishlist || merged;
        } catch { /* lokal bleibt erhalten */ }
      }
      if (local.length) saveLocalWish([]);
    } catch {
      if (!acct.token) acct.user = null;
    } finally {
      acct.loading = false;
      acct.loaded = true;
      syncAccountButton();
      syncWishButtons();
    }
  }

  async function loadOrders() {
    try {
      const r = await api("/account/orders");
      acct.orders = r.orders || [];
    } catch {
      acct.orders = acct.orders || [];
    }
    if (accountVisible()) renderAccount();
  }

  async function afterLogin(data) {
    setToken(data.token);
    acct.user = data.user;
    acct.loaded = false;
    acct.orders = null;
    acct.flash = "";
    await loadAccount();
    renderAccount();
    loadOrders();
    scrollWindow(0);
  }

  const fmtDate = (sec) => {
    try {
      return new Date(sec * 1000).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
    } catch {
      return "";
    }
  };

  function testNotice() {
    return `<div class="acc-note" role="note">
      <strong>Testseite – bitte keine echten Daten eingeben.</strong>
      <a href="#konto" class="acc-dsl" data-acc="dsl">Datenschutz (folgt)</a>
      <p class="acc-dsl-msg" id="acc-dsl-msg" hidden>Die Datenschutzerklärung für Kundenkonten wird vor dem echten Start ergänzt.</p>
    </div>`;
  }

  function flashHtml() {
    if (!acct.flash) return "";
    return `<p class="acc-flash ${acct.flashKind === "ok" ? "ok" : ""}" role="status">${escapeHtml(acct.flash)}</p>`;
  }

  function discordBlock() {
    if (acct.discord) {
      return `<a class="acc-discord" href="${escapeHtml(checkoutUrl())}/auth/discord/start" data-acc="discord">${chatIcon}<span>Mit Discord anmelden</span></a>`;
    }
    return `<button type="button" class="acc-discord" disabled aria-describedby="discord-soon">${chatIcon}<span>Mit Discord anmelden</span></button>
      <p class="acc-soon" id="discord-soon">Discord-Anmeldung folgt in Kürze</p>`;
  }

  function authHtml() {
    const login = acct.tab !== "register";
    return `
      <div class="acc-auth">
        <div class="acc-head">
          <span class="acc-crest"><img src="../assets/img/logo-64.webp" width="44" height="44" alt=""></span>
          <div>
            <p class="acc-kicker">Kundenkonto · freiwillig</p>
            <h1>${login ? "Willkommen zurück" : "Konto erstellen"}</h1>
          </div>
        </div>
        <p class="acc-lead">Ein Konto ist nicht nötig – du kannst weiterhin als Gast bestellen. Mit Konto siehst du deine Bestellungen, speicherst deine Lieferadresse und deine Merkliste.</p>
        ${flashHtml()}
        <div class="acc-tabs" role="tablist" aria-label="Anmelden oder registrieren">
          <button type="button" role="tab" id="acc-tab-login" aria-selected="${login}" data-acc="tab" data-tab="login">Anmelden</button>
          <button type="button" role="tab" id="acc-tab-register" aria-selected="${!login}" data-acc="tab" data-tab="register">Registrieren</button>
        </div>
        <form class="acc-form" id="${login ? "acc-login" : "acc-register"}" novalidate>
          <label class="acc-field"><span>E-Mail-Adresse</span>
            <input type="email" name="email" id="acc-email" autocomplete="${login ? "username" : "email"}" inputmode="email" required maxlength="254" placeholder="name@beispiel.de">
          </label>
          <label class="acc-field"><span>Passwort</span>
            <input type="password" name="password" id="acc-password" autocomplete="${login ? "current-password" : "new-password"}" required ${login ? "" : 'minlength="10"'} maxlength="200" placeholder="${login ? "Dein Passwort" : "Mindestens 10 Zeichen"}">
          </label>
          ${login ? "" : `<label class="acc-field"><span>Passwort wiederholen</span>
            <input type="password" name="password2" id="acc-password2" autocomplete="new-password" required minlength="10" maxlength="200" placeholder="Noch einmal eingeben">
          </label>`}
          <p class="acc-error" id="acc-error" role="alert" hidden></p>
          <button type="submit" class="btn acc-submit">${login ? "Anmelden" : "Konto erstellen"}</button>
        </form>
        <div class="acc-or"><span>oder</span></div>
        ${discordBlock()}
        <button type="button" class="btn ghost acc-guest" data-acc="shop">Weiter als Gast einkaufen</button>
        <p class="acc-fine">${login ? "Passwort vergessen? Das Zurücksetzen per E-Mail folgt später." : "Es wird noch keine Bestätigungs-E-Mail verschickt."}</p>
      </div>`;
  }

  function ordersHtml() {
    if (acct.orders === null) return `<p class="acc-muted">Bestellungen werden geladen …</p>`;
    if (!acct.orders.length) {
      return `<div class="acc-empty">
        <p>Noch keine Bestellungen.</p>
        <p class="acc-muted">Testbestellungen, die du angemeldet startest, erscheinen hier.</p>
        <button type="button" class="btn ghost" data-acc="shop">Zum Shop</button>
      </div>`;
    }
    return `<ul class="acc-orders">${acct.orders.map((o) => `
      <li>
        <div class="acc-order-top"><strong>Testbestellung …${escapeHtml(o.ref)}</strong><span class="acc-pill">${escapeHtml(o.status)}</span></div>
        <div class="acc-muted">${fmtDate(o.createdAt)} · ${euro(o.totalCents)}</div>
        <div class="acc-muted">${(o.items || []).map((i) => `${Number(i.qty) || 1} × ${escapeHtml(i.name)}`).join(", ")}</div>
      </li>`).join("")}</ul>`;
  }

  function addressHtml() {
    const a = acct.address;
    if (a && !acct.editAddress) {
      return `<address class="acc-addr">
          ${escapeHtml(a.name)}<br>${escapeHtml(a.street)}${a.extra ? `<br>${escapeHtml(a.extra)}` : ""}<br>${escapeHtml(a.zip)} ${escapeHtml(a.city)}<br>${escapeHtml(a.country)}
        </address>
        <div class="acc-row">
          <button type="button" class="btn ghost" data-acc="edit-address">Bearbeiten</button>
          <button type="button" class="btn ghost danger" data-acc="delete-address">Löschen</button>
        </div>`;
    }
    const v = a || { country: "Deutschland" };
    const f = (k) => escapeHtml(v[k] || "");
    return `<form class="acc-form" id="acc-address" novalidate>
        <label class="acc-field"><span>Vor- und Nachname</span><input name="name" autocomplete="name" maxlength="80" value="${f("name")}" required></label>
        <label class="acc-field"><span>Straße und Hausnummer</span><input name="street" autocomplete="address-line1" maxlength="120" value="${f("street")}" required></label>
        <label class="acc-field"><span>Adresszusatz <small>(optional)</small></span><input name="extra" autocomplete="address-line2" maxlength="120" value="${f("extra")}"></label>
        <div class="acc-two">
          <label class="acc-field"><span>PLZ</span><input name="zip" autocomplete="postal-code" inputmode="numeric" maxlength="12" value="${f("zip")}" required></label>
          <label class="acc-field"><span>Ort</span><input name="city" autocomplete="address-level2" maxlength="80" value="${f("city")}" required></label>
        </div>
        <label class="acc-field"><span>Land</span><input name="country" autocomplete="country-name" maxlength="60" value="${f("country")}"></label>
        <p class="acc-error" id="acc-addr-error" role="alert" hidden></p>
        <div class="acc-row">
          <button type="submit" class="btn">Adresse speichern</button>
          ${a ? `<button type="button" class="btn ghost" data-acc="cancel-address">Abbrechen</button>` : ""}
        </div>
      </form>`;
  }

  function wishHtml() {
    const items = wishList().map((id) => product(id)).filter(Boolean);
    if (!items.length) {
      return `<div class="acc-empty"><p>Deine Merkliste ist leer.</p><p class="acc-muted">Tippe bei einem Artikel auf das Herz, um ihn zu merken.</p></div>`;
    }
    return `<ul class="acc-wish">${items.map((p) => `
      <li>
        <a href="#produkt/${encodeURIComponent(p.id)}" class="acc-wish-pic"><img src="${escapeHtml(p.image)}" alt="" loading="lazy"></a>
        <div class="acc-wish-copy">
          <a href="#produkt/${encodeURIComponent(p.id)}">${escapeHtml(p.name)}</a>
          <span class="acc-muted">${hasPrice(p) ? euro(p.priceCents) : "Preis folgt"}</span>
        </div>
        ${wishBtn(p.id, "sm")}
      </li>`).join("")}</ul>`;
  }

  function dashboardHtml() {
    const u = acct.user || {};
    const name = u.method === "discord" ? (u.discordName || "Discord") : (u.email || "");
    const initial = (name || "P").trim().charAt(0).toUpperCase() || "P";
    return `
      <div class="acc-dash">
        <div class="acc-profile">
          <span class="acc-avatar" aria-hidden="true">${escapeHtml(initial)}</span>
          <div class="acc-profile-copy">
            <p class="acc-kicker">Mein Konto</p>
            <h1 class="acc-name">${escapeHtml(name)}</h1>
            <p class="acc-muted">${u.method === "discord" ? "Angemeldet mit Discord" : "Angemeldet mit E-Mail"}${u.createdAt ? ` · dabei seit ${fmtDate(u.createdAt)}` : ""}</p>
          </div>
        </div>
        ${flashHtml()}
        <div class="acc-grid">
          <section class="acc-card" aria-labelledby="acc-orders-h">
            <h2 id="acc-orders-h">Bestellungen</h2>
            ${ordersHtml()}
          </section>
          <section class="acc-card" aria-labelledby="acc-addr-h">
            <h2 id="acc-addr-h">Lieferadresse</h2>
            ${addressHtml()}
          </section>
          <section class="acc-card" aria-labelledby="acc-wish-h">
            <h2 id="acc-wish-h">Merkliste <span class="acc-count">${wishList().filter((id) => product(id)).length}</span></h2>
            ${wishHtml()}
          </section>
          <section class="acc-card" aria-labelledby="acc-set-h">
            <h2 id="acc-set-h">Konto</h2>
            <button type="button" class="btn ghost" data-acc="logout">Abmelden</button>
            ${acct.confirmDelete
              ? `<div class="acc-confirm" role="alertdialog" aria-labelledby="acc-del-q">
                  <p id="acc-del-q"><strong>Konto wirklich löschen?</strong> Profil, Lieferadresse, Merkliste und die Zuordnung deiner Bestellungen werden sofort gelöscht.</p>
                  <div class="acc-row">
                    <button type="button" class="btn danger-solid" data-acc="delete-confirm">Ja, endgültig löschen</button>
                    <button type="button" class="btn ghost" data-acc="delete-cancel">Abbrechen</button>
                  </div>
                </div>`
              : `<button type="button" class="btn ghost danger" data-acc="delete">Konto löschen</button>`}
          </section>
        </div>
      </div>`;
  }

  function renderAccount() {
    const root = $("account-body");
    if (!root) return;
    if (acct.token && !acct.loaded) {
      root.innerHTML = `${testNotice()}<p class="acc-muted acc-loading">Konto wird geladen …</p>`;
      if (!acct.loading) loadAccount().then(() => { renderAccount(); if (acct.user) loadOrders(); });
      return;
    }
    root.innerHTML = testNotice() + (acct.user ? dashboardHtml() : authHtml());
  }

  function showError(id, msg) {
    const el = $(id);
    if (!el) return;
    el.textContent = msg;
    el.hidden = !msg;
  }

  const EMAIL_OK = /^[^\s@<>()"',;:]{1,64}@[^\s@<>()"',;:]{1,190}\.[a-z]{2,24}$/i;

  async function submitAuth(form) {
    const register = form.id === "acc-register";
    const email = String(form.email.value || "").trim();
    const password = String(form.password.value || "");
    if (!EMAIL_OK.test(email)) return showError("acc-error", "Bitte gib eine gültige E-Mail-Adresse ein.");
    if (register) {
      if (password.length < 10) return showError("acc-error", "Das Passwort braucht mindestens 10 Zeichen.");
      if (password !== String(form.password2.value || "")) return showError("acc-error", "Die Passwörter stimmen nicht überein.");
    } else if (!password) {
      return showError("acc-error", "Bitte gib dein Passwort ein.");
    }
    const btn = form.querySelector("button[type=submit]");
    btn.disabled = true;
    showError("acc-error", "");
    try {
      const data = await api(register ? "/auth/register" : "/auth/login", { method: "POST", body: { email, password } });
      await afterLogin(data);
    } catch (err) {
      showError("acc-error", err.message);
      btn.disabled = false;
    }
  }

  async function submitAddress(form) {
    const body = {};
    ["name", "street", "extra", "zip", "city", "country"].forEach((k) => { body[k] = String(form[k].value || "").trim(); });
    if (!body.name || !body.street || !body.zip || !body.city) {
      return showError("acc-addr-error", "Bitte fülle Name, Straße, PLZ und Ort aus.");
    }
    const btn = form.querySelector("button[type=submit]");
    btn.disabled = true;
    try {
      const r = await api("/account/address", { method: "PUT", body });
      acct.address = r.address;
      acct.editAddress = false;
      acct.flash = "Lieferadresse gespeichert.";
      acct.flashKind = "ok";
      renderAccount();
    } catch (err) {
      showError("acc-addr-error", err.message);
      btn.disabled = false;
    }
  }

  async function accountAction(el) {
    const act = el.getAttribute("data-acc");
    if (act === "tab") {
      acct.tab = el.getAttribute("data-tab") === "register" ? "register" : "login";
      acct.flash = "";
      renderAccount();
      const first = $("acc-email");
      if (first) first.focus({ preventScroll: true });
    } else if (act === "shop") {
      setMode("shop", { animate: false });
    } else if (act === "dsl") {
      const m = $("acc-dsl-msg");
      if (m) m.hidden = !m.hidden;
    } else if (act === "logout") {
      try { await api("/auth/logout", { method: "POST", body: {} }); } catch { /* lokal trotzdem abmelden */ }
      logoutLocal();
      acct.tab = "login";
      acct.flash = "Du bist abgemeldet.";
      acct.flashKind = "ok";
      renderAccount();
    } else if (act === "edit-address") {
      acct.editAddress = true;
      acct.flash = "";
      renderAccount();
    } else if (act === "cancel-address") {
      acct.editAddress = false;
      renderAccount();
    } else if (act === "delete-address") {
      try {
        await api("/account/address", { method: "DELETE" });
        acct.address = null;
        acct.editAddress = false;
        acct.flash = "Lieferadresse gelöscht.";
        acct.flashKind = "ok";
      } catch (err) {
        acct.flash = err.message;
        acct.flashKind = "info";
      }
      renderAccount();
    } else if (act === "delete") {
      acct.confirmDelete = true;
      renderAccount();
    } else if (act === "delete-cancel") {
      acct.confirmDelete = false;
      renderAccount();
    } else if (act === "delete-confirm") {
      el.disabled = true;
      try {
        await api("/account", { method: "DELETE" });
        logoutLocal();
        saveLocalWish([]);
        acct.tab = "login";
        acct.flash = "Dein Konto und deine Daten wurden gelöscht.";
        acct.flashKind = "ok";
      } catch (err) {
        acct.flash = err.message;
        acct.flashKind = "info";
      }
      renderAccount();
      scrollWindow(0);
    }
  }

  function bindAccount() {
    const btn = $("account-open");
    if (btn) btn.addEventListener("click", () => setMode("konto", { animate: false }));
    const view = $("account-view");
    if (!view) return;
    view.addEventListener("click", (e) => {
      const el = e.target.closest("[data-acc]");
      if (!el || el.getAttribute("data-acc") === "discord") return;
      e.preventDefault();
      accountAction(el);
    });
    view.addEventListener("submit", (e) => {
      const form = e.target;
      e.preventDefault();
      if (form.id === "acc-login" || form.id === "acc-register") submitAuth(form);
      else if (form.id === "acc-address") submitAddress(form);
    });
  }

  // #konto?code=… (Discord-Rückkehr) oder #konto?fehler=…
  function takeHashParams() {
    const m = initialHash.match(/^#konto\?(.*)$/);
    if (!m) return null;
    const params = new URLSearchParams(m[1]);
    return { code: params.get("code"), error: params.get("fehler") };
  }

  async function initAccount() {
    const hp = takeHashParams();
    const base = checkoutUrl();
    if (base) {
      try {
        const res = await fetch(base + "/auth/config");
        const cfg = await res.json();
        acct.discord = !!cfg.discord;
      } catch { acct.discord = false; }
    }
    if (hp && hp.error) {
      acct.flash = hp.error === "discord-folgt"
        ? "Discord-Anmeldung folgt in Kürze."
        : "Die Discord-Anmeldung hat nicht geklappt. Bitte versuche es erneut.";
      acct.flashKind = "info";
    }
    if (hp && hp.code) {
      try {
        const data = await api("/auth/exchange", { method: "POST", body: { code: hp.code } });
        await afterLogin(data);
        return;
      } catch (err) {
        acct.flash = err.message;
      }
    }
    if (acct.token) await loadAccount();
    else acct.loaded = true;
    syncAccountButton();
    syncWishButtons();
    if (accountVisible()) {
      renderAccount();
      if (acct.user) loadOrders();
    }
  }

  function bind() {
    document.querySelectorAll("[data-mode]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        setMode(el.dataset.mode, { animate: true });
      });
    });
    $("cart-open").addEventListener("click", openCart);
    bindAccount();
    document.addEventListener("click", (e) => {
      if (e.target.closest("[data-wish]")) {
        e.preventDefault();
        toggleWish(e.target.closest("[data-wish]").getAttribute("data-wish"));
        return;
      }
      const produktLink = e.target.closest('a[href^="#produkt/"]');
      if (produktLink) {
        const href = produktLink.getAttribute("href") || "";
        const id = decodeURIComponent(href.replace(/^#produkt\//, ""));
        if (id) {
          e.preventDefault();
          setMode("shop", { productId: id, animate: false });
          return;
        }
      }
      const shopHome = e.target.closest('a[href="#shop"]');
      if (shopHome && !shopHome.hasAttribute("data-mode") && !shopHome.hasAttribute("data-crumb-cat")) {
        e.preventDefault();
        setMode("shop", { animate: false });
        return;
      }
      const crumb = e.target.closest("[data-crumb-cat]");
      if (crumb) {
        e.preventDefault();
        filter.cat = crumb.getAttribute("data-crumb-cat") || "all";
        setMode("shop", { animate: false });
        renderGrid();
        return;
      }
      const zoom = e.target.closest("[data-zoom]");
      if (zoom) {
        e.preventDefault();
        openLightbox(zoom.getAttribute("data-zoom"), zoom.getAttribute("data-zoom-alt") || "");
        return;
      }
      if (e.target.closest("[data-close='lightbox']")) {
        closeLightbox();
        return;
      }
      const addDetail = e.target.closest("[data-add-detail]");
      if (addDetail) {
        const id = addDetail.getAttribute("data-add-detail");
        const qty = Math.max(1, Number($("detail-view")?.dataset.qty || 1));
        addToCart(id, qty);
        openCart();
        return;
      }
      const dqty = e.target.closest("[data-detail-qty]");
      if (dqty) {
        const view = $("detail-view");
        const p = product(view.dataset.productId);
        if (!p || !canAdd(p)) return;
        const delta = Number(dqty.getAttribute("data-detail-qty"));
        view.dataset.qty = String(Math.max(1, Number(view.dataset.qty || 1) + delta));
        syncDetailTotals(p);
        return;
      }
      const add = e.target.closest("[data-add]");
      if (add) {
        addToCart(add.getAttribute("data-add"));
        openCart();
        return;
      }
      if (e.target.closest("[data-close='cart']")) {
        closeCart();
        return;
      }
      if (e.target.closest("[data-close='checkout']")) {
        $("checkout-modal").hidden = true;
        return;
      }
      const rm = e.target.closest("[data-remove]");
      if (rm) {
        setQty(rm.getAttribute("data-remove"), 0);
        return;
      }
      const q = e.target.closest("[data-qty]");
      if (q) {
        const id = q.getAttribute("data-qty");
        const d = Number(q.getAttribute("data-d"));
        setQty(id, (loadCart()[id] || 0) + d);
        return;
      }
      if (e.target.id === "to-checkout") {
        goCheckout();
      }
    });
    const ft = $("filter-toggle");
    if (ft) {
      ft.addEventListener("click", () => {
        const open = !$("filters").classList.contains("open");
        $("filters").classList.toggle("open", open);
        ft.setAttribute("aria-expanded", String(open));
      });
    }
    $("detail-back").addEventListener("click", () => setMode("shop", { animate: false }));
    document.querySelectorAll(".chip").forEach((c) => {
      c.addEventListener("click", () => {
        filter.cat = c.dataset.cat;
        if ($("detail-view") && !$("detail-view").hidden) setMode("shop", { animate: false });
        renderGrid();
      });
    });
    $("q").addEventListener("input", () => {
      filter.q = $("q").value.trim();
      renderGrid();
    });
    $("lang").addEventListener("change", () => {
      filter.lang = $("lang").value;
      renderGrid();
    });
    $("avail").addEventListener("change", () => {
      filter.avail = $("avail").value;
      renderGrid();
    });
    $("sort").addEventListener("change", () => {
      filter.sort = $("sort").value;
      renderGrid();
    });
    window.addEventListener("popstate", (e) => {
      if (ignoringPop) return;
      applyState(e.state);
    });
    window.addEventListener("hashchange", () => {
      if (ignoringPop) return;
      const parsed = stateFromHash();
      if (statesEqual(history.state, parsed)) return;
      withNavLock(() => history.replaceState(parsed, "", navUrl(parsed.view === "discord" || parsed.view === "konto" ? parsed.view : "shop", parsed.id || null)));
      applyState(parsed);
    });
    window.addEventListener("pageshow", (e) => {
      const st = history.state || stateFromHash();
      if (st.view === "product" || st.view === "konto") scrollWindow(0);
      else if (st.view === "shop") scrollWindow(shopScrollY);
      if (e.persisted) applyState(st);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if ($("product-lightbox") && !$("product-lightbox").hidden) {
          closeLightbox();
          return;
        }
        closeCart();
        $("checkout-modal").hidden = true;
      }
    });
  }

  async function init() {
    const introCtl = setupIntro();
    bind();
    syncCount();
    try {
      const res = await fetch("products.json", { cache: "no-cache" });
      if (!res.ok) throw new Error("Katalog nicht geladen");
      catalog = await res.json();
    } catch (err) {
      $("grid").innerHTML = "";
      $("empty").hidden = false;
      $("empty").textContent = "Der Beispielkatalog konnte nicht geladen werden.";
      console.warn(err);
    }
    const params = new URLSearchParams(location.search);
    const checkoutState = params.get("checkout");
    if (checkoutState === "success") {
      document.querySelector(".test-banner").textContent =
        "Testzahlung abgeschlossen – es wurde kein Geld abgebucht. Alle Artikel bleiben Beispielprodukte.";
      saveCart({});
      syncCount();
    } else if (checkoutState === "cancel") {
      document.querySelector(".test-banner").textContent =
        "Testkasse abgebrochen – es wurde nichts abgebucht.";
    }
    renderGrid();
    setupShowcase();
    const { mode, productId } = modeFromHash();
    const landing = navState(mode, productId);
    withNavLock(() => history.replaceState(landing, "", navUrl(mode, productId)));
    productEntryFromShop = false;
    applyMode(mode, productId, false);
    if (introCtl && introCtl.notifyLoaded) introCtl.notifyLoaded();
    initAccount();
  }

  init();
})();
