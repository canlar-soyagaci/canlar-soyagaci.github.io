/* E-Devlet alt-üst soy belgesi: satır okuma ve ağaca aktarma.
   DOM'a ve Firebase'e bağlı değildir; hiçbir şeyi bir yere göndermez, konsola yazmaz. */
(function () {
  'use strict';

  const kucuk = (s) => s.toLocaleLowerCase('tr');
  const basHarf = (s) => kucuk(s).replace(/(^|[\s\-'’(.])(\p{L})/gu, (_, a, h) => a + h.toLocaleUpperCase('tr'));

  // Ara adımlar "-nın" ekli, son adım yalındır.
  const ARA = { 'babasının': 'F', 'annesinin': 'M', 'oğlunun': 'S', 'kızının': 'D' };
  const SON = { 'babası': 'F', 'annesi': 'M', 'oğlu': 'S', 'kızı': 'D' };

  function yolBul(yakinlik) {
    const s = kucuk(yakinlik).split(/\s+/).filter(Boolean);
    if (s.length === 1 && s[0] === 'kendisi') return '';
    const adimlar = s.map((w, i) => (i === s.length - 1 ? SON : ARA)[w]);
    return adimlar.length && adimlar.every(Boolean) ? adimlar.join('') : null;
  }

  const tarih = (s) => {
    const m = s.match(/(\d{2})[./](\d{2})[./](\d{4})/);
    return m ? `${m[1]}.${m[2]}.${m[3]}` : '';
  };

  /* sayfalar: her sayfa {x, y (üstten), w? (genişlik), metin}[]. Hücreler ortalı olduğundan sütun, öğenin ortasıyla belirlenir. */
  function satirlariOku(sayfalar) {
    const sonuc = [];
    for (const ogeler of sayfalar) {
      const numaralar = ogeler.filter((o) => o.x < 92 && /^\d{1,3}$/.test(o.metin.trim())).sort((a, b) => a.y - b.y);
      const bantlar = numaralar.map(() => []);
      for (const o of ogeler) {
        let en = -1;
        numaralar.forEach((n, i) => {
          const fark = Math.abs(o.y - n.y);
          if (fark <= 22 && (en < 0 || fark < Math.abs(o.y - numaralar[en].y))) en = i;
        });
        if (en >= 0) bantlar[en].push(o);
      }
      for (const bant of bantlar) {
        bant.sort((a, b) => (Math.abs(a.y - b.y) > 3 ? a.y - b.y : a.x - b.x));
        // TC kimlik numarası hiçbir alana girmez
        const sutun = (bas, son) => {
          let metin = '';
          let onceki = null;
          for (const o of bant) {
            const orta = o.x + (o.w || 0) / 2;
            if (orta < bas || orta >= son) continue;
            // Aynı satırda bitişik iki parça tek sözcüktür.
            const bitisik = onceki && onceki.w && Math.abs(o.y - onceki.y) <= 3 && o.x - (onceki.x + onceki.w) < 1;
            metin += (metin && !bitisik ? ' ' : '') + o.metin;
            onceki = o;
          }
          metin = metin.replace(/\d{11}/g, '').replace(/\s+/g, ' ').trim();
          return /^[-–]+$/.test(metin) ? '' : metin;
        };
        const cinsiyet = sutun(92, 112);
        if (!/^[EK]$/.test(cinsiyet)) continue;
        const yakinlik = sutun(112, 220);
        const ad = basHarf(sutun(220, 330));
        const dogum = sutun(645, 760);
        const durum = sutun(1055, Infinity);
        const olu = kucuk(durum).includes('ölüm');
        sonuc.push({
          yol: ad ? yolBul(yakinlik) : null,
          ad: ad || '(ad okunamadı)',
          soyad: basHarf(sutun(330, 445)),
          babaAd: basHarf(sutun(445, 555)),
          anaAd: basHarf(sutun(555, 645)),
          gender: cinsiyet === 'E' ? 'M' : 'F',
          birthPlace: basHarf(dogum.replace(/\d{2}[./]\d{2}[./]\d{4}/, '').replace(/^[\s-]+|[\s-]+$/g, '')),
          birthDate: tarih(dogum),
          isAlive: !olu,
          deathDate: olu ? tarih(durum) : '',
          yakinlik
        });
      }
    }
    return sonuc;
  }

  /* ---------------- Ağaca aktarma ---------------- */
  const norm = (s) => kucuk(String(s || '')).trim().replace(/\s+/g, ' ');
  const tamAd = (r) => `${r.ad} ${r.soyad}`.trim();
  const ilk = (s) => norm(s).split(' ')[0];
  const yil = (d) => (String(d || '').match(/\d{4}/) || [''])[0];
  // Biri yalnız yıl (ya da boş) olabilir.
  const tarihUyar = (a, b) => !a || !b || (a.length === 10 && b.length === 10 ? a === b : yil(a) === yil(b));
  const adAyni = (kisi, r) => norm(kisi.fullName) === norm(tamAd(r)) ||
    (!!kisi.maidenName && norm(`${r.ad} ${kisi.maidenName}`) === norm(kisi.fullName));
  // Ağaçtaki yeri tutan kişi: kadınlarda soyadı farklı olabilir, ilk ad ya da tam doğum tarihi yeter.
  const yerdeAyni = (kisi, r) => adAyni(kisi, r) ||
    (ilk(kisi.fullName) === ilk(r.ad) && tarihUyar(kisi.birthDate, r.birthDate)) ||
    (r.birthDate.length === 10 && kisi.birthDate === r.birthDate);

  const ALANLAR = ['birthDate', 'birthPlace', 'deathDate'];

  function catismalar(kisi, r) {
    const c = [];
    for (const alan of ALANLAR) {
      if (alan === 'deathDate' && kisi.isAlive !== false) continue;
      if (kisi[alan] && r[alan] && norm(kisi[alan]) !== norm(r[alan])) c.push({ alan, eski: kisi[alan], yeni: r[alan] });
    }
    const hayatta = kisi.isAlive !== false;
    if (hayatta !== r.isAlive) c.push({ alan: 'isAlive', eski: hayatta, yeni: r.isAlive });
    return c;
  }

  const hataSonucu = (hata, focalId) => ({ hata, ogeler: [], focalId });

  function planla(satirlar, kisiler, focalId) {
    const ben = satirlar.find((r) => r.yol === '');
    if (!ben) return hataSonucu('Belgede "Kendisi" satırı bulunamadı.', focalId);

    const byId = new Map(kisiler.map((p) => [p.id, p]));
    let odak = byId.get(focalId) || null;
    // Belge sahibi: ilk ad (ya da tam ad) ve doğum tarihi birlikte tutmalı.
    const sahipMi = (p) => (adAyni(p, ben) || ilk(p.fullName) === ilk(ben.ad)) && tarihUyar(p.birthDate, ben.birthDate);
    if (kisiler.length) {
      if (odak && !sahipMi(odak)) {
        return hataSonucu(`Bu belge "${tamAd(ben)}" adına; sitenin odak kişisi "${odak.fullName}". Yanlış PDF olabilir.`, focalId);
      }
      if (!odak) {
        odak = kisiler.find((p) => adAyni(p, ben) && tarihUyar(p.birthDate, ben.birthDate)) || null;
        if (!odak) return hataSonucu(`Belge sahibi "${tamAd(ben)}" ağaçta bulunamadı. Önce odak kişiyi seçin.`, focalId);
      }
    }

    const damga = Date.now();
    const alinan = new Set();
    const yoldaki = new Map(); // yol -> öğe sıraları (çocuk ve torunlarda birden çok olabilir)
    const ogeler = satirlar.map((satir) => ({ durum: 'baglanamadi', satir, id: null, ust: -1, catisma: [],
      neden: satir.yol !== null ? '' : satir.ad === '(ad okunamadı)' ? 'Ad okunamadı.' : `"${satir.yakinlik}" yakınlığı tanınmadı.` }));
    const sirali = ogeler.map((_, i) => i).filter((i) => ogeler[i].satir.yol !== null)
      .sort((a, b) => ogeler[a].satir.yol.length - ogeler[b].satir.yol.length);

    // Torunun anne/babası birden çok olabilir: belgedeki baba ve ana adıyla seçilir.
    function ustBul(r) {
      const adaylar = yoldaki.get(r.yol.slice(0, -1)) || [];
      if (adaylar.length < 2) return adaylar.length ? adaylar[0] : -1;
      const uyan = adaylar.filter((j) => {
        const u = ogeler[j].satir;
        return ilk(u.ad) === ilk(u.gender === 'M' ? r.babaAd : r.anaAd);
      });
      return uyan.length === 1 ? uyan[0] : -1;
    }

    sirali.forEach((i) => {
      const oge = ogeler[i];
      const r = oge.satir;
      const yol = r.yol;
      const altSoy = /[SD]/.test(yol);
      if (yoldaki.has(yol) && !altSoy) { oge.neden = 'Belgede aynı yakınlıkta ikinci bir satır var.'; return; }
      if (yol !== '') {
        oge.ust = ustBul(r);
        if (oge.ust < 0) {
          oge.neden = (yoldaki.get(yol.slice(0, -1)) || []).length > 1
            ? 'Anne ya da babasının hangisi olduğu belirlenemedi.'
            : 'Aradaki kişi belgede yok ya da o da bağlanamadı.';
          return;
        }
      }
      const ustKisi = yol !== '' ? byId.get(ogeler[oge.ust].id) : null;
      const adim = yol.slice(-1);

      let bulunan = null;
      if (yol === '') bulunan = odak;
      else if (ustKisi && !altSoy) {
        const yerdeki = byId.get(adim === 'F' ? ustKisi.fatherId : ustKisi.motherId);
        if (yerdeki) {
          if (!yerdeAyni(yerdeki, r)) { oge.neden = `Ağaçta bu yerde başka biri kayıtlı: ${yerdeki.fullName}.`; return; }
          bulunan = yerdeki;
        }
      } else if (ustKisi) {
        bulunan = kisiler.find((p) => !alinan.has(p.id) && (p.fatherId === ustKisi.id || p.motherId === ustKisi.id) && yerdeAyni(p, r)) || null;
      }

      if (!bulunan) {
        const adaylar = kisiler.filter((p) => !alinan.has(p.id) && adAyni(p, r) &&
          yil(p.birthDate) && yil(r.birthDate) && tarihUyar(p.birthDate, r.birthDate));
        if (adaylar.length > 1) { oge.neden = 'Ağaçta aynı ad ve tarihte birden fazla kişi var.'; return; }
        bulunan = adaylar[0] || null;
      }

      // Akraba evliliği: aynı ata iki koldan gelir (tam ad ve tam doğum tarihi aynı).
      const tekrar = !altSoy && r.birthDate.length === 10 && ogeler.find((o) => o !== oge && o.id &&
        norm(tamAd(o.satir)) === norm(tamAd(r)) && o.satir.birthDate === r.birthDate);

      if (tekrar) {
        oge.id = tekrar.id;
        oge.durum = 'tekrar';
      } else if (bulunan) {
        oge.id = bulunan.id;
        oge.catisma = catismalar(bulunan, r);
        const baskaAd = !adAyni(bulunan, r) && ilk(bulunan.fullName) !== ilk(r.ad);
        oge.durum = baskaAd ? 'adfarkli' : oge.catisma.length ? 'farkli' : 'ayni';
        alinan.add(bulunan.id);
      } else {
        oge.id = `p_${damga}_${i}`;
        oge.durum = 'yeni';
      }
      if (!yoldaki.has(yol)) yoldaki.set(yol, []);
      yoldaki.get(yol).push(i);
    });

    return { hata: null, ogeler, focalId: ogeler[yoldaki.get('')[0]].id };
  }

  function uygula(plan, secimler, kisiler) {
    const eski = new Map(kisiler.map((p) => [p.id, p]));
    const sonuc = new Map(); // id -> yazılacak ya da bağ verilebilecek kayıt
    const secili = new Set();
    const yeniler = new Set();

    plan.ogeler.forEach((oge, i) => {
      if (oge.durum === 'baglanamadi' || oge.durum === 'tekrar') return;
      const secim = secimler[i];
      const r = oge.satir;
      if (oge.durum === 'yeni') {
        if (!secim.secili) return;
        yeniler.add(oge.id);
        sonuc.set(oge.id, {
          id: oge.id, fullName: tamAd(r), maidenName: '', nickname: '', gender: r.gender, isAlive: r.isAlive,
          photoUrl: '', birthDate: r.birthDate, birthPlace: r.birthPlace, birthCoords: '',
          deathDate: r.isAlive ? '' : r.deathDate, deathPlace: '', deathCoords: '', gravePlace: '', graveCoords: '',
          fatherId: '', motherId: '', spouseIds: [], showInTree: true, occupations: [], bio: '', sources: []
        });
      } else {
        // İsmi tutmayan ve onaylanmayan kişiye hiçbir bağ da kurulmaz.
        if (oge.durum === 'adfarkli' && !secim.secili) return;
        const k = { ...eski.get(oge.id) };
        k.spouseIds = [...(k.spouseIds || [])];
        if (secim.secili) {
          oge.catisma.filter((c) => secim.degistir.includes(c.alan)).forEach((c) => { k[c.alan] = c.yeni; });
          for (const alan of ALANLAR) {
            if (alan === 'deathDate' && k.isAlive !== false) continue;
            if (!k[alan] && r[alan]) k[alan] = r[alan];
          }
          if (k.isAlive === false && !k.deathDate) k.deathDate = r.deathDate;
        }
        sonuc.set(oge.id, k);
      }
      if (secim.secili) secili.add(oge.id);
    });

    // Silinmiş ya da kaydedilememiş bir kişiye giden kopuk bağ boş sayılır.
    for (const id of secili) {
      const k = sonuc.get(id);
      for (const alan of ['fatherId', 'motherId']) {
        if (k[alan] && !eski.has(k[alan]) && !sonuc.has(k[alan])) k[alan] = '';
      }
    }

    // Anne-baba bağları: yalnızca seçili kişinin boş alanı doldurulur.
    const ciftler = new Map(); // çocuk id -> {F, M}
    plan.ogeler.forEach((oge) => {
      if (oge.ust < 0 || oge.durum === 'baglanamadi') return;
      const yol = oge.satir.yol;
      const diger = plan.ogeler[oge.ust].id;
      if (!sonuc.has(oge.id) || !sonuc.has(diger)) return;
      if (/[SD]/.test(yol)) {
        const alan = sonuc.get(diger).gender === 'M' ? 'fatherId' : 'motherId';
        const cocuk = sonuc.get(oge.id);
        if (secili.has(oge.id) && !cocuk[alan]) cocuk[alan] = diger;
      } else {
        const adim = yol.slice(-1);
        const alan = adim === 'F' ? 'fatherId' : 'motherId';
        if (secili.has(diger) && !sonuc.get(diger)[alan]) sonuc.get(diger)[alan] = oge.id;
        if (!ciftler.has(diger)) ciftler.set(diger, {});
        ciftler.get(diger)[adim] = oge.id;
      }
    });
    for (const { F: baba, M: anne } of ciftler.values()) {
      if (!baba || !anne || !(yeniler.has(baba) || yeniler.has(anne))) continue;
      const b = sonuc.get(baba), a = sonuc.get(anne);
      // İşareti kaldırılan kayıtlı kişinin kaydı değiştirilmez.
      if (secili.has(baba) && !b.spouseIds.includes(anne)) b.spouseIds.push(anne);
      if (secili.has(anne) && !a.spouseIds.includes(baba)) a.spouseIds.push(baba);
    }

    return [...sonuc.values()].filter((k) => yeniler.has(k.id) || JSON.stringify(k) !== JSON.stringify(normalEski(eski.get(k.id))));
  }

  const normalEski = (p) => ({ ...p, spouseIds: [...(p.spouseIds || [])] });

  window.Aktarim = { satirlariOku, planla, uygula };
})();
