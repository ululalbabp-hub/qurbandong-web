/* Portal & toko reseller Qurbandong (Baby Aqiqah, RD Farm, …)
 * Satu halaman, hash routing. Bicara ke Apps Script yang sama dengan web pelanggan.
 *   #/toko/<slug>        toko publik reseller
 *   #/pantau/<token>     konsumen memantau domba (tanpa login)
 *   #/lengkapi/<token>   konsumen melengkapi data
 *   #/masuk              login admin reseller / admin Qurbandong
 *   #/dasbor #/katalog #/domba/<tag> #/pesanan[/<id>]   admin reseller
 *   #/admin[/<reseller>] admin Qurbandong
 */
(function () {
  'use strict';
  var API = (window.QB_CONFIG || {}).API_URL;
  var app = document.getElementById('app');
  var LOGO = { 'baby-aqiqah': 'img/baby-aqiqah.jpg', 'rd-farm': 'img/rd-farm.jpg' };
  var NAMA_DEF = { 'baby-aqiqah': 'Baby Aqiqah & Catering', 'rd-farm': 'RD Farm' };
  var TEMA_DEF = { 'baby-aqiqah': 'baby', 'rd-farm': 'rd' };
  var S = { sesi: null, res: null, katalog: null, katalogAt: 0, ver: 0 };
  var BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  /* ---------- util ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function rp(n) { n = Math.round(Number(n) || 0); return (n < 0 ? '−' : '') + 'Rp' + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function kgf(n) { return (Math.round(Number(n) * 10) / 10).toString().replace('.', ','); }
  function tgl(s, jam) {
    if (!s) return '';
    var d = new Date(s); if (isNaN(d)) return esc(s);
    return d.getDate() + ' ' + BULAN[d.getMonth()] + ' ' + d.getFullYear() + (jam ? ', ' + ('0' + d.getHours()).slice(-2) + '.' + ('0' + d.getMinutes()).slice(-2) : '');
  }
  function jt7(d) {
    var m = String((d.konsumen && d.konsumen.tglKirim) || '').match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return '';
    var t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]) - 7 * 86400000);
    return t.getUTCFullYear() + '-' + ('0' + (t.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + t.getUTCDate()).slice(-2);
  }
  function tglIso(s) { if (!s) return ''; var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Number(m[3]) + ' ' + BULAN[Number(m[2]) - 1] + ' ' + m[1] : esc(s); }
  function waNum(n) { var d = String(n || '').replace(/\D/g, ''); if (d.indexOf('0') === 0) d = '62' + d.slice(1); else if (d.charAt(0) === '8') d = '62' + d; return d; }
  function digits(s) { return String(s || '').replace(/\D/g, ''); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function val(id) { var e = document.getElementById(id); return e ? e.value : ''; }
  function sameDir() { return location.origin + location.pathname; }
  function safeLS(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } return null; }
  function toast(msg) {
    var t = document.getElementById('toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('on'); }, 3200);
  }
  function copy(text) {
    function fb() { var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast('Disalin'); } catch (e) { toast('Salin manual: tekan lama pada tautan'); } document.body.removeChild(ta); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { toast('Disalin'); }, fb); else fb();
  }
  function go(path) { if (location.hash === '#' + path) route(); else location.hash = path; }

  /* ---------- API ---------- */
  function api(action, body) {
    var payload = Object.assign({ action: action }, body || {});
    if (S.sesi && S.sesi.token && payload.token === undefined) payload.token = S.sesi.token;
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); }, function () { throw mkErr('Tidak bisa terhubung ke server. Cek koneksi internet Anda.'); })
      .then(function (j) {
        if (!j.ok) { var e = mkErr(j.error || 'Terjadi kesalahan.', j.code); if (j.code === 'AUTH' && S.sesi && payload.token === S.sesi.token) { keluar(true); } throw e; }
        return j.data;
      });
  }
  function mkErr(m, c) { var e = new Error(m); e.code = c; return e; }

  /* ---------- sesi ---------- */
  function muatSesi() { try { S.sesi = JSON.parse(safeLS('qr_sesi') || 'null'); } catch (e) { S.sesi = null; } }
  function simpanSesi(s) { S.sesi = s; safeLS('qr_sesi', s ? JSON.stringify(s) : null); }
  function keluar(diam) {
    var tk = S.sesi && S.sesi.token; simpanSesi(null); S.res = null; S.katalog = null;
    if (tk) fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'logout', token: tk }) }).catch(function () { });
    if (!diam) toast('Anda sudah keluar.');
    go('/masuk');
  }

  /* ---------- tema & kerangka ---------- */
  function setTema(t) { document.body.className = 'tema-' + (t || 'baby') + (document.body.classList.contains('ada-tab') ? ' ada-tab' : ''); }
  function tab(on) { document.body.classList.toggle('ada-tab', !!on); }
  function logoOf(res) { return LOGO[res.id] || ''; }
  function head(res, sub, opts) {
    opts = opts || {};
    var logo = logoOf(res);
    return '<header class="top' + (opts.lebar ? ' lebar' : '') + '"><div class="wrap"><a class="brand" href="' + (opts.home || '#/') + '">' +
      (logo ? '<img src="' + logo + '" alt="Logo ' + esc(res.nama) + '">' : '') +
      '<span><b>' + esc(opts.judul || res.nama) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span></a>' +
      (opts.keluar ? '<button class="keluar" data-act="keluar" type="button">Keluar</button>' : '<span class="by">QURBANDONG</span>') + '</div></header>';
  }
  function tabs(aktif) {
    var t = [['dasbor', 'Dasbor'], ['katalog', 'Katalog'], ['harga', 'Harga'], ['pesanan', 'Pesanan']];
    return '<nav class="tabs" aria-label="Menu utama"><div class="wrap">' + t.map(function (x) {
      return '<a href="#/' + x[0] + '"' + (aktif === x[0] ? ' class="on" aria-current="page"' : '') + '>' + x[1] + '</a>';
    }).join('') + '</div></nav>';
  }
  function render(html) { app.innerHTML = html; window.scrollTo(0, 0); }
  function muat(txt) { app.innerHTML = '<div class="muat">' + esc(txt || 'Memuat…') + '</div>'; }
  function gagal(e, back) {
    app.innerHTML = '<div class="wrap"><main class="stack" style="padding-top:60px"><h2>Tidak bisa dimuat</h2><div class="err">' + esc(e.message) + '</div>' +
      '<div class="row"><button class="btn" data-act="muat-ulang" type="button">Coba lagi</button>' + (back ? '<a class="btn ghost" href="' + back + '">Kembali</a>' : '') + '</div></main></div>';
  }

  /* ---------- komponen ---------- */
  function mediaHtml(info, besar) {
    var foto = info && (info.fotoUtama || info.foto), vid = info && info.video;
    return '<div class="media' + (besar ? ' besar' : '') + '"><div class="foto"><span>Foto belum ada</span>' + (foto ? '<img src="' + esc(foto) + '" alt="Foto domba ' + esc((info && info.tag) || '') + '" loading="lazy" referrerpolicy="no-referrer">' : '') + '</div>' +
      (vid ? '<button type="button" class="vid" data-act="video" data-src="' + esc(vid.preview) + '" aria-label="Putar video domba"><svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z"/></svg>Putar video</button>'
        : '<div class="vid kosong">Video belum ada</div>') + '</div>';
  }
  function thumbsHtml(info) {
    var m = (info && info.media) || []; if (m.length < 2) return '';
    return '<div class="thumbs" role="list">' + m.map(function (x) {
      return '<button type="button" role="listitem" class="' + (x.video ? 'v' : '') + '" data-act="' + (x.video ? 'video' : 'foto') + '" data-src="' + esc(x.video ? x.preview : x.foto) + '" aria-label="' + (x.video ? 'Putar video' : 'Lihat foto') + ' ' + esc(tglIso(x.t)) + '"><img src="' + esc(x.foto) + '" alt="" loading="lazy" referrerpolicy="no-referrer"></button>';
    }).join('') + '</div>';
  }
  function modal(html, cls) {
    var r = document.getElementById('modal-root');
    r.innerHTML = '<div class="ov" data-act="tutup-ov"><div class="sheet ' + (cls || '') + '" role="dialog" aria-modal="true" tabindex="-1">' + html + '</div></div>';
    var s = $('.sheet', r); if (s) s.focus();
  }
  function tutup() { document.getElementById('modal-root').innerHTML = ''; }
  function stat(label, nilai, ket) { return '<div class="stat"><small>' + label + '</small><b>' + nilai + '</b>' + (ket ? '<em>' + ket + '</em>' : '') + '</div>'; }
  function kv(a, b) { return '<div class="kv"><span>' + a + '</span><b>' + b + '</b></div>'; }
  function field(id, label, v, o) {
    o = o || {};
    var inp = o.area ? '<textarea id="' + id + '" rows="3">' + esc(v) + '</textarea>'
      : '<input id="' + id + '" type="' + (o.type || 'text') + '"' + (o.inputmode ? ' inputmode="' + o.inputmode + '"' : '') + ' value="' + esc(v) + '"' + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + (o.min ? ' min="' + o.min + '"' : '') + (o.max ? ' max="' + o.max + '"' : '') + (o.auto ? ' autocomplete="' + o.auto + '"' : '') + '>';
    return '<div class="field"><label for="' + id + '">' + label + '</label>' + inp + (o.hint ? '<span class="hint">' + o.hint + '</span>' : '') + '</div>';
  }
  function hargaTeks(mode, h) { return mode === 'flat' ? rp(h) : rp(h) + '/kg'; }
  function statusPill(st) { return st === 'Tersedia' ? '<span class="pill">Tersedia</span>' : st === 'Dibooking Anda' ? '<span class="pill pink">Dibooking Anda</span>' : '<span class="pill gray">Ditahan pembeli lain</span>'; }

  /* ================= HOME & LOGIN ================= */
  function pHome() {
    setTema('baby'); tab(false);
    if (S.sesi) return go(S.sesi.peran === 'admin' ? '/admin' : '/dasbor');
    render(head({ id: '', nama: 'Reseller Qurbandong' }, 'Portal mitra') +
      '<div class="wrap"><main class="stack"><h1>Portal reseller Qurbandong</h1><p class="muted">Untuk admin reseller dan tim Qurbandong. Pembeli domba qurban membuka tautan dari reseller masing-masing.</p>' +
      '<a class="btn block" href="#/masuk">Masuk</a><a class="btn ghost block" href="#/toko/baby-aqiqah">Lihat toko Baby Aqiqah</a></main></div>');
  }
  function pMasuk() {
    tab(false); setTema(S.res ? S.res.tema : 'baby');
    render(head(S.res || { id: '', nama: 'Reseller Qurbandong' }, 'Masuk admin') + '<div class="wrap"><main class="stack">' +
      '<div class="stack-s"><h1>Masuk</h1><p class="muted">Admin reseller atau admin Qurbandong. Gunakan email dan kata sandi yang diberikan Qurbandong.</p></div>' +
      '<form id="f-masuk" class="stack" novalidate>' + field('em', 'Email', '', { type: 'email', auto: 'username', inputmode: 'email' }) + field('pw', 'Kata sandi', '', { type: 'password', auto: 'current-password' }) +
      '<div id="err"></div><button class="btn block" type="submit">Masuk</button></form></main></div>');
    $('#f-masuk').addEventListener('submit', function (e) {
      e.preventDefault(); var b = $('#f-masuk button'); b.disabled = true; $('#err').innerHTML = '';
      api('login', { id: val('em'), password: val('pw'), token: '' }).then(function (d) {
        if (d.peran !== 'admin' && d.peran !== 'reseller') { b.disabled = false; $('#err').innerHTML = '<div class="err">Akun ini bukan akun admin reseller. Pembeli tidak perlu masuk: gunakan tautan dari reseller.</div>'; return; }
        simpanSesi({ token: d.token, nama: d.nama, email: d.email, peran: d.peran, reseller: d.reseller });
        go(d.peran === 'admin' ? '/admin' : '/dasbor');
      }, function (er) { b.disabled = false; $('#err').innerHTML = '<div class="err" role="alert">' + esc(er.message) + '</div>'; });
    });
  }
  function perluReseller() {
    if (!S.sesi) { go('/masuk'); return false; }
    if (S.sesi.peran === 'admin') { go('/admin'); return false; }
    return true;
  }
  function pakaiRes(res) { S.res = res; setTema(res.tema); }

  /* ================= TOKO PUBLIK ================= */
  function waLink(res, teks) { return res.wa ? 'https://wa.me/' + waNum(res.wa) + '?text=' + encodeURIComponent(teks) : ''; }
  var T = { d: null, slug: '', rentang: '' };
  function kartuToko(slug, x) {
    return '<a class="sheep" href="#/toko/' + encodeURIComponent(slug) + '/' + encodeURIComponent(x.tag) + '"><div class="ph">' +
      (x.foto ? '<img src="' + esc(x.foto) + '" alt="Foto domba ' + esc(x.tag) + '" loading="lazy" referrerpolicy="no-referrer">' : '<span class="ph-kosong">Foto belum ada</span>') +
      '<span class="pill">Tersedia</span>' + (x.video ? '<span class="vbadge">▶ Video</span>' : '') + '</div><div class="body">' +
      '<span class="tiny muted bold">' + esc(x.tag) + '</span><span class="bold">Target ' + kgf(x.min) + '–' + kgf(x.max) + ' kg</span>' +
      '<span class="tiny">Sekarang ' + (x.bobot ? kgf(x.bobot) + ' kg' : '–') + (x.naikBulan ? ' · +' + kgf(x.naikBulan) + '/bln' : '') + '</span>' +
      '<span class="harga">' + hargaTeks(x.mode, x.harga) + '</span><span class="tiny muted">' + (x.mode === 'flat' ? 'Harga tetap per ekor' : 'Estimasi ' + rp(x.est)) + '</span></div></a>';
  }
  function drawToko() {
    var d = T.d, list = d.items.filter(function (x) { return !T.rentang || (x.min + '-' + x.max) === T.rentang; });
    var g = document.getElementById('t-grid'); if (!g) return;
    g.innerHTML = list.length ? list.map(function (x) { return kartuToko(T.slug, x); }).join('') : '<div class="card center muted" style="grid-column:1/-1">Belum ada domba untuk rentang ini.</div>';
    document.getElementById('t-count').innerHTML = '<b>' + list.length + '</b> domba tersedia';
    $all('#t-chips .chip').forEach(function (c) { var on = (c.dataset.k || '') === T.rentang; c.classList.toggle('on', on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  }
  function sosmed(res) {
    var a = [];
    if (res.ig) a.push('<a href="https://instagram.com/' + encodeURIComponent(res.ig) + '" target="_blank" rel="noopener">Instagram @' + esc(res.ig) + '</a>');
    if (res.fb) a.push('<a href="https://facebook.com/' + encodeURIComponent(res.fb) + '" target="_blank" rel="noopener">Facebook ' + esc(res.fb) + '</a>');
    return a.length ? '<div class="small" style="margin-top:6px">' + a.join(' · ') + '</div>' : '';
  }
  function aturanToko(d) {
    return '<section class="card soft stack-s aturan"><b>Ketentuan pemesanan</b>' +
      '<div class="aturan-row"><span class="aturan-i">💰</span><div><b>DP ' + d.dpPersen + '%</b><div class="small muted">Dibayar setelah Anda memesan, untuk mengunci domba pilihan.</div></div></div>' +
      '<div class="aturan-row"><span class="aturan-i">📅</span><div><b>Pelunasan H-7</b><div class="small muted">Lunas paling lambat 7 hari sebelum tanggal pengiriman.</div></div></div>' +
      '<div class="aturan-row"><span class="aturan-i">🛡️</span><div><b>Garansi sakit, kematian 💀 &amp; cacat ♿</b><div class="small muted">Domba yang sakit, mati, atau cacat sebelum diterima menjadi tanggungan penjual.</div></div></div></section>';
  }
  function caraPesan(d) {
    var langkah = [
      ['Pilih domba', 'Lihat foto, video, dan bobot terakhir. Domba yang Anda pilih punya eartag sendiri, bukan domba "acak".'],
      ['Tekan "Pesan sekarang"', 'Isi nama dan nomor WhatsApp. Domba langsung dikunci atas nama Anda, tanpa daftar akun.'],
      ['Bayar DP ' + d.dpPersen + '%', 'Penjual menghubungi Anda lewat WhatsApp. Nomor rekening tujuan ada di halaman pantau pesanan Anda.'],
      ['Pantau domba Anda', 'Foto dan video diperbarui tiap bulan. Bobot akhir ditimbang menjelang Iduladha dan dikabari lewat tautan pantau.'],
      ['Pelunasan & pengiriman', 'Lunas paling lambat H-7 sebelum pengiriman. Anda memilih tanggal kirim saat melengkapi data pesanan.']
    ];
    return '<section class="stack-s"><h2>Cara memesan</h2><div class="card stack-s">' + langkah.map(function (l, i) {
      return '<div class="langkah"><div class="no">' + (i + 1) + '</div><div><b>' + l[0] + '</b><div class="small muted">' + l[1] + '</div></div></div>';
    }).join('') + '</div><div class="card soft small stack-s"><b>Penting diketahui</b>' +
      '<div>• Harga per kg: total = bobot akhir × harga/kg, maksimal sampai batas atas target bobot. Harga tetap: total sama berapa pun bobot akhir.</div>' +
      '<div>• Pesanan dikunci di awal. Hubungi penjual bila ingin membatalkan atau mengganti domba.</div>' +
      '<div>• Garansi sakit, kematian &amp; cacat berlaku untuk domba pesanan Anda sampai diterima.</div><div>• Simpan tautan pantau Anda; itu "kunci" pesanan Anda dan tanpa kata sandi.</div></div></section>';
  }
  function pToko(slug) {
    tab(false); muat('Memuat toko…');
    api('rsToko', { slug: slug, token: '' }).then(function (d) {
      var res = d.reseller; pakaiRes(res); document.title = res.nama + ' · Domba Qurban';
      if (T.slug !== slug) T.rentang = '';
      T.d = d; T.slug = slug;
      if (T.rentang && !d.rentang.some(function (r) { return r.key === T.rentang; })) T.rentang = '';
      var chips = '<button type="button" class="chip" data-act="t-filter" data-k="">Semua (' + d.items.length + ')</button>' + d.rentang.map(function (r) {
        return '<button type="button" class="chip" data-act="t-filter" data-k="' + esc(r.key) + '">' + kgf(r.min) + '–' + kgf(r.max) + ' kg (' + r.n + ')</button>';
      }).join('');
      var url = waLink(res, 'Assalamu\'alaikum ' + res.nama + ', saya ingin bertanya tentang domba qurban.');
      var lain = (d.lain || []).map(function (r) {
        var wl = waLink(res, 'Assalamu\'alaikum ' + res.nama + ', saya ingin tanya domba qurban target ' + kgf(r.min) + '–' + kgf(r.max) + ' kg (stok ' + r.n + ' ekor). Berapa harganya?');
        return '<' + (wl ? 'a href="' + esc(wl) + '" target="_blank" rel="noopener"' : 'div') + ' class="card lain-row"><div class="grow"><b>' + kgf(r.min) + '–' + kgf(r.max) + ' kg</b><div class="tiny muted">' + r.n + ' ekor tersedia di kandang</div></div><span class="small bold">' + (wl ? 'Tanya harga →' : 'Harga menyusul') + '</span></' + (wl ? 'a' : 'div') + '>';
      }).join('');
      render(head(res, 'Domba qurban ' + (res.musim || ''), { judul: res.nama }) + '<div class="wrap grid-w"><main class="stack">' +
        '<div class="stack-s"><h1>Pilih domba qurbanmu</h1><p class="muted">Domba asli bereartag, dipilih langsung dari kandang Qurbandong. DP ' + d.dpPersen + '%, lunasi paling lambat H-7 sebelum pengiriman.</p></div>' + aturanToko(d) +
        (d.items.length ? '<div class="chips scroll" id="t-chips" role="group" aria-label="Filter target bobot">' + chips + '</div><span class="small muted" id="t-count"></span><div class="grid-s" id="t-grid"></div>'
          : '<div class="card center muted">Katalog sedang disiapkan. Silakan hubungi kami lewat WhatsApp.</div>') +
        (lain ? '<section class="stack-s"><h2>Bobot lain yang bisa dipesan</h2><p class="small muted">Stok di kandang yang belum tampil di katalog. Tanyakan harganya, kami kabari lewat WhatsApp.</p><div class="stack-s">' + lain + '</div></section>' : '') +
        (url ? '<a class="card soft stack-s" style="text-decoration:none" href="' + esc(url) + '" target="_blank" rel="noopener"><b>Ada pertanyaan atau butuh bobot lain?</b><span class="small">Hubungi ' + esc(res.nama) + ' lewat WhatsApp.</span><b class="small">Konsultasi via WhatsApp →</b></a>' : '') +
        caraPesan(d) +
        '<p class="tiny muted">Harga per kg: harga akhir = bobot saat timbang akhir × harga/kg, maksimal sampai batas atas target. Harga tetap: sama berapa pun bobot akhir.</p></main></div>' +
        '<footer class="kaki">' + esc(res.nama) + sosmed(res) + '<br>Domba dari Qurbandong Farm, Gunung Wangun, Bogor</footer>');
      drawToko();
    }, function (e) { setTema('baby'); gagal(e); });
  }
  function pTokoDomba(slug, tag) {
    tab(false); muat('Memuat domba…'); tag = String(tag || '').toUpperCase();
    var kembali = '#/toko/' + encodeURIComponent(slug);
    api('rsTokoDomba', { slug: slug, tag: tag, token: '' }).then(function (d) {
      var res = d.reseller, x = d.domba, kgm = d.mode === 'kg', mid = (x.min + x.max) / 2; pakaiRes(res); document.title = x.tag + ' · ' + res.nama;
      var url = waLink(res, 'Assalamu\'alaikum ' + res.nama + ', saya ingin memesan domba qurban ' + x.tag + ' (target ' + kgf(x.min) + '–' + kgf(x.max) + ' kg, ' + hargaTeks(d.mode, d.harga) + ').');
      var rw = (x.riwayat || []).slice(-4).reverse();
      render(head(res, 'Domba qurban ' + (res.musim || ''), { judul: res.nama }) + '<div class="wrap"><main class="stack pb-cta">' +
        '<a class="small bold" href="' + kembali + '" style="text-decoration:none">← Semua domba</a>' +
        '<div class="stack-s"><h1 style="font-size:34px">' + esc(x.tag) + '</h1><div class="small muted">Domba Tanduk' + (x.sex ? ' · ' + esc(x.sex) : '') + (x.umur ? ' · umur ± ' + esc(x.umur) : '') + '</div></div>' +
        mediaHtml(x, true) + thumbsHtml(x) +
        '<div class="mets"><div class="stat"><small>Target bobot</small><b>' + kgf(x.min) + '–' + kgf(x.max) + ' kg</b></div><div class="stat"><small>Bobot terakhir</small><b>' + (x.bobot ? kgf(x.bobot) + ' kg' : '–') + '</b><em>' + (x.tglTimbang ? 'timbang ' + tglIso(x.tglTimbang) : '') + '</em></div><div class="stat"><small>Kenaikan</small><b>' + (x.naikBulan ? '+' + kgf(x.naikBulan) + ' kg' : '–') + '</b><em>per bulan</em></div></div>' +
        '<section class="card pink stack-s"><div class="small muted">Harga</div><div class="harga-besar">' + hargaTeks(d.mode, d.harga) + '</div><div class="small muted">' + (kgm ? 'Estimasi ' + rp(d.est) + ' untuk ' + kgf(mid) + ' kg' : 'Harga tetap per ekor, berapa pun bobot akhirnya') + '</div>' +
        '<div class="kv"><span>DP ' + d.dpPersen + '%</span><b>' + rp(d.dp) + '</b></div><div class="kv"><span>Pelunasan</span><b>paling lambat H-7 sebelum pengiriman</b></div></section>' +
        (kgm ? '<div class="card soft small">Harga akhir = bobot saat timbang akhir × ' + rp(d.harga) + '/kg, maksimal sampai batas atas target (' + kgf(x.max) + ' kg). Lebih dari target = bonus untuk Anda.</div>' : '') +
        (rw.length ? '<section class="card stack-s"><b>Riwayat bobot</b>' + rw.map(function (r) { return kv(tglIso(r.t), kgf(r.kg) + ' kg'); }).join('') + '</section>' : '') +
        '</main></div><div class="sticky-cta"><div class="grow"><div class="tiny muted">Harga</div><b style="font-family:var(--display);font-size:19px">' + hargaTeks(d.mode, d.harga) + '</b></div>' +
        '<button class="btn" type="button" data-act="pesan-toko">Pesan sekarang</button></div>' +
        (url ? '<div class="center small" style="padding:0 16px 90px"><a class="bold" href="' + esc(url) + '" target="_blank" rel="noopener">Atau tanya dulu lewat WhatsApp</a></div>' : ''));
      TD = { slug: slug, d: d, kembali: kembali };
    }, function (e) { gagal(e, kembali); });
  }
  var TD = null;
  function gantiSandiForm() {
    modal('<h2>Ganti kata sandi</h2><form id="f-gs" class="stack" style="margin-top:12px" novalidate>' + field('gs-l', 'Kata sandi lama', '', { type: 'password', auto: 'current-password' }) + field('gs-b', 'Kata sandi baru', '', { type: 'password', auto: 'new-password', hint: 'Minimal 8 karakter.' }) + field('gs-u', 'Ulangi kata sandi baru', '', { type: 'password', auto: 'new-password' }) +
      '<div id="err"></div><div class="row"><button class="btn ghost grow" type="button" data-act="tutup">Batal</button><button class="btn grow" type="submit">Simpan</button></div></form>');
    $('#f-gs').addEventListener('submit', function (e) {
      e.preventDefault(); var b = $('#f-gs button[type=submit]'); $('#err').innerHTML = '';
      if (val('gs-b') !== val('gs-u')) { $('#err').innerHTML = '<div class="err" role="alert">Kata sandi baru dan pengulangannya tidak sama.</div>'; return; }
      b.disabled = true;
      api('rsGantiSandi', { lama: val('gs-l'), baru: val('gs-b') }).then(function () { tutup(); toast('Kata sandi diganti.'); }, function (er) { b.disabled = false; $('#err').innerHTML = '<div class="err" role="alert">' + esc(er.message) + '</div>'; });
    });
  }
  function pesanForm() {
    var d = TD.d, x = d.domba, res = d.reseller;
    modal('<h2>Pesan ' + esc(x.tag) + '</h2><p class="small muted" style="margin:6px 0 14px">Domba langsung dikunci atas nama Anda. Tanpa daftar akun; Anda mendapat tautan untuk memantau pesanan.</p>' +
      '<form id="f-pesan" class="stack" novalidate>' + field('o-nama', 'Nama Anda', '', { auto: 'name' }) + field('o-wa', 'Nomor WhatsApp', '', { type: 'tel', inputmode: 'tel', ph: '08…', auto: 'tel' }) + field('o-cat', 'Catatan (opsional)', '', { area: true }) +
      '<div class="hp-jebak" aria-hidden="true"><label>Website<input id="o-web" tabindex="-1" autocomplete="off"></label></div>' +
      '<div class="card soft small stack-s">' + kv('Harga', hargaTeks(d.mode, d.harga)) + kv('DP ' + d.dpPersen + '%', rp(d.dp)) + '<div class="muted">Setelah memesan, ' + esc(res.nama) + ' menghubungi Anda lewat WhatsApp untuk DP. Lunas paling lambat H-7 sebelum pengiriman.</div></div>' + aturanToko(d) +
      '<div id="err"></div><div class="row"><button class="btn ghost grow" type="button" data-act="tutup">Batal</button><button class="btn grow" type="submit">Pesan sekarang</button></div></form>');
    $('#f-pesan').addEventListener('submit', function (e) {
      e.preventDefault(); var b = $('#f-pesan button[type=submit]'); b.disabled = true; $('#err').innerHTML = '';
      api('rsPesanKonsumen', { slug: TD.slug, tag: x.tag, website: val('o-web'), token: '', data: { nama: val('o-nama'), wa: val('o-wa'), catatan: val('o-cat') } }).then(function (r) {
        tutup(); toast('Pesanan ' + r.id + ' tercatat. Domba ' + r.tag + ' dikunci untuk Anda.'); go('/pantau/' + r.token);
      }, function (er) {
        b.disabled = false; $('#err').innerHTML = '<div class="err" role="alert">' + esc(er.message) + '</div>';
        if (er.code === 'TAKEN' || er.code === 'GONE') setTimeout(function () { tutup(); go('/toko/' + encodeURIComponent(TD.slug)); }, 2200);
      });
    });
  }

  /* ================= KONSUMEN: PANTAU & LENGKAPI ================= */
  var TOKEN_RE = /^[A-Za-z0-9]{24,64}$/;
  function rekHtml(res) {
    var r = res.rek || []; if (!r.length) return '';
    return '<div class="card soft stack-s"><b>Transfer ke rekening ' + esc(res.nama) + '</b>' + (res.atasNama ? '<div class="small">a.n. <b>' + esc(res.atasNama) + '</b></div>' : '') +
      r.map(function (x) { return '<div class="row between small" style="gap:10px"><span><b>' + esc(x.bank) + '</b> ' + esc(x.no) + '</span><button class="btn sm dark" type="button" data-act="salin" data-t="' + esc(String(x.no).replace(/\D/g, '')) + '">Salin</button></div>'; }).join('') +
      '<div class="tiny muted">Setelah transfer, kirim bukti lewat WhatsApp ke penjual agar pembayaran dicatat.</div></div>';
  }
  function pPantau(token) {
    tab(false); muat('Memuat pesanan…');
    if (!TOKEN_RE.test(token)) return gagal(new Error('Tautan tidak valid.'));
    api('rsPantau', { token: token }).then(function (d) {
      pakaiRes(d.reseller); document.title = 'Pantau domba qurban · ' + d.reseller.nama;
      var h = d.harga, dm = d.domba || {}, k = d.konsumen, batal = d.status !== 'Aktif';
      var L = d.langkah.map(function (l, i) { return l; });
      var judul = ['Domba dibooking', 'DP ' + d.reseller.dpPersen + '% diterima', 'Timbang bobot akhir', 'Pelunasan', 'Pengiriman'];
      var ket = [tglIso(L[0].t), '', L[2].ok ? 'Bobot akhir ' + kgf(h.bobotAkhir) + ' kg' : (L[2].t ? 'Sekitar ' + tglIso(L[2].t) + ', dengan foto dan video' : ''), 'Paling lambat H-7 sebelum pengiriman', L[4].t ? 'Tanggal kirim ' + tglIso(L[4].t) : 'Isi tanggal kirim di "Lengkapi data"'];
      var next = -1; L.forEach(function (l, i) { if (!l.ok && next < 0) next = i; });
      var lang = L.map(function (l, i) { return '<div class="langkah ' + (l.ok ? 'done' : i === next ? 'next' : '') + '"><div class="no">' + (l.ok ? '✓' : i + 1) + '</div><div><b>' + judul[i] + '</b><div class="small muted">' + esc(ket[i]) + '</div></div></div>'; }).join('');
      var bobot = (dm.riwayat && dm.riwayat.length) ? dm.riwayat[dm.riwayat.length - 1] : null;
      render(head(d.reseller, '', { judul: d.reseller.nama }) + '<div class="wrap"><main class="stack">' +
        '<div class="stack-s"><h1>Pantau domba qurban Anda</h1><p class="muted">' + (k.nama ? 'Halo ' + esc(k.nama) + '. ' : '') + 'Pesanan ' + esc(d.id) + ' · ' + esc(d.reseller.musim || '') + '.</p>' + (batal ? '<div class="err">Pesanan ini sudah dibatalkan. Hubungi ' + esc(d.reseller.nama) + ' bila ada pertanyaan.</div>' : '') + '</div>' +
        '<div class="stack-s">' + mediaHtml(dm, true) + thumbsHtml(dm) + '<div class="small muted">Foto dan video diperbarui tim kandang Qurbandong setiap bulan.</div></div>' +
        '<section class="card pink stack-s"><h2>' + esc(d.tag) + ' · Domba Tanduk</h2>' + kv('Target bobot', d.min + '–' + d.max + ' kg') +
        (bobot ? kv('Bobot terakhir (' + tglIso(bobot.t) + ')', kgf(bobot.kg) + ' kg') : '') + (h.final ? kv('Bobot akhir', kgf(h.bobotAkhir) + ' kg') : '') +
        '<div class="small muted">Bobot akhir ditimbang sekitar ' + tglIso(d.tglTimbang) + '.</div></section>' +
        '<section class="stack-s"><h2>Pembayaran</h2><div>' + kv('Harga', h.final ? rp(h.total) : (h.mode === 'flat' ? rp(h.total) : 'Estimasi ' + rp(h.est))) +
        (h.mode === 'kg' && !h.final ? '<div class="small muted" style="padding:6px 0">Harga ' + rp(h.hargaJual) + '/kg, mengikuti bobot saat ditimbang.</div>' : '') +
        kv('Sudah dibayar', '<span class="pos">' + rp(h.paid) + '</span>') + kv(h.final ? 'Sisa pembayaran' : 'Perkiraan sisa', rp(h.sisa)) + (h.kelebihan ? kv('Kelebihan bayar', rp(h.kelebihan)) : '') + '</div>' +
        rekHtml(d.reseller) +
        '<p class="small muted">DP ' + d.reseller.dpPersen + '%: ' + rp(h.dp) + '. Lunas paling lambat H-7 sebelum pengiriman' + (jt7(d) ? ' (' + tglIso(jt7(d)) + ')' : '') + '. Pembayaran dilakukan ke ' + esc(d.reseller.nama) + '.</p></section>' +
        '<section class="stack-s"><h2>Perjalanan pesanan</h2><div>' + lang + '</div></section>' +
        (!batal && h.paid < h.dp && d.reseller.wa ? '<a class="btn block" target="_blank" rel="noopener" href="' + esc(waLink(d.reseller, 'Assalamu\'alaikum ' + d.reseller.nama + ', saya ' + (k.nama || '') + ' pemesan domba ' + d.tag + ' (pesanan ' + d.id + '). Saya ingin konfirmasi DP ' + rp(h.dp) + '.')) + '">Konfirmasi DP lewat WhatsApp</a>' : '') +
        (batal ? '' : '<a class="btn block" href="#/lengkapi/' + token + '">' + (d.dataLengkap ? 'Ubah data pesanan' : 'Lengkapi data pesanan') + '</a>') +
        '<div class="card soft small">Tautan ini khusus untuk pesanan Anda, tanpa kata sandi. Jangan dibagikan ke orang lain. Kehilangan tautan? Minta kirim ulang lewat WhatsApp ' + esc(d.reseller.nama) + '.</div></main></div>');
    }, function (e) { gagal(e); });
  }
  function pLengkapi(token) {
    tab(false); muat('Memuat formulir…');
    if (!TOKEN_RE.test(token)) return gagal(new Error('Tautan tidak valid.'));
    api('rsPantau', { token: token }).then(function (d) {
      pakaiRes(d.reseller); var k = d.konsumen, today = new Date().toISOString().slice(0, 10);
      render(head(d.reseller, '', { judul: d.reseller.nama }) + '<div class="wrap"><main class="stack">' +
        '<a class="small bold" href="#/pantau/' + token + '" style="text-decoration:none">← Kembali ke pesanan</a><div class="stack-s"><h1>Lengkapi data pesanan</h1><p class="muted">Domba ' + esc(d.tag) + ' · pesanan ' + esc(d.id) + '. Data dipakai untuk penyembelihan dan pengiriman.</p></div>' +
        '<form id="f-len" class="stack" novalidate>' +
        field('nama', 'Nama pemesan', k.nama, { auto: 'name' }) + field('wa', 'WhatsApp pemesan', k.wa, { type: 'tel', inputmode: 'tel', auto: 'tel', ph: '08…' }) +
        field('shohibul', 'Nama shohibul qurban', k.shohibul, { hint: 'Nama yang disebut saat penyembelihan. Beberapa nama dipisah koma.' }) +
        field('tglKirim', 'Tanggal kirim', k.tglKirim, { type: 'date', min: today, hint: 'Pelunasan paling lambat 7 hari sebelum tanggal ini.' }) +
        field('alamatKirim', 'Alamat kirim', k.alamatKirim, { area: true }) + field('penerima', 'Nama penerima', k.penerima) +
        field('hpPenerima', 'HP penerima', k.hpPenerima, { type: 'tel', inputmode: 'tel', ph: '08…' }) + field('catatan', 'Catatan (opsional)', k.catatan, { area: true }) +
        '<div id="err"></div><button class="btn block" type="submit">Simpan data</button></form></main></div>');
      $('#f-len').addEventListener('submit', function (e) {
        e.preventDefault(); var b = $('#f-len button'); b.disabled = true; $('#err').innerHTML = '';
        var data = {}; ['nama', 'wa', 'shohibul', 'tglKirim', 'alamatKirim', 'penerima', 'hpPenerima', 'catatan'].forEach(function (f) { data[f] = val(f); });
        api('rsLengkapi', { token: token, data: data }).then(function () { toast('Data tersimpan. Terima kasih!'); go('/pantau/' + token); },
          function (er) { b.disabled = false; $('#err').innerHTML = '<div class="err" role="alert">' + esc(er.message) + '</div>'; });
      });
    }, function (e) { gagal(e); });
  }

  /* ================= RESELLER: DASBOR ================= */
  function pDasbor() {
    if (!perluReseller()) return; tab(true); muat();
    api('rsDasbor').then(function (d) {
      pakaiRes(d.reseller); var r = d.ringkas, pct = Math.min(100, Math.round(r.ekor / r.minEkor * 100));
      var tokoUrl = sameDir() + '#/toko/' + d.reseller.id;
      render(head(d.reseller, 'Admin reseller', { keluar: true, home: '#/dasbor' }) + '<div class="wrap"><main class="stack">' +
        '<div class="stack-s"><h1>Dasbor</h1><p class="muted">Musim ' + esc(d.reseller.musim) + '. Modal ke Qurbandong tetap ' + rp(d.reseller.modalKg) + '/kg, dihitung dari bobot akhir.</p></div>' +
        '<section class="card pink stack-s"><div class="row between"><b>Target musim ini</b><span class="bold">' + r.ekor + ' dari ' + r.minEkor + ' ekor</span></div><div class="bar" role="progressbar" aria-valuenow="' + r.ekor + '" aria-valuemin="0" aria-valuemax="' + r.minEkor + '"><i style="width:' + pct + '%"></i></div>' +
        '<div class="small muted">' + (r.kurangEkor ? 'Kurang ' + r.kurangEkor + ' ekor lagi untuk memenuhi minimum.' : 'Minimum ' + r.minEkor + ' ekor sudah terpenuhi.') + '</div></section>' +
        '<div class="eyebrow">Keuangan ke Qurbandong</div><div class="grid2">' + stat('Modal ' + (r.bobotFinal ? '(sebagian final)' : '(estimasi)'), rp(r.modal), 'target maks × ' + rp(d.reseller.modalKg)) + stat('Sudah disetor', '<span class="pos">' + rp(r.setoran) + '</span>', 'dicatat Qurbandong') + '</div>' +
        '<div class="card ' + (r.sisaTagihan ? 'yellow' : 'ok') + ' row between"><div><b>Sisa tagihan</b><div class="small">Lunas paling lambat H-1 pengiriman</div></div><div style="font-family:var(--display);font-weight:700;font-size:24px">' + rp(r.sisaTagihan) + '</div></div>' +
        (r.kelebihanSetoran ? '<div class="small muted">Saldo setoran lebih ' + rp(r.kelebihanSetoran) + ' (dipakai untuk booking berikutnya).</div>' : '') +
        '<div class="eyebrow">Uang konsumen</div><div class="grid2">' + stat('Total harga jual', rp(r.hargaTotal)) + stat('Sudah diterima', rp(r.uangKonsumen)) + stat('Sisa dari konsumen', rp(r.sisaKonsumen)) + stat('Perkiraan laba', '<span class="' + (r.laba < 0 ? 'neg' : 'pos') + '">' + rp(r.laba) + '</span>', 'sebelum bobot akhir final') + '</div>' +
        (d.perlu.length ? '<section class="stack-s"><h2>Perlu tindakan</h2>' + d.perlu.map(function (p) { return '<a class="card row between" style="text-decoration:none" href="#/pesanan/' + p.id + '"><div><b>' + esc(p.tag) + (p.nama ? ' · ' + esc(p.nama) : '') + '</b><div class="small muted">' + esc(p.alasan) + '</div></div><span aria-hidden="true">›</span></a>'; }).join('') + '</section>' : '') +
        '<a class="btn block" href="#/katalog">Lihat katalog domba</a>' +
        '<section class="card soft stack-s"><b>Toko untuk konsumen Anda</b><div class="link-box"><span>' + esc(tokoUrl) + '</span><button class="btn sm dark" type="button" data-act="salin" data-t="' + esc(tokoUrl) + '">Salin</button></div><div class="small">Bagikan ke calon pembeli. Domba yang sudah Anda beri harga (menu Harga) otomatis tampil di sini.</div></section>' +
        '<section class="card row between"><div><b>Akun</b><div class="small muted">' + esc((S.sesi && S.sesi.email) || '') + '</div></div><button class="btn sm ghost" type="button" data-act="ganti-sandi">Ganti sandi</button></section>' +
        '<div class="small muted">Rekening setoran dikonfirmasi langsung ke Qurbandong. Penimbangan akhir ' + tglIso(d.tgl.timbang) + '.</div></main></div>' + tabs('dasbor'));
    }, function (e) { gagal(e); });
  }

  /* ================= RESELLER: KATALOG ================= */
  function getKatalog(segar) {
    if (!segar && S.katalog && Date.now() - S.katalogAt < 20000) return Promise.resolve(S.katalog);
    return api('rsKatalog').then(function (d) { S.katalog = d; S.katalogAt = Date.now(); pakaiRes(d.reseller); return d; });
  }
  var filterKat = 'semua';
  function pKatalog() {
    if (!perluReseller()) return; tab(true); muat();
    getKatalog(true).then(function (d) { drawKatalog(d); }, function (e) { gagal(e); });
  }
  function drawKatalog(d) {
    var items = d.items.filter(function (i) { return filterKat === 'semua' || (i.min + '-' + i.max) === filterKat; });
    var cnt = {}; d.items.forEach(function (i) { var k = i.min + '-' + i.max; cnt[k] = (cnt[k] || 0) + 1; });
    var belum = d.items.filter(function (i) { return i.status === 'Tersedia' && !(i.harga && i.harga.ada); }).length;
    var chips = '<button type="button" class="chip' + (filterKat === 'semua' ? ' on' : '') + '" data-act="filter-kat" data-k="semua">Semua (' + d.items.length + ')</button>' + d.grup.map(function (g) {
      return '<button type="button" class="chip' + (filterKat === g.key ? ' on' : '') + '" data-act="filter-kat" data-k="' + g.key + '">' + kgf(g.min) + '–' + kgf(g.max) + ' kg (' + (cnt[g.key] || 0) + ')</button>';
    }).join('');
    var cards = items.map(function (i) {
      var h = i.harga && i.harga.ada, href = i.status === 'Tersedia' ? '#/domba/' + esc(i.tag) : i.status === 'Dibooking Anda' ? '#/pesanan/' + esc(i.bookingId) : '';
      var inner = '<div class="ph">' + (i.foto ? '<img src="' + esc(i.foto) + '" alt="Foto domba ' + esc(i.tag) + '" loading="lazy" referrerpolicy="no-referrer">' : '<span class="ph-kosong">Foto belum ada</span>') +
        statusPill(i.status) + (i.video ? '<span class="vbadge">▶ Video</span>' : '') + '</div><div class="body">' +
        '<span class="tiny muted bold">' + esc(i.tag) + '</span><span class="bold">Target ' + kgf(i.min) + '–' + kgf(i.max) + ' kg</span>' +
        '<span class="tiny">Sekarang ' + (i.bobot ? kgf(i.bobot) + ' kg' : '–') + '</span>' +
        (h ? '<span class="harga">' + hargaTeks(i.harga.mode, i.harga.harga) + '</span>' : '<span class="harga belum">Belum diatur</span>') +
        '<span class="tiny muted">Modal ' + rp(i.modalMin) + '–' + rp(i.modalMax).replace('Rp', '') + '</span></div>';
      return href ? '<a class="sheep" href="' + href + '">' + inner + '</a>' : '<div class="sheep off">' + inner + '</div>';
    }).join('');
    render(head(d.reseller, 'Admin reseller', { keluar: true, home: '#/dasbor' }) + '<div class="wrap grid-w"><main class="stack">' +
      '<div class="stack-s"><h1>Katalog domba</h1><span class="pill"><span class="dot"></span>Stok live Qurbandong · booking langsung mengunci stok</span></div>' +
      (belum ? '<a class="card yellow row between" style="text-decoration:none" href="#/harga"><span><b>' + belum + ' domba belum ada harganya</b><br><span class="small">Atur harga satu per satu atau sekaligus agar tampil di toko.</span></span><b>Atur harga →</b></a>' : '') +
      '<div class="chips scroll" role="group" aria-label="Filter target bobot">' + chips + '</div>' +
      (cards ? '<div class="grid-s">' + cards + '</div>' : '<div class="card center muted">Tidak ada domba untuk filter ini.</div>') + '</main></div>' + tabs('katalog'));
  }

  /* ================= RESELLER: ATUR HARGA & BOOKING ================= */
  var P = null;
  function pDomba(tag) {
    if (!perluReseller()) return; tab(false); muat();
    getKatalog(true).then(function (d) {
      var it = d.items.filter(function (x) { return x.tag === tag; })[0];
      if (!it) { toast('Domba ini sudah tidak tersedia.'); return go('/katalog'); }
      if (it.status === 'Dibooking Anda') return go('/pesanan/' + it.bookingId);
      var rule = it.harga && it.harga.ada ? { mode: it.harga.mode, harga: it.harga.harga, tampil: true } : null, mk = d.reseller.modalKg;
      P = { it: it, mk: mk, res: d.reseller, mode: rule ? rule.mode : 'kg', kg: (rule && rule.mode === 'kg') ? rule.harga : mk + 20000, flat: (rule && rule.mode === 'flat') ? rule.harga : Math.round((it.modalMax + 700000) / 50000) * 50000, ada: !!rule, tampil: rule ? rule.tampil : true };
      render(head(d.reseller, 'Admin reseller', { keluar: true, home: '#/dasbor' }) + '<div class="wrap"><main class="stack">' +
        '<a class="small bold" href="#/katalog" style="text-decoration:none">← Katalog</a>' +
        '<div class="stack-s"><h1 style="font-size:34px">' + esc(it.tag) + '</h1><div class="row small muted" style="gap:14px"><span>Target <b style="color:var(--ink)">' + it.min + '–' + it.max + ' kg</b></span><span>Kini <b style="color:var(--ink)">' + (it.bobot ? kgf(it.bobot) + ' kg' : '–') + '</b></span>' + statusPill(it.status) + '</div></div>' +
        mediaHtml({ foto: it.foto, fotoUtama: it.foto, video: it.video, tag: it.tag }) +
        '<div class="card soft row between"><div class="small">Modal dari Qurbandong<br>bobot akhir × ' + rp(mk) + '</div><div class="right" style="font-family:var(--display);font-weight:700;font-size:19px;line-height:1.2">' + rp(it.modalMin) + '–<br>' + rp(it.modalMax).replace('Rp', '') + '</div></div>' +
        '<section class="stack"><h2>Cara menentukan harga jual</h2><div class="seg" role="group" aria-label="Cara harga"><button type="button" data-act="mode" data-m="kg">Per kg</button><button type="button" data-act="mode" data-m="flat">Harga tetap</button></div><div id="harga-panel" class="stack"></div></section>' +
        '<div class="row"><button class="btn ghost grow" type="button" data-act="simpan-harga">Simpan harga</button><button class="btn grow" style="flex:1.2" type="button" data-act="booking-form">Booking domba ini</button></div>' +
        '<div class="small muted">“Simpan harga” berlaku untuk domba ini dan langsung tampil di toko. Mau mengatur banyak domba sekaligus? Buka menu <a href="#/harga" class="bold">Harga</a>. “Booking” memakai harga yang tampil di atas.</div></main></div>');
      drawHarga();
    }, function (e) { gagal(e, '#/katalog'); });
  }
  function hargaNow() { return P.mode === 'kg' ? P.kg : P.flat; }
  function drawHarga() {
    var it = P.it, mk = P.mk, isKg = P.mode === 'kg', mid = (it.min + it.max) / 2, h = hargaNow();
    var price = function (w) { return isKg ? h * w : h; };
    var est = price(mid), dp = Math.ceil(est * P.res.dpPersen / 100 / 1000) * 1000;
    var chipV = isKg ? [mk + 10000, mk + 20000, mk + 30000] : [0.4, 0.7, 1].map(function (x) { return Math.round((it.modalMax + x * 1000000) / 50000) * 50000; });
    var rows = [it.min, it.max].map(function (w) { var lb = price(w) - w * mk; return '<div class="tr"><div style="flex:none;width:56px" class="bold">' + w + ' kg</div><div class="grow small muted">Jual ' + rp(price(w)) + '<br>Modal ' + rp(w * mk) + '</div><div class="right"><div class="tiny muted">Laba</div><div style="font-family:var(--display);font-weight:700;font-size:18px" class="' + (lb <= 0 ? 'neg' : 'pos') + '">' + rp(lb) + '</div></div></div>'; }).join('');
    var rugi = Math.min(price(it.min) - it.min * mk, price(it.max) - it.max * mk) <= 0;
    document.getElementById('harga-panel').innerHTML =
      '<div class="small muted">' + (isKg ? 'Konsumen membayar sesuai bobot akhir saat ditimbang. Laba per ekor relatif stabil.' : 'Konsumen membayar harga yang sama berapa pun bobot akhir. Laba bergeser mengikuti bobot akhir.') + '</div>' +
      '<div class="harga-box"><button class="step" type="button" data-act="kurang" aria-label="Kurangi">−</button><div class="nilai">' + hargaTeks(P.mode, h) + '</div><button class="step" type="button" data-act="tambah" aria-label="Tambah">+</button></div>' +
      '<div class="center small muted">' + (isKg ? 'Estimasi ' + kgf(mid) + ' kg = ' + rp(est) : 'Harga tetap per ekor') + '</div>' +
      '<div class="chips" style="justify-content:center">' + chipV.map(function (v) { return '<button class="chip' + (v === h ? ' on' : '') + '" type="button" data-act="chip-harga" data-v="' + v + '">' + hargaTeks(P.mode, v) + '</button>'; }).join('') + '</div>' +
      '<div class="stack-s"><div class="eyebrow">Kalau bobot akhirnya…</div><div class="tbl">' + rows + '</div>' + (rugi ? '<div class="neg small bold">Harga jual bisa di bawah modal. Anda akan rugi bila bobot akhir seperti ini.</div>' : '') + '</div>' +
      '<div class="stack-s"><div class="eyebrow">Tampil di toko ' + esc(P.res.nama) + '</div><div class="card pink row between"><div><b>' + esc(it.tag) + ' · ' + it.min + '–' + it.max + ' kg</b><div class="small muted">DP ' + P.res.dpPersen + '% sekitar ' + rp(dp) + '</div></div><div style="font-family:var(--display);font-weight:700;font-size:21px;color:var(--accent)">' + hargaTeks(P.mode, h) + '</div></div></div>';
    $all('[data-act="mode"]').forEach(function (b) { b.classList.toggle('on', b.dataset.m === P.mode); b.setAttribute('aria-pressed', b.dataset.m === P.mode ? 'true' : 'false'); });
  }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function simpanHarga() {
    return api('rsSimpanHargaMassal', { items: [{ tag: P.it.tag, mode: P.mode, harga: hargaNow() }] }).then(function () { S.katalog = null; P.ada = true; toast('Harga ' + P.it.tag + ' tersimpan dan tampil di toko.'); });
  }
  function bookingForm() {
    modal('<h2>Booking ' + esc(P.it.tag) + '</h2><p class="small muted" style="margin:6px 0 14px">Stok langsung terkunci. Data konsumen boleh diisi nanti; konsumen juga bisa melengkapinya sendiri lewat tautan.</p>' +
      '<form id="f-book" class="stack" novalidate>' + field('b-nama', 'Nama konsumen (opsional)', '') + field('b-wa', 'WhatsApp konsumen (opsional)', '', { type: 'tel', inputmode: 'tel', ph: '08…' }) +
      '<div class="card soft small">Harga untuk konsumen: <b>' + hargaTeks(P.mode, hargaNow()) + '</b>' + (P.mode === 'kg' ? ' (mengikuti bobot akhir)' : ' per ekor') + '. Modal Anda: bobot akhir × ' + rp(P.mk) + '.</div>' +
      '<div id="err"></div><div class="row"><button class="btn ghost grow" type="button" data-act="tutup">Batal</button><button class="btn grow" type="submit">Booking sekarang</button></div></form>');
    $('#f-book').addEventListener('submit', function (e) {
      e.preventDefault(); var b = $('#f-book button[type=submit]'); b.disabled = true; $('#err').innerHTML = '';
      api('rsBooking', { tag: P.it.tag, mode: P.mode, harga: hargaNow(), data: { nama: val('b-nama'), wa: val('b-wa') } }).then(function (d) {
        S.katalog = null; tutup(); toast('Domba ' + P.it.tag + ' berhasil dibooking.'); go('/pesanan/' + d.booking.id);
      }, function (er) { b.disabled = false; $('#err').innerHTML = '<div class="err" role="alert">' + esc(er.message) + '</div>'; if (er.code === 'TAKEN' || er.code === 'GONE') S.katalog = null; });
    });
  }

  /* ================= RESELLER: ATUR HARGA (per ekor & massal) ================= */
  var H = { rentang: '', q: '', f: 'semua', mode: 'kg' };
  function pHarga() {
    if (!perluReseller()) return; tab(true); muat();
    getKatalog(true).then(function (d) { drawHargaPage(d); }, function (e) { gagal(e); });
  }
  function hargaRugi(x, mode, harga, mk) {
    if (!harga) return '';
    if (mode === 'kg') return harga < mk ? '⚠ Harga per kg di bawah modal (' + rp(mk) + ')' : '';
    return harga < x.modalMax ? '⚠ Bisa rugi bila bobot akhir mendekati ' + kgf(x.max) + ' kg (modal sampai ' + rp(x.modalMax) + ')' : '';
  }
  function barisHarga(x, i) {
    var h = x.harga && x.harga.ada ? x.harga : null, kunci = x.status !== 'Tersedia';
    var chip = x.status === 'Dibooking Anda' ? '<span class="pill pink">Dibooking Anda</span>' : kunci ? '<span class="pill gray">Ditahan pembeli lain</span>' : h ? '<span class="pill">Tampil di toko</span>' : '<span class="pill gray">Belum diatur</span>';
    return '<div class="srow' + (kunci ? ' kunci' : '') + '" data-i="' + i + '">' +
      '<label class="srow-chk"><input type="checkbox" name="pilih"' + (kunci ? ' disabled' : '') + ' aria-label="Pilih ' + esc(x.tag) + '"></label>' +
      '<div class="srow-img">' + (x.foto ? '<img src="' + esc(x.foto) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '') + '</div>' +
      '<div class="srow-info"><div><b>' + esc(x.tag) + '</b> ' + chip + '</div><div class="tiny muted">Target ' + kgf(x.min) + '–' + kgf(x.max) + ' kg · kini ' + (x.bobot ? kgf(x.bobot) + ' kg' : '–') + ' · modal ' + rp(x.modalMin) + '–' + rp(x.modalMax).replace('Rp', '') + '</div><div class="srow-warn tiny" hidden></div></div>' +
      (kunci ? '<div class="srow-in ro">' + (h ? hargaTeks(h.mode, h.harga) : '') + '</div>'
        : '<div class="srow-in"><select name="mode" aria-label="Cara harga ' + esc(x.tag) + '"><option value="kg"' + (!h || h.mode === 'kg' ? ' selected' : '') + '>Per kg</option><option value="flat"' + (h && h.mode === 'flat' ? ' selected' : '') + '>Harga tetap</option></select>' +
          '<input class="input" name="harga" inputmode="numeric" autocomplete="off" placeholder="Belum diatur" value="' + (h ? Math.round(h.harga) : '') + '" aria-label="Harga ' + esc(x.tag) + '"></div>') + '</div>';
  }
  function drawHargaPage(d) {
    var mk = d.reseller.modalKg, items = d.items, cnt = {}, tersedia = items.filter(function (x) { return x.status === 'Tersedia'; }), tampil = tersedia.filter(function (x) { return x.harga && x.harga.ada; }).length;
    items.forEach(function (x) { var k = x.min + '-' + x.max; cnt[k] = (cnt[k] || 0) + 1; });
    var maxModal = items.reduce(function (m, x) { return Math.max(m, x.modalMax || 0); }, 0);
    var chips = '<button type="button" class="chip" data-k="">Semua (' + items.length + ')</button>' + d.grup.map(function (g) { return '<button type="button" class="chip" data-k="' + esc(g.key) + '">' + kgf(g.min) + '–' + kgf(g.max) + ' kg (' + (cnt[g.key] || 0) + ')</button>'; }).join('');
    render(head(d.reseller, 'Admin reseller', { keluar: true, home: '#/dasbor' }) + '<div class="wrap mid"><main class="stack">' +
      '<div class="stack-s"><h1>Atur harga</h1><p class="muted">Isi harga jual tiap domba, atau centang beberapa domba lalu terapkan harga sekaligus. Domba yang sudah ada harganya otomatis tampil di toko konsumen Anda.</p></div>' +
      '<div class="card small row between"><span>Domba tersedia: <b>' + tersedia.length + '</b></span><span>Tampil di toko: <b>' + tampil + '</b> · belum diatur: <b>' + (tersedia.length - tampil) + '</b></span></div>' +
      '<div class="card stack hs-tools"><div class="chips scroll" id="h-chips" role="group" aria-label="Filter target bobot">' + chips + '</div>' +
      '<div class="row"><input class="input" id="h-cari" type="search" placeholder="Cari eartag" autocomplete="off" aria-label="Cari eartag"><select class="input" id="h-filter" aria-label="Saring" style="max-width:150px"><option value="semua">Semua</option><option value="atur">Sudah diatur</option><option value="belum">Belum diatur</option></select></div>' +
      '<div class="row between"><label class="check"><input type="checkbox" id="h-all"> Centang semua yang terlihat</label><span class="tiny muted" id="h-count"></span></div></div>' +
      '<section class="card stack"><b class="h3">Atur sekaligus untuk yang dicentang</b>' +
      '<div class="seg" role="group" aria-label="Cara harga"><button type="button" id="h-m-kg" data-m="kg">Per kg</button><button type="button" id="h-m-flat" data-m="flat">Harga tetap</button></div>' +
      '<div class="field"><label for="h-nilai">Harga (Rp)</label><input id="h-nilai" inputmode="numeric" autocomplete="off" placeholder="mis. 115000"></div><div class="chips" id="h-presets"></div>' +
      '<div class="row"><button class="btn grow" type="button" id="h-terapkan">Terapkan ke yang dicentang</button><button class="btn ghost" type="button" id="h-sembunyi">Sembunyikan</button></div>' +
      '<span class="tiny muted">Harga hanya diisikan ke baris yang dicentang. Tekan “Simpan perubahan” di bawah untuk menyimpannya. “Sembunyikan” mengosongkan harga sehingga domba tidak tampil di toko.</span></section>' +
      '<div class="card srow-list" id="h-list">' + items.map(barisHarga).join('') + '</div>' +
      '<p class="tiny muted">Per kg = konsumen membayar bobot akhir × harga/kg (maksimal sampai batas atas target). Harga tetap = sama berapa pun bobot akhir. Domba yang sudah dibooking tidak bisa diubah di sini; ubah lewat menu Pesanan.</p></main></div>' +
      '<div class="savebar" id="h-bar" hidden><span id="h-n"></span><button class="btn sm" id="h-simpan" type="button">Simpan perubahan</button></div>' + tabs('harga'));
    var list = $('#h-list'), rows = $all('.srow', list), all = $('#h-all'), bar = $('#h-bar');
    var orig = items.map(function (x) { var h = x.harga && x.harga.ada ? x.harga : null; return { mode: h ? h.mode : 'kg', harga: h ? String(Math.round(h.harga)) : '' }; });
    function cur(r) { var m = $('[name=mode]', r), h = $('[name=harga]', r); return m ? { mode: m.value, harga: digits(h.value) } : null; }
    function kotor(r) { var c = cur(r); if (!c) return false; var o = orig[Number(r.dataset.i)]; return c.harga !== o.harga || (c.harga !== '' && c.mode !== o.mode); }
    function warn(r) {
      var c = cur(r), w = $('.srow-warn', r); if (!c || !w) return; var x = items[Number(r.dataset.i)], msg = hargaRugi(x, c.mode, Number(c.harga), mk);
      w.hidden = !msg; w.textContent = msg;
    }
    function refresh() {
      var n = 0, dipilih = 0, terlihat = 0;
      rows.forEach(function (r) { var k = kotor(r); r.classList.toggle('dirty', k); if (k) n++; warn(r); if (!r.hidden) terlihat++; var cb = $('[name=pilih]', r); if (cb && !cb.disabled && cb.checked) dipilih++; });
      bar.hidden = !n; $('#h-n').textContent = n + ' domba diubah';
      $('#h-count').textContent = 'Terlihat ' + terlihat + ' · dicentang ' + dipilih;
      $('#h-terapkan').textContent = dipilih ? 'Terapkan ke ' + dipilih + ' domba' : 'Terapkan ke yang dicentang';
    }
    function apply() {
      var q = String(H.q || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      rows.forEach(function (r) {
        var x = items[Number(r.dataset.i)], c = cur(r), ada = x.harga && x.harga.ada || (c && c.harga !== '');
        var ok = (!H.rentang || (x.min + '-' + x.max) === H.rentang) && (!q || x.tag.toLowerCase().replace(/[^a-z0-9]/g, '').indexOf(q) > -1) && (H.f === 'semua' || (H.f === 'atur' && ada) || (H.f === 'belum' && !ada));
        r.hidden = !ok;
      });
      $all('#h-chips .chip').forEach(function (c) { var on = (c.dataset.k || '') === H.rentang; c.classList.toggle('on', on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      refresh();
    }
    function presets() {
      var v = H.mode === 'kg' ? [mk + 10000, mk + 20000, mk + 30000] : [0.4, 0.8, 1.2].map(function (a) { return Math.round((maxModal + a * 1000000) / 50000) * 50000; });
      $('#h-presets').innerHTML = v.map(function (n) { return '<button type="button" class="chip" data-v="' + n + '">' + hargaTeks(H.mode, n) + '</button>'; }).join('');
      $('#h-m-kg').classList.toggle('on', H.mode === 'kg'); $('#h-m-flat').classList.toggle('on', H.mode === 'flat');
    }
    $('#h-m-kg').onclick = function () { H.mode = 'kg'; presets(); }; $('#h-m-flat').onclick = function () { H.mode = 'flat'; presets(); };
    $('#h-presets').onclick = function (e) { var b = e.target.closest('[data-v]'); if (b) $('#h-nilai').value = b.dataset.v; };
    $('#h-chips').onclick = function (e) { var b = e.target.closest('.chip'); if (!b) return; H.rentang = b.dataset.k || ''; apply(); };
    $('#h-cari').value = H.q; $('#h-filter').value = H.f;
    $('#h-cari').oninput = function () { H.q = this.value; apply(); }; $('#h-filter').onchange = function () { H.f = this.value; apply(); };
    all.onchange = function () { rows.forEach(function (r) { var cb = $('[name=pilih]', r); if (cb && !cb.disabled && !r.hidden) cb.checked = all.checked; }); refresh(); };
    list.addEventListener('input', refresh); list.addEventListener('change', refresh);
    function dipilihRows() { return rows.filter(function (r) { var cb = $('[name=pilih]', r); return cb && !cb.disabled && cb.checked && !r.hidden; }); }
    $('#h-terapkan').onclick = function () {
      var pr = dipilihRows(), v = digits($('#h-nilai').value);
      if (!pr.length) return toast('Centang dulu domba yang mau diatur.');
      if (!v) return toast('Isi harga dulu.');
      var n = Number(v), er = H.mode === 'kg' ? (n < 50000 || n > 400000 ? 'Harga per kg tidak masuk akal. Cek lagi angkanya.' : '') : (n < 1000000 || n > 40000000 ? 'Harga per ekor tidak masuk akal. Cek lagi angkanya.' : '');
      if (er) return toast(er);
      pr.forEach(function (r) { $('[name=mode]', r).value = H.mode; $('[name=harga]', r).value = v; });
      refresh(); toast(pr.length + ' domba diisi. Tekan “Simpan perubahan” untuk menyimpan.');
    };
    $('#h-sembunyi').onclick = function () {
      var pr = dipilihRows(); if (!pr.length) return toast('Centang dulu domba yang mau disembunyikan.');
      pr.forEach(function (r) { $('[name=harga]', r).value = ''; }); refresh(); toast(pr.length + ' domba akan disembunyikan dari toko. Tekan “Simpan perubahan”.');
    };
    $('#h-simpan').onclick = function () {
      var btn = this, ch = rows.filter(kotor), bad = null;
      ch.forEach(function (r) {
        var c = cur(r), n = Number(c.harga); if (bad || !n) return;
        if (c.mode === 'kg' ? (n < 50000 || n > 400000) : (n < 1000000 || n > 40000000)) bad = r;
      });
      if (bad) { toast('Harga ' + items[Number(bad.dataset.i)].tag + ' tidak masuk akal. Cek lagi angkanya.'); bad.scrollIntoView({ block: 'center' }); $('[name=harga]', bad).focus(); return; }
      btn.disabled = true; btn.textContent = 'Menyimpan ' + ch.length + ' domba…';
      api('rsSimpanHargaMassal', { items: ch.map(function (r) { var c = cur(r); return { tag: items[Number(r.dataset.i)].tag, mode: c.mode, harga: Number(c.harga) || 0 }; }) }).then(function (res) {
        S.katalog = null; return getKatalog(true).then(function (nd) { drawHargaPage(nd); toast(res.tersimpan + ' domba disimpan. Toko sudah diperbarui.'); });
      }, function (er) { btn.disabled = false; btn.textContent = 'Simpan perubahan'; toast(er.message); });
    };
    presets(); apply();
  }

  /* ================= RESELLER: PESANAN ================= */
  var tabPes = 'aktif';
  function pPesanan() {
    if (!perluReseller()) return; tab(true); muat();
    api('rsPesanan', { filter: tabPes === 'batal' ? 'batal' : '' }).then(function (d) {
      pakaiRes(d.reseller); var r = d.ringkas;
      var cards = d.items.map(function (i) {
        var h = i.hitung;
        return '<a class="card stack-s" href="#/pesanan/' + esc(i.id) + '" style="text-decoration:none"><div class="row between"><b style="font-family:var(--display);font-size:18px">' + esc(i.tag) + ' · ' + i.min + '–' + i.max + ' kg</b>' + (i.status !== 'Aktif' ? '<span class="pill gray">Batal</span>' : i.dariKonsumen && !i.hitung.paid ? '<span class="pill pink">Dari toko · belum DP</span>' : i.dariKonsumen ? '<span class="pill blue">Dari toko</span>' : i.dataLengkap ? '<span class="pill">Data lengkap</span>' : '<span class="pill yellow">Data belum lengkap</span>') + '</div>' +
          '<div class="small muted">' + (i.nama ? esc(i.nama) : 'Konsumen belum diisi') + ' · ' + esc(i.id) + '</div>' +
          '<div class="row between small"><span>Harga ' + (h.final ? '' : '(est) ') + '<b>' + rp(h.harga) + '</b></span><span>Diterima <b class="pos">' + rp(h.paid) + '</b></span><span>Sisa <b>' + rp(h.sisa) + '</b></span></div></a>';
      }).join('');
      render(head(d.reseller, 'Admin reseller', { keluar: true, home: '#/dasbor' }) + '<div class="wrap"><main class="stack"><h1>Pesanan konsumen</h1>' +
        '<div class="grid2">' + stat('Domba terbooking', r.ekor + ' / ' + r.minEkor) + stat('Sisa dari konsumen', rp(r.sisaKonsumen)) + '</div>' +
        '<div class="chips"><button class="chip' + (tabPes === 'aktif' ? ' on' : '') + '" type="button" data-act="tab-pes" data-k="aktif">Aktif</button><button class="chip' + (tabPes === 'batal' ? ' on' : '') + '" type="button" data-act="tab-pes" data-k="batal">Dibatalkan</button></div>' +
        (cards || '<div class="card center muted">' + (tabPes === 'aktif' ? 'Belum ada booking. Pilih domba di katalog.' : 'Tidak ada booking dibatalkan.') + '</div>') + '</main></div>' + tabs('pesanan'));
    }, function (e) { gagal(e); });
  }

  var DET = null;
  function pPesananDetail(id) {
    if (!perluReseller()) return; tab(false); muat();
    api('rsDetail', { id: id }).then(function (d) { DET = d; drawDetail(); }, function (e) { gagal(e, '#/pesanan'); });
  }
  function drawDetail() {
    var d = DET, v = d.booking, h = v.hitung, k = v.konsumen, dm = v.domba || {}, res = d.reseller, batal = v.status !== 'Aktif';
    pakaiRes(res);
    var link = sameDir() + '#/pantau/' + v.token;
    var pesanWa = 'Assalamu\'alaikum' + (k.nama ? ' ' + k.nama : '') + ', ini tautan untuk memantau domba qurban Anda dan melengkapi data pesanan: ' + link;
    var bayar = v.bayar.filter(function (b) { return b.status === 'Diterima'; }).map(function (b) {
      return '<div class="kv"><span>' + tgl(b.waktu, true) + (b.catatan ? ' · ' + esc(b.catatan) : '') + '</span><b>' + rp(b.jumlah) + (batal ? '' : ' <button class="chip" style="min-height:32px;font-size:12px;padding:0 10px" type="button" data-act="batal-bayar" data-id="' + esc(b.id) + '">Batalkan</button>') + '</b></div>';
    }).join('');
    render(head(res, 'Admin reseller', { keluar: true, home: '#/dasbor' }) + '<div class="wrap"><main class="stack">' +
      '<a class="small bold" href="#/pesanan" style="text-decoration:none">← Pesanan</a>' +
      '<div class="row between" style="align-items:flex-start"><div class="stack-s"><h1 style="font-size:30px">' + esc(v.tag) + '</h1><div class="small muted">Booking ' + esc(v.id) + ' · ' + tgl(v.dibooking) + ' · target ' + v.min + '–' + v.max + ' kg</div></div>' + (batal ? '<span class="pill gray">Batal</span>' : h.final ? '<span class="pill blue">Bobot final</span>' : '<span class="pill pink">Dibooking</span>') + '</div>' +
      mediaHtml(dm, false) + thumbsHtml(dm) +
      '<section class="card stack-s"><div class="row between"><h2>Harga &amp; modal</h2>' + (batal ? '' : '<button class="btn sm ghost" type="button" data-act="ubah-harga">Ubah harga</button>') + '</div>' +
      kv('Bobot terakhir', dm.bobot ? kgf(dm.bobot) + ' kg (' + tglIso(dm.tglTimbang) + ')' : '–') + kv('Bobot akhir', h.final ? kgf(h.bobotAkhir) + ' kg' + (h.bobotAkhir > h.bobotHitung ? ' (dihitung ' + kgf(h.bobotHitung) + ' kg, batas atas target)' : '') : 'Belum ditimbang') +
      kv('Harga jual', hargaTeks(h.mode, h.hargaJual)) + kv('Total ke konsumen ' + (h.final ? '' : '(estimasi)'), rp(h.harga)) + kv('Modal ke Qurbandong ' + (h.final ? '' : '(estimasi maks)'), rp(h.modal)) +
      kv('Laba ' + (h.final ? '' : '(perkiraan)'), '<span class="' + (h.laba < 0 ? 'neg' : 'pos') + '">' + rp(h.laba) + '</span>') + '</section>' +
      '<section class="card stack-s"><h2>Pembayaran konsumen</h2>' + kv('Total', rp(h.harga)) + kv('DP ' + res.dpPersen + '%', rp(h.dpKonsumen)) + kv('Sudah diterima', '<span class="pos">' + rp(h.paid) + '</span>') + kv('Sisa', rp(h.sisa)) + (h.kelebihan ? kv('Kelebihan', rp(h.kelebihan)) : '') +
      (bayar ? '<div class="eyebrow" style="margin-top:6px">Riwayat</div>' + bayar : '') +
      (batal ? '' : '<form id="f-bayar" class="stack-s" style="margin-top:8px" novalidate>' + field('by-j', 'Catat pembayaran masuk (Rp)', '', { inputmode: 'numeric', ph: String(h.dpKonsumen) }) + field('by-c', 'Catatan (opsional)', '', { ph: 'DP, pelunasan, dll.' }) +
        '<div class="row wrap-r"><button class="btn grow" type="submit">Catat pembayaran</button>' + (h.paid < h.dpKonsumen ? '<button class="btn ghost sm" type="button" data-act="isi-dp" data-v="' + (h.dpKonsumen - h.paid) + '">Isi sisa DP</button>' : '') + (h.sisa > 0 && h.final ? '<button class="btn ghost sm" type="button" data-act="isi-dp" data-v="' + h.sisa + '">Isi sisa lunas</button>' : '') + '</div></form>') + '</section>' +
      (batal ? '' : '<section class="card stack"><h2>Data konsumen &amp; pengiriman</h2>' + (v.dataLengkap ? '<span class="pill" style="align-self:flex-start">Data lengkap</span>' : '<span class="pill yellow" style="align-self:flex-start">Data belum lengkap</span>') +
        '<form id="f-data" class="stack" novalidate>' + field('d-nama', 'Nama pemesan', k.nama) + field('d-wa', 'WhatsApp pemesan', k.wa, { type: 'tel', inputmode: 'tel' }) + field('d-shohibul', 'Nama shohibul qurban', k.shohibul) +
        field('d-tgl', 'Tanggal kirim', k.tglKirim, { type: 'date' }) + field('d-alamat', 'Alamat kirim', k.alamatKirim, { area: true }) + field('d-penerima', 'Nama penerima', k.penerima) + field('d-hp', 'HP penerima', k.hpPenerima, { type: 'tel', inputmode: 'tel' }) + field('d-cat', 'Catatan', k.catatan, { area: true }) +
        '<div id="err-d"></div><button class="btn block" type="submit">Simpan data</button></form></section>' +
        '<section class="card soft stack-s"><b>Tautan konsumen (tanpa login)</b><p class="small">Konsumen memantau foto, bobot, dan pembayaran, serta melengkapi datanya sendiri lewat tautan ini.</p><div class="link-box"><span>' + esc(link) + '</span><button class="btn sm dark" type="button" data-act="salin" data-t="' + esc(link) + '">Salin</button></div>' +
        '<a class="btn ghost block" target="_blank" rel="noopener" href="https://wa.me/' + (k.wa ? waNum(k.wa) : '') + '?text=' + encodeURIComponent(pesanWa) + '">Kirim lewat WhatsApp</a></section>' +
        (h.final ? '<div class="small muted">Bobot akhir sudah dikunci Qurbandong. Pembatalan harus lewat Qurbandong.</div>' : '<button class="btn danger block" type="button" data-act="batal-booking">Batalkan booking</button>')) +
      '</main></div>');
    var fb = $('#f-bayar'); if (fb) fb.addEventListener('submit', function (e) {
      e.preventDefault(); var b = $('#f-bayar button[type=submit]'); b.disabled = true;
      api('rsBayarKonsumen', { id: v.id, jumlah: digits(val('by-j')), catatan: val('by-c') }).then(function (n) { DET = n; toast('Pembayaran dicatat.'); drawDetail(); }, function (er) { b.disabled = false; toast(er.message); });
    });
    var fd = $('#f-data'); if (fd) fd.addEventListener('submit', function (e) {
      e.preventDefault(); var b = $('#f-data button[type=submit]'); b.disabled = true; $('#err-d').innerHTML = '';
      api('rsUbah', { id: v.id, data: { nama: val('d-nama'), wa: val('d-wa'), shohibul: val('d-shohibul'), tglKirim: val('d-tgl'), alamatKirim: val('d-alamat'), penerima: val('d-penerima'), hpPenerima: val('d-hp'), catatan: val('d-cat') } })
        .then(function (n) { DET = n; toast('Data tersimpan.'); drawDetail(); }, function (er) { b.disabled = false; $('#err-d').innerHTML = '<div class="err" role="alert">' + esc(er.message) + '</div>'; });
    });
  }
  function ubahHarga() {
    var h = DET.booking.hitung; P = P || {}; var mode = h.mode, nilai = h.hargaJual;
    modal('<h2>Ubah harga jual</h2><form id="f-uh" class="stack" style="margin-top:12px" novalidate><div class="seg" role="group"><button type="button" data-act="uh-mode" data-m="kg" class="' + (mode === 'kg' ? 'on' : '') + '">Per kg</button><button type="button" data-act="uh-mode" data-m="flat" class="' + (mode === 'flat' ? 'on' : '') + '">Harga tetap</button></div>' +
      field('uh-h', 'Harga (Rp)', nilai, { inputmode: 'numeric' }) + '<input type="hidden" id="uh-m" value="' + mode + '"><div class="small muted">Berlaku untuk booking ini saja. Harga di toko diatur dari halaman domba di katalog.</div><div id="err"></div>' +
      '<div class="row"><button class="btn ghost grow" type="button" data-act="tutup">Batal</button><button class="btn grow" type="submit">Simpan</button></div></form>');
    $('#f-uh').addEventListener('submit', function (e) {
      e.preventDefault(); var b = $('#f-uh button[type=submit]'); b.disabled = true;
      api('rsUbah', { id: DET.booking.id, data: { mode: val('uh-m'), harga: digits(val('uh-h')) } }).then(function (n) { DET = n; tutup(); toast('Harga diperbarui.'); drawDetail(); }, function (er) { b.disabled = false; $('#err').innerHTML = '<div class="err" role="alert">' + esc(er.message) + '</div>'; });
    });
  }
  function batalBooking() {
    modal('<h2>Batalkan booking ' + esc(DET.booking.tag) + '?</h2><p class="small muted" style="margin:8px 0 14px">Stok kembali tersedia untuk semua orang. Pembayaran konsumen yang sudah Anda catat tidak dihapus; selesaikan pengembaliannya langsung dengan konsumen.</p>' +
      '<form id="f-bt" class="stack" novalidate>' + field('bt-a', 'Alasan (opsional)', '') + '<div id="err"></div><div class="row"><button class="btn ghost grow" type="button" data-act="tutup">Tidak jadi</button><button class="btn danger grow" type="submit">Ya, batalkan</button></div></form>');
    $('#f-bt').addEventListener('submit', function (e) {
      e.preventDefault(); var b = $('#f-bt button[type=submit]'); b.disabled = true;
      api('rsBatal', { id: DET.booking.id, alasan: val('bt-a') }).then(function () { S.katalog = null; tutup(); toast('Booking dibatalkan.'); go('/pesanan'); }, function (er) { b.disabled = false; $('#err').innerHTML = '<div class="err" role="alert">' + esc(er.message) + '</div>'; });
    });
  }

  /* ================= ADMIN QURBANDONG ================= */
  function perluAdmin() { if (!S.sesi) { go('/masuk'); return false; } if (S.sesi.peran !== 'admin') { go('/dasbor'); return false; } return true; }
  function headQd(sub) { return head({ id: 'qd', nama: 'Qurbandong' }, sub || 'Admin reseller', { keluar: true, lebar: true, home: '#/admin', judul: 'QURBANDONG' }); }
  function pAdmin() {
    if (!perluAdmin()) return; setTema('qd'); tab(false); muat();
    api('adminResellers').then(function (d) {
      var cards = d.items.map(function (x) {
        var r = x.ringkas, pct = Math.min(100, Math.round(r.ekor / r.minEkor * 100));
        return '<a class="card rs-card" href="#/admin/' + esc(x.reseller.id) + '"><div class="row between"><div class="row"><img src="' + (LOGO[x.reseller.id] || '') + '" alt="" style="height:40px;width:auto;border-radius:8px;background:#fff">' + '<div><b style="font-family:var(--display);font-size:19px">' + esc(x.reseller.nama) + '</b><div class="small muted">' + esc(x.reseller.musim) + (x.aktif ? '' : ' · nonaktif') + '</div></div></div><span aria-hidden="true">›</span></div>' +
          '<div><div class="row between small"><span>Domba terbooking</span><b>' + r.ekor + ' / ' + r.minEkor + ' ekor</b></div><div class="bar" style="margin-top:6px"><i style="width:' + pct + '%"></i></div></div>' +
          '<div class="grid3">' + stat('Modal (est.)', rp(r.modal)) + stat('Uang masuk', '<span class="pos">' + rp(r.setoran) + '</span>') + stat('Sisa tagihan', rp(r.sisaTagihan)) + '</div></a>';
      }).join('');
      render(headQd() + '<div class="wrap lebar"><main class="stack"><div class="stack-s"><h1>Reseller</h1><p class="muted">Domba terbooking reseller, uang masuk (setoran), dan sisa tagihan. Booking reseller otomatis mengunci stok di katalog Qurbandong.</p></div><div class="grid2">' + (cards || '<div class="card muted">Belum ada reseller.</div>') + '</div>' +
        '<div class="small muted">Masuk sebagai ' + esc(S.sesi.email) + '. Kembali ke <a href="../">web pelanggan Qurbandong</a>.</div></main></div>');
    }, function (e) { gagal(e); });
  }
  var ADM = null;
  function pAdminDetail(rid) {
    if (!perluAdmin()) return; setTema('qd'); tab(false); muat();
    api('adminResDetail', { reseller: rid }).then(function (d) { ADM = d; drawAdmin(); }, function (e) { gagal(e, '#/admin'); });
  }
  function drawAdmin() {
    var d = ADM, r = d.ringkas, res = d.reseller, pct = Math.min(100, Math.round(r.ekor / r.minEkor * 100));
    var aktif = d.booking.filter(function (b) { return b.status === 'Aktif'; }), batal = d.booking.filter(function (b) { return b.status !== 'Aktif'; });
    var rows = aktif.map(function (b) {
      return '<tr><td><b>' + esc(b.tag) + '</b><div class="tiny muted">' + esc(b.id) + ' · ' + tgl(b.dibooking) + '</div></td><td>' + b.min + '–' + b.max + ' kg</td><td class="n">' + (b.bobotTerakhir ? kgf(b.bobotTerakhir) + ' kg<div class="tiny muted">' + tglIso(b.tglTimbang) + '</div>' : '–') + '</td>' +
        '<td class="n">' + (b.final ? '<b>' + kgf(b.bobotAkhir) + ' kg</b>' + (b.bobotAkhir > b.bobotHitung ? '<div class="tiny muted">dihitung ' + kgf(b.bobotHitung) + '</div>' : '') : '<span class="pill yellow">Belum</span>') + '</td>' +
        '<td class="n">' + rp(b.modal) + '<div class="tiny muted">' + (b.final ? 'final' : 'estimasi maks') + '</div></td><td>' + (b.konsumen ? esc(b.konsumen) : '<span class="muted">–</span>') + '<div class="tiny muted">' + (b.dataLengkap ? 'Data lengkap' : 'Data belum lengkap') + (b.tglKirim ? ' · kirim ' + tglIso(b.tglKirim) : '') + '</div></td>' +
        '<td class="n"><button class="btn sm ghost" type="button" data-act="kunci" data-id="' + esc(b.id) + '">' + (b.final ? 'Ubah bobot' : 'Kunci bobot') + '</button> <button class="btn sm danger" type="button" data-act="adm-batal" data-id="' + esc(b.id) + '">Batal</button></td></tr>';
    }).join('');
    var setor = d.setoran.map(function (s) {
      return '<tr' + (s.status !== 'Diterima' ? ' style="opacity:.5;text-decoration:line-through"' : '') + '><td>' + tgl(s.waktu) + '</td><td class="n">' + rp(s.jumlah) + '</td><td>' + esc(s.referensi) + '</td><td>' + esc(s.catatan) + '</td><td class="n">' + (s.status === 'Diterima' ? '<button class="btn sm ghost" type="button" data-act="batal-setor" data-id="' + esc(s.id) + '">Batalkan</button>' : 'Dibatalkan') + '</td></tr>';
    }).join('');
    render(headQd(res.nama) + '<div class="wrap lebar"><main class="stack">' +
      '<a class="small bold" href="#/admin" style="text-decoration:none">← Semua reseller</a>' +
      '<div class="row between wrap-r"><div class="stack-s"><h1>' + esc(res.nama) + '</h1><p class="muted">' + esc(res.musim) + ' · modal ' + rp(res.modalKg) + '/kg dari bobot akhir · DP konsumen ' + res.dpPersen + '%</p></div><span class="pill ' + (d.aktif ? '' : 'gray') + '">' + (d.aktif ? 'Aktif' : 'Nonaktif') + '</span></div>' +
      '<div class="grid4">' + stat('Domba terbooking', r.ekor + ' / ' + r.minEkor, r.kurangEkor ? 'kurang ' + r.kurangEkor + ' ekor' : 'minimum terpenuhi') + stat('Modal ' + (r.bobotFinal === r.ekor && r.ekor ? '(final)' : '(estimasi)'), rp(r.modal), r.bobotFinal + ' ekor sudah bobot final') + stat('Uang masuk', '<span class="pos">' + rp(r.setoran) + '</span>', d.setoran.filter(function (s) { return s.status === 'Diterima'; }).length + ' setoran') + stat('Sisa tagihan', '<span class="' + (r.sisaTagihan ? '' : 'pos') + '">' + rp(r.sisaTagihan) + '</span>', r.kelebihanSetoran ? 'saldo lebih ' + rp(r.kelebihanSetoran) : 'lunas paling lambat H-1 pengiriman') + '</div>' +
      '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
      '<section class="stack-s"><h2>Domba terbooking (' + aktif.length + ')</h2>' + (rows ? '<div class="scroll-x"><table class="tabel"><thead><tr><th>Domba</th><th>Target</th><th class="n">Bobot terakhir</th><th class="n">Bobot akhir</th><th class="n">Modal</th><th>Konsumen</th><th class="n">Aksi</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '<div class="card muted">Belum ada booking.</div>') + '</section>' +
      '<section class="stack-s"><h2>Uang masuk dari reseller</h2><form id="f-setor" class="card" novalidate><div class="grid4">' + field('s-j', 'Jumlah (Rp)', '', { inputmode: 'numeric' }) + field('s-t', 'Tanggal', new Date().toISOString().slice(0, 10), { type: 'date' }) + field('s-r', 'Referensi (opsional)', '', { ph: 'No. mutasi' }) + field('s-c', 'Catatan (opsional)', '') + '</div><div id="err-s"></div><button class="btn" style="margin-top:12px" type="submit">Catat setoran</button></form>' +
      (setor ? '<div class="scroll-x"><table class="tabel"><thead><tr><th>Tanggal</th><th class="n">Jumlah</th><th>Referensi</th><th>Catatan</th><th class="n"></th></tr></thead><tbody>' + setor + '</tbody></table></div>' : '<div class="small muted">Belum ada setoran tercatat.</div>') + '</section>' +
      '<section class="card stack-s"><h2>Akun admin reseller</h2>' + (d.akun.length ? d.akun.map(function (a) { return kv(esc(a.nama) + ' · ' + esc(a.email), a.login ? 'login ' + tgl(a.login) : 'belum pernah login'); }).join('') : '<div class="small muted">Belum ada akun.</div>') + '<div class="small muted">Akun baru dibuat dari editor Apps Script (fungsi buatAkunReseller), lihat panduan pasang.</div></section>' +
      (batal.length ? '<section class="stack-s"><h2>Dibatalkan (' + batal.length + ')</h2><div class="small muted">' + batal.map(function (b) { return esc(b.tag) + ' (' + esc(b.id) + ')'; }).join(', ') + '</div></section>' : '') +
      '</main></div>');
    $('#f-setor').addEventListener('submit', function (e) {
      e.preventDefault(); var b = $('#f-setor button[type=submit]'); b.disabled = true; $('#err-s').innerHTML = '';
      api('adminResSetoran', { reseller: res.id, jumlah: digits(val('s-j')), tanggal: val('s-t'), referensi: val('s-r'), catatan: val('s-c') }).then(function (n) { ADM = n; toast('Setoran dicatat.'); drawAdmin(); }, function (er) { b.disabled = false; $('#err-s').innerHTML = '<div class="err" role="alert">' + esc(er.message) + '</div>'; });
    });
  }
  function kunciBobot(id) {
    var b = ADM.booking.filter(function (x) { return x.id === id; })[0]; if (!b) return;
    modal('<h2>Kunci bobot akhir ' + esc(b.tag) + '</h2><p class="small muted" style="margin:8px 0 14px">Kosongkan untuk memakai bobot terbaru di QDF Ternak (' + (b.bobotTerakhir ? kgf(b.bobotTerakhir) + ' kg, ' + tglIso(b.tglTimbang) : 'belum ada') + '). Modal dihitung bobot akhir × ' + rp(ADM.reseller.modalKg) + ', maksimal sampai batas atas target (' + b.max + ' kg).</p>' +
      '<form id="f-kb" class="stack" novalidate>' + field('kb-b', 'Bobot akhir (kg)', b.final ? b.bobotAkhir : '', { inputmode: 'decimal', ph: b.bobotTerakhir ? kgf(b.bobotTerakhir) : '' }) + '<div id="err"></div><div class="row"><button class="btn ghost grow" type="button" data-act="tutup">Batal</button><button class="btn grow" type="submit">Kunci bobot</button></div></form>');
    $('#f-kb').addEventListener('submit', function (e) {
      e.preventDefault(); var bt = $('#f-kb button[type=submit]'); bt.disabled = true;
      api('adminResKunciBobot', { id: id, bobot: val('kb-b').replace(',', '.') }).then(function (n) { ADM = n; tutup(); toast('Bobot akhir dikunci.'); drawAdmin(); }, function (er) { bt.disabled = false; $('#err').innerHTML = '<div class="err" role="alert">' + esc(er.message) + '</div>'; });
    });
  }
  function admBatal(id) {
    var b = ADM.booking.filter(function (x) { return x.id === id; })[0]; if (!b) return;
    modal('<h2>Batalkan booking ' + esc(b.tag) + '?</h2><p class="small muted" style="margin:8px 0 14px">Domba kembali tersedia di katalog Qurbandong dan modalnya keluar dari tagihan reseller.</p><form id="f-ab" class="stack" novalidate>' + field('ab-a', 'Alasan', '') + '<div id="err"></div><div class="row"><button class="btn ghost grow" type="button" data-act="tutup">Tidak jadi</button><button class="btn danger grow" type="submit">Ya, batalkan</button></div></form>');
    $('#f-ab').addEventListener('submit', function (e) {
      e.preventDefault(); var bt = $('#f-ab button[type=submit]'); bt.disabled = true;
      api('adminResBatal', { id: id, alasan: val('ab-a') }).then(function (n) { ADM = n; tutup(); toast('Booking dibatalkan.'); drawAdmin(); }, function (er) { bt.disabled = false; $('#err').innerHTML = '<div class="err" role="alert">' + esc(er.message) + '</div>'; });
    });
  }

  /* ================= EVENT ================= */
  var ACT = {
    'keluar': function () { keluar(); },
    'muat-ulang': function () { route(); },
    'tutup': tutup,
    'tutup-ov': function (el, e) { if (e.target === el) tutup(); },
    'salin': function (el) { copy(el.dataset.t); },
    'video': function (el) { modal('<div class="row between" style="margin-bottom:8px"><b>Video domba</b><button class="btn sm ghost" type="button" data-act="tutup">Tutup</button></div><iframe src="' + esc(el.dataset.src) + '" allow="autoplay; fullscreen" allowfullscreen title="Video domba"></iframe><p class="tiny muted" style="margin-top:8px">Video dari kandang Qurbandong (Google Drive).</p>', 'vid'); },
    'foto': function (el) { modal('<div class="row between" style="margin-bottom:8px"><b>Foto domba</b><button class="btn sm ghost" type="button" data-act="tutup">Tutup</button></div><img src="' + esc(el.dataset.src.replace('sz=w800', 'sz=w1600')) + '" alt="Foto domba" style="width:100%;border-radius:12px" referrerpolicy="no-referrer">', 'vid'); },
    'ganti-sandi': gantiSandiForm,
    'pesan-toko': function () { if (TD) pesanForm(); },
    't-filter': function (el) { T.rentang = el.dataset.k || ''; drawToko(); },
    'filter-kat': function (el) { filterKat = el.dataset.k; if (S.katalog) drawKatalog(S.katalog); },
    'mode': function (el) { P.mode = el.dataset.m; drawHarga(); },
    'kurang': function () { if (P.mode === 'kg') P.kg = Math.max(50000, P.kg - 5000); else P.flat = Math.max(1000000, P.flat - 50000); drawHarga(); },
    'tambah': function () { if (P.mode === 'kg') P.kg = Math.min(400000, P.kg + 5000); else P.flat = Math.min(40000000, P.flat + 50000); drawHarga(); },
    'chip-harga': function (el) { var v = Number(el.dataset.v); if (P.mode === 'kg') P.kg = v; else P.flat = v; drawHarga(); },
    'simpan-harga': function (el) { el.disabled = true; simpanHarga().then(function () { el.disabled = false; }, function (er) { el.disabled = false; toast(er.message); }); },
    'booking-form': bookingForm,
    'tab-pes': function (el) { tabPes = el.dataset.k; pPesanan(); },
    'isi-dp': function (el) { var i = document.getElementById('by-j'); if (i) { i.value = el.dataset.v; i.focus(); } },
    'batal-bayar': function (el) { api('rsBatalBayar', { id: DET.booking.id, bayarId: el.dataset.id }).then(function (n) { DET = n; toast('Catatan pembayaran dibatalkan.'); drawDetail(); }, function (er) { toast(er.message); }); },
    'ubah-harga': ubahHarga,
    'uh-mode': function (el) { document.getElementById('uh-m').value = el.dataset.m; $all('[data-act="uh-mode"]').forEach(function (b) { b.classList.toggle('on', b === el); }); },
    'batal-booking': batalBooking,
    'kunci': function (el) { kunciBobot(el.dataset.id); },
    'adm-batal': function (el) { admBatal(el.dataset.id); },
    'batal-setor': function (el) { api('adminResBatalSetoran', { reseller: ADM.reseller.id, id: el.dataset.id }).then(function (n) { ADM = n; toast('Setoran dibatalkan.'); drawAdmin(); }, function (er) { toast(er.message); }); }
  };
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-act]') : null; if (!el) return;
    var fn = ACT[el.dataset.act]; if (!fn) return;
    if (el.tagName === 'A') e.preventDefault();
    fn(el, e);
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') tutup(); });

  /* ================= ROUTER ================= */
  function route() {
    tutup();
    var p = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(function (x) { try { return decodeURIComponent(x); } catch (e) { return x; } });
    document.title = 'Reseller Qurbandong';
    switch (p[0]) {
      case undefined: return pHome();
      case 'masuk': return pMasuk();
      case 'toko': return p[2] ? pTokoDomba(p[1] || 'baby-aqiqah', p[2]) : pToko(p[1] || 'baby-aqiqah');
      case 'pantau': return pPantau(p[1] || '');
      case 'lengkapi': return pLengkapi(p[1] || '');
      case 'dasbor': return pDasbor();
      case 'katalog': return pKatalog();
      case 'harga': return pHarga();
      case 'domba': return pDomba(String(p[1] || '').toUpperCase());
      case 'pesanan': return p[1] ? pPesananDetail(p[1]) : pPesanan();
      case 'admin': return p[1] ? pAdminDetail(p[1]) : pAdmin();
      default: return pHome();
    }
  }
  window.addEventListener('hashchange', route);
  document.addEventListener('error', function (e) { var t = e.target; if (t && t.tagName === 'IMG') t.style.display = 'none'; }, true);
  muatSesi();
  if (!API) { app.innerHTML = '<div class="muat">Alamat server (API_URL) belum diatur di assets/config.js.</div>'; } else route();
})();
