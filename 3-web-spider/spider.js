// Web Spider: laba-laba yang merayap di atas halaman web dan "menangkap" link.
// Jalankan sekali untuk memunculkan, jalankan lagi untuk menghilangkan.
(() => {
  if (window.__webSpider) { window.__webSpider.stop(); return; }

  // ---------- Pengaturan ----------
  const AUTO = true;        // true: mulai dari atas lalu merayap turun sampai bawah halaman
  const COLORS = ['#ff2d95', '#29e7ff', '#ff3df5', '#7cff6b', '#ffd23d'];
  const LEGS = [            // sudut kaki (radian dari depan) dan posisi pangkalnya di badan
    { angle: 0.6, hx: 10 }, { angle: 1.2, hx: 6 }, { angle: 1.9, hx: 2 }, { angle: 2.5, hx: -2 },
  ];
  const L1 = 52, L2 = 62;   // panjang paha dan betis
  const REACH = 88;         // jarak ideal telapak kaki dari badan
  const STEP_AT = 48;       // kaki melangkah kalau sudah sejauh ini dari posisi ideal
  const SNAP = 65;          // radius mencari link untuk dicengkeram
  const MAX_MARKED = 45;    // batas link yang tetap diberi kotak warna
  const MAX_TORN = 8;       // batas link yang "tercabut"
  const INK = { line: '#5fd6ff', glow: 'rgba(95,214,255,0.16)', joint: '#ff3d6e', eye: '#e8fbff' };
  const TAU = Math.PI * 2;

  const scroller = document.scrollingElement || document.documentElement;
  let auto = AUTO;
  if (auto) scroller.scrollTo({ top: 0, behavior: 'instant' });

  // ---------- Lapisan gambar ----------
  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, {
    position: 'fixed', left: '0', top: '0', width: '100vw', height: '100vh',
    pointerEvents: 'none', zIndex: '2147483647',
  });
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  let W = innerWidth, H = innerHeight;
  const resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1); // dibatasi 2x supaya ringan di layar retina
    W = innerWidth; H = innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();

  const style = document.createElement('style');
  style.textContent = `
    .ws-grab{outline:1.5px solid var(--ws-c)!important;outline-offset:2px!important;border-radius:3px;animation:ws-pop .6s ease-out}
    .ws-fill{background:color-mix(in srgb,var(--ws-c) 88%,transparent)!important;color:#111!important;border-radius:3px}
    .ws-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace!important;letter-spacing:-.01em}
    .ws-serif{font-family:Georgia,'Times New Roman',serif!important;font-style:italic}
    .ws-big{font-size:1.3em!important;line-height:1.2}
    .ws-torn{display:inline-block!important;padding:0 .25em;box-shadow:0 8px 22px rgba(0,0,0,.35);
      transition:transform .8s cubic-bezier(.2,.9,.2,1.15);will-change:transform}
    @keyframes ws-pop{from{box-shadow:0 0 0 7px color-mix(in srgb,var(--ws-c) 40%,transparent)}to{box-shadow:0 0 0 0 transparent}}
    @media (prefers-reduced-motion:reduce){.ws-grab{animation:none}.ws-torn{transition:none}}
    .ws-panel{position:fixed;right:16px;bottom:96px;z-index:2147483647;display:flex;gap:8px;align-items:center;
      padding:8px 10px;background:rgba(11,20,48,.92);color:#e8fbff;border:1px solid #5fd6ff;border-radius:10px;
      font:12px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;box-shadow:0 0 0 3px rgba(95,214,255,.12),0 8px 24px rgba(0,0,0,.35)}
    .ws-panel button{all:unset;cursor:pointer;padding:4px 8px;border-radius:6px;background:#ff2d95;color:#111;font-weight:700}
    .ws-panel button:hover{background:#29e7ff}
  `;
  document.head.appendChild(style);

  // ---------- Helper ----------
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const dirOf = (a) => ({ x: Math.cos(a), y: Math.sin(a) });
  const toWorld = (lx, ly) => {  // koordinat badan -> koordinat layar
    const c = Math.cos(spider.heading), s = Math.sin(spider.heading);
    return { x: spider.x + lx * c - ly * s, y: spider.y + lx * s + ly * c };
  };
  const center = (r) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });
  const cleanText = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim(); // textContent: tanpa hitung layout
  const linkText = (a) => { // teks link, atau label/alt gambar kalau link-nya berupa ikon/gambar
    const img = a.querySelector('img');
    return cleanText(a) || a.getAttribute('aria-label') || a.title || (img && img.alt) || '';
  };

  // ---------- Link yang terlihat (tanpa memindai seluruh halaman tiap frame) ----------
  // IntersectionObserver memberi tahu link mana yang masuk/keluar layar.
  const visible = new Set();
  const observed = new WeakSet();
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) e.isIntersecting ? visible.add(e.target) : visible.delete(e.target);
  });
  const scan = () => {
    for (const el of document.getElementsByTagName('a')) {
      if (!observed.has(el) && el.hasAttribute('href')) { observed.add(el); io.observe(el); }
    }
  };
  scan();
  const scanTimer = setInterval(scan, 2000); // link baru yang muncul belakangan (infinite scroll, dll.)

  // Posisi elemen dibaca paling banyak sekali per frame, lalu disimpan.
  const frameRects = new Map();
  let frameLinks = null;
  const rectOf = (el) => {
    let r = frameRects.get(el);
    if (!r) { r = el.getBoundingClientRect(); frameRects.set(el, r); }
    return r;
  };
  const getLinks = () => {
    if (!frameLinks) {
      frameLinks = [];
      for (const el of visible) {
        const r = rectOf(el);
        if (r.width > 2 && r.height > 2) frameLinks.push({ el, r });
      }
    }
    return frameLinks;
  };

  // Perubahan DOM ditunda ke akhir frame supaya tidak memicu hitung ulang layout berkali-kali.
  const writes = [];
  const later = (fn) => writes.push(fn);

  // ---------- Efek pada link yang dicengkeram ----------
  const grabbed = new Set();  // urutan = urutan dicengkeram
  const touched = new Set();  // semua yang pernah diubah, untuk dibersihkan saat berhenti
  const torn = new Set();
  const visited = [];         // link yang disentuh berurutan, untuk benang jaring
  const crawlLog = [];        // catatan link yang dirayapi laba-laba, sesuai urutan
  const markLink = (el) => {
    if (!grabbed.has(el)) {
      grabbed.add(el);
      if (!touched.has(el)) crawlLog.push({ text: linkText(el), href: el.href, at: new Date().toISOString() });
      touched.add(el);
      const color = pick(COLORS);
      const extra = Math.random() < 0.3 ? pick(['ws-mono', 'ws-serif', 'ws-big']) : null;
      const fill = Math.random() < 0.08;
      later(() => {
        el.style.setProperty('--ws-c', color);
        el.classList.add('ws-grab');
        if (extra) el.classList.add(extra);
        if (fill) el.classList.add('ws-fill');
      });
      if (grabbed.size > MAX_MARKED) {
        const old = grabbed.values().next().value;
        grabbed.delete(old);
        if (!torn.has(old)) later(() => old.classList.remove('ws-grab'));
      }
    }
    // Sesekali link "tercabut" dan terpelintir
    if (!torn.has(el) && torn.size < MAX_TORN && Math.random() < 0.025 && el.textContent.trim().length > 10) {
      torn.add(el);
      const tf = `rotate(${pick([-1, 1]) * rand(25, 50)}deg) translate(${rand(-40, 40)}px, ${rand(-20, 20)}px)`;
      later(() => {
        el.classList.add('ws-torn', 'ws-fill', 'ws-serif');
        requestAnimationFrame(() => { el.style.transform = tf; });
      });
    }
    if (visited[visited.length - 1] !== el) {
      visited.push(el);
      if (visited.length > 14) visited.shift();
    }
  };

  // ---------- Badan dan kaki ----------
  const spider = auto
    ? { x: W / 2, y: 140, heading: Math.PI / 2, speed: 0 }
    : { x: W / 2, y: H / 2, heading: rand(0, TAU), speed: 0 };

  const idealFoot = (leg) => {
    const d = dirOf(spider.heading + leg.side * leg.angle);
    return { x: spider.x + d.x * REACH, y: spider.y + d.y * REACH };
  };

  // Telapak kaki menempel ke link (ikut bergeser saat scroll) atau ke titik bebas.
  const footPos = (foot) => {
    if (foot.el) {
      if (!foot.el.isConnected) { // link hilang dari halaman: kaki tetap di posisi terakhir
        foot.x = foot.lx; foot.y = foot.ly; foot.el = null;
        return { x: foot.x, y: foot.y };
      }
      const r = rectOf(foot.el);
      foot.lx = r.left + foot.dx; foot.ly = r.top + foot.dy;
      return { x: foot.lx, y: foot.ly };
    }
    return { x: foot.x, y: foot.y };
  };

  const chooseFoothold = (want) => {
    let best = null, bestD = SNAP;
    for (const l of getLinks()) {
      const p = { x: Math.min(Math.max(want.x, l.r.left), l.r.right), y: Math.min(Math.max(want.y, l.r.top), l.r.bottom) };
      const d = dist(p, want);
      if (d < bestD) { bestD = d; best = { l, p }; }
    }
    if (best) {
      markLink(best.l.el);
      return { el: best.l.el, dx: best.p.x - best.l.r.left, dy: best.p.y - best.l.r.top, lx: best.p.x, ly: best.p.y };
    }
    return { x: want.x, y: want.y };
  };

  const legs = [];
  for (const side of [-1, 1]) {
    LEGS.forEach(({ angle, hx }, i) => {
      const leg = { side, angle, hx, group: (i + (side > 0 ? 1 : 0)) % 2, step: null };
      leg.foot = chooseFoothold(idealFoot(leg));
      legs.push(leg);
    });
  }

  // Benang sutra: dari perut ke titik jangkar (koordinat halaman, jadi ikut ter-scroll)
  const anchor = { x: spider.x, y: scroller.scrollTop - 30 };

  // ---------- Ke mana laba-laba berjalan ----------
  let target = null, pauseUntil = 0, lastMouse = -Infinity;
  const mouse = { x: 0, y: 0 };
  const onMouse = (e) => {
    if (e.clientX === mouse.x && e.clientY === mouse.y) return;
    mouse.x = e.clientX; mouse.y = e.clientY; lastMouse = performance.now();
  };

  const pickTarget = () => {
    const links = getLinks();
    let options;
    if (auto) { // pilih link yang ada di bawah laba-laba
      options = links.filter(({ r }) => {
        const c = center(r);
        return c.y > spider.y + 30 && c.y < spider.y + 320 && c.x > 40 && c.x < W - 40;
      });
      if (!options.length) {
        target = { x: Math.min(W - 80, Math.max(80, spider.x + rand(-150, 150))), y: spider.y + 180 };
        return;
      }
    } else {
      options = links.filter(({ r }) => {
        const c = center(r), d = dist(c, spider);
        return d > 120 && d < 450 && c.x > 60 && c.x < W - 60 && c.y > 60 && c.y < H - 60;
      });
      if (!options.length) options = links;
    }
    const l = pick(options);
    target = l ? center(l.r) : { x: rand(80, W - 80), y: rand(80, H - 80) };
  };

  // ---------- Animasi ----------
  let raf, last = performance.now(), lastScroll = scroller.scrollTop, scrollAcc = 0;
  const tick = (now) => {
    frame(now);
    raf = requestAnimationFrame(tick);
  };
  const frame = (now) => {
    frameRects.clear();
    frameLinks = null;
    const dt = Math.min(50, now - last) / 16.67; // 1 = satu frame di 60 fps
    last = now;

    // Saat halaman bergeser, laba-laba dan kaki yang tidak menempel ikut bergeser bersama halaman
    const top = scroller.scrollTop;
    const ds = top - lastScroll;
    lastScroll = top;
    if (ds) {
      spider.y -= ds;
      if (target) target.y -= ds;
      for (const leg of legs) {
        if (!leg.foot.el) leg.foot.y -= ds;
        if (leg.step) { leg.step.from.y -= ds; if (!leg.step.to.el) leg.step.to.y -= ds; }
      }
    }

    const chasing = now - lastMouse < 2500;

    // Mode otomatis: scroll pelan supaya laba-laba tetap di tengah layar
    if (auto && !chasing) {
      const ahead = spider.y - H * 0.5;
      if (ahead > 0) scrollAcc += Math.min(6, ahead * 0.05) * dt;
      if (scrollAcc >= 1) {
        const n = Math.floor(scrollAcc);
        scrollAcc -= n;
        later(() => scroller.scrollBy({ top: n, behavior: 'instant' }));
      }
      if (top + H >= scroller.scrollHeight - 2 && spider.y > H - 160) auto = false; // sampai bawah
    }
    if (chasing) target = { x: mouse.x, y: mouse.y };
    else if (!target) pickTarget();

    // Tujuan di balik tepi layar diganti titik terdekat yang bisa dicapai
    const tx = Math.min(W - 20, Math.max(20, target.x));
    const ty = auto ? Math.max(20, target.y) : Math.min(H - 20, Math.max(20, target.y));
    const toT = { x: tx - spider.x, y: ty - spider.y };
    const dT = Math.hypot(toT.x, toT.y);
    let want = 0;
    if (now > pauseUntil && dT > 20) {
      let diff = Math.atan2(toT.y, toT.x) - spider.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      spider.heading += Math.max(-0.05, Math.min(0.05, diff)) * dt;
      want = Math.min(2.2, dT / 40) * (1 - Math.min(1, Math.abs(diff)) * 0.6);
    } else if (dT <= 20 && now > pauseUntil) {
      // Sampai: berhenti sebentar, kadang menambatkan benang di link terakhir
      pauseUntil = now + (auto ? rand(100, 400) : rand(300, 1100));
      const lastEl = visited[visited.length - 1];
      if (lastEl && lastEl.isConnected && Math.random() < 0.2) {
        const c = center(rectOf(lastEl));
        anchor.x = c.x; anchor.y = c.y + top;
      }
      target = null;
      lastMouse = -Infinity;
    }
    spider.speed += (want - spider.speed) * 0.1 * dt;
    const d = dirOf(spider.heading);
    spider.x = Math.min(W - 20, Math.max(20, spider.x + d.x * spider.speed * dt));
    spider.y = Math.min(H - 20, Math.max(20, spider.y + d.y * spider.speed * dt));

    // Langkah kaki: dua kelompok bergantian (seperti laba-laba sungguhan)
    let groupStepping = -1;
    for (const leg of legs) if (leg.step) groupStepping = leg.group;
    for (const leg of legs) {
      if (leg.step) {
        leg.step.t += dt / 9;
        if (leg.step.t >= 1) { leg.foot = leg.step.to; leg.step = null; }
        continue;
      }
      if (groupStepping !== -1 && groupStepping !== leg.group) continue;
      const ideal = idealFoot(leg);
      if (dist(footPos(leg.foot), ideal) > STEP_AT) {
        const lead = { x: ideal.x + d.x * 25, y: ideal.y + d.y * 25 }; // melangkah sedikit ke depan
        leg.step = { from: footPos(leg.foot), to: chooseFoothold(lead), t: 0 };
        groupStepping = leg.group;
      }
    }

    draw(now, top);
    updatePanel();

    for (const fn of writes) fn();
    writes.length = 0;
  };

  // ---------- Menggambar ----------
  const abdomenFill = ctx.createRadialGradient(-6, -4, 2, -2, 0, 18);
  abdomenFill.addColorStop(0, '#2f6bff');
  abdomenFill.addColorStop(1, '#0a1838');
  const thoraxFill = ctx.createRadialGradient(4, -3, 1, 6, 0, 12);
  thoraxFill.addColorStop(0, '#3d7bff');
  thoraxFill.addColorStop(1, '#0c1f4a');
  const EYES = [[13, -2.6, 1.6], [13, 2.6, 1.6], [10.5, -4.5, 1.1], [10.5, 4.5, 1.1]];

  const glowStroke = (path, width) => {
    ctx.lineWidth = width + 3.5; ctx.strokeStyle = INK.glow; ctx.stroke(path);
    ctx.lineWidth = width; ctx.strokeStyle = INK.line; ctx.stroke(path);
  };

  const draw = (now, top) => {
    ctx.clearRect(0, 0, W, H);

    // Benang jaring melengkung di antara link yang sudah disentuh
    ctx.lineWidth = 1;
    let prev = null;
    for (let i = 0; i < visited.length; i++) {
      const el = visited[i];
      if (!el.isConnected) { prev = null; continue; }
      const c = center(rectOf(el));
      if (prev) {
        const sag = 10 + dist(prev, c) * 0.06;
        ctx.strokeStyle = `rgba(255,45,149,${0.1 + (i / visited.length) * 0.35})`;
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.quadraticCurveTo((prev.x + c.x) / 2, (prev.y + c.y) / 2 + sag, c.x, c.y);
        ctx.stroke();
      }
      prev = c;
    }

    // Benang sutra ke titik jangkar
    const tail = toWorld(-30, 0);
    ctx.strokeStyle = 'rgba(232,251,255,0.35)';
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(anchor.x, anchor.y - top);
    ctx.stroke();

    // Kaki: paha tebal, betis sedang, ujung tipis, semuanya dalam beberapa path saja
    const h = dirOf(spider.heading);
    const femurs = new Path2D(), tibias = new Path2D(), tarsi = new Path2D(), joints = new Path2D();
    for (const leg of legs) {
      let foot = footPos(leg.foot);
      if (leg.step) {
        const to = footPos(leg.step.to), t = leg.step.t, lift = Math.sin(t * Math.PI) * 12;
        foot = {
          x: leg.step.from.x + (to.x - leg.step.from.x) * t - h.y * lift * leg.side,
          y: leg.step.from.y + (to.y - leg.step.from.y) * t + h.x * lift * leg.side,
        };
      }
      const hip = toWorld(leg.hx, leg.side * 6);

      // Lutut dengan inverse kinematics dua ruas, ditekuk menjauhi badan
      let dx = foot.x - hip.x, dy = foot.y - hip.y;
      const raw = Math.hypot(dx, dy) || 1;
      const dd = Math.min(L1 + L2 - 1, Math.max(Math.abs(L1 - L2) + 1, raw));
      if (raw > dd) { foot = { x: hip.x + dx / raw * dd, y: hip.y + dy / raw * dd }; dx = foot.x - hip.x; dy = foot.y - hip.y; }
      const ux = dx / dd, uy = dy / dd;
      const a = (L1 * L1 - L2 * L2 + dd * dd) / (2 * dd);
      const k = Math.sqrt(Math.max(0, L1 * L1 - a * a));
      const k1 = { x: hip.x + ux * a - uy * k, y: hip.y + uy * a + ux * k };
      const k2 = { x: hip.x + ux * a + uy * k, y: hip.y + uy * a - ux * k };
      const knee = dist(k1, spider) > dist(k2, spider) ? k1 : k2;
      const ankle = { x: knee.x + (foot.x - knee.x) * 0.68, y: knee.y + (foot.y - knee.y) * 0.68 };

      femurs.moveTo(hip.x, hip.y); femurs.lineTo(knee.x, knee.y);
      tibias.moveTo(knee.x, knee.y); tibias.lineTo(ankle.x, ankle.y);
      tarsi.moveTo(ankle.x, ankle.y); tarsi.lineTo(foot.x, foot.y);
      joints.moveTo(knee.x + 2.8, knee.y); joints.arc(knee.x, knee.y, 2.8, 0, TAU);
      joints.moveTo(ankle.x + 1.6, ankle.y); joints.arc(ankle.x, ankle.y, 1.6, 0, TAU);
      joints.moveTo(foot.x + 2, foot.y); joints.arc(foot.x, foot.y, 2, 0, TAU);
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    glowStroke(femurs, 2.8);
    glowStroke(tibias, 1.9);
    glowStroke(tarsi, 1.1);
    ctx.fillStyle = INK.joint;
    ctx.fill(joints);

    // Badan: perut bergoyang sedikit saat berjalan, kepala dengan mata dan taring
    ctx.save();
    ctx.translate(spider.x, spider.y);
    ctx.rotate(spider.heading);

    ctx.save();
    ctx.translate(-8, 0);
    ctx.rotate(Math.sin(now / 240) * 0.07 * (0.25 + spider.speed / 2.2));
    ctx.beginPath();
    ctx.ellipse(-12, 0, 17, 12, 0, 0, TAU);
    ctx.fillStyle = abdomenFill;
    ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = INK.glow; ctx.stroke();
    ctx.lineWidth = 1.5; ctx.strokeStyle = INK.line; ctx.stroke();
    ctx.beginPath(); // motif chevron di punggung
    for (let i = 0; i < 3; i++) {
      const x = -4 - i * 7;
      ctx.moveTo(x, -5 + i); ctx.lineTo(x - 4, 0); ctx.lineTo(x, 5 - i);
    }
    ctx.lineWidth = 1.6; ctx.strokeStyle = INK.joint; ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.ellipse(5, 0, 11, 8.5, 0, 0, TAU);
    ctx.fillStyle = thoraxFill;
    ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = INK.glow; ctx.stroke();
    ctx.lineWidth = 1.5; ctx.strokeStyle = INK.line; ctx.stroke();

    ctx.beginPath(); // taring / pedipalpus
    ctx.moveTo(14, -3.5); ctx.quadraticCurveTo(20, -6, 22, -2.5);
    ctx.moveTo(14, 3.5); ctx.quadraticCurveTo(20, 6, 22, 2.5);
    ctx.lineWidth = 1.4; ctx.strokeStyle = INK.line; ctx.stroke();

    ctx.beginPath();
    for (const [x, y, r] of EYES) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
    ctx.fillStyle = INK.eye;
    ctx.fill();
    ctx.restore();
  };

  // ---------- Pengumpul data halaman ----------
  const pageData = () => {
    const meta = (...names) => {
      for (const n of names) {
        const m = document.querySelector(`meta[property="${n}"],meta[name="${n}"]`);
        if (m && m.content) return m.content.trim();
      }
      return null;
    };
    // Data terstruktur (JSON-LD) yang biasa dipasang situs berita untuk mesin pencari
    const ld = [];
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try { for (const x of [].concat(JSON.parse(s.textContent))) ld.push(...(x['@graph'] || [x])); } catch { /* abaikan JSON rusak */ }
    }
    const art = ld.find((x) => /Article/i.test([].concat(x['@type'] || '').join(' '))) || {};
    const names = (v) => [].concat(v || []).map((a) => (typeof a === 'string' ? a : a && a.name)).filter(Boolean);

    // Isi berita: utamakan articleBody dari JSON-LD (teks bersih dari situsnya sendiri, tanpa iklan)
    let paragraphs = String(art.articleBody || '').split(/\n+/).map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (!paragraphs.length) {
      // Cadangan: wadah terdalam yang memuat paling banyak paragraf panjang (dicek sampai 4 tingkat ke atas,
      // karena ada situs yang membungkus tiap paragraf sendiri-sendiri)
      const skip = 'nav,header,footer,aside,form,.ws-panel';
      const longPs = [...document.querySelectorAll('p')].filter((p) => !p.closest(skip) && cleanText(p).length >= 40);
      const score = new Map();
      for (const p of longPs) {
        const n = cleanText(p).length;
        for (let el = p.parentElement, i = 0; el && i < 4; el = el.parentElement, i++) score.set(el, (score.get(el) || 0) + n);
      }
      const max = Math.max(0, ...score.values());
      let body = null, bestDepth = -1;
      for (const [el, n] of score) {
        if (n < max * 0.8) continue;
        let depth = 0;
        for (let e = el; e; e = e.parentElement) depth++;
        if (depth > bestDepth) { bestDepth = depth; body = el; }
      }
      paragraphs = body ? longPs.filter((p) => body.contains(p)).map(cleanText) : [];
    }

    // Semua link unik di halaman, ditandai mana yang sudah dirayapi laba-laba.
    // Teks yang tampil di link lebih dipercaya daripada alt gambar (alt sering asal diisi).
    const crawled = new Set(crawlLog.map((l) => l.href));
    const seen = new Map();
    for (const a of document.querySelectorAll('a[href]')) {
      const href = a.href;
      if (!/^https?:/.test(href)) continue;
      const shown = cleanText(a);
      const text = shown || linkText(a);
      const old = seen.get(href);
      if (!old) {
        seen.set(href, { text, href, internal: new URL(href).hostname === location.hostname, crawled: crawled.has(href), shown: !!shown });
      } else if (shown && (!old.shown || shown.length > old.text.length)) {
        old.text = shown; old.shown = true;
      }
    }
    const links = [...seen.values()].map(({ shown, ...l }) => l);

    // Berita lain yang ditautkan dari halaman ini: link internal yang alamatnya berbentuk artikel
    // (slug dengan beberapa tanda hubung) dan judulnya minimal 4 kata
    const self = location.href.split(/[?#]/)[0];
    const looksLikeArticle = (href) => {
      const u = new URL(href);
      const parts = u.pathname.split('/').filter(Boolean);
      const slug = parts[parts.length - 1] || '';
      return u.hostname === location.hostname && parts.length >= 2 && (slug.match(/-/g) || []).length >= 3
        && !/\.(jpe?g|png|webp|gif|svg|avif)$/i.test(slug) && href.split(/[?#]/)[0] !== self;
    };
    const related = links
      .filter((l) => looksLikeArticle(l.href) && l.text.split(' ').length >= 4)
      .map((l) => ({ title: l.text, href: l.href }));

    const imgSeen = new Set();
    const images = [];
    for (const img of document.images) {
      const src = img.currentSrc;
      if (img.naturalWidth < 200 || !src || imgSeen.has(src)) continue;
      imgSeen.add(src);
      images.push({ src, alt: img.alt || '' });
    }

    return {
      url: meta('og:url') || location.href,
      scrapedAt: new Date().toISOString(),
      site: meta('og:site_name') || location.hostname,
      title: art.headline || meta('og:title') || document.title,
      description: art.description || meta('og:description', 'description'),
      published: art.datePublished || meta('article:published_time'),
      modified: art.dateModified || meta('article:modified_time'),
      authors: names(art.author),
      section: meta('article:section'),
      keywords: meta('keywords'),
      image: meta('og:image'),
      paragraphs,
      articleBody: paragraphs.join('\n\n'),
      headings: [...document.querySelectorAll('h1,h2,h3')].map(cleanText).filter(Boolean),
      related,
      images,
      links,
      crawlLog: crawlLog.slice(),
    };
  };

  // ---------- Unduh hasil (JSON lengkap, CSV daftar link) ----------
  const slug = () => (location.pathname.split('/').filter(Boolean).pop() || location.hostname).slice(0, 60);
  const csvCell = (v) => { // ' di depan = + - @ supaya Excel tidak menjalankan teks dari situs sebagai rumus
    const s = String(v == null ? '' : v);
    return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
  };
  const download = (name, text, type) => {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const exportJSON = () => download(`spider-${slug()}.json`, JSON.stringify(pageData(), null, 2), 'application/json');
  const exportCSV = () => {
    const rows = [['text', 'href', 'internal', 'crawled'], ...pageData().links.map((l) => [l.text, l.href, l.internal, l.crawled])];
    download(`spider-${slug()}-links.csv`, '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\n'), 'text/csv'); // ﻿ supaya Excel membaca UTF-8
  };

  // Panel kecil: jumlah link yang dirayapi + tombol unduh
  const panel = document.createElement('div');
  panel.className = 'ws-panel';
  const label = document.createElement('span');
  const button = (text, fn) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = text; b.addEventListener('click', fn);
    return b;
  };
  panel.append(label, button('JSON', exportJSON), button('CSV', exportCSV));
  document.body.appendChild(panel);
  let shown = '';
  const updatePanel = () => {
    const text = `🕷 ${crawlLog.length} link · ${auto ? 'merayap…' : 'siap'}`;
    if (text !== shown) { shown = text; later(() => { label.textContent = text; }); }
  };

  // ---------- Mulai & berhenti ----------
  addEventListener('resize', resize);
  addEventListener('mousemove', onMouse, { passive: true });
  raf = requestAnimationFrame(tick);

  window.__webSpider = {
    spider,
    get auto() { return auto; },
    data: pageData,          // ambil semua data halaman sebagai objek
    exportJSON,
    exportCSV,
    // Uji performa: jalankan sejumlah frame langsung, kembalikan rata-rata ms per frame
    bench(frames = 300) {
      const t0 = performance.now();
      for (let i = 1; i <= frames; i++) frame(last + 16.67);
      return (performance.now() - t0) / frames;
    },
    stop() {
      cancelAnimationFrame(raf);
      clearInterval(scanTimer);
      io.disconnect();
      removeEventListener('resize', resize);
      removeEventListener('mousemove', onMouse);
      canvas.remove();
      style.remove();
      panel.remove();
      for (const el of touched) {
        el.classList.remove('ws-grab', 'ws-fill', 'ws-mono', 'ws-serif', 'ws-big', 'ws-torn');
        el.style.removeProperty('--ws-c');
        if (torn.has(el)) el.style.transform = '';
      }
      delete window.__webSpider;
    },
  };
})();
