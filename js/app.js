// 雲端華佗｜症狀與商品查詢：介面邏輯（純前端 ES module）
import Search from "./search.js";
import Syn from "./synonyms.js";

const PAGE_SIZE = 30;
const COLLAPSE_LEN = 80;

const state = {
  catalog: null,
  query: "",
  category: "",
  sort: "relevance",
  shown: PAGE_SIZE,
  results: [],
  highlight: { direct: [], synonyms: [] },
  expanded: new Set(),
};

const $ = (id) => document.getElementById(id);
const els = {
  form: $("search-form"),
  input: $("q"),
  clearBtn: $("clear-btn"),
  symptomChips: $("symptom-chips"),
  catChips: $("cat-chips"),
  catToggle: $("cat-toggle"),
  status: $("status"),
  sortLabel: $("sort-label"),
  sort: $("sort"),
  results: $("results"),
  moreWrap: $("more-wrap"),
  moreBtn: $("more-btn"),
  count: $("catalog-count"),
  date: $("data-date"),
  footerUpdated: $("footer-updated"),
  toast: $("toast"),
  topBtn: $("top-btn"),
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** 在原文中標示關鍵字（先轉成正規化字串比對，再對回原文字元位置）。 */
function highlight(text, hl) {
  const src = String(text || "");
  if (!src || (!hl.direct.length && !hl.synonyms.length)) return escapeHtml(src);
  const { norm, map } = Search.normalizeWithMap(src);
  if (!norm) return escapeHtml(src);
  const marks = new Array(norm.length).fill(0); // 0 無、1 同義詞、2 原關鍵字
  const paint = (terms, level) => {
    for (const t of terms) {
      if (!t) continue;
      let i = Search.indexOfTerm(norm, t);
      while (i !== -1) {
        for (let k = i; k < i + t.length; k++) if (marks[k] < level) marks[k] = level;
        i = Search.indexOfTerm(norm, t, i + t.length);
      }
    }
  };
  paint(hl.synonyms, 1);
  paint(hl.direct, 2);
  if (!marks.some(Boolean)) return escapeHtml(src);

  // 轉回原文區間
  const ranges = [];
  let k = 0;
  while (k < norm.length) {
    if (!marks[k]) { k++; continue; }
    const level = marks[k];
    let j = k;
    while (j + 1 < norm.length && marks[j + 1] === level) j++;
    const start = map[k];
    const end = map[j + 1];
    const last = ranges[ranges.length - 1];
    if (last && start <= last.end) {
      last.end = Math.max(last.end, end);
      last.level = Math.max(last.level, level);
    } else {
      ranges.push({ start, end, level });
    }
    k = j + 1;
  }
  let out = "";
  let pos = 0;
  for (const r of ranges) {
    out += escapeHtml(src.slice(pos, r.start));
    out += '<mark' + (r.level === 1 ? ' class="syn"' : "") + ">" + escapeHtml(src.slice(r.start, r.end)) + "</mark>";
    pos = r.end;
  }
  out += escapeHtml(src.slice(pos));
  return out;
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => els.toast.classList.remove("show"), 1800);
}

function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  }
  return fallbackCopy(text);
}

function fallbackCopy(text) {
  return new Promise((resolve, reject) => {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "0";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(area);
    ok ? resolve() : reject(new Error("copy failed"));
  });
}

function renderSymptomChips() {
  els.symptomChips.innerHTML = (Syn.QUICK || [])
    .map((label) => '<button class="chip" type="button" data-symptom="' + escapeHtml(label) + '">' + escapeHtml(label) + "</button>")
    .join("");
}

function renderCategoryChips() {
  const cats = state.catalog.categories;
  const all = '<button class="chip cat active" type="button" data-cat="">全部<span class="count">' + state.catalog.count + "</span></button>";
  els.catChips.innerHTML =
    all +
    cats
      .map(
        (c) =>
          '<button class="chip cat" type="button" data-cat="' + escapeHtml(c.name) + '" title="' + escapeHtml(c.name) + '">' +
          escapeHtml(c.label) + '<span class="count">' + c.count + "</span></button>"
      )
      .join("");
}

function updateChipStates() {
  const q = state.query.trim();
  els.symptomChips.querySelectorAll(".chip").forEach((b) => b.classList.toggle("active", b.dataset.symptom === q));
  els.catChips.querySelectorAll(".chip").forEach((b) => b.classList.toggle("active", (b.dataset.cat || "") === state.category));
  els.clearBtn.hidden = !els.input.value;
}

function categoryLabel(p) {
  return p.categories.map((c) => Search.shortCategoryLabel(c));
}

function cardHtml(item) {
  const p = item.product;
  const desc = (p.desc || "").trim();
  const isOpen = state.expanded.has(p.id);
  const canExpand = desc.length > COLLAPSE_LEN || desc.split("\n").length > 3;
  const hl = state.highlight;
  const badges = categoryLabel(p).map((c) => '<span class="badge" title="' + escapeHtml(p.category) + '">' + escapeHtml(c) + "</span>");
  const fee = Search.formatPoints(p.pointS);
  if (fee) badges.push('<span class="badge ' + (p.pointS === 0 ? "free" : "fee") + '">校正使用費 ' + escapeHtml(fee) + "</span>");
  const rt = Search.formatRunTime(p.runTime);
  if (rt) badges.push('<span class="badge time">執行時間 ' + escapeHtml(rt) + "</span>");
  const safeUrl = /^https:\/\/www\.qsenow\.com\//.test(p.url) ? p.url : "";
  return (
    '<article class="card" data-id="' + escapeHtml(p.id) + '">' +
      "<h3>" + highlight(p.title, hl) + "</h3>" +
      '<div class="badges">' + badges.join("") + "</div>" +
      (desc
        ? '<p class="desc' + (canExpand && !isOpen ? " collapsed" : "") + '">' + highlight(desc, hl) + "</p>"
        : '<p class="desc">（此商品沒有說明）</p>') +
      '<div class="card-actions">' +
        (canExpand ? '<button class="ghost-btn toggle-desc" type="button" aria-expanded="' + isOpen + '">' + (isOpen ? "收合說明" : "展開完整說明") + "</button>" : "") +
        '<button class="copy-btn" type="button" data-copy="' + escapeHtml(p.title) + '">複製商品名稱</button>' +
        (safeUrl ? '<a class="link-btn" href="' + escapeHtml(safeUrl) + '" target="_blank" rel="noopener noreferrer" title="開啟 qsenow.com 商品頁需會員登入">前往商品頁 ↗</a>' : "") +
      "</div>" +
    "</article>"
  );
}

function sortResults(results, browsing) {
  const arr = results.slice();
  if (state.sort === "title") arr.sort((a, b) => a.product.title.localeCompare(b.product.title, "zh-Hant"));
  else if (state.sort === "points-asc") arr.sort((a, b) => a.product.pointS - b.product.pointS || b.score - a.score);
  else if (state.sort === "points-desc") arr.sort((a, b) => b.product.pointS - a.product.pointS || b.score - a.score);
  else if (browsing) arr.sort((a, b) => a.product.title.localeCompare(b.product.title, "zh-Hant"));
  return arr;
}

function currentCategoryLabel() {
  if (!state.category) return "";
  return Search.shortCategoryLabel(state.category);
}

function render() {
  if (!state.catalog) return;
  const query = state.query.trim();
  const outcome = Search.searchProducts(state.catalog, query, { category: state.category });
  state.highlight = query ? outcome.highlight : { direct: [], synonyms: [] };
  state.results = sortResults(outcome.results, outcome.browsing);
  updateChipStates();

  const catText = state.category ? "「" + currentCategoryLabel() + "」" : "";
  els.sortLabel.hidden = state.results.length < 2;
  if (!query) els.sort.querySelector('option[value="relevance"]').textContent = "名稱";
  else els.sort.querySelector('option[value="relevance"]').textContent = "相關度";

  if (!state.results.length) {
    els.status.textContent = "找到 0 筆";
    els.results.innerHTML =
      '<div class="empty">在' + (catText || "全部商品") + '中找不到符合「' + escapeHtml(query) + '」的商品。<br>可試試較短的關鍵字' +
      (state.category ? "，或切換為「全部」分類" : "") + "。</div>";
    els.moreWrap.hidden = true;
    return;
  }

  if (!query && !state.category) {
    els.status.textContent = "全部 " + state.results.length + " 筆商品（輸入症狀或點選上方按鈕開始查詢）";
  } else if (!query) {
    els.status.textContent = catText + "共 " + state.results.length + " 筆商品";
  } else {
    els.status.textContent = "「" + query + "」" + (catText ? "在" + catText : "") + "找到 " + state.results.length + " 筆相關商品";
  }

  const visible = state.results.slice(0, state.shown);
  els.results.innerHTML = visible.map(cardHtml).join("");
  const remaining = state.results.length - visible.length;
  els.moreWrap.hidden = remaining <= 0;
  if (remaining > 0) els.moreBtn.textContent = "顯示更多（還有 " + remaining + " 筆）";
}

function setQuery(q, { updateInput = true } = {}) {
  state.query = q;
  if (updateInput) els.input.value = q;
  state.shown = PAGE_SIZE;
  render();
  syncUrl();
}

function syncUrl() {
  try {
    const params = new URLSearchParams();
    if (state.query.trim()) params.set("q", state.query.trim());
    if (state.category) params.set("cat", Search.shortCategoryLabel(state.category));
    const qs = params.toString();
    history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
  } catch (e) { /* 忽略 */ }
}

let debounceTimer = 0;
function bindEvents() {
  els.form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    els.input.blur();
    setQuery(els.input.value, { updateInput: false });
  });
  els.input.addEventListener("input", () => {
    els.clearBtn.hidden = !els.input.value;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => setQuery(els.input.value, { updateInput: false }), 120);
  });
  els.clearBtn.addEventListener("click", () => {
    setQuery("");
    els.input.focus();
  });
  els.symptomChips.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-symptom]");
    if (!btn) return;
    const label = btn.dataset.symptom;
    setQuery(state.query.trim() === label ? "" : label);
  });
  els.catChips.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-cat]");
    if (!btn) return;
    const cat = btn.dataset.cat || "";
    state.category = state.category === cat ? "" : cat;
    state.shown = PAGE_SIZE;
    render();
    syncUrl();
  });
  els.catToggle.addEventListener("click", () => {
    const expanded = els.catChips.classList.toggle("expanded");
    els.catToggle.setAttribute("aria-expanded", String(expanded));
    els.catToggle.textContent = expanded ? "收合" : "展開全部";
  });
  els.sort.addEventListener("change", () => {
    state.sort = els.sort.value;
    render();
  });
  els.moreBtn.addEventListener("click", () => {
    state.shown += PAGE_SIZE;
    render();
  });
  els.results.addEventListener("click", (ev) => {
    const toggle = ev.target.closest(".toggle-desc");
    if (toggle) {
      const card = toggle.closest(".card");
      const id = card.dataset.id;
      const desc = card.querySelector(".desc");
      const open = desc.classList.toggle("collapsed") === false;
      toggle.textContent = open ? "收合說明" : "展開完整說明";
      toggle.setAttribute("aria-expanded", String(open));
      if (open) state.expanded.add(id); else state.expanded.delete(id);
      return;
    }
    const copyBtn = ev.target.closest(".copy-btn");
    if (copyBtn) {
      const text = copyBtn.dataset.copy;
      copyText(text)
        .then(() => showToast("已複製商品名稱：" + text))
        .catch(() => showToast("複製失敗，請長按商品名稱手動複製"));
    }
  });
  window.addEventListener("scroll", () => {
    els.topBtn.hidden = window.scrollY < 600;
  }, { passive: true });
  els.topBtn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
}

async function boot() {
  renderSymptomChips();
  bindEvents();
  try {
    const res = await fetch("data/products.json", { cache: "no-cache" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const payload = await res.json();
    state.catalog = Search.prepareCatalog(payload);
    els.count.textContent = state.catalog.count + " 筆商品";
    const dateOnly = String(payload.updatedAt || "2026-12-24").slice(0, 10);
    els.date.textContent = "資料日期：" + dateOnly + " 台北時間";
    els.footerUpdated.textContent = "資料更新時間：" + (payload.updatedAt || "").replace("(UTC+8)", "台北時間");
    renderCategoryChips();

    const params = new URLSearchParams(location.search);
    const catParam = params.get("cat");
    if (catParam) {
      const found = state.catalog.categories.find((c) => c.label === catParam || c.name === catParam);
      if (found) state.category = found.name;
    }
    state.query = params.get("q") || "";
    els.input.value = state.query;
    render();
  } catch (err) {
    els.status.textContent = "商品資料載入失敗";
    els.results.innerHTML = '<div class="error">無法載入商品資料，請檢查網路後重新整理。<br>' + escapeHtml(err.message) + "</div>";
  }
}

boot();
