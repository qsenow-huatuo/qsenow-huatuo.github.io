// 搜尋邏輯測試：node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Search from "../js/search.js";
import Zh from "../js/zh.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const payload = JSON.parse(fs.readFileSync(path.join(root, "data/products.json"), "utf8"));
const catalog = Search.prepareCatalog(payload);

const top = (q, n = 5, options = {}) =>
  Search.searchProducts(catalog, q, { ...options, limit: n }).results.map((r) => r.product.title);
const total = (q, options = {}) => Search.searchProducts(catalog, q, options).total;
const clean = (s) => s.replace(/《.*$/, "").replace(/\(\d+\)/g, "");
const anyTop = (titles, re) => titles.some((t) => re.test(t));

test("資料筆數與更新時間", () => {
  assert.equal(payload.count, 847);
  assert.equal(payload.products.length, 847);
  assert.equal(catalog.count, 847);
  assert.equal(payload.updatedAt, "2026-12-24 16:25 (UTC+8)");
  assert.equal(new Set(payload.products.map((p) => p.id)).size, 847);
});

test("繁簡互通正規化", () => {
  assert.equal(Zh.normalize("头痛"), "頭痛");
  assert.equal(Zh.toTraditional("过敏发烧牙齿"), "過敏發燒牙齒");
  assert.equal(Zh.normalize(" 腰酸背痛！ "), "腰酸背痛");
  assert.equal(Zh.normalize("胃痛 失眠"), "胃痛失眠");
});

const cases = [
  ["頭痛", /頭痛/],
  ["头痛", /頭痛/],
  ["失眠", /失眠/],
  ["睡不著", /失眠|睡眠|熟睡/],
  ["胃酸逆流", /胃酸逆流/],
  ["牙齒", /牙/],
  ["牙齿", /牙/],
  ["放血", /放血/],
  ["疲勞", /疲勞/],
  ["高血壓", /高血壓/],
  ["過敏", /癢疹|蕁麻疹|花粉症|鼻/],
  ["过敏", /癢疹|蕁麻疹|花粉症|鼻/],
];

for (const [q, re] of cases) {
  test(`查詢「${q}」前 3 名有相關商品`, () => {
    const titles = top(q, 3);
    assert.ok(titles.length > 0, `${q} 應有結果`);
    assert.ok(anyTop(titles, re), `${q} 前 3 名應包含相關商品，實際：${titles.map(clean).join("、")}`);
    console.log(`  ${q} → ${top(q, 5).map(clean).join("、")}`);
  });
}

test("簡體與繁體查詢結果一致", () => {
  for (const [s, t] of [["头痛", "頭痛"], ["牙齿", "牙齒"], ["过敏", "過敏"], ["胃痛", "胃痛"], ["腰酸背痛", "腰痠背痛"]]) {
    assert.deepEqual(top(s, 10), top(t, 10), `${s} 應與 ${t} 相同`);
  }
});

test("頭痛：名稱含頭痛者排最前", () => {
  const titles = top("頭痛", 2);
  assert.ok(titles.every((t) => t.includes("頭痛")), titles.join("、"));
});

test("經痛不會誤中神經痛", () => {
  const titles = top("經痛", 5);
  assert.match(titles[0], /痛經/);
  assert.ok(!titles.some((t) => /神經痛/.test(t)), titles.join("、"));
});

test("同義詞擴展：腰痛、肩頸、情緒", () => {
  assert.ok(anyTop(top("腰痛", 5), /下背痛|腰|坐骨|閃到腰/));
  assert.ok(anyTop(top("落枕", 3), /落枕|肩頸/));
  assert.ok(anyTop(top("五十肩", 1), /五十肩/));
  assert.ok(anyTop(top("焦慮", 1), /焦慮/));
  assert.ok(anyTop(top("情緒", 5), /焦慮|憂鬱|恐慌|氣憤/));
  assert.ok(anyTop(top("更年期", 1), /更年期/));
  assert.ok(anyTop(top("乾眼", 1), /乾眼/));
  assert.ok(anyTop(top("血糖", 1), /糖尿病/));
});

test("多關鍵字查詢", () => {
  const titles = top("頭痛 失眠", 4);
  assert.ok(anyTop(titles, /頭痛/));
  assert.ok(anyTop(titles, /失眠/));
});

test("分類篩選", () => {
  const cat = catalog.categories.find((c) => c.label === "疼痛區");
  assert.ok(cat, "應有疼痛區");
  const r = Search.searchProducts(catalog, "", { category: cat.name });
  assert.equal(r.total, cat.count);
  assert.ok(r.results.every((x) => x.product.categories.includes(cat.name)));
  assert.ok(catalog.categories.length >= 30, "分類數應有 30 個以上");
  const filtered = Search.searchProducts(catalog, "頭痛", { category: cat.name });
  assert.ok(filtered.results.every((x) => x.product.categories.includes(cat.name)));
});

test("空白查詢列出全部商品", () => {
  assert.equal(total(""), 847);
  assert.equal(total("   "), 847);
});

test("顯示格式：校正使用費與執行時間", () => {
  assert.equal(Search.formatPoints(0), "公益免費");
  assert.equal(Search.formatPoints(1000), "1,000 點");
  assert.equal(Search.formatRunTime(1659), "約 28 分鐘");
  assert.equal(Search.formatRunTime(539), "約 9 分鐘");
  assert.equal(Search.formatRunTime(0), "");
  assert.equal(Search.shortCategoryLabel("雲端華佗-中醫複方區"), "中醫複方區");
});

test("關鍵字標示位置對照", () => {
  const { norm, map } = Search.normalizeWithMap("頭痛(1090919)《雲端華佗》");
  assert.equal(norm.slice(0, 2), "頭痛");
  assert.equal(map[0], 0);
  const s = "治療頭 痛的方法";
  const m = Search.normalizeWithMap(s);
  assert.ok(m.norm.startsWith("治療頭痛"));
});
