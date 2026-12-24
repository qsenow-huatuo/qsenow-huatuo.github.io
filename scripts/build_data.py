#!/usr/bin/env python3
"""由 data/products.csv 產生網站用的 data/products.json（精簡、乾淨）。

用法：
    python3 scripts/build_data.py
    python3 scripts/build_data.py --updated-at "2026-12-24 16:25 (UTC+8)"
"""
from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CSV = ROOT / "data" / "products.csv"
DEFAULT_JSON = ROOT / "data" / "products.json"
DEFAULT_UPDATED_AT = "2026-12-24 16:25 (UTC+8)"
COLUMNS = ["id", "title", "category", "categoryId", "desc", "url", "pointS", "runTime"]


def to_int(value: str) -> int:
    try:
        return int(float(str(value).strip() or 0))
    except ValueError:
        return 0


def load_csv(path: Path) -> list[dict]:
    with path.open(encoding="utf-8-sig", newline="") as fh:
        rows = list(csv.DictReader(fh))
    products: list[dict] = []
    seen: set[str] = set()
    for row in rows:
        pid = (row.get("id") or "").strip()
        title = (row.get("title") or "").strip()
        if not pid or not title or pid in seen:
            continue
        seen.add(pid)
        products.append(
            {
                "id": pid,
                "title": title,
                "category": (row.get("category") or "").strip(),
                "categoryId": to_int(row.get("categoryId")),
                "desc": (row.get("desc") or "").replace("\r\n", "\n").replace("\r", "\n").strip(),
                "url": (row.get("url") or "").strip(),
                "pointS": to_int(row.get("pointS")),
                "runTime": to_int(row.get("runTime")),
            }
        )
    return products


def main() -> None:
    parser = argparse.ArgumentParser(description="由 CSV 產生 GitHub Pages 用的 products.json")
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV)
    parser.add_argument("--json", type=Path, default=DEFAULT_JSON)
    parser.add_argument("--updated-at", default=DEFAULT_UPDATED_AT)
    args = parser.parse_args()

    products = load_csv(args.csv)
    payload = {
        "updatedAt": args.updated_at,
        "timezone": "Asia/Taipei",
        "count": len(products),
        "source": "qsenow.com 雲端華佗商品目錄",
        "fields": {
            "pointS": "校正使用費（點）；0 表示公益免費",
            "runTime": "執行時間（秒）",
            "url": "商品頁（開啟需會員登入）",
        },
        "products": products,
    }
    args.json.parent.mkdir(parents=True, exist_ok=True)
    with args.json.open("w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
        fh.write("\n")
    print(f"wrote {args.json} count={len(products)} updatedAt={args.updated_at}")


if __name__ == "__main__":
    main()
