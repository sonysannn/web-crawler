import scrapy


class QuotesSpider(scrapy.Spider):
    name = "quotes"
    start_urls = ["https://quotes.toscrape.com/"]
    custom_settings = {
        "DOWNLOAD_DELAY": 1,  # jeda 1 detik antar-halaman
        "FEED_EXPORT_ENCODING": "utf-8",
    }

    def parse(self, response):
        # Ambil data dari setiap kutipan di halaman ini
        for q in response.css("div.quote"):
            yield {
                "kutipan": q.css("span.text::text").get(),
                "penulis": q.css("small.author::text").get(),
                "tag": ", ".join(q.css("a.tag::text").getall()),
            }
        # Ikuti tombol "Next" saja, bukan semua link
        next_page = response.css("li.next a::attr(href)").get()
        if next_page:
            yield response.follow(next_page, self.parse)
