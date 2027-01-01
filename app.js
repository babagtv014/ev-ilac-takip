(() => {
  "use strict";

  const STORAGE_KEY_MEDS = "ev_ilac_takip_ilaclar_v1";
  const STORAGE_KEY_THRESHOLD = "ev_ilac_takip_kritik_esik_v1";
  const STORAGE_KEY_DOSE_LOG = "ev_ilac_takip_doz_kaydi_v1";
  const STORAGE_KEY_THEME = "ev_ilac_takip_tema_v1";
  const FIYAT_API_URL = "https://fancy-recipe-6e7b.fknkolay.workers.dev";

  let referansIlaclar = [];
  let etkilesimKurallari = [];
  let ilaclar = [];
  let kritikEsik = 5;
  let dozDurumu = {};

  const el = {
    kritikEsikInput: document.getElementById("kritikEsikInput"),
    btnOrnekYukle: document.getElementById("btnOrnekYukle"),
    btnRaporYazdir: document.getElementById("btnRaporYazdir"),
    statToplamIlac: document.getElementById("statToplamIlac"),
    statKritikStok: document.getElementById("statKritikStok"),
    statSktUyari: document.getElementById("statSktUyari"),
    statKalanDoz: document.getElementById("statKalanDoz"),
    genelUyarilar: document.getElementById("genelUyarilar"),
    ilacForm: document.getElementById("ilacForm"),
    ilacAd: document.getElementById("ilacAd"),
    toplamTablet: document.getElementById("toplamTablet"),
    gunlukDoz: document.getElementById("gunlukDoz"),
    acTok: document.getElementById("acTok"),
    kullanimNot: document.getElementById("kullanimNot"),
    ilacOneriListesi: document.getElementById("ilacOneriListesi"),
    canliKontrolKutusu: document.getElementById("canliKontrolKutusu"),
    btnFormTemizle: document.getElementById("btnFormTemizle"),
    bugunTarihMetin: document.getElementById("bugunTarihMetin"),
    hatirlaticiListesi: document.getElementById("hatirlaticiListesi"),
    aramaInput: document.getElementById("aramaInput"),
    filtreSelect: document.getElementById("filtreSelect"),
    btnTumunuSil: document.getElementById("btnTumunuSil"),
    ilacTabloGovde: document.getElementById("ilacTabloGovde"),
    bosListeMesaj: document.getElementById("bosListeMesaj"),
    raporTarihi: document.getElementById("raporTarihi"),
    etiketFotoInput: document.getElementById("etiketFotoInput"),
    etiketKameraInput: document.getElementById("etiketKameraInput"),
    barkodFotoInput: document.getElementById("barkodFotoInput"),
    btnCanliBarkod: document.getElementById("btnCanliBarkod"),
    barkodKameraModal: document.getElementById("barkodKameraModal"),
    barkodKameraKapatBtn: document.getElementById("barkodKameraKapatBtn"),
    barkodVideo: document.getElementById("barkodVideo"),
    barkodKameraDurum: document.getElementById("barkodKameraDurum"),
    ocrDurum: document.getElementById("ocrDurum"),
    ocrMetinOnizleme: document.getElementById("ocrMetinOnizleme"),
    ozelModal: document.getElementById("ozelModal"),
    modalBaslik: document.getElementById("modalBaslik"),
    modalMesaj: document.getElementById("modalMesaj"),
    modalIptalBtn: document.getElementById("modalIptalBtn"),
    modalOnayBtn: document.getElementById("modalOnayBtn"),
    themeToggle: document.getElementById("themeToggle"),
    themeToggleText: document.getElementById("themeToggleText"),
    detayModal: document.getElementById("detayModal"),
    detayBaslik: document.getElementById("detayBaslik"),
    detayKapatBtn: document.getElementById("detayKapatBtn"),
    detayFoto: document.getElementById("detayFoto"),
    detayFotoBos: document.getElementById("detayFotoBos"),
    detayFotoInput: document.getElementById("detayFotoInput"),
    detayFotoSilBtn: document.getElementById("detayFotoSilBtn"),
    detayBilgiler: document.getElementById("detayBilgiler"),
    chkCanliOtomatikOkuma: document.getElementById("chkCanliOtomatikOkuma")
  };

  let aktifDetayId = null;
  let canliBarkodReader = null;
  let canliTaramaInterval = null;
  let isScanning = false;
  let sonKareHash = null;

  function tetikleTitresem(sure = 80) {
    if ("vibrate" in navigator) navigator.vibrate(sure);
  }

  // --- TEMA VE NORMALİZASYON ---
  function temaUygula(tema) {
    const isLight = tema === "light";
    document.documentElement.dataset.theme = isLight ? "light" : "dark";
    if (el.themeToggleText) el.themeToggleText.textContent = isLight ? "Karanlık" : "Aydınlık";
  }

  function temaBaslat() {
    let kt = localStorage.getItem(STORAGE_KEY_THEME) || (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
    temaUygula(kt);
    el.themeToggle?.addEventListener("click", () => {
      tetikleTitresem(50);
      const nt = document.documentElement.dataset.theme === "light" ? "dark" : "light";
      localStorage.setItem(STORAGE_KEY_THEME, nt);
      temaUygula(nt);
    });
  }

  const normalizeEt = (s) => (s || "").toLocaleUpperCase("tr-TR")
    .replace(/0/g, "O").replace(/I/g, "İ").replace(/İİ/g, "İ").trim();

  // --- HİBRİT FİYAT VE VERİ ---
  async function otomatikFiyatSorgula(ad, doz) {
    const nAd = normalizeEt(ad);
    const yerel = referansIlaclar.find(i => normalizeEt(i.ad).includes(nAd));
    if (yerel?.fiyat) return yerel.fiyat;
    try {
      const res = await fetch(`${FIYAT_API_URL}?q=${encodeURIComponent(ad + " " + doz)}`);
      if (res.ok) {
        const d = await res.json();
        return d?.fiyat || null;
      }
    } catch { return null; }
    return null;
  }

  // --- ÖZEL SARI ETİKET OCR PARSER ---
  async function ocrMetniniFormaAktar(hamMetin) {
    const satirlar = hamMetin.split(/\r?\n/).map(s => s.trim()).filter(s => s.length > 0);
    const doldurulanlar = [];
    
    // 1. Satırı yoksay (İsim/Tarih)
    const ilkSatir = normalizeEt(satirlar[0] || "");
    const basIndis = (ilkSatir.includes("KOLAY") || ilkSatir.includes("RIDVAN") || /\d{2}\.\d{2}\.\d{4}/.test(ilkSatir)) ? 1 : 0;

    // 2. Satır: İlaç + Doz + Bitiş Temizliği
    const satir2 = satirlar[basIndis] || "";
    let bAd = "", bDoz = "";
    if (satir2) {
      const bTemiz = satir2.split(/Bitiş|Tarih/i)[0].trim();
      const mgE = bTemiz.match(/^([A-ZÇĞİÖŞÜa-zçğıöşü0-9\s-]+?)\s+(\d+\s*(?:MG|MCG|ML|GR))/i);
      if (mgE) {
        bAd = mgE[1].replace(/\b[Uu]\b$/, "").trim(); // Sondaki 'U' harfi temizlendi
        bDoz = mgE[2].trim();
        el.ilacAd.value = `${bAd} ${bDoz}`;
        doldurulanlar.push("İlaç ve Doz");
      } else {
        el.ilacAd.value = bTemiz;
        doldurulanlar.push("İlaç Adı");
      }
    }

    // 3. Satır: Kategori
    const satir3 = normalizeEt(satirlar[basIndis + 1] || "");
    if (satir3 && !satir3.includes("SABAH")) {
      el.kullanimNot.value = `Kategori: ${satir3}`;
      doldurulanlar.push("Kategori");
    }

    // 4-6. Satırlar: Talimatlar
    const talimat = normalizeEt(satirlar.slice(basIndis + 2).join(" "));
    let gDoz = 1;
    if (talimat.includes("SABAH-AKŞAM") || talimat.includes("GÜNDE 2")) gDoz = 2;
    else if (talimat.includes("GÜNDE 3")) gDoz = 3;
    el.gunlukDoz.value = gDoz;
    
    if (talimat.includes("SONRA") || talimat.includes("TOK")) el.acTok.value = "Tok";
    else if (talimat.includes("ÖNCE") || talimat.includes("AÇ")) el.acTok.value = "Aç";

    const tNot = talimat.split("UYARI:")[0].trim();
    el.kullanimNot.value = (el.kullanimNot.value + " " + tNot).trim();

    // Fiyat
    if (bAd) {
      const f = await otomatikFiyatSorgula(bAd, bDoz);
      if (f) {
        el.ilacFiyatVal = f; // Veriyi geçici sakla
        doldurulanlar.push(`Fiyat (${f} ₺)`);
      }
    }
    canliKontrolGuncelle();
    return doldurulanlar;
  }

  // --- CANLI TARAMA VE BARKOD ---
  async function canliOtomatikOkuma() {
    if (isScanning || !el.chkCanliOtomatikOkuma?.checked) return;
    isScanning = true;
    const v = el.barkodVideo;
    if (v.readyState !== v.HAVE_ENOUGH_DATA) { isScanning = false; return; }

    const c = document.createElement("canvas");
    const ctx = c.getContext("2d");
    c.width = 640; c.height = (v.videoHeight / v.videoWidth) * 640;
    ctx.drawImage(v, 0, c.height * 0.25, c.width, c.height * 0.5, 0, 0, c.width, c.height);

    if (typeof Tesseract !== "undefined") {
      const s = await Tesseract.recognize(c, "tur");
      const m = normalizeEt(s?.data?.text);
      if (m.includes("TANE") || m.includes("YUTULUR")) {
        tetikleTitresem(200); canliTaramaDurdur(); canliBarkodKapat();
        const alanlar = await ocrMetniniFormaAktar(s.data.text);
        await ozelBilgi(`Etiket Okundu: ${alanlar.join(", ")}`, "Başarılı");
      }
    }
    isScanning = false;
  }

  function canliTaramaDurdur() { if (canliTaramaInterval) clearInterval(canliTaramaInterval); canliTaramaInterval = null; }
  
  function barkoduUygula(kod) {
    let g = "", s = "";
    if (kod.startsWith("01") && kod.length > 25) {
      g = kod.substring(2, 16);
      if (kod.includes("17")) {
        const i = kod.indexOf("17") + 2;
        s = `20${kod.substring(i, i+2)}-${kod.substring(i+2, i+4)}-${kod.substring(i+4, i+6)}`;
      }
    }
    const tKod = g || kod;
    const ref = referansIlaclar.find(r => r.barkod && r.barkod.includes(tKod));
    if (ref) {
      el.ilacAd.value = ref.ad;
      el.gunlukDoz.value = ref.gunlukDoz || 1;
      if (s) el.kullanimNot.value = `İTS SKT: ${s}`;
      canliKontrolGuncelle();
      ozelBilgi(`Barkod: ${ref.ad} bulundu.`, "Başarılı");
    }
  }

  // --- TEMEL FONKSİYONLAR ---
  function ilacEkle(e) {
    e.preventDefault();
    const ad = el.ilacAd.value.trim();
    if (!ad) return ozelBilgi("İlaç adı boş olamaz.", "Hata");
    const gd = Number(el.gunlukDoz.value) || 1;
    const yeni = {
      id: "ilc-" + Date.now(),
      ad,
      toplamTablet: Number(el.toplamTablet.value) || 20,
      gunlukDoz: gd,
      saatler: dozSayisinaGoreSaatUret(gd),
      acTok: el.acTok.value,
      fiyat: el.ilacFiyatVal || null,
      not: el.kullanimNot.value,
      icilenSayi: 0,
      sonAlimZamani: null
    };
    ilaclar.unshift(yeni); kaydet(); renderAll();
    el.ilacForm.reset(); el.ilacFiyatVal = null;
    tetikleTitresem(100);
  }

  function dozSayisinaGoreSaatUret(n) {
    if (n == 1) return ["09:00"];
    if (n == 2) return ["09:00", "21:00"];
    if (n == 3) return ["09:00", "15:00", "21:00"];
    return ["08:00", "13:00", "18:00", "23:00"];
  }

  function kaydet() {
    localStorage.setItem(STORAGE_KEY_MEDS, JSON.stringify(ilaclar));
    localStorage.setItem(STORAGE_KEY_THRESHOLD, kritikEsik);
    localStorage.setItem(STORAGE_KEY_DOSE_LOG, JSON.stringify(dozDurumu));
  }

  function renderAll() {
    const simdi = new Date();
    el.bugunTarihMetin.textContent = simdi.toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
    const dList = getBugunDozlari();
    renderStats(dList); renderHatirlatici(dList); renderTablo();
  }

  function renderStats(dl) {
    el.statToplamIlac.textContent = ilaclar.length;
    el.statKritikStok.textContent = ilaclar.filter(i => i.toplamTablet <= kritikEsik).length;
    el.statKalanDoz.textContent = dl.filter(d => !d.alindi).length;
  }

  function renderHatirlatici(dl) {
    el.hatirlaticiListesi.innerHTML = dl.length ? dl.map(d => `
      <div class="reminder-item ${d.alindi ? 'done' : ''}">
        <div class="reminder-title">${escapeHtml(d.ilac.ad)} - ${d.hedefSaat}</div>
        ${!d.alindi ? `<button onclick="window.aldim('${d.ilac.id}','${d.anahtar}')" class="btn btn-primary btn-sm">Aldım</button>` : '<span class="badge badge-green">Tamam</span>'}
      </div>`).join("") : "Planlı doz yok.";
  }

  function renderTablo() {
    el.ilacTabloGovde.innerHTML = ilaclar.map(i => `
      <tr>
        <td>${escapeHtml(i.ad)}</td>
        <td>${formatFiyat(i.fiyat)}</td>
        <td>${i.toplamTablet}</td>
        <td>Günde ${i.gunlukDoz}x</td>
        <td><button onclick="window.sil('${i.id}')" class="btn btn-danger-ghost btn-sm">Sil</button></td>
      </tr>`).join("");
  }

  function getBugunDozlari() {
    const g = bugunKey(); const kayit = dozDurumu[g] || {}; const liste = [];
    ilaclar.forEach(i => {
      (i.saatler || []).forEach(s => {
        const k = `${i.id}|${s}`; const d = kayit[k] || {};
        liste.push({ ilac: i, anahtar: k, hedefSaat: d.ertelenenSaat || s, alindi: !!d.alindi });
      });
    });
    return liste;
  }

  function canliBarkodKapat() { canliTaramaDurdur(); if (canliBarkodReader) canliBarkodReader.reset(); el.barkodKameraModal.hidden = true; }
  async function canliBarkodBaslat() {
    el.barkodKameraModal.hidden = false;
    canliBarkodReader = new ZXing.BrowserMultiFormatReader();
    await canliBarkodReader.decodeFromConstraints({ video: { facingMode: "environment" } }, el.barkodVideo, (res) => {
      if (res) { tetikleTitresem(100); canliBarkodKapat(); barkoduUygula(res.text); }
    });
    canliTaramaInterval = setInterval(canliOtomatikOkuma, 3000);
  }

  function canliKontrolGuncelle() {
    const es = ilaclar.find(i => normalizeEt(i.ad).includes(normalizeEt(el.ilacAd.value)));
    el.canliKontrolKutusu.innerHTML = es ? `<div class="alert alert-warning">Evde ${es.toplamTablet} adet mevcut!</div>` : "";
  }

  function referansOtoDoldur() {
    const r = referansIlaclar.find(i => normalizeEt(i.ad).includes(normalizeEt(el.ilacAd.value)));
    if (r) { el.gunlukDoz.value = r.gunlukDoz || 1; el.acTok.value = r.acTok || "Tok"; }
  }

  async function ozelModalAc_Internal(o) { return ozelModalAc(o); }

  window.aldim = (id, k) => {
    const i = ilaclar.find(x => x.id === id); if (!i) return;
    i.toplamTablet = Math.max(0, i.toplamTablet - 1);
    const g = bugunKey(); if (!dozDurumu[g]) dozDurumu[g] = {};
    dozDurumu[g][k] = { alindi: true, alinanSaat: new Date().toLocaleTimeString() };
    kaydet(); renderAll(); tetikleTitresem(150);
  };

  window.sil = async (id) => {
    if (await ozelOnay("Silinsin mi?")) { ilaclar = ilaclar.filter(x => x.id !== id); kaydet(); renderAll(); }
  };

  async function init() {
    temaBaslat(); yereldenYukle();
    el.ilacForm.addEventListener("submit", ilacEkle);
    el.ilacAd.addEventListener("input", canliKontrolGuncelle);
    el.ilacAd.addEventListener("change", referansOtoDoldur);
    el.btnCanliBarkod.addEventListener("click", canliBarkodBaslat);
    el.barkodKameraKapatBtn.addEventListener("click", canliBarkodKapat);
    el.btnTumunuSil.addEventListener("click", tumIlaclariKaldir);
    await jsonVeritabaniniYukle(); renderAll();
  }

  async function tumIlaclariKaldir() { if (await ozelOnay("Hepsi silinsin mi?")) { ilaclar = []; dozDurumu = {}; kaydet(); renderAll(); } }
  function yereldenYukle() {
    ilaclar = JSON.parse(localStorage.getItem(STORAGE_KEY_MEDS) || "[]");
    kritikEsik = Number(localStorage.getItem(STORAGE_KEY_THRESHOLD)) || 5;
    dozDurumu = JSON.parse(localStorage.getItem(STORAGE_KEY_DOSE_LOG) || "{}");
  }
  async function jsonVeritabaniniYukle() {
    try { const r = await fetch("./ilaclar.json"); if (r.ok) { const d = await r.json(); referansIlaclar = d.ilaclar || []; } } catch {}
  }

  init();
})();