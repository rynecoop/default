/*
 * 25fifteen — Free Website Audit widget
 * Self-contained, no dependencies. Drop into a Duda "HTML / Embed" element:
 *
 *   <div id="site-audit"></div>
 *   <script src="https://YOUR-API-HOST/widget.js"
 *           data-api="https://YOUR-API-HOST" data-target="site-audit"></script>
 *
 * Two-step flow: URL -> instant grade teaser -> capture contact -> full report + email.
 */
(function () {
  var script =
    document.currentScript ||
    (function () {
      var s = document.getElementsByTagName("script");
      return s[s.length - 1];
    })();
  var API = (script.getAttribute("data-api") || "").replace(/\/$/, "");
  var TARGET_ID = script.getAttribute("data-target") || "site-audit";
  var ACCENT = script.getAttribute("data-accent") || "#2b59ff";

  function el(tag, props, html) {
    var e = document.createElement(tag);
    if (props) for (var k in props) e.setAttribute(k, props[k]);
    if (html != null) e.innerHTML = html;
    return e;
  }
  function post(path, body) {
    return fetch(API + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error(j.error || "Request failed");
        return j;
      });
    });
  }

  var mount = document.getElementById(TARGET_ID);
  if (!mount) {
    mount = el("div", { id: TARGET_ID });
    (script.parentNode || document.body).insertBefore(mount, script);
  }

  var CSS =
    ".fzaudit{max-width:520px;margin:0 auto;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1f2430}" +
    ".fzaudit *{box-sizing:border-box}" +
    ".fzaudit input{width:100%;padding:12px 14px;border:1px solid #d6d9df;border-radius:10px;font-size:15px;margin:6px 0}" +
    ".fzaudit button{width:100%;padding:13px 16px;border:0;border-radius:10px;background:" +
    ACCENT +
    ";color:#fff;font-size:15px;font-weight:700;cursor:pointer;margin-top:8px}" +
    ".fzaudit button:disabled{opacity:.6;cursor:default}" +
    ".fzaudit .fz-card{background:#fff;border:1px solid #e6e8ec;border-radius:14px;padding:20px}" +
    ".fzaudit .fz-h{font-size:20px;font-weight:800;margin:0 0 4px}" +
    ".fzaudit .fz-sub{color:#5b6472;font-size:14px;margin:0 0 12px}" +
    ".fzaudit .fz-grade{width:84px;height:84px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:38px;font-weight:800;margin:0 auto}" +
    ".fzaudit .fz-small{font-size:12px;color:#8a929e}" +
    ".fzaudit .fz-err{color:#d13438;font-size:13px;margin-top:6px}" +
    ".fzaudit a{color:" + ACCENT + "}";
  document.head.appendChild(el("style", null, CSS));

  var wrap = el("div", { class: "fzaudit" });
  mount.appendChild(wrap);

  var state = { url: "", preview: null };

  function gradeColor(g) {
    if (g === "A" || g === "B") return "#1a9e5c";
    if (g === "C") return "#d98a00";
    return "#d13438";
  }

  function renderStart() {
    wrap.innerHTML = "";
    var card = el("div", { class: "fz-card" });
    card.appendChild(el("div", { class: "fz-h" }, "Free Website Audit"));
    card.appendChild(
      el("div", { class: "fz-sub" }, "See how your website scores in 30 seconds — performance, SEO, mobile, and more.")
    );
    var input = el("input", { type: "text", placeholder: "yourwebsite.com", autocomplete: "url" });
    var btn = el("button", null, "Check my website →");
    var err = el("div", { class: "fz-err" });
    card.appendChild(input);
    card.appendChild(btn);
    card.appendChild(err);
    wrap.appendChild(card);

    function go() {
      var url = input.value.trim();
      if (!url) { err.textContent = "Enter your website address to begin."; return; }
      err.textContent = "";
      btn.disabled = true;
      btn.textContent = "Analyzing your site…";
      state.url = url;
      post("/api/preview", { url: url })
        .then(function (p) { state.preview = p; renderTeaser(p); })
        .catch(function (e) { btn.disabled = false; btn.textContent = "Check my website →"; err.textContent = e.message; });
    }
    btn.onclick = go;
    input.addEventListener("keydown", function (ev) { if (ev.key === "Enter") go(); });
  }

  function renderTeaser(p) {
    wrap.innerHTML = "";
    var card = el("div", { class: "fz-card" });
    var color = gradeColor(p.grade);
    var g = el("div", { class: "fz-grade", style: "color:" + color + ";background:" + color + "1a;border:3px solid " + color });
    g.textContent = p.grade;
    card.appendChild(g);
    card.appendChild(el("div", { class: "fz-sub", style: "text-align:center;margin-top:10px" },
      "Your site scored <b>" + p.overallScore + "/100</b>" +
      (p.issueCount ? " — we found <b>" + p.issueCount + "</b> fixable issue" + (p.issueCount === 1 ? "" : "s") + "." : ".")));
    card.appendChild(el("div", { style: "font-size:14px;line-height:1.5;margin:6px 0 14px" }, escapeHtml(p.summary || "")));
    card.appendChild(el("div", { class: "fz-h", style: "font-size:16px" }, "Get your full report + fixes"));
    card.appendChild(el("div", { class: "fz-sub" }, "We'll email you the detailed breakdown and how to fix each issue."));

    var name = el("input", { type: "text", placeholder: "Your name" });
    var email = el("input", { type: "email", placeholder: "Email address*" });
    var phone = el("input", { type: "tel", placeholder: "Phone (optional)" });
    var btn = el("button", null, "Email me the full report →");
    var err = el("div", { class: "fz-err" });
    [name, email, phone, btn, err].forEach(function (n) { card.appendChild(n); });
    card.appendChild(el("div", { class: "fz-small", style: "margin-top:8px" },
      "By submitting you agree to be contacted about your audit. No spam."));
    wrap.appendChild(card);

    btn.onclick = function () {
      if (!email.value.trim()) { err.textContent = "Please add your email so we can send the report."; return; }
      err.textContent = "";
      btn.disabled = true;
      btn.textContent = "Preparing your report…";
      post("/api/audit", {
        url: state.url, name: name.value.trim(), email: email.value.trim(),
        phone: phone.value.trim(), consent: true,
      })
        .then(function (r) { renderDone(r); })
        .catch(function (e) { btn.disabled = false; btn.textContent = "Email me the full report →"; err.textContent = e.message; });
    };
  }

  function renderDone(r) {
    wrap.innerHTML = "";
    var card = el("div", { class: "fz-card" });
    card.appendChild(el("div", { class: "fz-h" }, "Your report is ready ✅"));
    card.appendChild(el("div", { class: "fz-sub" },
      r.emailDelivered ? "We've emailed it to you. Here's a preview below:" : "Here's your full report:"));
    var frame = el("iframe", {
      style: "width:100%;height:560px;border:1px solid #e6e8ec;border-radius:12px;background:#fff",
    });
    card.appendChild(frame);
    wrap.appendChild(card);
    var doc = frame.contentWindow.document;
    doc.open(); doc.write(r.reportHtml); doc.close();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  renderStart();
})();
