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

  let isScanning = false;
  let scanInterval = null;
  let codeReader = null;
  let selectedDeviceId = "";
  let sonDebugBarkod = "";
  let barkodlaDogrulananIlac = false;
  let barkodSktDogrulandi = false;
  let etiketBilgisiOkundu = false;
  let barkodBilgisiOkundu = false;
  let aktifDetayId = null;
  let sonKareOzeti = "";
  let fiyatAramaZamanlayici = null; // Fiyat araması için zamanlayıcı eklendi
  let fiyatAramaNesil = 0;

  if (typeof ZXing !== "undefined" && typeof ZXing.BrowserMultiFormatReader === "function") {
    codeReader = new ZXing.BrowserMultiFormatReader();
  }

  const getEl = (id) => document.getElementById(id);
  const el = {
    kritikEsikInput: getEl("kritikEsikInput"),
    btnOrnekYukle: getEl("btnOrnekYukle"),
    btnRaporYazdir: getEl("btnRaporYazdir"),
    statToplamIlac: getEl("statToplamIlac"),
    statKritikStok: getEl("statKritikStok"),
    statSktUyari: getEl("statSktUyari"),
    statKalanDoz: getEl("statKalanDoz"),
    genelUyarilar: getEl("genelUyarilar"),
    ilacForm: getEl("ilacForm"),
    ilacAd: getEl("ilacAd"),
    toplamTablet: getEl("toplamTablet"),
    gunlukDoz: getEl("gunlukDoz"),
    acTok: getEl("acTok"),
    ilacFiyat: getEl("ilacFiyat"),
    kullanimNot: getEl("kullanimNot"),
    ilacOneriListesi: getEl("ilacOneriListesi"),
    canliKontrolKutusu: getEl("canliKontrolKutusu"),
    btnFormTemizle: getEl("btnFormTemizle"),
    bugunTarihMetin: getEl("bugunTarihMetin"),
    hatirlaticiListesi: getEl("hatirlaticiListesi"),
    aramaInput: getEl("aramaInput"),
    filtreSelect: getEl("filtreSelect"),
    btnTumunuSil: getEl("btnTumunuSil"),
    ilacTabloGovde: getEl("ilacTabloGovde"),
    bosListeMesaj: getEl("bosListeMesaj"),
    raporTarihi: getEl("raporTarihi"),
    etiketFotoInput: getEl("etiketFotoInput"),
    etiketKameraInput: getEl("etiketKameraInput"),
    barkodFotoInput: getEl("barkodFotoInput"),
    btnCanliBarkod: getEl("btnCanliBarkod"),
    barkodKameraModal: getEl("barkodKameraModal"),
    barkodKameraKapatBtn: getEl("barkodKameraKapatBtn"),
    barkodVideo: getEl("barkodVideo"),
    barkodKameraDurum: getEl("barkodKameraDurum"),
    ocrDurum: getEl("ocrDurum"),
    ocrMetinOnizleme: getEl("ocrMetinOnizleme"),
    ozelModal: getEl("ozelModal"),
    modalBaslik: getEl("modalBaslik"),
    modalMesaj: getEl("modalMesaj"),
    modalIptalBtn: getEl("modalIptalBtn"),
    modalOnayBtn: getEl("modalOnayBtn"),
    themeToggle: getEl("themeToggle"),
    themeToggleText: getEl("themeToggleText"),
    detayModal: getEl("detayModal"),
    detayBaslik: getEl("detayBaslik"),
    detayKapatBtn: getEl("detayKapatBtn"),
    detayBilgiler: getEl("detayBilgiler"),
    sktInput: getEl("sktInput") || getEl("skt") // SKT inputu referansı
  };

  // --- TİTREŞİM (HAPTIC) ---
  function tetikleTitresem(sure = 80) {
    if ("vibrate" in navigator) {
      try { navigator.vibrate(sure); } catch (e) {}
    }
  }

  // --- TEMA ---
  function temaUygula(tema) {
    const isLight = tema === "light";
    document.documentElement.dataset.theme = isLight ? "light" : "dark";
    if (el.themeToggle) {
      el.themeToggle.setAttribute("aria-label", isLight ? "Koyu tema" : "Açık tema");
      el.themeToggle.title = isLight ? "Koyu temaya geç" : "Açık temaya geç";
      if (el.themeToggleText) {
        el.themeToggleText.textContent = isLight ? "Karanlık" : "Aydınlık";
      }
    }
  }

  function temaBaslat() {
    let kayitliTema = localStorage.getItem(STORAGE_KEY_THEME);
    if (!kayitliTema) {
      kayitliTema = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    temaUygula(kayitliTema);

    if (el.themeToggle) {
      el.themeToggle.addEventListener("click", () => {
        tetikleTitresem(40);
        const yeniTema = document.documentElement.dataset.theme === "light" ? "dark" : "light";
        localStorage.setItem(STORAGE_KEY_THEME, yeniTema);
        temaUygula(yeniTema);
      });
    }
  }

  // --- YARDIMCI FONKSİYONLAR ---
  function norm(str) {
    return (str || "").toString().trim().toLocaleLowerCase("tr-TR");
  }

  function bugunKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const g = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${g}`;
  }

  function formatTarih(dateStr) {
    if (!dateStr) return "-";
    const [y, m, g] = dateStr.split("-");
    if (!y || !m || !g) return dateStr;
    return `${g}.${m}.${y}`;
  }

  function saatToDakika(saatStr) {
    const parts = (saatStr || "").trim().split(":");
    if (parts.length !== 2) return null;
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
    return h * 60 + m;
  }

  function dakikaToSaat(dakika) {
    const wrapped = ((dakika % 1440) + 1440) % 1440;
    const h = String(Math.floor(wrapped / 60)).padStart(2, "0");
    const m = String(wrapped % 60).padStart(2, "0");
    return `${h}:${m}`;
  }

  function dozSayisinaGoreSaatUret(dozSayisi) {
    const sayi = Number(dozSayisi) || 1;
    if (sayi === 1) return ["09:00"];
    if (sayi === 2) return ["09:00", "21:00"];
    if (sayi === 3) return ["09:00", "15:00", "21:00"];
    if (sayi === 4) return ["08:00", "13:00", "18:00", "23:00"];
    const saatler = [];
    const aralik = Math.floor(16 / (sayi - 1));
    for (let i = 0; i < sayi; i++) {
      saatler.push(dakikaToSaat(480 + (i * aralik * 60)));
    }
    return saatler;
  }

  function sktDurumu(sktStr) {
    if (!sktStr) return { kod: "bilinmiyor", gun: null, etiket: "Belirsiz" };
    const bugun = new Date();
    bugun.setHours(0, 0, 0, 0);
    const hedef = new Date(sktStr + "T00:00:00");
    const farkGun = Math.ceil((hedef - bugun) / (1000 * 60 * 60 * 24));
    if (farkGun < 0) return { kod: "gecmis", gun: farkGun, etiket: `SKT Geçmiş (${Math.abs(farkGun)} gün)` };
    if (farkGun <= 30) return { kod: "yakin", gun: farkGun, etiket: `${farkGun} gün kaldı` };
    return { kod: "normal", gun: farkGun, etiket: "Uygun" };
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatFiyat(fiyat) {
    if (fiyat === null || fiyat === undefined || fiyat === "" || Number.isNaN(Number(fiyat))) return "-";
    return Number(fiyat).toLocaleString("tr-TR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }) + " ₺";
  }

  // --- İSİM YAZARKEN OTOMATİK FİYAT BULUCU ---
  async function fiyatOtoDoldur() {
    if (!el.ilacAd || !el.ilacFiyat || barkodlaDogrulananIlac) return;
    const ad = el.ilacAd.value.trim();
    if (!ad) return;
    const aramaNesil = fiyatAramaNesil;

    const fiyat = await hibritFiyatBul(ad);
    if (
      fiyat !== null &&
      !barkodlaDogrulananIlac &&
      aramaNesil === fiyatAramaNesil &&
      el.ilacAd.value.trim() === ad
    ) {
      el.ilacFiyat.value = fiyat;
    }
  }

  async function hibritFiyatBul(ad) {
    if (!ad) return null;
    const nAd = norm(ad);
    // Önce eldeki referans listeden tam isim veya başlangıç ismiyle ara
    const ref = referansIlaclar.find((i) => nAd.includes(norm(i.ad)) || norm(i.ad).includes(nAd.split(" ")[0]));
    if (ref && ref.fiyat !== undefined && ref.fiyat !== null) {
      return Number(ref.fiyat);
    }
    // Bulamazsa API'ye sor
    try {
      const yanit = await fetch(`${FIYAT_API_URL}?q=${encodeURIComponent(ad)}`);
      if (yanit.ok) {
        const veri = await yanit.json();
        if (veri && veri.fiyat !== undefined && !Number.isNaN(Number(veri.fiyat))) {
          return Number(veri.fiyat);
        }
      }
    } catch (err) {}
    return null;
  }

  // --- SARI ETİKET OCR PARSER ---
  function tarihToIso(dmy) {
    const m = (dmy || "").match(/(\d{2})[./-](\d{2})[./-](\d{4})/);
    if (!m) return "";
    return `${m[3]}-${m[2]}-${m[1]}`;
  }

  function ocrNormalize(str) {
    return (str || "")
      .toLocaleUpperCase("tr-TR")
      .replace(/[İI]/g, "I")
      .replace(/\s+/g, " ")
      .trim();
  }

  function taramaDurumuGoster(detay = "") {
    if (!el.ocrDurum) return;
    const kaynaklar = [];
    if (etiketBilgisiOkundu) kaynaklar.push("sarı etiket");
    if (barkodBilgisiOkundu) kaynaklar.push("barkod/QR");
    const birlesik = kaynaklar.length > 1
      ? `${kaynaklar.join(" + ")} bilgileri aynı forma eklendi.`
      : kaynaklar.length === 1
        ? `${kaynaklar[0]} bilgileri forma eklendi.`
        : "Tarama sonucu bekleniyor.";
    el.ocrDurum.textContent = detay ? `${birlesik} ${detay}` : birlesik;
    el.ocrDurum.hidden = false;
  }

  async function ocrMetniniFormaAktar(hamMetin) {
    const satirlar = hamMetin.split(/\r?\n/).map((s) => s.trim()).filter((s) => s.length > 0);
    const doldurulanlar = [];
    let bulunanAd = "";
    let bulunanMg = "";
    let bulunanBitis = "";

    for (let i = 0; i < satirlar.length; i++) {
      const satir = satirlar[i];
      const su = ocrNormalize(satir);

      if (su.includes("ECZANE") || su.includes("TEL") || /\d{3}\s*\d{3}\s*\d{2}\s*\d{2}/.test(su)) continue;
      if (i === 0 && /\b\d{2}[./-]\d{2}[./-]\d{4}\b/.test(su)) continue;

      const mgMatch = satir.match(/^([A-ZÇĞİÖŞÜa-zçğıöşü0-9\s-]+?)\s+(\d+\s*(?:MG|MCG|ML|GR|G|IU))\b/i);
      if (mgMatch && !bulunanAd) {
        bulunanAd = mgMatch[1].replace(/\bU\b$/i, "").trim();
        bulunanMg = mgMatch[2].trim();
      }

      const bitisMatch = su.match(/(?:B[İI]T[İI][ŞS]\s*TAR[İI]H[İI]?|SON\s*KULLANMA(?:\s*TAR[İI]H[İI]?)?|SKT)\s*[:.]?\s*(\d{2}[./-]\d{2}[./-]\d{4})/);
      if (bitisMatch) {
        bulunanBitis = tarihToIso(bitisMatch[1]);
      }
    }

    if (bulunanAd && !barkodlaDogrulananIlac) {
      el.ilacAd.value = bulunanMg ? `${bulunanAd} ${bulunanMg}` : bulunanAd;
      doldurulanlar.push("İlaç Adı");
    } else if (!barkodlaDogrulananIlac && satirlar.length > 0 && !el.ilacAd.value) {
      el.ilacAd.value = satirlar[0];
      doldurulanlar.push("İlaç Adı (Tahmini)");
    }

    const upper = ocrNormalize(hamMetin);
    let dozSayisi = 0;
    if (/SABAH[- ]AK[ŞS]AM|SABAH[- ]AKSAM|G[ÜU]NDE\s*2|2\s*TANE/.test(upper)) {
      dozSayisi = 2;
    } else if (/G[ÜU]NDE\s*3|3\s*TANE|SABAH.*[ÖO]ĞLE.*AK[ŞS]AM/.test(upper)) {
      dozSayisi = 3;
    } else {
      const dozEslesmesi = upper.match(/(?:G[ÜU]NDE|G[ÜU]NL[ÜU]K)\s*(\d+)|(?:\b)(\d+)\s*(?:KEZ|TANE)|\b(\d+)\s*[X×]\s*\d+/);
      if (dozEslesmesi) dozSayisi = Number(dozEslesmesi[1] || dozEslesmesi[2] || dozEslesmesi[3]);
    }
    if (dozSayisi > 0 && dozSayisi <= 12) {
      el.gunlukDoz.value = dozSayisi;
      doldurulanlar.push(`Günlük Doz (${dozSayisi})`);
    }

    if (/TOK\s*KARNINA|YEMEKTEN\s*(HEMEN\s*)?SONRA|\bTOK\b/.test(upper)) {
      el.acTok.value = "Tok";
      doldurulanlar.push("Tok");
    } else if (/A[ÇC]\s*KARNINA|YEMEKTEN\s*[ÖO]NCE|\bA[ÇC]\b/.test(upper)) {
      el.acTok.value = "Aç";
      doldurulanlar.push("Aç");
    }

    const talimat = satirlar.find((s) => /YUTULUR|[İI][ÇC][İI]L[İI]R|[ÇC][İI][ĞG]NEMEDEN|SUYLA/i.test(s));
    if (talimat && el.kullanimNot) {
      const eskiNot = el.kullanimNot.value.trim();
      if (!eskiNot || !eskiNot.includes(talimat)) {
        el.kullanimNot.value = eskiNot ? `${eskiNot} | ${talimat}` : talimat;
      }
      doldurulanlar.push("Kullanım Notu");
    }

    if (bulunanBitis) {
      if (el.sktInput && !barkodSktDogrulandi) el.sktInput.value = bulunanBitis;
      doldurulanlar.push(`Bitiş Tarihi (${formatTarih(bulunanBitis)})`);
    }

    // OCR sonrası fiyatı da otomatik çekelim
    if (el.ilacAd?.value && !barkodlaDogrulananIlac && !el.ilacFiyat?.value) {
      const fiyat = await hibritFiyatBul(el.ilacAd.value);
      if (fiyat !== null && !barkodlaDogrulananIlac && !el.ilacFiyat?.value) {
        if (el.ilacFiyat) el.ilacFiyat.value = fiyat;
        doldurulanlar.push(`Fiyat (${formatFiyat(fiyat)})`);
      }
    }

    if (doldurulanlar.length) etiketBilgisiOkundu = true;
    canliKontrolGuncelle();
    return doldurulanlar;
  }

  async function etiketGorseliOku(file) {
    if (!file) return;
    if (typeof Tesseract === "undefined") {
      taramaDurumuGoster("OCR kütüphanesi yüklenemedi; sayfayı yenileyip tekrar deneyin.");
      return;
    }

    taramaDurumuGoster("Sarı etiket okunuyor...");
    try {
      const sonuc = await Tesseract.recognize(file, "tur", {
        logger: (bilgi) => {
          if (bilgi.status === "recognizing text" && Number.isFinite(bilgi.progress)) {
            taramaDurumuGoster(`Etiket okunuyor: ${Math.round(bilgi.progress * 100)}%`);
          }
        }
      });
      const metin = sonuc?.data?.text?.trim() || "";
      if (el.ocrMetinOnizleme) {
        el.ocrMetinOnizleme.textContent = metin || "Etiketten metin okunamadı.";
        el.ocrMetinOnizleme.hidden = false;
      }
      const alanlar = await ocrMetniniFormaAktar(metin);
      if (alanlar.length) {
        taramaDurumuGoster(`Okunan alanlar: ${alanlar.join(", ")}. Barkod/QR’ı da okutabilirsiniz.`);
      } else {
        taramaDurumuGoster("Etiketten kullanılabilir bilgi okunamadı; fotoğrafı netleştirip tekrar deneyin.");
      }
    } catch (err) {
      console.error("Etiket OCR hatası:", err);
      taramaDurumuGoster("Etiket okunamadı. Fotoğrafın net ve iyi aydınlatılmış olmasını sağlayın.");
    }
  }

  async function barkodGorseliniOku(file) {
    if (!file) return;
    if (!codeReader || typeof codeReader.decodeFromImageUrl !== "function") {
      taramaDurumuGoster("Görsel barkod okuyucu yüklenemedi; canlı kamerayı deneyin.");
      return;
    }

    const imageUrl = URL.createObjectURL(file);
    taramaDurumuGoster("Fotoğraftaki barkod/QR okunuyor...");
    try {
      const result = await codeReader.decodeFromImageUrl(imageUrl);
      if (!result || !barkodParserIleDoldur(result.getText())) {
        taramaDurumuGoster("Fotoğraftaki kod ilaç listesinde eşleşmedi.");
      }
    } catch (err) {
      console.warn("Barkod görseli okunamadı:", err);
      taramaDurumuGoster("Fotoğrafta okunabilir barkod/QR bulunamadı.");
    } finally {
      URL.revokeObjectURL(imageUrl);
    }
  }

  // --- BARKOD & KAREKOD (GS1 İTS) AYIKLAMA ---
  function barkod14Hane(value) {
    const digits = String(value ?? "").replace(/\D/g, "").replace(/^0+/, "");
    return digits ? digits.padStart(14, "0") : "";
  }

  function gs1SonKullanmaTarihi(raw) {
    const parantezli = String(raw).match(/\(17\)(\d{6})/);
    const compact = String(raw).replace(/^\]d2/i, "").replace(/[()\x1d]/g, "");
    const ai01 = compact.match(/^01(\d{14})/);
    if (!ai01) return { gtin: barkod14Hane(raw), sktIso: "" };

    const gtin = ai01[1];
    const afterGtin = compact.slice(16);
    const tarih = parantezli?.[1] || afterGtin.match(/(?:^|\D)17(\d{6})/)?.[1] || "";
    if (!tarih) return { gtin, sktIso: "" };

    const year = 2000 + Number(tarih.slice(0, 2));
    const month = Number(tarih.slice(2, 4));
    let day = Number(tarih.slice(4, 6));
    if (month < 1 || month > 12 || day > 31) return { gtin, sktIso: "" };
    if (day === 0) day = new Date(year, month, 0).getDate();
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
      return { gtin, sktIso: "" };
    }
    return {
      gtin,
      sktIso: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
    };
  }

  function barkodParserIleDoldur(hamKod) {
    const raw = String(hamKod || "").trim();
    if (!raw) return false;
    const { gtin, sktIso } = gs1SonKullanmaTarihi(raw);
    if (!gtin) return false;

    const ref = referansIlaclar.find((item) => barkod14Hane(item.barkod) === gtin);
    if (!ref) {
      if (raw !== sonDebugBarkod) {
        sonDebugBarkod = raw;
        console.warn("Barkod eşleşmedi:", { hamKod: raw, okunanGtin: gtin });
      }
      if (el.barkodKameraDurum) {
        el.barkodKameraDurum.textContent = `Okunan kod: ${raw.slice(0, 42)} | GTIN: ${gtin} | Listede eşleşme yok`;
      }
      taramaDurumuGoster(`Barkod/QR eşleşmedi. Okunan GTIN: ${gtin}`);
      return false;
    }

    sonDebugBarkod = "";
    barkodlaDogrulananIlac = true;
    barkodBilgisiOkundu = true;
    console.info("Barkod eşleşti:", { hamKod: raw, gtin, ilac: ref.ad });
    tetikleTitresem(200);
    if (el.ilacAd) el.ilacAd.value = ref.ad || "";
    if (el.ilacFiyat && ref.fiyat !== null && ref.fiyat !== undefined) el.ilacFiyat.value = ref.fiyat;
    const urunFormu = ilacSekliBilgisiBul(ref.ad);
    if (el.toplamTablet && urunFormu.adet && ["Film tablet", "Tablet", "Kapsül", "Draje"].includes(urunFormu.sekil)) {
      el.toplamTablet.value = urunFormu.adet;
    }
    if (sktIso && el.sktInput) {
      el.sktInput.value = sktIso;
      barkodSktDogrulandi = true;
    }
    if (ref.firma && el.kullanimNot && !el.kullanimNot.value) el.kullanimNot.value = `Firma: ${ref.firma}`;
    taramaDurumuGoster(`Ürün: ${ref.ad}${sktIso ? `; SKT: ${formatTarih(sktIso)}` : ""}. Diğer etiket bilgileri korundu.`);

    canliBarkodKapat();
    canliKontrolGuncelle();
    return true;
  }

  // --- CANLI OKUMA DÖNGÜSÜ ---
  async function canliOkumaDongusu() {
    if (!isScanning || !el.barkodVideo) return;
    try {
      const video = el.barkodVideo;
      if (video.readyState < 2) return;

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      const sw = video.videoWidth || 640;
      const sh = video.videoHeight || 480;
      const cropH = sh * 0.45;
      canvas.width = 640;
      canvas.height = Math.round((cropH / sw) * 640);
      ctx.drawImage(video, 0, sh * 0.28, sw, cropH, 0, 0, canvas.width, canvas.height);

      const kareOzeti = canvas.toDataURL("image/jpeg", 0.3).slice(-200);
      if (kareOzeti === sonKareOzeti) return;
      sonKareOzeti = kareOzeti;

      if ("BarcodeDetector" in window) {
        try {
          const detector = new window.BarcodeDetector({
            formats: ["ean_13", "ean_8", "code_128", "qr_code", "data_matrix", "upc_a"]
          });
          const sonuclar = await detector.detect(canvas);
          if (sonuclar && sonuclar.length > 0) {
            const kod = sonuclar[0].rawValue;
            if (kod && barkodParserIleDoldur(kod)) {
              tetikleTitresem(150);
              return;
            }
          }
        } catch (e) {}
      }

      if (typeof Tesseract !== "undefined") {
        const sonuc = await Tesseract.recognize(canvas, "tur", { logger: () => {} });
        const metin = (sonuc && sonuc.data && sonuc.data.text ? sonuc.data.text : "").trim();
        if (metin.length >= 12) {
          const alanlar = await ocrMetniniFormaAktar(metin);
          if (alanlar.length > 0) {
            tetikleTitresem(200);
            canliBarkodKapat();
            return;
          }
        }
      }
    } catch (err) {}
  }

  function canliBarkodKapat() {
    isScanning = false;
    sonKareOzeti = "";
    if (scanInterval) {
      clearInterval(scanInterval);
      scanInterval = null;
    }
    if (codeReader) {
      try { codeReader.reset(); } catch (err) {}
    }
    if (window.localStream) {
      window.localStream.getTracks().forEach((t) => t.stop());
      window.localStream = null;
    }
    if (el.barkodVideo?.srcObject) {
      el.barkodVideo.srcObject.getTracks().forEach((track) => track.stop());
      el.barkodVideo.srcObject = null;
    }
    if (el.barkodKameraModal) el.barkodKameraModal.hidden = true;
  }

  async function canliBarkodBaslat() {
    sonKareOzeti = ""; // Her başlatıldığında hafızayı sıfırla!
    sonDebugBarkod = "";
    if (!navigator.mediaDevices?.getUserMedia) {
      await ozelBilgi("Tarayıcınız kamera erişimini desteklemiyor.", "Kamera Hatası");
      return;
    }
    if (el.barkodKameraModal) el.barkodKameraModal.hidden = false;
    if (el.barkodKameraDurum) el.barkodKameraDurum.textContent = "Kamera başlatılıyor...";

    try {
      if (codeReader) {
        const devices = await codeReader.listVideoInputDevices();
        if (!devices.length) throw new Error("Kamera bulunamadı.");
        const arkaKamera = devices.find((device) => /back|rear|environment|arka/i.test(device.label));
        selectedDeviceId = (arkaKamera || devices[devices.length - 1]).deviceId;
        if (el.barkodKameraDurum) el.barkodKameraDurum.textContent = "DataMatrix / EAN barkodu taranıyor...";
        await codeReader.decodeFromVideoDevice(selectedDeviceId, el.barkodVideo, (result, err) => {
          if (result) {
            barkodParserIleDoldur(result.getText());
          } else if (err && err.name !== "NotFoundException" && el.barkodKameraDurum) {
            el.barkodKameraDurum.textContent = "Barkod taranıyor...";
          }
        });
        return;
      }

      // ZXing CDN yüklenemezse mevcut kamera tarayıcısı devreye girer.
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false
      });
      window.localStream = stream;
      if (el.barkodVideo) {
        el.barkodVideo.srcObject = stream;
        await el.barkodVideo.play();
      }
      isScanning = true;
      if (scanInterval) clearInterval(scanInterval);
      scanInterval = setInterval(canliOkumaDongusu, 1500);
    } catch (err) {
      canliBarkodKapat();
      await ozelBilgi("Kameraya erişilemedi.", "Kamera Hatası");
    }
  }

  // --- MODAL ---
  function ozelModalAc({ baslik = "Bilgi", mesaj = "", onayMetni = "Tamam", iptalGoster = false, tehlikeli = false }) {
    return new Promise((resolve) => {
      if (!el.ozelModal) return resolve(true);
      el.modalBaslik.textContent = baslik;
      el.modalMesaj.textContent = mesaj;
      el.modalOnayBtn.textContent = onayMetni;
      el.modalOnayBtn.className = tehlikeli ? "btn btn-danger" : "btn btn-primary";
      if (el.modalIptalBtn) el.modalIptalBtn.hidden = !iptalGoster;
      el.ozelModal.hidden = false;

      const kapat = (sonuc) => {
        el.ozelModal.hidden = true;
        el.modalOnayBtn.onclick = null;
        if (el.modalIptalBtn) el.modalIptalBtn.onclick = null;
        resolve(sonuc);
      };
      el.modalOnayBtn.onclick = () => kapat(true);
      if (el.modalIptalBtn) el.modalIptalBtn.onclick = () => kapat(false);
    });
  }

  function ozelOnay(mesaj, baslik = "Onay Gerekli", onayMetni = "Evet, Sil") {
    return ozelModalAc({ baslik, mesaj, onayMetni, iptalGoster: true, tehlikeli: true });
  }

  function ozelBilgi(mesaj, baslik = "Bilgi") {
    return ozelModalAc({ baslik, mesaj, onayMetni: "Tamam", iptalGoster: false, tehlikeli: false });
  }

  // --- VERİ KAYIT / YÜKLEME ---
  function kaydet() {
    localStorage.setItem(STORAGE_KEY_MEDS, JSON.stringify(ilaclar));
    localStorage.setItem(STORAGE_KEY_THRESHOLD, String(kritikEsik));
    localStorage.setItem(STORAGE_KEY_DOSE_LOG, JSON.stringify(dozDurumu));
  }

  function yereldenYukle() {
    try {
      const m = JSON.parse(localStorage.getItem(STORAGE_KEY_MEDS) || "[]");
      ilaclar = Array.isArray(m) ? m : [];
    } catch { ilaclar = []; }
    const esik = Number(localStorage.getItem(STORAGE_KEY_THRESHOLD));
    kritikEsik = !Number.isNaN(esik) && esik >= 1 ? esik : 5;
    if (el.kritikEsikInput) el.kritikEsikInput.value = kritikEsik;
    try {
      const d = JSON.parse(localStorage.getItem(STORAGE_KEY_DOSE_LOG) || "{}");
      dozDurumu = d && typeof d === "object" ? d : {};
    } catch { dozDurumu = {}; }
  }

  async function jsonVeritabaniniYukle() {
    try {
      const yanit = await fetch("./ilaclar.json");
      if (!yanit.ok) throw new Error("ilaclar.json okunamadı");
      const veri = await yanit.json();
      referansIlaclar = Array.isArray(veri.ilaclar) ? veri.ilaclar : [];
      etkilesimKurallari = Array.isArray(veri.etkilesimler) ? veri.etkilesimler : [];
    } catch (err) {
      referansIlaclar = [];
      etkilesimKurallari = [];
    }
    if (el.ilacOneriListesi) {
      el.ilacOneriListesi.innerHTML = referansIlaclar.slice(0, 1000)
        .map((i) => `<option value="${escapeHtml(i.ad)}">`)
        .join("");
    }
  }

  async function ornekleriYukle() {
    if (referansIlaclar.length === 0) {
      await ozelBilgi("ilaclar.json yüklenemedi.", "Hata");
      return;
    }
    const mevcutAdlar = new Set(ilaclar.map((i) => norm(i.ad)));
    let eklenen = 0;
    for (const ref of referansIlaclar.slice(0, 10)) {
      if (!mevcutAdlar.has(norm(ref.ad))) {
        ilaclar.push({
          id: "ilc-" + Date.now() + Math.random(),
          ad: ref.ad,
          toplamTablet: 20,
          gunlukDoz: 1,
          saatler: ["09:00"],
          acTok: "Tok",
          fiyat: ref.fiyat,
          skt: "",
          barkod: ref.barkod,
          icilenSayi: 0
        });
        eklenen++;
      }
    }
    kaydet();
    renderAll();
    await ozelBilgi(`${eklenen} örnek eklendi.`);
  }

  function stokEslesmesiBul(ad, barkod) {
    const nAd = norm(ad);
    const nBarkod = norm(barkod);
    if (!nAd && !nBarkod) return null;
    return ilaclar.find((i) => (nBarkod && i.barkod && norm(i.barkod) === nBarkod) || (nAd && norm(i.ad) === nAd)) || null;
  }

  function canliKontrolGuncelle() {
    if (!el.ilacAd || !el.canliKontrolKutusu) return;
    const ad = el.ilacAd.value;
    const eslesen = stokEslesmesiBul(ad, "");
    if (eslesen) {
      el.canliKontrolKutusu.innerHTML = `<div class="alert alert-warning">Evde <strong>${eslesen.toplamTablet}</strong> adet mevcut.</div>`;
    } else {
      el.canliKontrolKutusu.innerHTML = "";
    }
  }

  function referansOtoDoldur() {
    if (!el.ilacAd) return;
    const nAd = norm(el.ilacAd.value);
    const ref = referansIlaclar.find((i) => norm(i.ad) === nAd);
    if (ref) {
      if (el.ilacFiyat) el.ilacFiyat.value = ref.fiyat ?? "";
      const urunFormu = ilacSekliBilgisiBul(ref.ad);
      if (el.toplamTablet && urunFormu.adet && ["Film tablet", "Tablet", "Kapsül", "Draje"].includes(urunFormu.sekil)) {
        el.toplamTablet.value = urunFormu.adet;
      }
      if (ref.barkod && el.kullanimNot) el.kullanimNot.value = "Barkod: " + ref.barkod;
    }
    canliKontrolGuncelle();
  }

  async function ilacEkle(e) {
    e.preventDefault();
    if (!el.ilacAd || !el.toplamTablet) return;
    const ad = el.ilacAd.value.trim();
    if (!ad) return;
    fiyatAramaNesil++;
    clearTimeout(fiyatAramaZamanlayici);
    fiyatAramaZamanlayici = null;

    const yeni = {
      id: "ilc-" + Date.now(),
      ad,
      toplamTablet: Number(el.toplamTablet.value) || 20,
      gunlukDoz: Number(el.gunlukDoz.value) || 1,
      saatler: dozSayisinaGoreSaatUret(el.gunlukDoz.value),
      acTok: el.acTok.value,
      fiyat: el.ilacFiyat.value,
      skt: el.sktInput ? el.sktInput.value : "",
      not: el.kullanimNot ? el.kullanimNot.value.trim() : "",
      icilenSayi: 0
    };
    ilaclar.unshift(yeni);
    kaydet();
    el.ilacForm.reset();
    barkodlaDogrulananIlac = false;
    barkodSktDogrulandi = false;
    etiketBilgisiOkundu = false;
    barkodBilgisiOkundu = false;
    if (el.ocrDurum) {
      el.ocrDurum.textContent = "Birleştirilen ilaç bilgileri kaydedildi.";
      el.ocrDurum.hidden = false;
    }
    renderAll();
    tetikleTitresem(120);
  }

  function formTemizle() {
    fiyatAramaNesil++;
    clearTimeout(fiyatAramaZamanlayici);
    fiyatAramaZamanlayici = null;
    barkodlaDogrulananIlac = true;
    barkodSktDogrulandi = false;
    etiketBilgisiOkundu = false;
    barkodBilgisiOkundu = false;

    el.ilacForm?.reset();
    if (el.ocrDurum) {
      el.ocrDurum.textContent = "";
      el.ocrDurum.hidden = true;
    }
    if (el.ocrMetinOnizleme) {
      el.ocrMetinOnizleme.textContent = "";
      el.ocrMetinOnizleme.hidden = true;
    }
    [el.etiketFotoInput, el.etiketKameraInput, el.barkodFotoInput].forEach((input) => {
      if (input) input.value = "";
    });
    canliBarkodKapat();
    canliKontrolGuncelle();
    barkodlaDogrulananIlac = false;
    tetikleTitresem(40);
  }

  function ilaciAldim(id, dozAnahtari = null) {
    const ilac = ilaclar.find((i) => i.id === id);
    if (!ilac) return;
    if (ilac.toplamTablet > 0) ilac.toplamTablet -= 1;
    ilac.icilenSayi = (ilac.icilenSayi || 0) + 1;
    if (dozAnahtari) {
      const gun = bugunKey();
      if (!dozDurumu[gun]) dozDurumu[gun] = {};
      dozDurumu[gun][dozAnahtari] = { alindi: true, saat: new Date().toLocaleTimeString() };
    }
    kaydet();
    renderAll();
    tetikleTitresem(90);
  }

  function dozuErtele(dozAnahtari, dk) {
    const gun = bugunKey();
    if (!dozDurumu[gun]) dozDurumu[gun] = {};
    const bazSaat = dozAnahtari.split("|")[1];
    dozDurumu[gun][dozAnahtari] = { ertelenenSaat: dakikaToSaat(saatToDakika(bazSaat) + dk) };
    kaydet();
    renderAll();
  }

  async function tumIlaclariKaldir() {
    if (await ozelOnay("Tüm liste silinsin mi?")) {
      ilaclar = []; dozDurumu = {}; kaydet(); renderAll();
    }
  }

  async function ilacSil(id) {
    if (await ozelOnay("Bu ilacı silmek istediğinize emin misiniz?")) {
      ilaclar = ilaclar.filter(i => i.id !== id);
      kaydet();
      renderAll();
    }
  }

  // --- RENDER ---
  function getBugunDozlari() {
    const gun = bugunKey();
    const kayitlar = dozDurumu[gun] || {};
    const simdiDk = new Date().getHours() * 60 + new Date().getMinutes();
    const liste = [];
    ilaclar.forEach(ilac => {
      (ilac.saatler || ["09:00"]).forEach(saat => {
        const anahtar = `${ilac.id}|${saat}`;
        const durum = kayitlar[anahtar] || {};
        const hedefSaat = durum.ertelenenSaat || saat;
        const hedefDk = saatToDakika(hedefSaat);
        liste.push({ ilac, anahtar, planlananSaat: saat, hedefSaat, alindi: !!durum.alindi, kacirildi: !durum.alindi && hedefDk < simdiDk });
      });
    });
    return liste.sort((a,b) => saatToDakika(a.hedefSaat) - saatToDakika(b.hedefSaat));
  }

  function renderUstBilgiVeUyarilar(dozListesi) {
    const kritik = ilaclar.filter(i => i.toplamTablet <= kritikEsik).length;
    if (el.statToplamIlac) el.statToplamIlac.textContent = ilaclar.length;
    if (el.statKritikStok) el.statKritikStok.textContent = kritik;
    if (el.statKalanDoz) el.statKalanDoz.textContent = dozListesi.filter(d => !d.alindi).length;
  }

  function renderHatirlatici(dozListesi) {
    if (!el.hatirlaticiListesi) return;
    el.hatirlaticiListesi.innerHTML = dozListesi.map(d => `
      <div class="reminder-item ${d.alindi ? 'done' : ''}">
        <div class="reminder-top">
          <div><strong>${d.ilac.ad}</strong><br><small>${d.hedefSaat}</small></div>
          <button class="btn btn-sm btn-primary" onclick="window.takeDose('${d.ilac.id}', '${d.anahtar}')" ${d.alindi ? 'disabled' : ''}>Aldım</button>
        </div>
      </div>
    `).join("");
  }

  function ilacSekliBilgisiBul(ad) {
    const adUpper = String(ad || "").toLocaleUpperCase("tr-TR");
    const tokens = new Set(adUpper.match(/[A-ZÇĞİÖŞÜ]+/g) || []);
    const has = (...values) => values.some((value) => tokens.has(value));
    const sayiliT = /(?:^|\s)\d{1,4}\s*T\.?(?=\s|$)/.test(adUpper);
    const sayiliF = /(?:^|\s)(\d{1,4})\s*F\.?(?=\s|$)/.test(adUpper);
    const kisaltmaJel = [...tokens].some((token) => token.endsWith("JEL"));
    let sekil = "Belirtilmemiş";

    if (has("EFF", "EFV")) sekil = "Efervesan tablet";
    else if (has("FT", "FTB", "FTBT")) sekil = "Film tablet";
    else if (has("TB", "TAB", "TABLET") || sayiliT) sekil = "Tablet";
    else if (has("CAP", "KAP", "KAPSÜL", "KAPSUL")) sekil = "Kapsül";
    else if (has("DRJ", "DRG", "DRAJE")) sekil = "Draje";
    else if (has("SRP", "ŞURUP", "SURUP", "ELIX", "ELİKSİR")) sekil = "Şurup";
    else if (has("SUS", "SUSP", "SÜSPANSİYON", "SUSPANSIYON")) sekil = "Süspansiyon";
    else if (has("PULV", "TOZ")) sekil = "Toz";
    else if (has("SASE", "SAŞE", "SACH", "SAS")) sekil = "Saşe";
    else if (has("GTT", "GUTT", "GT", "DAM", "DAMLA", "DROPS")) sekil = "Damla";
    else if (has("NAS") && has("SP", "SPR", "SPREY", "SPRAY", "DOZ")) sekil = "Burun spreyi";
    else if (has("INH", "AERO", "AEROSOL", "DIS", "DISKUS", "ELLIP") || (has("DOZ") && has("TURBUHALER"))) sekil = "İnhaler";
    else if (has("SP", "SPR", "SPREY", "SPRAY")) sekil = "Sprey";
    else if (has("PEN", "KWIKPEN")) sekil = "Enjeksiyon kalemi";
    else if (has("ENJ", "INJ")) sekil = "Enjeksiyon";
    else if (has("FL", "FLK", "FLAKON", "VIAL") || (sayiliF && has("ML")) || (sayiliF && has("FAKTOR"))) sekil = "Flakon";
    else if (has("AMP", "AMPU", "AMPULE", "AM")) sekil = "Ampul";
    else if (has("COZ", "SOL", "SOLÜSYON", "SOLUSYON")) sekil = "Çözelti";
    else if (has("POM", "POMAD", "POMAT", "OINT")) sekil = "Pomad";
    else if (has("KR", "KRM", "KREM", "CREAM")) sekil = "Krem";
    else if (has("JEL", "GEL") || kisaltmaJel) sekil = "Jel";
    else if (has("GRN", "GRANÜL", "GRANUL")) sekil = "Granül";
    else if (has("SAMP", "ŞAMPUAN", "SAMPUAN")) sekil = "Şampuan";
    else if (has("PAST", "PASTİL", "PASTIL", "LOZ")) sekil = "Pastil";
    else if (has("FLAST", "FLASTER", "PATCH")) sekil = "Flaster";
    else if (has("KARTUS", "KARTUŞ")) sekil = "Kartuş";
    else if (has("K") && /\d+(?:[.,]\d+)?\s*GR\s*K\.?$/.test(adUpper)) sekil = "Krem";
    else if (sayiliF) sekil = "Film tablet";
    else if (has("OVUL", "OVÜL")) sekil = "Ovül";
    else if (has("SUP", "SUPP", "SUPPOZİTUVAR", "SUPPOZITUVAR")) sekil = "Fitil";
    else if (has("VAG", "VAGINAL")) sekil = "Vajinal form";
    else if (has("LOS", "LOSYON", "LOTION")) sekil = "Losyon";
    else if (has("GARG", "GARGARA")) sekil = "Gargara";
    else if (has("LAV")) sekil = "Lavman";
    else if (has("CA")) sekil = "Kapsül";
    else if (has("LIQ", "ML")) sekil = "Sıvı (şekli belirtilmemiş)";

    const adet = adUpper.match(/(?:^|\s)(\d{1,4})\s*(FTBT|FTB|FT|TB|TAB|TABLET|T|F|CAP|KAP|CA|DRJ|DRG|SASE|SAŞE|SAS|GRN|PEN|FLK|FL|AMP|AM|ENJ|DOZ|PAST|PASTIL)\.?(?=\s|$)/)
      || adUpper.match(/(?:^|\s)(\d{1,4})\s*(EFF)(?:\s*(?:TB|T))?\.?(?=\s|$)/);
    const hacim = adUpper.match(/(?:^|\s)(\d+(?:[.,]\d+)?)\s*(ML|GR|G)\.?(?=\s|$)/);
    const birimler = {
      CAP: "kapsül", KAP: "kapsül", CA: "kapsül", DRJ: "draje", DRG: "draje",
      SASE: "saşe", SAŞE: "saşe", SAS: "saşe", PEN: "kalem", FLK: "flakon",
      FL: "flakon", AMP: "ampul", AM: "ampul", ENJ: "enjeksiyon", DOZ: "doz",
      PAST: "pastil", PASTIL: "pastil"
    };
    const miktar = adet
      ? `${adet[1]} ${adet[2] === "F" && sekil === "Flakon" ? "flakon" : birimler[adet[2]] || "adet"}`
      : hacim
        ? `${hacim[1]} ${hacim[2].toLocaleLowerCase("tr-TR")}`
        : "";
    const tabletAdedi = adet && (adet[2] === "EFF" || ["FTBT", "FTB", "FT", "TB", "TAB", "TABLET", "T", "CAP", "KAP", "CA", "DRJ", "DRG"].includes(adet[2]) || (adet[2] === "F" && sekil === "Film tablet"))
      ? Number(adet[1]) : 0;
    return { sekil, miktar, adet: tabletAdedi };
  }

  function renderTablo() {
    if (!el.ilacTabloGovde) return;
    const arama = el.aramaInput ? norm(el.aramaInput.value) : "";
    el.ilacTabloGovde.innerHTML = ilaclar.filter((i) => norm(i.ad).includes(arama)).map((i) => {
      const form = ilacSekliBilgisiBul(i.ad);
      return `
        <tr>
          <td>${escapeHtml(i.ad)}</td>
          <td><span class="form-badge">${form.sekil}</span>${form.miktar ? `<small class="form-quantity">${form.miktar}</small>` : ""}</td>
          <td>${formatFiyat(i.fiyat)}</td>
          <td>${Number(i.toplamTablet) || 0}</td>
          <td>${Number(i.gunlukDoz) || 1} / gün</td>
          <td>${escapeHtml(i.acTok || "Belirtilmemiş")}</td>
          <td class="med-note">${i.not ? escapeHtml(i.not) : "-"}</td>
          <td>${Number(i.icilenSayi) || 0} alım</td>
          <td><button class="btn btn-danger btn-sm" onclick="window.deleteMed('${escapeHtml(i.id)}')">Sil</button></td>
        </tr>
      `;
    }).join("");
  }

  function renderAll() {
    const dozlar = getBugunDozlari();
    renderUstBilgiVeUyarilar(dozlar);
    renderHatirlatici(dozlar);
    renderTablo();
  }

  // --- EVENTS ---
  function bindEvents() {
    el.ilacForm?.addEventListener("submit", ilacEkle);
    el.ilacAd?.addEventListener("input", () => {
      barkodlaDogrulananIlac = false;
      canliKontrolGuncelle();
      clearTimeout(fiyatAramaZamanlayici);
      fiyatAramaZamanlayici = setTimeout(fiyatOtoDoldur, 700); // İsim yazarken fiyat ara
    });
    el.ilacAd?.addEventListener("change", referansOtoDoldur);
    [el.etiketFotoInput, el.etiketKameraInput].forEach((input) => {
      input?.addEventListener("change", async (event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        await etiketGorseliOku(file);
      });
    });
    el.barkodFotoInput?.addEventListener("change", async (event) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      await barkodGorseliniOku(file);
    });
    el.btnCanliBarkod?.addEventListener("click", canliBarkodBaslat);
    el.barkodKameraKapatBtn?.addEventListener("click", canliBarkodKapat);
    el.btnFormTemizle?.addEventListener("click", formTemizle);
    el.btnTumunuSil?.addEventListener("click", tumIlaclariKaldir);
    el.aramaInput?.addEventListener("input", renderTablo);
    
    window.takeDose = ilaciAldim;
    window.deleteMed = ilacSil;
  }

  async function init() {
    temaBaslat();
    yereldenYukle();
    bindEvents();
    await jsonVeritabaniniYukle();
    renderAll();
  }

  init();
})();
