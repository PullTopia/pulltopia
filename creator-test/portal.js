"use strict";
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var show = function (id, on) { $(id).hidden = !on; };
  var q = new URLSearchParams(location.search);
  var FLASH = { sitzung: ["err", "Die Anmeldung ist abgelaufen oder ungültig. Bitte starte die Verbindung erneut."], abgelehnt: ["info", "Du hast den Zugriff bei TikTok nicht erlaubt. Es wurden keine Daten übernommen. Du kannst es jederzeit erneut versuchen."], fehlgeschlagen: ["err", "Die Verbindung mit TikTok hat nicht geklappt. Bitte versuche es in einem Moment erneut."] };
  function flash(kind, text) { var f = $("s-flash"); f.className = "msg " + kind; f.textContent = text; f.hidden = false; }
  function api(path, opt) {
    opt = opt || {};
    opt.credentials = "same-origin";
    if (opt.method === "POST") { opt.headers = { "X-PT": "1", "Content-Type": "application/json" }; opt.body = "{}"; }
    return fetch(path, opt).then(function (r) { var ct = r.headers.get("content-type") || ""; if (!ct.includes("application/json")) throw new Error("no-api"); return r.json().then(function (j) { return { ok: r.ok, status: r.status, data: j }; }); });
  }
  function fmt(ms) { return new Date(ms).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }); }
  function renderVideos(items) {
    var box = $("videos"); box.textContent = "";
    $("v-note").textContent = items.length ? "" : "Noch keine öffentlichen Videos gefunden.";
    items.forEach(function (v) {
      var a = document.createElement("a"); a.className = "video"; a.href = v.url; a.target = "_blank"; a.rel = "noopener noreferrer";
      var th = document.createElement("div"); th.className = "th";
      if (/^https:\/\//.test(v.thumb || "")) { var im = document.createElement("img"); im.src = v.thumb; im.alt = ""; im.loading = "lazy"; im.referrerPolicy = "no-referrer"; th.appendChild(im); } else th.textContent = "🎬";
      var p = document.createElement("p"); p.textContent = v.title || "Video";
      a.appendChild(th); a.appendChild(p); box.appendChild(a);
    });
  }
  function loadVideos() {
    api("api/videos").then(function (r) { if (r.ok) renderVideos(r.data.items || []); else $("v-note").textContent = r.data.error || "Videos konnten nicht geladen werden."; }).catch(function () { $("v-note").textContent = "Videos konnten nicht geladen werden."; });
  }
  function init() {
    show("s-load", false);
    if (q.get("fehler") && FLASH[q.get("fehler")]) flash(FLASH[q.get("fehler")][0], FLASH[q.get("fehler")][1]);
    if (q.get("verbunden") === "1") flash("ok", "✓ Verbunden! Dein TikTok-Konto ist jetzt mit PullTopia verknüpft.");
    if (q.has("fehler") || q.has("verbunden")) history.replaceState(null, "", location.pathname);
    api("api/status").then(function (r) {
      var d = r.data;
      if (d.connected) {
        $("acc-name").textContent = d.displayName; $("acc-scopes").textContent = (d.scopes || []).join(", ") || "–";
        show("s-on", true); loadVideos();
      } else show("s-off", true);
    }).catch(function () { show("s-preview", true); show("s-off", true); $("consent").disabled = true; });
  }
  var consent = $("consent"), btn = $("connect-btn");
  consent.addEventListener("change", function () { btn.setAttribute("aria-disabled", consent.checked ? "false" : "true"); });
  btn.addEventListener("click", function (e) { if (btn.getAttribute("aria-disabled") === "true") e.preventDefault(); });
  $("code-btn").addEventListener("click", function () {
    api("api/link-code", { method: "POST" }).then(function (r) {
      if (!r.ok) { flash("err", r.data.error || "Code konnte nicht erzeugt werden."); return; }
      $("code-val").textContent = r.data.code; $("code-exp").textContent = fmt(r.data.expiresAt); show("code-box", true);
    }).catch(function () { flash("err", "Code konnte nicht erzeugt werden."); });
  });
  $("off-btn").addEventListener("click", function () { show("off-confirm", true); });
  $("off-no").addEventListener("click", function () { show("off-confirm", false); });
  $("off-yes").addEventListener("click", function () {
    $("off-yes").disabled = true;
    api("api/disconnect", { method: "POST" }).then(function (r) {
      show("s-on", false); show("off-confirm", false); show("s-off", true); consent.checked = false; btn.setAttribute("aria-disabled", "true"); show("code-box", false);
      flash(r.data.revoked ? "ok" : "info", r.data.revoked ? "✓ Getrennt: Der Zugriff wurde bei TikTok widerrufen und deine Daten wurden gelöscht." : "Getrennt: Deine Daten bei PullTopia wurden gelöscht. Der Widerruf bei TikTok konnte nicht bestätigt werden – bitte entferne PullTopia zusätzlich in der TikTok-App unter Einstellungen → Sicherheit → Apps.");
    }).catch(function () { $("off-yes").disabled = false; flash("err", "Trennen hat nicht geklappt. Bitte versuche es erneut."); });
  });
  init();
})();
