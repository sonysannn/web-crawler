import sys
import time
from urllib import robotparser

import requests
from bs4 import BeautifulSoup
from urllib.parse import urljoin, urlparse

# Pakai: python3 crawler.py https://situs-anda.com
start = sys.argv[1] if len(sys.argv) > 1 else "https://example.com"
max_pages = 20
UA = "simple-crawler"

robots = {}  # robots.txt per host, dibaca sekali saja


def allowed(url):
    """Boleh dirayapi menurut robots.txt situsnya? Kalau robots.txt tidak bisa dibaca, anggap boleh."""
    u = urlparse(url)
    host = f"{u.scheme}://{u.netloc}"
    if host not in robots:
        robots[host] = None
        try:
            r = requests.get(host + "/robots.txt", timeout=10, headers={"User-Agent": UA})
            if r.status_code == 200:
                robots[host] = robotparser.RobotFileParser()
                robots[host].parse(r.text.splitlines())
        except requests.RequestException:
            pass
    return robots[host] is None or robots[host].can_fetch(UA, url)


seen, queue = set(), [start]
fetched = 0  # jumlah request yang sudah dikirim (batas max_pages)
domain = None  # diambil dari alamat akhir halaman pertama (setelah redirect, mis. ke www.)

while queue and fetched < max_pages:
    url = queue.pop(0).split("#")[0]
    if url in seen:
        continue
    seen.add(url)
    if not allowed(url):
        print(url, "- dilarang robots.txt, dilewati")
        continue
    if fetched:
        time.sleep(1)  # jeda 1 detik sebelum setiap request, termasuk yang gagal, supaya tidak membebani situs
    fetched += 1
    try:
        # stream=True: isi belum diunduh, jadi file besar (video, zip) bisa ditolak dari header-nya saja
        resp = requests.get(url, timeout=10, headers={"User-Agent": UA}, stream=True)
        is_html = resp.status_code == 200 and "text/html" in resp.headers.get("Content-Type", "")
        html = resp.text if is_html else None
        resp.close()
    except requests.RequestException as e:
        print(url, "- GAGAL:", e)
        continue
    url = resp.url  # alamat setelah redirect: dasar untuk link relatif
    seen.add(url)
    domain = domain or urlparse(url).netloc
    if html is None:
        continue
    soup = BeautifulSoup(html, "html.parser")
    title = " ".join(soup.title.string.split()) if soup.title and soup.title.string else ""
    print(f"[{fetched}] {url} - {title}")
    for a in soup.find_all("a", href=True):
        link = urljoin(url, a["href"]).split("#")[0]
        if urlparse(link).netloc == domain and link not in seen:
            queue.append(link)
