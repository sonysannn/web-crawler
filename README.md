# Web Crawler

Belajar web crawling dalam tiga tahap: crawler Python sederhana, spider Scrapy, dan laba-laba visual yang merayapi halaman web di browser.

```
web-crawler/
├── 1-crawler-sederhana/   crawler.py: requests + BeautifulSoup
├── 2-scrapy-spider/       quotes_spider.py: spider Scrapy
├── 3-web-spider/          spider.js + index.html: laba-laba visual + pengambil data
├── 4-artikel-wikipedia/   wiki_artikel.py: isi satu artikel Wikipedia (infobox + teks)
└── hasil/                 file CSV/JSON hasil crawling (dibuat saat skrip dijalankan)
```

Perintah di bawah dijalankan dari dalam folder `web-crawler`.

## 1. Crawler sederhana

Merayapi maksimal 20 halaman dari domain yang sama, jeda 1 detik antar-request, mematuhi `robots.txt`, dan melewati file yang bukan HTML tanpa mengunduhnya, lalu mencetak judul tiap halaman.

```bash
pip3 install requests beautifulsoup4
```

```bash
python3 1-crawler-sederhana/crawler.py https://books.toscrape.com/
```

## 2. Spider Scrapy

Mengambil semua kutipan dari quotes.toscrape.com (kolom: kutipan, penulis, tag) dan mengikuti tombol "Next" sampai habis.

```bash
pip3 install scrapy
```

```bash
scrapy runspider 2-scrapy-spider/quotes_spider.py -O hasil/quotes.csv
```

`-O` menimpa file lama, `-o` menambahkan ke file yang sudah ada.

## 3. Web spider (visual)

Laba-laba yang berjalan di atas halaman, menempelkan kakinya ke link, dan mencatat setiap link yang disentuh. Di mode otomatis ia merayap dari atas ke bawah sambil menggulir halaman.

**Demo lokal:**

```bash
python3 -m http.server 8766 --directory 3-web-spider
```

Lalu buka http://localhost:8766. Tombol di halaman demo bisa menyalakan/mematikan spider, dan link "bookmarklet" bisa diseret ke bookmark bar.

**Di situs lain:** jalankan isi `spider.js` di Console browser (atau lewat bookmarklet). Jalankan sekali untuk memunculkan, sekali lagi untuk menghilangkan. Beberapa situs memblokir skrip dari localhost, jadi tempel kodenya langsung.

Panel kecil di kanan bawah menampilkan jumlah link yang dirayapi, plus tombol:

- **JSON**: semua data halaman (judul, penulis, tanggal, isi berita, berita terkait, gambar, link, log perayapan)
- **CSV**: daftar link (`text`, `href`, `internal`, `crawled`)

Dari Console juga bisa: `__webSpider.data()` untuk mengambil datanya, `__webSpider.bench()` untuk mengukur kecepatan per frame.

## 4. Isi artikel Wikipedia

Berbeda dengan crawler di tahap 1 yang melompat ke banyak halaman, skrip ini mengambil isi satu artikel saja: tabel ringkasan (infobox) dan teks tiap bagian, tanpa catatan kaki.

```bash
python3 4-artikel-wikipedia/wiki_artikel.py "https://id.wikipedia.org/wiki/The_Avengers_(film_2012)"
```

Hasilnya `hasil/<judul>.json` (isi lengkap) dan `hasil/<judul>-infobox.csv`.

## Hasil

File hasil crawling disimpan di `hasil/` saat skrip dijalankan dan tidak ikut di-commit ke repo ini.

## Catatan

- Hormati situs yang dirayapi: beri jeda antarpermintaan dan jangan membebani server.
- Situs seperti tempo.co dilindungi Cloudflare dan menolak `requests`/Scrapy (403). Spider visual tetap bisa dipakai karena berjalan di dalam browser biasa.
