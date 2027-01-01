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
  let aktifDetayId = null;
  let sonKareOzeti = "";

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
    detayBilgiler: getEl("detayBilgiler")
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

  async function hibritFiyatBul(ad) {
    if (!ad) return null;
    const nAd = norm(ad);
    const ref = referansIlaclar.find((i) => nAd.includes(norm(i.ad)) || norm(i.ad).includes(nAd.split(" ")[0]));
    if (ref && ref.fiyat !== undefined && ref.fiyat !== null) {
      return Number(ref.fiyat);
    }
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
      .replace(/[0O]/g, "O")
      .replace(/\s+/g, " ")
      .trim();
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

      const bitisMatch = su.match(/B[İI]T[İI][ŞS]\s*TAR[İI]H[İI]?\s*[:.]?\s*(\d{2}[./-]\d{2}[./-]\d{4})/);
      if (bitisMatch) {
        bulunanBitis = tarihToIso(bitisMatch[1]);
      }
    }

    if (bulunanAd) {
      el.ilacAd.value = bulunanMg ? `${bulunanAd} ${bulunanMg}` : bulunanAd;
      doldurulanlar.push("İlaç Adı");
    } else if (satirlar.length > 0) {
      el.ilacAd.value = satirlar[0];
      doldurulanlar.push("İlaç Adı (Tahmini)");
    }

    const upper = ocrNormalize(hamMetin);
    let dozSayisi = 1;
    if (/SABAH[- ]AK[ŞS]AM|SABAH[- ]AKSAM|G[ÜU]NDE\s*2|2\s*TANE/.test(upper)) {
      dozSayisi = 2;
    } else if (/G[ÜU]NDE\s*3|3\s*TANE|SABAH.*[ÖO]ĞLE.*AK[ŞS]AM/.test(upper)) {
      dozSayisi = 3;
    }
    el.gunlukDoz.value = dozSayisi;
    doldurulanlar.push("Günlük Doz");

    if (/TOK\s*KARNINA|YEMEKTEN\s*(HEMEN\s*)?SONRA|\bTOK\b/.test(upper)) {
      el.acTok.value = "Tok";
      doldurulanlar.push("Tok");
    } else if (/A[ÇC]\s*KARNINA|YEMEKTEN\s*[ÖO]NCE|\bA[ÇC]\b/.test(upper)) {
      el.acTok.value = "Aç";
      doldurulanlar.push("Aç");
    }

    const talimat = satirlar.find((s) => /YUTULUR|[İI][ÇC][İI]L[İI]R|[ÇC][İI][ĞG]NEMEDEN|SUYLA/i.test(s));
    if (talimat) {
      el.kullanimNot.value = talimat;
      doldurulanlar.push("Kullanım Notu");
    }

    if (bulunanBitis) {
      doldurulanlar.push(`Bitiş Tarihi (${formatTarih(bulunanBitis)})`);
    }

    if (el.ilacAd.value) {
      const fiyat = await hibritFiyatBul(el.ilacAd.value);
      if (fiyat !== null) {
        if (el.ilacFiyat) el.ilacFiyat.value = fiyat;
        doldurulanlar.push(`Fiyat (${formatFiyat(fiyat)})`);
      }
    }

    canliKontrolGuncelle();
    return doldurulanlar;
  }

  // --- BARKOD / GS1 İTS PARSER ---
  function barkodParserIleDoldur(hamKod) {
    const temiz = (hamKod || "").trim();
    const gs1Match = temiz.match(/^01(\d{14}).*?17(\d{6}).*?10([^\x1d]+)/);
    let gtin = "";
    let sktIso = "";

    if (gs1Match) {
      gtin = gs1Match[1].replace(/^0+/, "");
      sktIso = `20${gs1Match[2].slice(0, 2)}-${gs1Match[2].slice(2, 4)}-${gs1Match[2].slice(4, 6)}`;
    } else {
      const itsEslesme = temiz.match(/^010?(\d{13})/);
      gtin = itsEslesme ? itsEslesme[1] : temiz.replace(/\D/g, "");
    }

    const ref = referansIlaclar.find((r) => r.barkod && (norm(r.barkod) === norm(gtin)));
    if (ref) {
      el.ilacAd.value = ref.ad;
      if (ref.gunlukDoz) el.gunlukDoz.value = ref.gunlukDoz;
      if (ref.acTok) el.acTok.value = ref.acTok;
      if (ref.not) el.kullanimNot.value = ref.not;
      if (sktIso) {
        el.kullanimNot.value = (el.kullanimNot.value ? el.kullanimNot.value + " " : "") + `(SKT: ${formatTarih(sktIso)})`;
      }
      canliKontrolGuncelle();
      return true;
    }
    return false;
  }

  // --- CANLI OTOMATİK OKUMA DÖNGÜSÜ ---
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
              canliBarkodKapat();
              await ozelBilgi("Barkod/Karekod başarıyla okundu!", "Başarılı");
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
            await ozelBilgi(`Etiket okundu! Doldurulanlar: ${alanlar.join(", ")}`, "Başarılı");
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
    if (window.localStream) {
      window.localStream.getTracks().forEach((t) => t.stop());
      window.localStream = null;
    }
    if (el.barkodVideo) el.barkodVideo.srcObject = null;
    if (el.barkodKameraModal) el.barkodKameraModal.hidden = true;
  }

  async function canliBarkodBaslat() {
    if (!navigator.mediaDevices?.getUserMedia) {
      await ozelBilgi("Tarayıcınız kamera erişimini desteklemiyor.", "Kamera Hatası");
      return;
    }
    if (el.barkodKameraModal) el.barkodKameraModal.hidden = false;
    if (el.barkodKameraDurum) el.barkodKameraDurum.textContent = "Kamera başlatılıyor, etiket veya barkodu orta hizaya tutun...";

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      window.localStream = stream;
      if (el.barkodVideo) {
        el.barkodVideo.srcObject = stream;
        await el.barkodVideo.play();
      }
      isScanning = true;
      if (scanInterval) clearInterval(scanInterval);
      scanInterval = setInterval(canliOkumaDongusu, 2800);
    } catch (err) {
      canliBarkodKapat();
      await ozelBilgi("Kameraya erişilemedi. Tarayıcı izinlerini kontrol edin.", "Kamera Hatası");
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
        el.modalOnayBtn.removeEventListener("click", onOnay);
        if (el.modalIptalBtn) el.modalIptalBtn.removeEventListener("click", onIptal);
        resolve(sonuc);
      };
      const onOnay = () => kapat(true);
      const onIptal = () => kapat(false);

      el.modalOnayBtn.addEventListener("click", onOnay);
      if (el.modalIptalBtn) el.modalIptalBtn.addEventListener("click", onIptal);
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
    } catch {
      ilaclar = [];
    }
    const esik = Number(localStorage.getItem(STORAGE_KEY_THRESHOLD));
    kritikEsik = !Number.isNaN(esik) && esik >= 1 ? esik : 5;
    if (el.kritikEsikInput) el.kritikEsikInput.value = kritikEsik;
    try {
      const d = JSON.parse(localStorage.getItem(STORAGE_KEY_DOSE_LOG) || "{}");
      dozDurumu = d && typeof d === "object" ? d : {};
    } catch {
      dozDurumu = {};
    }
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
      el.ilacOneriListesi.innerHTML = referansIlaclar
        .map((i) => `<option value="${escapeHtml(i.ad)}">${escapeHtml(i.etkenMadde)}</option>`)
        .join("");
    }
  }

  async function ornekleriYukle() {
    if (referansIlaclar.length === 0) {
      await ozelBilgi("ilaclar.json yüklenemedi. Lütfen uygulamayı yerel sunucu ile açın.", "Hata");
      return;
    }
    const mevcutAdlar = new Set(ilaclar.map((i) => norm(i.ad)));
    let eklenen = 0;
    for (const ref of referansIlaclar) {
      if (!mevcutAdlar.has(norm(ref.ad))) {
        ilaclar.push({
          id: ref.id + "-" + Date.now() + Math.floor(Math.random() * 1000),
          ad: ref.ad,
          etkenMadde: ref.etkenMadde,
          toplamTablet: Number(ref.toplamTablet) || 20,
          gunlukDoz: Number(ref.gunlukDoz) || 1,
          saatler: Array.isArray(ref.saatler) && ref.saatler.length ? [...ref.saatler] : ["08:00"],
          acTok: ref.acTok || "Tok",
          fiyat: ref.fiyat ?? null,
          foto: "",
          skt: ref.skt || "",
          barkod: ref.barkod || "",
          not: ref.not || "",
          icilenSayi: 0,
          sonAlimZamani: null
        });
        eklenen++;
      }
    }
    kaydet();
    renderAll();
    tetikleTitresem(100);
    if (eklenen === 0) await ozelBilgi("Tüm örnek ilaçlar zaten listenizde mevcut.", "Bilgi");
    else await ozelBilgi(`${eklenen} örnek ilaç başarıyla eklendi.`, "Başarılı");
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
    const kutular = [];
    const eslesen = stokEslesmesiBul(ad, "");
    if (eslesen) {
      kutular.push(
        `<div class="alert alert-warning">
          <span><strong>Evde Mevcut:</strong> "${escapeHtml(eslesen.ad)}" ilacından evde şu an <strong>${eslesen.toplamTablet} tablet</strong> mevcut.</span>
        </div>`
      );
    }
    el.canliKontrolKutusu.innerHTML = kutular.join("");
  }

  function referansOtoDoldur() {
    if (!el.ilacAd) return;
    const nAd = norm(el.ilacAd.value);
    const ref = referansIlaclar.find((i) => norm(i.ad) === nAd);
    if (ref) {
      if (ref.gunlukDoz && el.gunlukDoz) el.gunlukDoz.value = ref.gunlukDoz;
      if (ref.acTok && el.acTok) el.acTok.value = ref.acTok;
      if (ref.not && el.kullanimNot && !el.kullanimNot.value) el.kullanimNot.value = ref.not;
    }
    canliKontrolGuncelle();
  }

  async function ilacEkle(e) {
    e.preventDefault();
    if (!el.ilacAd || !el.toplamTablet || !el.gunlukDoz) return;
    const ad = el.ilacAd.value.trim();
    if (!ad) {
      await ozelBilgi("Lütfen en azından ilaç adını girin veya kamerayla etiket taratın.", "Eksik Bilgi");
      return;
    }
    const toplamTablet = Math.max(0, Number(el.toplamTablet.value) || 20);
    const gunlukDoz = Math.max(1, Number(el.gunlukDoz.value) || 1);
    const acTok = el.acTok ? el.acTok.value : "Tok";
    const not = el.kullanimNot ? el.kullanimNot.value.trim() : "";
    const fiyat = await hibritFiyatBul(ad);

    const yeni = {
      id: "ilc-" + Date.now(),
      ad,
      etkenMadde: "",
      barkod: "",
      toplamTablet,
      gunlukDoz,
      saatler: dozSayisinaGoreSaatUret(gunlukDoz),
      acTok,
      fiyat,
      foto: "",
      skt: "",
      not,
      icilenSayi: 0,
      sonAlimZamani: null
    };
    ilaclar.unshift(yeni);
    kaydet();
    tetikleTitresem(120);
    el.ilacForm.reset();
    if (el.toplamTablet) el.toplamTablet.value = 20;
    if (el.gunlukDoz) el.gunlukDoz.value = 1;
    if (el.canliKontrolKutusu) el.canliKontrolKutusu.innerHTML = "";
    renderAll();
  }

  function ilaciAldim(id, dozAnahtari = null) {
    const ilac = ilaclar.find((i) => i.id === id);
    if (!ilac) return;
    if (ilac.toplamTablet > 0) ilac.toplamTablet -= 1;
    ilac.icilenSayi = (ilac.icilenSayi || 0) + 1;
    const simdi = new Date();
    const saatMetin = simdi.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
    const tarihMetin = simdi.toLocaleDateString("tr-TR");
    ilac.sonAlimZamani = `${tarihMetin} ${saatMetin}`;
    if (dozAnahtari) {
      const gun = bugunKey();
      if (!dozDurumu[gun]) dozDurumu[gun] = {};
      dozDurumu[gun][dozAnahtari] = {
        ...(dozDurumu[gun][dozAnahtari] || {}),
        alindi: true,
        alinanSaat: saatMetin
      };
    }
    tetikleTitresem(90);
    kaydet();
    renderAll();
  }

  function dozuErtele(dozAnahtari, dakikaEkle) {
    const gun = bugunKey();
    if (!dozDurumu[gun]) dozDurumu[gun] = {};
    const mevcut = dozDurumu[gun][dozAnahtari] || {};
    const simdi = new Date();
    const simdiDk = simdi.getHours() * 60 + simdi.getMinutes();
    const bazSaat = mevcut.ertelenenSaat || dozAnahtari.split("|")[1];
    const bazDk = saatToDakika(bazSaat);
    const baslangic = bazDk !== null && bazDk >= simdiDk ? bazDk : simdiDk;
    dozDurumu[gun][dozAnahtari] = {
      ...mevcut,
      ertelenenSaat: dakikaToSaat(baslangic + dakikaEkle),
      alindi: false
    };
    tetikleTitresem(50);
    kaydet();
    renderAll();
  }

  async function tumIlaclariKaldir() {
    if (ilaclar.length === 0) return await ozelBilgi("Kaldırılacak ilaç bulunmuyor.", "Liste Boş");
    const onay = await ozelOnay(
      `Tüm ilaçları (${ilaclar.length} adet) listeden kaldırmak istediğinize emin misiniz?`,
      "Tüm İlaçları Kaldır"
    );
    if (!onay) return;
    ilaclar = [];
    dozDurumu = {};
    kaydet();
    renderAll();
    tetikleTitresem(200);
  }

  async function ilacSil(id) {
    const ilac = ilaclar.find((i) => i.id === id);
    if (!ilac) return;
    const onay = await ozelOnay(`"${ilac.ad}" ilacını listeden silmek istediğinize emin misiniz?`, "İlacı Sil");
    if (!onay) return;
    ilaclar = ilaclar.filter((i) => i.id !== id);
    kaydet();
    renderAll();
    tetikleTitresem(100);
  }

  // --- RENDER ---
  function getBugunDozlari() {
    const gun = bugunKey();
    const kayitlar = dozDurumu[gun] || {};
    const simdi = new Date();
    const simdiDk = simdi.getHours() * 60 + simdi.getMinutes();
    const liste = [];
    for (const ilac of ilaclar) {
      for (const saat of ilac.saatler || []) {
        const anahtar = `${ilac.id}|${saat}`;
        const durum = kayitlar[anahtar] || {};
        const hedefSaat = durum.ertelenenSaat || saat;
        const hedefDk = saatToDakika(hedefSaat) ?? 0;
        const alindi = Boolean(durum.alindi);
        const kacirildi = !alindi && hedefDk < simdiDk;
        liste.push({ ilac, anahtar, planlananSaat: saat, hedefSaat, hedefDk, alindi, alinanSaat: durum.alinanSaat || null, kacirildi, ertelendi: Boolean(durum.ertelenenSaat) });
      }
    }
    liste.sort((a, b) => a.hedefDk - b.hedefDk);
    return liste;
  }

  function renderUstBilgiVeUyarilar(dozListesi) {
    const kritikSayi = ilaclar.filter((i) => i.toplamTablet <= kritikEsik).length;
    const sktUyariSayi = ilaclar.filter((i) => {
      const s = sktDurumu(i.skt).kod;
      return s === "yakin" || s === "gecmis";
    }).length;
    const kalanDozSayi = dozListesi.filter((d) => !d.alindi).length;
    if (el.statToplamIlac) el.statToplamIlac.textContent = ilaclar.length;
    if (el.statKritikStok) el.statKritikStok.textContent = kritikSayi;
    if (el.statSktUyari) el.statSktUyari.textContent = sktUyariSayi;
    if (el.statKalanDoz) el.statKalanDoz.textContent = kalanDozSayi;
    const uyarilar = [];
    for (const ilac of ilaclar) {
      if (ilac.toplamTablet <= kritikEsik) {
        uyarilar.push(`<div class="alert alert-warning"><span><strong>Kritik Stok:</strong> ${escapeHtml(ilac.ad)} için yalnızca <strong>${ilac.toplamTablet} tablet</strong> kaldı.</span></div>`);
      }
      const s = sktDurumu(ilac.skt);
      if (s.kod === "gecmis") {
        uyarilar.push(`<div class="alert alert-danger"><span><strong>SKT Geçmiş:</strong> ${escapeHtml(ilac.ad)} (${formatTarih(ilac.skt)}) kullanım süresini doldurmuş.</span></div>`);
      } else if (s.kod === "yakin") {
        uyarilar.push(`<div class="alert alert-warning"><span><strong>SKT Yaklaşıyor:</strong> ${escapeHtml(ilac.ad)} (${formatTarih(ilac.skt)}) — ${s.etiket}.</span></div>`);
      }
    }
    if (el.genelUyarilar) el.genelUyarilar.innerHTML = uyarilar.slice(0, 6).join("");
  }

  function renderHatirlatici(dozListesi) {
    if (!el.hatirlaticiListesi) return;
    if (dozListesi.length === 0) {
      el.hatirlaticiListesi.innerHTML = `<div class="empty-state">Bugün için planlanmış doz bulunmuyor.</div>`;
      return;
    }
    el.hatirlaticiListesi.innerHTML = dozListesi.map((d) => {
      const sinif = d.alindi ? "done" : d.kacirildi ? "missed" : "";
      const durumRozet = d.alindi
        ? `<span class="badge badge-green">Alındı${d.alinanSaat ? " • " + escapeHtml(d.alinanSaat) : ""}</span>`
        : d.kacirildi
        ? `<span class="badge badge-yellow">Gecikti</span>`
        : `<span class="badge badge-green">Planlı</span>`;
      const saatNotu = d.ertelendi ? `${d.hedefSaat} (ertelendi)` : d.hedefSaat;
      return `
        <div class="reminder-item ${sinif}">
          <div class="reminder-top">
            <div>
              <div class="reminder-title">${escapeHtml(d.ilac.ad)}</div>
              <div class="reminder-meta">${escapeHtml(saatNotu)} • ${escapeHtml(d.ilac.acTok)} karnına</div>
            </div>
            ${durumRozet}
          </div>
          ${
            d.alindi
              ? ""
              : `<div class="reminder-actions">
                  <button type="button" class="btn btn-primary btn-sm" data-action="take-dose" data-id="${escapeHtml(d.ilac.id)}" data-key="${escapeHtml(d.anahtar)}" ${d.ilac.toplamTablet <= 0 ? "disabled" : ""}>İlacı Aldım</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-action="snooze-dose" data-key="${escapeHtml(d.anahtar)}" data-min="30">+30 dk Ertele</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-action="snooze-dose" data-key="${escapeHtml(d.anahtar)}" data-min="120">+2 Saat Kaydır</button>
                </div>`
          }
        </div>`;
    }).join("");
  }

  function renderTablo() {
    if (!el.ilacTabloGovde || !el.bosListeMesaj) return;
    const arama = el.aramaInput ? norm(el.aramaInput.value) : "";
    const filtre = el.filtreSelect ? el.filtreSelect.value : "tumu";
    const filtrelenmis = ilaclar.filter((i) => {
      const aramaUyuyor = !arama || norm(i.ad).includes(arama);
      if (!aramaUyuyor) return false;
      if (filtre === "kritik") return i.toplamTablet <= kritikEsik;
      return true;
    });
    el.bosListeMesaj.hidden = filtrelenmis.length > 0;
    el.ilacTabloGovde.innerHTML = filtrelenmis.map((i) => {
      const stokKritik = i.toplamTablet <= kritikEsik;
      return `
        <tr>
          <td><div class="med-name">${escapeHtml(i.ad)}</div></td>
          <td><span class="price-text">${escapeHtml(formatFiyat(i.fiyat))}</span></td>
          <td><strong>${i.toplamTablet}</strong> tablet${stokKritik ? `<br /><span class="badge badge-red">Kritik Stok</span>` : ""}</td>
          <td><div>Günde ${i.gunlukDoz}x</div>${i.not ? `<div class="med-sub">${escapeHtml(i.not)}</div>` : ""}</td>
          <td>${escapeHtml(i.acTok)}</td>
          <td><div>İçilen: <strong>${i.icilenSayi || 0}</strong></div><div class="med-sub">Son: ${escapeHtml(i.sonAlimZamani || "-")}</div></td>
          <td class="no-print">
            <div class="action-cell">
              <button type="button" class="btn btn-primary btn-sm" data-action="take" data-id="${escapeHtml(i.id)}" ${i.toplamTablet <= 0 ? "disabled" : ""}>İlacı Aldım</button>
              <button type="button" class="btn btn-secondary btn-sm" data-action="more" data-id="${escapeHtml(i.id)}">Detay</button>
              <button type="button" class="btn btn-danger-ghost" data-action="delete" data-id="${escapeHtml(i.id)}">Sil</button>
            </div>
          </td>
        </tr>`;
    }).join("");
  }

  function renderAll() {
    const simdi = new Date();
    const tarihMetni = simdi.toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
    if (el.bugunTarihMetin) el.bugunTarihMetin.textContent = tarihMetni;
    if (el.raporTarihi) {
      el.raporTarihi.textContent = `${tarihMetni} ${simdi.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}`;
    }
    const dozListesi = getBugunDozlari();
    renderUstBilgiVeUyarilar(dozListesi);
    renderHatirlatici(dozListesi);
    renderTablo();
    canliKontrolGuncelle();
  }

  function detayModalAc(id) {
    const ilac = ilaclar.find((i) => i.id === id);
    if (!ilac || !el.detayModal) return;
    aktifDetayId = id;
    if (el.detayBaslik) el.detayBaslik.textContent = ilac.ad;
    if (el.detayBilgiler) {
      el.detayBilgiler.innerHTML = `
        <div class="detail-item"><div class="detail-label">Fiyat</div><div class="detail-val price-text">${escapeHtml(formatFiyat(ilac.fiyat))}</div></div>
        <div class="detail-item"><div class="detail-label">Kalan Stok</div><div class="detail-val">${ilac.toplamTablet} tablet</div></div>
        <div class="detail-item"><div class="detail-label">Günlük Doz</div><div class="detail-val">Günde ${ilac.gunlukDoz}x</div></div>
        <div class="detail-item"><div class="detail-label">Aç / Tok</div><div class="detail-val">${escapeHtml(ilac.acTok)}</div></div>
        <div class="detail-item"><div class="detail-label">Toplam İçilen</div><div class="detail-val">${ilac.icilenSayi || 0}</div></div>
        <div class="detail-item"><div class="detail-label">Son Alım</div><div class="detail-val">${escapeHtml(ilac.sonAlimZamani || "-")}</div></div>
        ${
          ilac.not
            ? `<div class="detail-item detail-item-full"><div class="detail-label">Kullanım Rutini / Not</div><div class="detail-val">${escapeHtml(ilac.not)}</div></div>`
            : ""
        }`;
    }
    el.detayModal.hidden = false;
  }

  function detayModalKapat() {
    if (el.detayModal) el.detayModal.hidden = true;
    aktifDetayId = null;
  }

  function bindEvents() {
    if (el.ilacForm) el.ilacForm.addEventListener("submit", ilacEkle);
    if (el.ilacAd) {
      el.ilacAd.addEventListener("input", canliKontrolGuncelle);
      el.ilacAd.addEventListener("change", referansOtoDoldur);
    }
    if (el.btnFormTemizle) {
      el.btnFormTemizle.addEventListener("click", () => {
        el.ilacForm.reset();
        if (el.toplamTablet) el.toplamTablet.value = 20;
        if (el.gunlukDoz) el.gunlukDoz.value = 1;
        if (el.canliKontrolKutusu) el.canliKontrolKutusu.innerHTML = "";
      });
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (el.ozelModal && !el.ozelModal.hidden) { el.ozelModal.hidden = true; e.preventDefault(); }
        if (el.detayModal && !el.detayModal.hidden) { detayModalKapat(); e.preventDefault(); }
        if (el.barkodKameraModal && !el.barkodKameraModal.hidden) { canliBarkodKapat(); e.preventDefault(); }
        return;
      }
      if (e.key === "s" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (el.ilacForm) ilacEkle(e);
      }
    });

    if (el.detayKapatBtn) el.detayKapatBtn.addEventListener("click", detayModalKapat);
    if (el.detayModal) el.detayModal.addEventListener("click", (e) => { if (e.target === el.detayModal) detayModalKapat(); });
    if (el.kritikEsikInput) {
      el.kritikEsikInput.addEventListener("change", () => {
        const val = Number(el.kritikEsikInput.value);
        kritikEsik = !Number.isNaN(val) && val >= 1 ? val : 5;
        el.kritikEsikInput.value = kritikEsik;
        kaydet();
        renderAll();
      });
    }
    if (el.btnOrnekYukle) el.btnOrnekYukle.addEventListener("click", ornekleriYukle);
    if (el.btnRaporYazdir) el.btnRaporYazdir.addEventListener("click", () => window.print());
    if (el.btnTumunuSil) el.btnTumunuSil.addEventListener("click", tumIlaclariKaldir);
    if (el.aramaInput) el.aramaInput.addEventListener("input", renderTablo);
    if (el.filtreSelect) el.filtreSelect.addEventListener("change", renderTablo);
    if (el.btnCanliBarkod) el.btnCanliBarkod.addEventListener("click", canliBarkodBaslat);
    if (el.barkodKameraKapatBtn) el.barkodKameraKapatBtn.addEventListener("click", canliBarkodKapat);
    if (el.barkodKameraModal) {
      el.barkodKameraModal.addEventListener("click", (e) => { if (e.target === el.barkodKameraModal) canliBarkodKapat(); });
    }

    if (el.etiketFotoInput) {
      el.etiketFotoInput.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        if (typeof Tesseract === "undefined") return await ozelBilgi("Tesseract OCR kütüphanesi yüklenemedi.", "Hata");
        if (el.ocrDurum) { el.ocrDurum.hidden = false; el.ocrDurum.textContent = "Etiket okunuyor..."; }
        try {
          const sonuc = await Tesseract.recognize(file, "tur");
          const metin = (sonuc && sonuc.data && sonuc.data.text ? sonuc.data.text : "").trim();
          if (metin) {
            const alanlar = await ocrMetniniFormaAktar(metin);
            if (el.ocrDurum) el.ocrDurum.textContent = `Doldurulanlar: ${alanlar.join(", ")}`;
            tetikleTitresem(120);
          } else if (el.ocrDurum) {
            el.ocrDurum.textContent = "Metin okunamadı.";
          }
        } catch (err) {
          if (el.ocrDurum) el.ocrDurum.textContent = "Tarama hatası.";
        } finally {
          el.etiketFotoInput.value = "";
        }
      });
    }

    if (el.ilacTabloGovde) {
      el.ilacTabloGovde.addEventListener("click", (e) => {
        const btn = e.target.closest("button[data-action]");
        if (!btn) return;
        const action = btn.dataset.action;
        const id = btn.dataset.id;
        if (action === "take") ilaciAldim(id);
        if (action === "more") detayModalAc(id);
        if (action === "delete") ilacSil(id);
      });
    }
    if (el.hatirlaticiListesi) {
      el.hatirlaticiListesi.addEventListener("click", (e) => {
        const btn = e.target.closest("button[data-action]");
        if (!btn) return;
        const action = btn.dataset.action;
        if (action === "take-dose") ilaciAldim(btn.dataset.id, btn.dataset.key);
        else if (action === "snooze-dose") dozuErtele(btn.dataset.key, Number(btn.dataset.min) || 30);
      });
    }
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
