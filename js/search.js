// 雲端華佗商品症狀查詢：純前端搜尋（繁簡互通、同義詞擴展、多關鍵字相關度排序、關鍵字標示）。
import Zh from "./zh.js";
import Syn from "./synonyms.js";

const { normalize } = Zh;

/** 正規化並保留「正規化字元 → 原文字元索引」對照，供標示 <mark> 使用。 */
export function normalizeWithMap(str) {
  const src = String(str || "");
  let norm = "";
  const map = [];
  const chars = Array.from(src);
  let idx = 0;
  for (const ch of chars) {
    const n = normalize(ch);
    for (const c of n) {
      norm += c;
      map.push(idx);
    }
    idx += ch.length;
  }
  map.push(src.length);
  return { norm, map };
}

/** 將分類字串拆成多個分類（以「 / 」分隔）。 */
export function splitCategories(category) {
  return String(category || "")
    .split(/\s+\/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** 分類短標籤：去掉「雲端華佗-」前綴與裝飾符號。 */
export function shortCategoryLabel(category) {
  let s = String(category || "").trim();
  s = s.replace(/^雲端華佗[-－]?/, "");
  s = s.replace(/[💗👍]/gu, "").replace(/《雲端華佗》/g, "").trim();
  // 以愛心裝飾命名的分類，內容為眼睛、耳朵、口腔等五官相關商品
  if (!s) s = "五官區";
  return s;
}

/** 執行時間（秒）→「約 X 分鐘」；0 或無資料回傳空字串。 */
export function formatRunTime(seconds) {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s <= 0) return "";
  const m = Math.max(1, Math.round(s / 60));
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `約 ${h} 小時 ${r} 分鐘` : `約 ${h} 小時`;
  }
  return `約 ${m} 分鐘`;
}

/** 校正使用費：0 = 公益免費。 */
export function formatPoints(points) {
  const n = Number(points);
  if (!Number.isFinite(n)) return "";
  if (n === 0) return "公益免費";
  return n.toLocaleString("zh-TW") + " 點";
}

export function prepareCatalog(payload) {
  const rows = Array.isArray(payload) ? payload : (payload && payload.products) || [];
  const products = rows.map((row, i) => {
    const p = {
      id: String(row.id || ""),
      title: row.title || "",
      category: row.category || "",
      categoryId: row.categoryId,
      desc: row.desc || "",
      url: row.url || "",
      pointS: Number(row.pointS) || 0,
      runTime: Number(row.runTime) || 0,
      order: i,
    };
    p.categories = splitCategories(p.category);
    p._title = normalize(p.title);
    p._category = normalize(p.category);
    p._desc = normalize(p.desc);
    return p;
  });
  const counts = new Map();
  for (const p of products) for (const c of p.categories) counts.set(c, (counts.get(c) || 0) + 1);
  const categories = Array.from(counts.entries())
    .map(([name, count]) => ({ name, label: shortCategoryLabel(name), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "zh-Hant"));
  return {
    updatedAt: (payload && payload.updatedAt) || "",
    count: products.length,
    products,
    categories,
  };
}

const NORM_GROUPS = (Syn.GROUPS || []).map((g) =>
  Array.from(new Set(g.map((t) => normalize(t)).filter(Boolean)))
);

function unique(list) {
  return Array.from(new Set(list.filter(Boolean)));
}

/** 找出與某個關鍵字相關的同義詞（不含關鍵字本身）。 */
function synonymsFor(term) {
  const out = [];
  for (const group of NORM_GROUPS) {
    // 只在「關鍵字本身是群組詞」或「關鍵字包含群組詞」時展開，避免「疲勞」連帶展開「眼睛疲勞」所屬的眼睛群組。
    const hit = group.some((g) => g === term || (g.length >= 2 && term.length > g.length && term.indexOf(g) !== -1));
    if (hit) for (const g of group) if (g !== term) out.push(g);
  }
  return unique(out);
}

/** 解析查詢：拆成多個關鍵字，並為每個關鍵字展開同義詞。 */
export function expandQuery(query) {
  const raw = String(query || "").trim();
  const phrase = normalize(raw);
  const parts = raw
    .split(/[\s\u3000,，、;；+＋/／|]+/)
    .map((t) => normalize(t))
    .filter(Boolean);
  const tokens = unique(parts.length ? parts : phrase ? [phrase] : []);
  const keywords = tokens.map((t) => ({
    term: t,
    synonyms: synonymsFor(t).filter((s) => tokens.indexOf(s) === -1),
  }));
  // 整句也做一次同義詞展開（例如「腰酸背痛」）
  const phraseSynonyms = phrase && tokens.length > 1 ? synonymsFor(phrase) : [];
  return { raw, phrase, tokens, keywords, phraseSynonyms, highlightTerms: [] };
}

// 避免誤判的前後字限制：例如「經痛」不應命中「神經痛」。
const NOT_BEFORE = { "經痛": "神" };

function validAt(hay, needle, i) {
  const bad = NOT_BEFORE[needle];
  if (bad && i > 0 && bad.indexOf(hay[i - 1]) !== -1) return false;
  return true;
}

function indexOfTerm(hay, needle, from = 0) {
  if (!hay || !needle) return -1;
  let i = hay.indexOf(needle, from);
  while (i !== -1 && !validAt(hay, needle, i)) i = hay.indexOf(needle, i + 1);
  return i;
}

function hasTerm(hay, needle) {
  return indexOfTerm(hay, needle) !== -1;
}

function countOccurrences(hay, needle, cap = 3) {
  if (!hay || !needle) return 0;
  let n = 0;
  let i = indexOfTerm(hay, needle);
  while (i !== -1 && n < cap) {
    n += 1;
    i = indexOfTerm(hay, needle, i + needle.length);
  }
  return n;
}

/**
 * 單一關鍵字計分：
 *  商品名稱 完全相同 > 名稱開頭 > 名稱包含 > 名稱含同義詞
 *  > 分類包含 > 分類含同義詞 > 說明包含 > 說明含同義詞
 */
function scoreKeyword(p, kw) {
  let score = 0;
  const t = kw.term;
  let direct = false;
  let matched = false;

  if (p._title === t) { score += 120000; direct = true; }
  else if (indexOfTerm(p._title, t) === 0) { score += 60000; direct = true; }
  else if (indexOfTerm(p._title, t) !== -1) {
    score += 30000 + Math.min(countOccurrences(p._title, t), 3) * 500;
    // 名稱越短、關鍵字占比越高越相關
    score += Math.round(4000 * Math.min(1, t.length / Math.max(1, p._title.length)));
    direct = true;
  }
  if (direct) matched = true;

  let synTitle = 0;
  for (const s of kw.synonyms) if (hasTerm(p._title, s)) synTitle += 1;
  if (synTitle) { score += 7000 + Math.min(synTitle, 4) * 600; matched = true; }

  if (hasTerm(p._category, t)) { score += 2500; matched = true; }
  else {
    let synCat = 0;
    for (const s of kw.synonyms) if (hasTerm(p._category, s)) synCat += 1;
    if (synCat) { score += 900 + Math.min(synCat, 3) * 100; matched = true; }
  }

  const dOcc = countOccurrences(p._desc, t, 5);
  if (dOcc) { score += 1500 + (dOcc - 1) * 150; matched = true; }
  let synDesc = 0;
  for (const s of kw.synonyms) if (hasTerm(p._desc, s)) synDesc += 1;
  if (synDesc) { score += 400 + Math.min(synDesc, 5) * 80; matched = true; }

  return { score, direct, matched };
}

export function scoreProduct(p, expanded) {
  const kws = expanded.keywords;
  if (!kws.length) return { score: 0, matched: 0 };
  let total = 0;
  let matched = 0;
  let directCount = 0;
  for (const kw of kws) {
    const r = scoreKeyword(p, kw);
    if (r.matched) matched += 1;
    if (r.direct) directCount += 1;
    total += r.score;
  }
  if (!matched) return { score: 0, matched: 0 };

  // 多關鍵字：全部命中者大幅加分
  if (kws.length > 1) {
    if (matched === kws.length) total += 20000 * kws.length;
    else total = Math.round(total * (matched / kws.length) * 0.5);
  }

  // 整句完全符合加分
  const phrase = expanded.phrase;
  if (phrase) {
    if (p._title === phrase) total += 150000;
    else if (hasTerm(p._title, phrase)) total += 25000;
    if (hasTerm(p._desc, phrase)) total += 2000;
    for (const s of expanded.phraseSynonyms) {
      if (hasTerm(p._title, s)) total += 3000;
      else if (hasTerm(p._desc, s)) total += 300;
    }
  }
  // 名稱直接命中的關鍵字越多越前面
  total += directCount * 1000;
  return { score: total, matched };
}

/** 收集用於標示的詞：原查詢關鍵字優先，其次同義詞。 */
export function highlightTermsFor(expanded) {
  const direct = [];
  const syn = [];
  if (expanded.phrase) direct.push(expanded.phrase);
  for (const kw of expanded.keywords) {
    direct.push(kw.term);
    for (const s of kw.synonyms) syn.push(s);
  }
  for (const s of expanded.phraseSynonyms) syn.push(s);
  return { direct: unique(direct), synonyms: unique(syn) };
}

/**
 * 搜尋。options: { category: 完整分類名稱或 "" , limit }
 * 多關鍵字預設需至少命中一個；若所有關鍵字都能命中的商品存在，仍會全部列出但排序在前。
 */
export function searchProducts(catalog, query, options = {}) {
  const category = options.category || "";
  const expanded = expandQuery(query);
  const products = catalog.products || [];
  const results = [];
  const browsing = !expanded.phrase;

  for (const p of products) {
    if (category && p.categories.indexOf(category) === -1) continue;
    if (browsing) {
      results.push({ product: p, score: 0 });
      continue;
    }
    const r = scoreProduct(p, expanded);
    if (r.score > 0) results.push({ product: p, score: r.score, matched: r.matched });
  }

  if (browsing) {
    results.sort((a, b) => a.product.title.localeCompare(b.product.title, "zh-Hant"));
  } else {
    results.sort(
      (a, b) =>
        b.score - a.score ||
        a.product._title.length - b.product._title.length ||
        a.product.title.localeCompare(b.product.title, "zh-Hant")
    );
  }
  const total = results.length;
  const out = options.limit > 0 ? results.slice(0, options.limit) : results;
  return { query: expanded, highlight: highlightTermsFor(expanded), total, results: out, browsing };
}

export default {
  normalizeWithMap,
  splitCategories,
  shortCategoryLabel,
  formatRunTime,
  formatPoints,
  prepareCatalog,
  expandQuery,
  scoreProduct,
  highlightTermsFor,
  searchProducts,
  hasTerm,
  indexOfTerm,
};
