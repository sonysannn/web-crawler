import csv
import json
import re
import sys
from pathlib import Path

import requests
from bs4 import BeautifulSoup

# Pakai: python3 wiki_artikel.py https://id.wikipedia.org/wiki/Judul_Artikel
# Hasil: hasil/<judul>.json (isi lengkap) dan hasil/<judul>-infobox.csv
url = sys.argv[1] if len(sys.argv) > 1 else "https://id.wikipedia.org/wiki/The_Avengers_(film_2012)"
UA = "simple-crawler (belajar web crawling)"  # Wikipedia minta User-Agent yang jelas

resp = requests.get(url, timeout=15, headers={"User-Agent": UA})
resp.raise_for_status()
soup = BeautifulSoup(resp.text, "html.parser")
body = soup.select_one("#mw-content-text .mw-parser-output")
if body is None:
    sys.exit("Bukan halaman artikel Wikipedia: " + url)

# Buang catatan kaki [1], [2] dan label "[sunting]" supaya teksnya bersih
for el in body.select("sup.reference, .mw-editsection, style, span[style*='display:none']"):
    el.decompose()


def text(el):
    return re.sub(r"\s+", " ", el.get_text(" ", strip=True)).replace(" ,", ",").replace(" .", ".").strip()


title = text(soup.select_one("#firstHeading"))

# Infobox: tabel ringkasan di kanan atas (sutradara, pemeran, rilis, dll.)
infobox = {}
for row in body.select("table.infobox tr"):
    label, data = row.find("th"), row.find("td")
    if label and data:
        # Isi bernilai banyak (baris baru / daftar) dipisah "; " supaya nama tidak menyatu
        for br in data.find_all("br"):
            br.replace_with("; ")
        for li in data.find_all("li"):
            li.append("; ")
        infobox[text(label)] = re.sub(r"(\s*;\s*)+", "; ", text(data)).strip("; ")

# Bagian-bagian artikel: judul bagian lalu paragraf/daftar di bawahnya
sections = [{"heading": "Pengantar", "level": 1, "paragraphs": []}]
for el in body.find_all(["h2", "h3", "p", "ul"], recursive=True):
    if el.find_parent(["table", "figure"]) or el.find_parent(class_=["navbox", "reflist", "thumb", "toc"]):
        continue
    if el.name in ("h2", "h3"):
        sections.append({"heading": text(el), "level": int(el.name[1]), "paragraphs": []})
    elif el.name == "ul" and el.find_parent("ul"):
        continue  # sub-daftar sudah ikut di daftar induknya
    else:
        t = text(el)
        if t:
            sections[-1]["paragraphs"].append(t)
sections = [s for s in sections if s["paragraphs"]]

data = {"url": resp.url, "title": title, "infobox": infobox, "sections": sections}
assert title and sections, "isi artikel kosong, struktur halaman mungkin berubah"

out = Path(__file__).resolve().parent.parent / "hasil"
name = re.sub(r"[^\w]+", "-", title).strip("-").lower()
(out / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
with open(out / f"{name}-infobox.csv", "w", newline="", encoding="utf-8-sig") as f:
    w = csv.writer(f)
    w.writerow(["label", "isi"])
    w.writerows(infobox.items())

print(title)
print(f"infobox: {len(infobox)} baris | bagian: {len(sections)} | paragraf: {sum(len(s['paragraphs']) for s in sections)}")
print("disimpan:", out / f"{name}.json", "dan", out / f"{name}-infobox.csv")
