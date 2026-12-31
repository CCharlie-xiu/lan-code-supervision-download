(function () {
  "use strict";
  var releases = [];
  var detected = { platform: "", arch: "" };
  var macArch = "arm64";

  function $(sel, root) { return (root || document).querySelector(sel); }
  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function fmtSize(n) {
    n = Number(n) || 0;
    if (n <= 0) return "";
    if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + " KB";
    return (n / 1024 / 1024).toFixed(1) + " MB";
  }
  function fmtDate(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso).slice(0, 10);
    var p = function (v) { return v < 10 ? "0" + v : String(v); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  function verKey(v) {
    return String(v || "").replace(/^[vV]/, "").split(/[^0-9]+/).filter(Boolean).slice(0, 3).map(Number).concat([0, 0, 0]).slice(0, 3);
  }
  function newer(a, b) {
    var ka = verKey(a.version), kb = verKey(b.version);
    for (var i = 0; i < 3; i += 1) {
      if (ka[i] !== kb[i]) return ka[i] > kb[i];
    }
    return String(a.created_at || "") > String(b.created_at || "");
  }
  function sortDesc(list) {
    return list.slice().sort(function (a, b) { return newer(a, b) ? -1 : newer(b, a) ? 1 : 0; });
  }

  function detectPlatform() {
    var ua = navigator.userAgent || "";
    if (/Windows NT/i.test(ua)) return { platform: "windows", arch: "x64" };
    if (/Mac OS X|Macintosh/i.test(ua)) return { platform: "macos", arch: "arm64" };
    if (/Android|iPad|iPhone/i.test(ua)) return { platform: "", arch: "" };
    return { platform: "", arch: "" };
  }

  function refineMacArch() {
    try {
      if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
        navigator.userAgentData.getHighEntropyValues(["architecture"]).then(function (info) {
          var a = String((info && info.architecture) || "").toLowerCase();
          if (a === "x86") {
            macArch = "x64";
            detected.arch = "x64";
            syncArchChips();
            render();
          }
        }).catch(function () {});
      }
    } catch (e) {}
  }

  function poolFor(platform, arch) {
    var list = releases.filter(function (r) { return r.platform === platform && !r.yanked; });
    if (platform === "macos") {
      var exact = list.filter(function (r) { return r.arch === arch; });
      if (exact.length) return exact;
      return list.filter(function (r) { return r.arch === "universal"; });
    }
    return list.filter(function (r) { return r.arch === arch; });
  }

  function latestFor(platform, arch) {
    var list = sortDesc(poolFor(platform, arch));
    return list[0] || null;
  }

  function metaText(r) {
    var bits = [];
    if (r.filename) bits.push(r.filename);
    if (r.size) bits.push(fmtSize(r.size));
    if (r.created_at) bits.push("发布于 " + fmtDate(r.created_at));
    if (r.arch) bits.push(r.arch === "arm64" ? "Apple 芯片" : r.arch === "x64" ? "x64" : "通用");
    return bits.join(" · ");
  }

  function releaseHtml(r, opts) {
    opts = opts || {};
    var badge = opts.mandatory ? '<span class="badge">强制更新</span>' : "";
    if (r.arch === "universal" && r.platform === "macos") {
      badge = '<span class="badge">通用包</span>' + badge;
    }
    return (
      '<div class="release">' +
        '<div class="release-head">' +
          '<div class="release-title">' +
            '<span class="ver">v' + esc(r.version) + "</span>" + badge +
          "</div>" +
          '<a class="btn ' + (opts.small ? "small" : "primary") + ' dl" href="' + esc(r.url) + '" download rel="noopener">下载安装包</a>' +
        "</div>" +
        '<div class="release-meta muted">' + esc(metaText(r)) + "</div>" +
        (r.notes ? '<p class="notes">' + esc(r.notes) + "</p>" : "") +
        (opts.showSha && r.sha256
          ? '<div class="sha-row"><span class="mono sha" title="SHA-256 校验值">SHA-256 ' + esc(r.sha256) + '</span><button type="button" class="link-btn copy-sha" data-sha="' + esc(r.sha256) + '">复制</button></div>'
          : "") +
      "</div>"
    );
  }

  function archLabel(platform, arch) {
    if (platform === "macos") {
      return arch === "arm64" ? "Apple 芯片 (arm64)" : arch === "x64" ? "Intel 芯片 (x64)" : "Mac 通用";
    }
    return "64 位 (x64)";
  }

  function renderMain(platform, arch) {
    var host = $("#main-" + platform);
    if (!host) return;
    var r = latestFor(platform, arch);
    if (!r) {
      var label = platform === "macos" ? "macOS" : "Windows";
      host.innerHTML =
        '<div class="empty"><strong>还没有可下载的 ' + label + " 安装包</strong>" +
        "对应平台的安装包发布后会出现在这里，刷新本页即可。</div>";
      return;
    }
    host.innerHTML = releaseHtml(r, { showSha: true, mandatory: !!r.mandatory });
  }

  function renderHistory(platform, arch) {
    var box = $("#history-" + platform);
    var list = sortDesc(poolFor(platform, arch));
    var old = list.slice(1);
    if (!box) return;
    if (!old.length) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    var ul = $(".history-list", box);
    ul.innerHTML = old.map(function (r) {
      return (
        "<li>" +
          '<span class="hmeta mono">v' + esc(r.version) + " · " + esc(fmtSize(r.size) || r.arch) + " · " + esc(fmtDate(r.created_at)) + "</span>" +
          '<a class="btn small" href="' + esc(r.url) + '" download rel="noopener">下载</a>' +
        "</li>"
      );
    }).join("");
  }

  function renderAll() {
    var section = $("#all-section");
    var listEl = $("#all-list");
    var rows = sortDesc(releases.filter(function (r) { return !r.yanked; }));
    if (!rows.length) {
      section.hidden = true;
      return;
    }
    section.hidden = false;
    listEl.innerHTML = rows.map(function (r) {
      return (
        '<div class="flat-row">' +
          '<div class="flat-main">' +
            '<span class="plat">' + (r.platform === "macos" ? "macOS" : "Windows") + "</span>" +
            '<span class="mono">v' + esc(r.version) + "</span>" +
            "<span>" + esc(archLabel(r.platform, r.arch)) + "</span>" +
            '<span class="muted">' + esc(fmtSize(r.size) || r.filename || "") + "</span>" +
          "</div>" +
          '<a class="btn small" href="' + esc(r.url) + '" download rel="noopener">下载</a>' +
        "</div>"
      );
    }).join("");
  }

  function renderRecommend() {
    var box = $("#recommend");
    if (!detected.platform) {
      box.hidden = true;
      return;
    }
    var arch = detected.platform === "macos" ? macArch : "x64";
    var r = latestFor(detected.platform, arch);
    if (!r) {
      box.hidden = true;
      return;
    }
    var name = detected.platform === "macos" ? "macOS" : "Windows";
    $("#recommend-title").textContent = "检测到当前是 " + name + "（" + archLabel(detected.platform, arch) + "）";
    $("#recommend-desc").textContent = "最新版本 v" + r.version + " · " + (fmtSize(r.size) || "") + (r.created_at ? " · " + fmtDate(r.created_at) : "");
    var btn = $("#recommend-btn");
    btn.href = r.url;
    btn.textContent = "下载 " + name + " 安装包";
    box.hidden = false;
  }

  function syncArchChips() {
    document.querySelectorAll('.card[data-platform="macos"] .chip[data-arch]').forEach(function (chip) {
      var on = chip.getAttribute("data-arch") === macArch;
      chip.classList.toggle("active", on);
      chip.setAttribute("aria-selected", on ? "true" : "false");
    });
    document.querySelectorAll(".card").forEach(function (card) {
      var p = card.getAttribute("data-platform");
      card.classList.toggle("current", p === detected.platform);
    });
  }

  function render() {
    renderMain("macos", macArch);
    renderHistory("macos", macArch);
    renderMain("windows", "x64");
    renderHistory("windows", "x64");
    renderAll();
    renderRecommend();
    syncArchChips();
  }

  function load() {
    return fetch("./releases.json?v=" + Date.now(), { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        releases = Array.isArray(data) ? data : (data && Array.isArray(data.releases) ? data.releases : []);
        render();
      })
      .catch(function (err) {
        releases = [];
        ["macos", "windows"].forEach(function (p) {
          var host = $("#main-" + p);
          if (host) {
            host.innerHTML = '<div class="empty"><strong>加载发布清单失败</strong>' + esc(err && err.message ? err.message : "网络错误") + "，请刷新重试。</div>";
          }
        });
      });
  }

  function boot() {
    detected = detectPlatform();
    if (detected.platform === "macos") refineMacArch();
    document.querySelectorAll('.chip[data-arch]').forEach(function (chip) {
      chip.addEventListener("click", function () {
        macArch = chip.getAttribute("data-arch") === "x64" ? "x64" : "arm64";
        if (detected.platform === "macos") detected.arch = macArch;
        render();
      });
    });
    document.addEventListener("click", function (ev) {
      var btn = ev.target.closest ? ev.target.closest(".copy-sha") : null;
      if (!btn) return;
      var sha = btn.getAttribute("data-sha") || "";
      var done = function () {
        var old = btn.textContent;
        btn.textContent = "已复制";
        setTimeout(function () { btn.textContent = old; }, 1500);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(sha).then(done).catch(function () {});
      }
    });
    var toggle = $("#toggle-all");
    if (toggle) {
      toggle.addEventListener("click", function () {
        var listEl = $("#all-list");
        var open = listEl.hidden;
        listEl.hidden = !open;
        toggle.textContent = open ? "收起" : "展开";
      });
    }
    load();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
