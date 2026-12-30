(() => {
  "use strict";

  const STORAGE_KEY_MEDS = "ev_ilac_takip_ilaclar_v1";
  const STORAGE_KEY_THRESHOLD = "ev_ilac_takip_kritik_esik_v1";
  const STORAGE_KEY_DOSE_LOG = "ev_ilac_takip_doz_kaydi_v1";
  const STORAGE_KEY_THEME = "ev_ilac_takip_tema_v1";
  const FIYAT_API_URL = ""; // Cloudflare Worker URL'nizi buraya yapıştırın (örn: https://ilac-fiyat.kullanici.workers.dev)

  let referansIlaclar = [];
  let etkilesimKurallari = [];
  let ilaclar = [];
  let kritikEsik = 5;
  let dozDurumu = {}; // { "YYYY-MM-DD": { "id|08:00": { alindi: true, ertelenenSaat: "08:30" } } }

  // DOM Elemanları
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
    ilacFiyat: document.getElementById("ilacFiyat"),
    btnWebFiyatAra: document.getElementById("btnWebFiyatAra"),
    ilacFotoInput: document.getElementById("ilacFotoInput"),
    btnWebFotoAra: document.getElementById("btnWebFotoAra"),
    ilacFotoUrl: document.getElementById("ilacFotoUrl"),
    ilacFotoAd: document.getElementById("ilacFotoAd"),
    ilacFotoTemizle: document.getElementById("ilacFotoTemizle"),
    ilacFotoOnizleme: document.getElementById("ilacFotoOnizleme"),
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
    detayBilgiler: document.getElementById("detayBilgiler")
  };

  let secilenFotoDataUrl = "";
  let aktifDetayId = null;
  let canliBarkodReader = null;

  let installPromptEvent = null;

  function temaUygula(tema) {
    const isLight = tema === "light";
    document.documentElement.dataset.theme = isLight ? "light" : "dark";
    if (el.themeToggle) {
      el.themeToggle.setAttribute("aria-label", isLight ? "Koyu tema" : "Açık tema");
      el.themeToggle.title = isLight ? "Koyu temaya geç" : "Açık temaya geç";
      el.themeToggleText.textContent = isLight ? "Karanlık" : "Aydınlık";
    }
  }

  function temaBaslat() {
    let kayitliTema = localStorage.getItem(STORAGE_KEY_THEME);
    if (!kayitliTema) {
      kayitliTema = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    temaUygula(kayitliTema);

    el.themeToggle.addEventListener("click", () => {
      const yeniTema = document.documentElement.dataset.theme === "light" ? "dark" : "light";
      localStorage.setItem(STORAGE_KEY_THEME, yeniTema);
      temaUygula(yeniTema);
    });
  }

  function mobilKurulumBaslat() {
    const buton = document.createElement("button");
    buton.type = "button";
    buton.id = "mobileInstall";
    buton.className = "mobile-install";
    buton.textContent = "Telefonuma Yükle";
    buton.hidden = true;
    document.querySelector(".header-actions")?.appendChild(buton);

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      installPromptEvent = event;
      buton.hidden = false;
    });

    buton.addEventListener("click", async () => {
      if (!installPromptEvent) return;
      installPromptEvent.prompt();
      await installPromptEvent.userChoice;
      installPromptEvent = null;
      buton.hidden = true;
    });

    window.addEventListener("appinstalled", () => {
      buton.hidden = true;
      installPromptEvent = null;
    });
  }

  function serviceWorkerKaydet() {
    if (!("serviceWorker" in navigator)) return;
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch((error) => {
        console.warn("Service worker kaydedilemedi:", error);
      });
    });
  }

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

  function parseSaatler(raw) {
    return (raw || "")
      .split(",")
      .map((s) => s.trim())
      .filter((s) => saatToDakika(s) !== null);
  }

  function sktDurumu(sktStr) {
    if (!sktStr) return { kod: "bilinmiyor", gun: null, etiket: "Belirsiz" };
    const bugun = new Date();
    bugun.setHours(0, 0, 0, 0);
    const hedef = new Date(sktStr + "T00:00:00");
    const farkGun = Math.ceil((hedef - bugun) / (1000 * 60 * 60 * 24));

    if (farkGun < 0) {
      return { kod: "gecmis", gun: farkGun, etiket: `SKT Geçmiş (${Math.abs(farkGun)} gün)` };
    }
    if (farkGun <= 30) {
      return { kod: "yakin", gun: farkGun, etiket: `${farkGun} gün kaldı` };
    }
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
    if (fiyat === null || fiyat === undefined || fiyat === "" || Number.isNaN(Number(fiyat))) {
      return "-";
    }
    return Number(fiyat).toLocaleString("tr-TR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }) + " ₺";
  }

  function dosyayiDataUrlYap(file, maxBoyut = 800, kalite = 0.72) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Dosya okunamadı"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve(String(reader.result || ""));
        img.onload = () => {
          const oran = Math.min(1, maxBoyut / Math.max(img.width, img.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(img.width * oran);
          canvas.height = Math.round(img.height * oran);
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", kalite));
        };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
  }

  function formFotoTemizle() {
    secilenFotoDataUrl = "";
    el.ilacFotoInput.value = "";
    el.ilacFotoUrl.value = "";
    el.ilacFotoAd.textContent = "Seçilmedi";
    el.ilacFotoTemizle.hidden = true;
    el.ilacFotoOnizleme.hidden = true;
    el.ilacFotoOnizleme.removeAttribute("src");
  }

  function detayModalAc(id) {
    const ilac = ilaclar.find((i) => i.id === id);
    if (!ilac) return;
    aktifDetayId = id;
    el.detayBaslik.textContent = ilac.ad;

    if (ilac.foto) {
      el.detayFoto.src = ilac.foto;
      el.detayFoto.hidden = false;
      el.detayFotoBos.hidden = true;
      el.detayFotoSilBtn.hidden = false;
    } else {
      el.detayFoto.removeAttribute("src");
      el.detayFoto.hidden = true;
      el.detayFotoBos.hidden = false;
      el.detayFotoSilBtn.hidden = true;
    }

    el.detayBilgiler.innerHTML = `
      <div class="detail-item">
        <div class="detail-label">Fiyat</div>
        <div class="detail-val price-text">${escapeHtml(formatFiyat(ilac.fiyat))}</div>
      </div>
      <div class="detail-item">
        <div class="detail-label">Kalan Stok</div>
        <div class="detail-val">${ilac.toplamTablet} tablet</div>
      </div>
      <div class="detail-item">
        <div class="detail-label">Günlük Doz</div>
        <div class="detail-val">Günde ${ilac.gunlukDoz}x</div>
      </div>
      <div class="detail-item">
        <div class="detail-label">Aç / Tok</div>
        <div class="detail-val">${escapeHtml(ilac.acTok)}</div>
      </div>
      <div class="detail-item">
        <div class="detail-label">Toplam İçilen</div>
        <div class="detail-val">${ilac.icilenSayi || 0}</div>
      </div>
      <div class="detail-item">
        <div class="detail-label">Son Alım</div>
        <div class="detail-val">${escapeHtml(ilac.sonAlimZamani || "-")}</div>
      </div>
      ${
        ilac.not
          ? `<div class="detail-item detail-item-full">
              <div class="detail-label">Kullanım Rutini / Not</div>
              <div class="detail-val">${escapeHtml(ilac.not)}</div>
            </div>`
          : ""
      }
    `;

    el.detayModal.hidden = false;
  }

  function detayModalKapat() {
    el.detayModal.hidden = true;
    aktifDetayId = null;
    el.detayFotoInput.value = "";
  }

  // Veri Saklama / Yükleme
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
    el.kritikEsikInput.value = kritikEsik;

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
      console.warn("ilaclar.json yüklenemedi (Live Server kullanmanız önerilir):", err);
      referansIlaclar = [];
      etkilesimKurallari = [];
    }

    // Datalist önerilerini doldur
    el.ilacOneriListesi.innerHTML = referansIlaclar
      .map((i) => `<option value="${escapeHtml(i.ad)}">${escapeHtml(i.etkenMadde)}</option>`)
      .join("");
  }

  function ornekleriYukle() {
    if (referansIlaclar.length === 0) {
      alert("ilaclar.json yüklenemedi. Lütfen uygulamayı VS Code Live Server ile açın.");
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
          toplamTablet: Number(ref.toplamTablet) || 0,
          gunlukDoz: Number(ref.gunlukDoz) || 1,
          saatler: Array.isArray(ref.saatler) && ref.saatler.length ? [...ref.saatler] : ["08:00"],
          acTok: ref.acTok || "Tok",
          fiyat: ref.fiyat ?? null,
          foto: ref.foto || "",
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

    if (eklenen === 0) {
      alert("Tüm örnek ilaçlar zaten listenizde mevcut.");
    }
  }

  // Kural Tabanlı Stok & Etken Madde Etkileşimi Kontrolü
  function stokEslesmesiBul(ad, barkod) {
    const nAd = norm(ad);
    const nBarkod = norm(barkod);
    if (!nAd && !nBarkod) return null;

    return (
      ilaclar.find(
        (i) =>
          (nBarkod && i.barkod && norm(i.barkod) === nBarkod) ||
          (nAd && norm(i.ad) === nAd)
      ) || null
    );
  }

  function etkilesimleriBul(yeniEtkenMadde) {
    const nYeni = norm(yeniEtkenMadde);
    if (!nYeni) return [];

    const uyarilar = [];
    for (const mevcut of ilaclar) {
      const nMevcut = norm(mevcut.etkenMadde);
      if (!nMevcut) continue;

      // Kural 1: Aynı etken madde çakışması
      if (nMevcut === nYeni) {
        uyarilar.push({
          seviye: "yuksek",
          mesaj: `Etken madde çakışması! Aktif ilacınız "${mevcut.ad}" ile aynı etken maddeye (${mevcut.etkenMadde}) sahip.`
        });
        continue;
      }

      // Kural 2: ilaclar.json içindeki çapraz etkileşim kuralları
      for (const kural of etkilesimKurallari) {
        const e1 = norm(kural.etken1);
        const e2 = norm(kural.etken2);
        const eslesiyor =
          (nYeni === e1 && nMevcut === e2) ||
          (nYeni === e2 && nMevcut === e1);

        if (eslesiyor) {
          uyarilar.push({
            seviye: kural.seviye || "yuksek",
            mesaj: `"${mevcut.ad}" (${mevcut.etkenMadde}) ile etkileşim: ${kural.mesaj}`
          });
        }
      }
    }
    return uyarilar;
  }

  function canliKontrolGuncelle() {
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

  // Referans ilaç seçildiğinde formu otomatik doldur
  function referansOtoDoldur() {
    const nAd = norm(el.ilacAd.value);
    const ref = referansIlaclar.find((i) => norm(i.ad) === nAd);
    if (ref) {
      if (ref.gunlukDoz) el.gunlukDoz.value = ref.gunlukDoz;
      if (ref.acTok) el.acTok.value = ref.acTok;
      if (ref.fiyat !== undefined && ref.fiyat !== null) el.ilacFiyat.value = ref.fiyat;
      if (ref.not && !el.kullanimNot.value) el.kullanimNot.value = ref.not;
    }
    canliKontrolGuncelle();
  }

  // İşlemler
  function ilacEkle(e) {
    e.preventDefault();
    const ad = el.ilacAd.value.trim();
    const toplamTablet = Math.max(0, Number(el.toplamTablet.value) || 0);
    const gunlukDoz = Math.max(1, Number(el.gunlukDoz.value) || 1);
    const acTok = el.acTok.value;
    const fiyatHam = el.ilacFiyat.value.trim();
    const fiyat = fiyatHam === "" ? null : Math.max(0, Number(fiyatHam) || 0);
    const not = el.kullanimNot.value.trim();

    if (!ad) {
      ozelBilgi("Lütfen en azından ilaç adını girin.", "Eksik Bilgi");
      return;
    }

    const yeni = {
      id: "ilc-" + Date.now(),
      ad,
      etkenMadde: "",
      barkod: "",
      toplamTablet,
      gunlukDoz,
      saatler: ["08:00"],
      acTok,
      fiyat,
      foto: secilenFotoDataUrl || "",
      skt: "",
      not,
      icilenSayi: 0,
      sonAlimZamani: null
    };

    ilaclar.unshift(yeni);
    kaydet();
    el.ilacForm.reset();
    el.toplamTablet.value = 20;
    el.gunlukDoz.value = 1;
    formFotoTemizle();
    el.canliKontrolKutusu.innerHTML = "";
    renderAll();
  }

  function ilaciAldim(id, dozAnahtari = null) {
    const ilac = ilaclar.find((i) => i.id === id);
    if (!ilac) return;

    if (ilac.toplamTablet > 0) {
      ilac.toplamTablet -= 1;
    }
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

    kaydet();
    renderAll();
  }

  function ozelModalAc({ baslik = "Bilgi", mesaj = "", onayMetni = "Tamam", iptalGoster = false, tehlikeli = false }) {
    return new Promise((resolve) => {
      el.modalBaslik.textContent = baslik;
      el.modalMesaj.textContent = mesaj;
      el.modalOnayBtn.textContent = onayMetni;
      el.modalOnayBtn.className = tehlikeli ? "btn btn-danger" : "btn btn-primary";
      el.modalIptalBtn.hidden = !iptalGoster;
      el.ozelModal.hidden = false;

      const kapat = (sonuc) => {
        el.ozelModal.hidden = true;
        el.modalOnayBtn.removeEventListener("click", onOnay);
        el.modalIptalBtn.removeEventListener("click", onIptal);
        el.ozelModal.removeEventListener("click", onBackdrop);
        resolve(sonuc);
      };

      const onOnay = () => kapat(true);
      const onIptal = () => kapat(false);
      const onBackdrop = (e) => {
        if (e.target === el.ozelModal) kapat(false);
      };

      el.modalOnayBtn.addEventListener("click", onOnay);
      el.modalIptalBtn.addEventListener("click", onIptal);
      el.ozelModal.addEventListener("click", onBackdrop);
    });
  }

  function ozelOnay(mesaj, baslik = "Onay Gerekli", onayMetni = "Evet, Sil", tehlikeli = true) {
    return ozelModalAc({ baslik, mesaj, onayMetni, iptalGoster: true, tehlikeli });
  }

  function ozelBilgi(mesaj, baslik = "Bilgi") {
    return ozelModalAc({ baslik, mesaj, onayMetni: "Tamam", iptalGoster: false, tehlikeli: false });
  }

  async function tumIlaclariKaldir() {
    if (ilaclar.length === 0) {
      await ozelBilgi("Kaldırılacak ilaç bulunmuyor.", "Liste Boş");
      return;
    }
    const onay = await ozelOnay(
      `Tüm ilaçları (${ilaclar.length} adet) kullanımdan kaldırmak ve listeyi temizlemek istediğinize emin misiniz?`,
      "Tüm İlaçları Kaldır",
      "Tümünü Kaldır",
      true
    );
    if (!onay) return;
    ilaclar = [];
    dozDurumu = {};
    kaydet();
    renderAll();
  }

  async function ilacSil(id) {
    const ilac = ilaclar.find((i) => i.id === id);
    if (!ilac) return;
    const onay = await ozelOnay(
      `"${ilac.ad}" ilacını listeden silmek istediğinize emin misiniz?`,
      "İlacı Sil",
      "Sil",
      true
    );
    if (!onay) return;
    ilaclar = ilaclar.filter((i) => i.id !== id);
    kaydet();
    renderAll();
  }

  // Render Fonksiyonları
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

        liste.push({
          ilac,
          anahtar,
          planlananSaat: saat,
          hedefSaat,
          hedefDk,
          alindi,
          alinanSaat: durum.alinanSaat || null,
          kacirildi,
          ertelendi: Boolean(durum.ertelenenSaat)
        });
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

    el.statToplamIlac.textContent = ilaclar.length;
    el.statKritikStok.textContent = kritikSayi;
    el.statSktUyari.textContent = sktUyariSayi;
    el.statKalanDoz.textContent = kalanDozSayi;

    const uyarilar = [];
    for (const ilac of ilaclar) {
      if (ilac.toplamTablet <= kritikEsik) {
        uyarilar.push(
          `<div class="alert alert-warning">
            <span><strong>Kritik Stok:</strong> ${escapeHtml(ilac.ad)} için yalnızca <strong>${ilac.toplamTablet} tablet</strong> kaldı.</span>
          </div>`
        );
      }
      const s = sktDurumu(ilac.skt);
      if (s.kod === "gecmis") {
        uyarilar.push(
          `<div class="alert alert-danger">
            <span><strong>SKT Geçmiş:</strong> ${escapeHtml(ilac.ad)} (${formatTarih(ilac.skt)}) kullanım süresini doldurmuş.</span>
          </div>`
        );
      } else if (s.kod === "yakin") {
        uyarilar.push(
          `<div class="alert alert-warning">
            <span><strong>SKT Yaklaşıyor:</strong> ${escapeHtml(ilac.ad)} (${formatTarih(ilac.skt)}) — ${s.etiket}.</span>
          </div>`
        );
      }
    }

    el.genelUyarilar.innerHTML = uyarilar.slice(0, 6).join("");
  }

  function renderHatirlatici(dozListesi) {
    if (dozListesi.length === 0) {
      el.hatirlaticiListesi.innerHTML =
        `<div class="empty-state">Bugün için planlanmış doz bulunmuyor.</div>`;
      return;
    }

    el.hatirlaticiListesi.innerHTML = dozListesi
      .map((d) => {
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
          </div>
        `;
      })
      .join("");
  }

  function renderTablo() {
    const arama = norm(el.aramaInput.value);
    const filtre = el.filtreSelect.value;

    const filtrelenmis = ilaclar.filter((i) => {
      const aramaUyuyor =
        !arama ||
        norm(i.ad).includes(arama);

      if (!aramaUyuyor) return false;
      if (filtre === "kritik") return i.toplamTablet <= kritikEsik;
      return true;
    });

    el.bosListeMesaj.hidden = filtrelenmis.length > 0;

    el.ilacTabloGovde.innerHTML = filtrelenmis
      .map((i) => {
        const stokKritik = i.toplamTablet <= kritikEsik;

        return `
          <tr>
            <td>
              <div class="med-name">${escapeHtml(i.ad)}</div>
            </td>
            <td>
              <span class="price-text">${escapeHtml(formatFiyat(i.fiyat))}</span>
            </td>
            <td>
              <strong>${i.toplamTablet}</strong> tablet
              ${stokKritik ? `<br /><span class="badge badge-red">Kritik Stok</span>` : ""}
            </td>
            <td>
              <div>Günde ${i.gunlukDoz}x</div>
              ${i.not ? `<div class="med-sub">${escapeHtml(i.not)}</div>` : ""}
            </td>
            <td>${escapeHtml(i.acTok)}</td>
            <td>
              <div>İçilen: <strong>${i.icilenSayi || 0}</strong></div>
              <div class="med-sub">Son: ${escapeHtml(i.sonAlimZamani || "-")}</div>
            </td>
            <td class="no-print">
              <div class="action-cell">
                <button type="button" class="btn btn-primary btn-sm" data-action="take" data-id="${escapeHtml(i.id)}" ${i.toplamTablet <= 0 ? "disabled" : ""}>İlacı Aldım</button>
                <button type="button" class="btn btn-secondary btn-sm" data-action="more" data-id="${escapeHtml(i.id)}">Daha Fazla</button>
                <button type="button" class="btn btn-danger-ghost" data-action="delete" data-id="${escapeHtml(i.id)}">Sil</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  function renderAll() {
    const simdi = new Date();
    const tarihMetni = simdi.toLocaleDateString("tr-TR", {
      day: "numeric",
      month: "long",
      year: "numeric"
    });
    el.bugunTarihMetin.textContent = tarihMetni;
    el.raporTarihi.textContent = `${tarihMetni} ${simdi.toLocaleTimeString("tr-TR", {
      hour: "2-digit",
      minute: "2-digit"
    })}`;

    const dozListesi = getBugunDozlari();
    renderUstBilgiVeUyarilar(dozListesi);
    renderHatirlatici(dozListesi);
    renderTablo();
    canliKontrolGuncelle();
  }

  // Etiket Fotoğrafı Tarama (Tesseract.js - Ücretsiz/Açık Kaynak OCR)
  function tarihToIso(dmy) {
    const m = (dmy || "").match(/(\d{2})[./-](\d{2})[./-](\d{4})/);
    if (!m) return "";
    return `${m[3]}-${m[2]}-${m[1]}`;
  }

  function ocrMetniniFormaAktar(hamMetin) {
    const upper = hamMetin.toLocaleUpperCase("tr-TR");
    const temiz = norm(hamMetin);
    const sade = temiz.replace(/[^a-z0-9ğüşöçı]/g, "");
    const doldurulanlar = [];

    // 1. Tarihleri bul (Veriliş & Bitiş)
    const tumTarihler = hamMetin.match(/\b(\d{2})[./-](\d{2})[./-](\d{4})\b/g) || [];
    const bitisEslesme = hamMetin.match(/B[iıIİ]t[iıIİ][sşSŞ]\s*Tarih[iıIİ]?\s*[:.]?\s*(\d{2}[./-]\d{2}[./-]\d{4})/i);

    let bitisIso = "";
    if (bitisEslesme) {
      bitisIso = tarihToIso(bitisEslesme[1]);
    } else if (tumTarihler.length >= 2) {
      bitisIso = tarihToIso(tumTarihler[1]);
    } else if (tumTarihler.length === 1) {
      bitisIso = tarihToIso(tumTarihler[0]);
    }

    // 2. Sabah / Öğle / Akşam bilgisinden günlük doz tahmini
    const bulunanSaatler = [];
    if (/SABAH/.test(upper)) bulunanSaatler.push("08:00");
    if (/ÖĞLE|OGLE/.test(upper)) bulunanSaatler.push("13:00");
    if (/AKŞAM|AKSAM/.test(upper)) bulunanSaatler.push("20:00");

    if (bulunanSaatler.length > 0) {
      el.gunlukDoz.value = bulunanSaatler.length;
      doldurulanlar.push("Günlük Doz");
    }

    // 3. Aç / Tok bilgisi
    if (/YEMEKTEN\s*(HEMEN\s*)?SONRA|\bTOK\b/.test(upper)) {
      el.acTok.value = "Tok";
      doldurulanlar.push("Aç/Tok");
    } else if (/YEMEKTEN\s*ÖNCE|YEMEKTEN\s*ONCE|AÇ\s*KARNINA|\bAÇ\b/.test(upper)) {
      el.acTok.value = "Aç";
      doldurulanlar.push("Aç/Tok");
    }

    // 3b. Fotoğrafta kullanım rutini / talimat satırları varsa ekle
    const rutinSatirlari = hamMetin
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) =>
        /(SABAH|ÖĞLE|OGLE|AKŞAM|AKSAM|GÜNDE|GUNDE|TANE|TABLET|YEMEKTEN|SUYLA|YUTULUR|İÇİLİR|ICILIR|UYARI|TOK|AÇ\s*KARNINA)/i.test(s)
      );
    if (rutinSatirlari.length > 0) {
      el.kullanimNot.value = rutinSatirlari.join(" ");
      doldurulanlar.push("Kullanım Rutini");
    }

    // 4. ilaclar.json veritabanından esnek eşleştirme (tire/boşluk duyarsız)
    let eslesenRef = null;
    for (const ref of referansIlaclar) {
      const ilkKelime = norm(ref.ad).split(/\s+/)[0];
      const ilkKelimeSade = ilkKelime.replace(/[^a-z0-9ğüşöçı]/g, "");
      if (
        (ilkKelime.length >= 4 && temiz.includes(ilkKelime)) ||
        (ilkKelimeSade.length >= 5 && sade.includes(ilkKelimeSade))
      ) {
        eslesenRef = ref;
        break;
      }
    }

    if (eslesenRef) {
      el.ilacAd.value = eslesenRef.ad;
      if (eslesenRef.toplamTablet) el.toplamTablet.value = eslesenRef.toplamTablet;
      if (eslesenRef.fiyat !== undefined && eslesenRef.fiyat !== null) {
        el.ilacFiyat.value = eslesenRef.fiyat;
        doldurulanlar.push("Fiyat");
      }
      if (eslesenRef.not) el.kullanimNot.value = eslesenRef.not;
      doldurulanlar.push("İlaç Adı", "Tablet");
    } else {
      // Veritabanında yoksa etiketten ilaç adını tahmin et (mg/mcg/gr içeren satır)
      const satirlar = hamMetin
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 3);
      const dozSatiri = satirlar.find((s) => /\b\d+\s*(mg|mcg|gr|g|ml)\b/i.test(s));
      if (dozSatiri) {
        el.ilacAd.value = dozSatiri
          .replace(/B[iıIİ]t[iıIİ][sşSŞ].*$/i, "")
          .replace(/\s+/g, " ")
          .trim();
        doldurulanlar.push("İlaç Adı");
      }

      // Etikette tablet sayısı geçiyorsa al, yoksa tarih farkından hesapla
      const tabletEslesme = hamMetin.match(/\b(\d{1,3})\s*(tablet|tb|kapsül|kapsul)\b/i);
      if (tabletEslesme) {
        el.toplamTablet.value = Number(tabletEslesme[1]);
        doldurulanlar.push("Tablet");
      } else if (tumTarihler.length >= 2 && bulunanSaatler.length > 0) {
        const t1 = new Date(tarihToIso(tumTarihler[0]) + "T00:00:00");
        const t2 = new Date(bitisIso + "T00:00:00");
        const gun = Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
        if (gun >= 1 && gun <= 90) {
          el.toplamTablet.value = gun * bulunanSaatler.length;
          doldurulanlar.push("Tablet (hesaplandı)");
        }
      }
    }

    canliKontrolGuncelle();
    return doldurulanlar;
  }

  async function etiketFotoTara(file) {
    if (!file) return;
    if (typeof Tesseract === "undefined") {
      el.ocrDurum.hidden = false;
      el.ocrDurum.classList.add("error");
      el.ocrDurum.textContent = "OCR kütüphanesi yüklenemedi. İnternet bağlantınızı kontrol edip sayfayı yenileyin.";
      return;
    }

    el.ocrDurum.hidden = false;
    el.ocrDurum.classList.remove("error");
    el.ocrDurum.textContent = "Fotoğraf okunuyor, lütfen bekleyin...";
    el.ocrMetinOnizleme.hidden = true;

    try {
      const sonuc = await Tesseract.recognize(file, "tur", {
        logger: (m) => {
          if (m.status === "recognizing text" && typeof m.progress === "number") {
            el.ocrDurum.textContent = `Etiket taranıyor... %${Math.round(m.progress * 100)}`;
          }
        }
      });

      const metin = (sonuc && sonuc.data && sonuc.data.text ? sonuc.data.text : "").trim();
      el.ocrMetinOnizleme.textContent = metin || "(Metin okunamadı)";
      el.ocrMetinOnizleme.hidden = false;

      if (metin) {
        const alanlar = ocrMetniniFormaAktar(metin);
        el.ocrDurum.textContent = alanlar.length
          ? `Doldurulan alanlar: ${alanlar.join(", ")}. Kontrol edip "İlacı Kaydet" butonuna basın.`
          : "Metin okundu ancak otomatik doldurulacak alan bulunamadı. Lütfen manuel tamamlayın.";
      } else {
        el.ocrDurum.textContent = "Fotoğraftan net metin okunamadı. Daha aydınlık bir fotoğraf deneyin.";
      }
    } catch (err) {
      console.error("OCR hatası:", err);
      el.ocrDurum.classList.add("error");
      el.ocrDurum.textContent = "Tarama sırasında bir hata oluştu.";
    } finally {
      el.etiketFotoInput.value = "";
      el.etiketKameraInput.value = "";
    }
  }

  function barkoddanEanCikar(hamKod) {
    const temiz = (hamKod || "").trim();
    // İTS Karekod (GS1 DataMatrix): 01 + 14 haneli GTIN (ilk hanesi genellikle 0)
    const itsEslesme = temiz.match(/^010?(\d{13})/);
    if (itsEslesme) return itsEslesme[1];
    const rakamlar = temiz.replace(/\D/g, "");
    if (rakamlar.length === 14 && rakamlar.startsWith("0")) return rakamlar.slice(1);
    return rakamlar || temiz;
  }

  async function barkodTara(file) {
    if (!file) return;
    el.ocrDurum.hidden = false;
    el.ocrDurum.classList.remove("error");
    el.ocrDurum.textContent = "Barkod / QR kod okunuyor...";
    el.ocrMetinOnizleme.hidden = true;

    try {
      let okunan = "";
      const imgUrl = URL.createObjectURL(file);
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = imgUrl;
      });

      if ("BarcodeDetector" in window) {
        try {
          const detector = new window.BarcodeDetector({
            formats: ["ean_13", "ean_8", "code_128", "qr_code", "data_matrix", "upc_a"]
          });
          const sonuclar = await detector.detect(img);
          if (sonuclar && sonuclar.length > 0) {
            okunan = sonuclar[0].rawValue || "";
          }
        } catch {
          // Tarayıcı desteklemiyorsa ZXing'e düş
        }
      }

      if (!okunan && typeof ZXing !== "undefined" && ZXing.BrowserMultiFormatReader) {
        try {
          const reader = new ZXing.BrowserMultiFormatReader();
          const res = await reader.decodeFromImageElement(img);
          okunan = res && res.getText ? res.getText() : String(res?.text || "");
        } catch {
          okunan = "";
        }
      }

      URL.revokeObjectURL(imgUrl);

      if (!okunan) {
        el.ocrDurum.classList.add("error");
        el.ocrDurum.textContent = "Barkod veya QR kod okunamadı. Daha net ve yakın bir fotoğraf deneyin.";
        return;
      }

      const ean = barkoddanEanCikar(okunan);
      el.ocrMetinOnizleme.textContent = `Okunan Kod: ${okunan}${ean !== okunan ? ` (Barkod: ${ean})` : ""}`;
      el.ocrMetinOnizleme.hidden = false;

      const eslesenRef = referansIlaclar.find((r) => r.barkod && (norm(r.barkod) === norm(ean) || norm(r.barkod) === norm(okunan)));
      if (eslesenRef) {
        el.ilacAd.value = eslesenRef.ad;
        if (eslesenRef.toplamTablet) el.toplamTablet.value = eslesenRef.toplamTablet;
        if (eslesenRef.gunlukDoz) el.gunlukDoz.value = eslesenRef.gunlukDoz;
        if (eslesenRef.acTok) el.acTok.value = eslesenRef.acTok;
        if (eslesenRef.fiyat !== undefined && eslesenRef.fiyat !== null) el.ilacFiyat.value = eslesenRef.fiyat;
        if (eslesenRef.not) el.kullanimNot.value = eslesenRef.not;
        canliKontrolGuncelle();
        el.ocrDurum.textContent = `Barkod eşleşti: "${eslesenRef.ad}" bilgileri forma dolduruldu.`;
      } else {
        el.ocrDurum.textContent = `Kod okundu (${ean}), ancak kayıtlı veritabanında bulunamadı. İlaç adını yazıp Web'de Ara ile kontrol edebilirsiniz.`;
      }
    } catch (err) {
      console.error("Barkod tarama hatası:", err);
      el.ocrDurum.classList.add("error");
      el.ocrDurum.textContent = "Barkod okunurken bir hata oluştu.";
    } finally {
      el.barkodFotoInput.value = "";
    }
  }

  function okunanBarkoduUygula(okunan) {
    const ean = barkoddanEanCikar(okunan);
    el.ocrDurum.hidden = false;
    el.ocrDurum.classList.remove("error");
    el.ocrMetinOnizleme.textContent = `Okunan Kod: ${okunan}${ean !== okunan ? ` (Barkod: ${ean})` : ""}`;
    el.ocrMetinOnizleme.hidden = false;

    const eslesenRef = referansIlaclar.find((r) => r.barkod && (norm(r.barkod) === norm(ean) || norm(r.barkod) === norm(okunan)));
    if (eslesenRef) {
      el.ilacAd.value = eslesenRef.ad;
      if (eslesenRef.toplamTablet) el.toplamTablet.value = eslesenRef.toplamTablet;
      if (eslesenRef.gunlukDoz) el.gunlukDoz.value = eslesenRef.gunlukDoz;
      if (eslesenRef.acTok) el.acTok.value = eslesenRef.acTok;
      if (eslesenRef.fiyat !== undefined && eslesenRef.fiyat !== null) el.ilacFiyat.value = eslesenRef.fiyat;
      if (eslesenRef.not) el.kullanimNot.value = eslesenRef.not;
      canliKontrolGuncelle();
      el.ocrDurum.textContent = `Barkod eşleşti: "${eslesenRef.ad}" bilgileri forma dolduruldu.`;
    } else {
      el.ocrDurum.textContent = `Kod okundu (${ean}), ancak kayıtlı veritabanında bulunamadı. İlaç adını yazıp Web'de Ara ile kontrol edebilirsiniz.`;
    }
  }

  function canliBarkodKapat() {
    if (canliBarkodReader) {
      try {
        canliBarkodReader.reset();
      } catch {
        // yoksay
      }
      canliBarkodReader = null;
    }
    el.barkodKameraModal.hidden = true;
  }

  async function canliBarkodBaslat() {
    if (typeof ZXing === "undefined" || !ZXing.BrowserMultiFormatReader) {
      ozelBilgi("Barkod okuyucu kütüphanesi yüklenemedi. Sayfayı yenileyip tekrar deneyin.", "Hata");
      return;
    }

    el.barkodKameraModal.hidden = false;
    el.barkodKameraDurum.textContent = "Kamera açılıyor...";

    try {
      canliBarkodReader = new ZXing.BrowserMultiFormatReader();
      el.barkodKameraDurum.textContent = "Kamerayı barkod veya karekoda tutun, otomatik okunacaktır...";
      await canliBarkodReader.decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" } } },
        el.barkodVideo,
        (result) => {
          if (result) {
            const okunan = result.getText ? result.getText() : String(result.text || "");
            if (okunan) {
              canliBarkodKapat();
              okunanBarkoduUygula(okunan);
            }
          }
        }
      );
    } catch (err) {
      console.error("Canlı kamera hatası:", err);
      canliBarkodKapat();
      ozelBilgi("Kameraya erişilemedi. Tarayıcı kamera iznini kontrol edin.", "Kamera Hatası");
    }
  }

  // Olay Dinleyicileri
  function bindEvents() {
    el.ilacForm.addEventListener("submit", ilacEkle);
    el.ilacAd.addEventListener("input", canliKontrolGuncelle);
    el.ilacAd.addEventListener("change", referansOtoDoldur);

    el.btnFormTemizle.addEventListener("click", () => {
      el.ilacForm.reset();
      el.toplamTablet.value = 20;
      el.gunlukDoz.value = 1;
      formFotoTemizle();
      el.canliKontrolKutusu.innerHTML = "";
    });

    el.ilacFotoInput.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        secilenFotoDataUrl = await dosyayiDataUrlYap(file);
        el.ilacFotoAd.textContent = file.name;
        el.ilacFotoOnizleme.src = secilenFotoDataUrl;
        el.ilacFotoOnizleme.hidden = false;
        el.ilacFotoTemizle.hidden = false;
      } catch {
        formFotoTemizle();
        ozelBilgi("Fotoğraf okunamadı.", "Hata");
      }
    });

    el.ilacFotoTemizle.addEventListener("click", formFotoTemizle);

    el.ilacFotoUrl.addEventListener("input", () => {
      const url = el.ilacFotoUrl.value.trim();
      if (!url) {
        if (!el.ilacFotoInput.files?.length) formFotoTemizle();
        return;
      }
      secilenFotoDataUrl = url;
      el.ilacFotoAd.textContent = "Web linki";
      el.ilacFotoOnizleme.src = url;
      el.ilacFotoOnizleme.hidden = false;
      el.ilacFotoTemizle.hidden = false;
    });

    el.btnWebFiyatAra.addEventListener("click", async () => {
      const ad = el.ilacAd.value.trim();
      if (!ad) {
        ozelBilgi("Önce ilaç adını yazın veya etiket/barkod taratın.", "İlaç Adı Gerekli");
        return;
      }
      if (FIYAT_API_URL) {
        el.btnWebFiyatAra.disabled = true;
        el.btnWebFiyatAra.textContent = "Aranıyor...";
        try {
          const res = await fetch(`${FIYAT_API_URL}?q=${encodeURIComponent(ad)}`);
          const data = await res.json();
          if (data && data.fiyat) {
            el.ilacFiyat.value = data.fiyat;
            return;
          }
          ozelBilgi("Otomatik fiyat bulunamadı, Google araması açılıyor.", "Bilgi");
        } catch {
          ozelBilgi("Fiyat API'sine ulaşılamadı, Google araması açılıyor.", "Bağlantı Hatası");
        } finally {
          el.btnWebFiyatAra.disabled = false;
          el.btnWebFiyatAra.textContent = "Web'de Ara";
        }
      }
      window.open(`https://www.google.com/search?q=${encodeURIComponent(ad + " fiyat")}`, "_blank", "noopener");
    });

    el.btnWebFotoAra.addEventListener("click", () => {
      const ad = el.ilacAd.value.trim();
      if (!ad) {
        ozelBilgi("Önce ilaç adını yazın veya etiket fotoğrafı taratın.", "İlaç Adı Gerekli");
        return;
      }
      window.open(`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(ad + " kutu")}`, "_blank", "noopener");
    });

    el.detayKapatBtn.addEventListener("click", detayModalKapat);
    el.detayModal.addEventListener("click", (e) => {
      if (e.target === el.detayModal) detayModalKapat();
    });

    el.detayFotoInput.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file || !aktifDetayId) return;
      const ilac = ilaclar.find((i) => i.id === aktifDetayId);
      if (!ilac) return;
      try {
        ilac.foto = await dosyayiDataUrlYap(file);
        kaydet();
        detayModalAc(aktifDetayId);
      } catch {
        ozelBilgi("Fotoğraf kaydedilemedi.", "Hata");
      } finally {
        el.detayFotoInput.value = "";
      }
    });

    el.detayFotoSilBtn.addEventListener("click", () => {
      if (!aktifDetayId) return;
      const ilac = ilaclar.find((i) => i.id === aktifDetayId);
      if (!ilac) return;
      ilac.foto = "";
      kaydet();
      detayModalAc(aktifDetayId);
    });

    el.kritikEsikInput.addEventListener("change", () => {
      const val = Number(el.kritikEsikInput.value);
      kritikEsik = !Number.isNaN(val) && val >= 1 ? val : 5;
      el.kritikEsikInput.value = kritikEsik;
      kaydet();
      renderAll();
    });

    el.btnOrnekYukle.addEventListener("click", ornekleriYukle);
    el.btnRaporYazdir.addEventListener("click", () => window.print());
    el.btnTumunuSil.addEventListener("click", tumIlaclariKaldir);
    el.aramaInput.addEventListener("input", renderTablo);
    el.filtreSelect.addEventListener("change", renderTablo);
    el.etiketFotoInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) etiketFotoTara(file);
    });
    el.etiketKameraInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) etiketFotoTara(file);
    });
    el.barkodFotoInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) barkodTara(file);
    });
    el.btnCanliBarkod.addEventListener("click", canliBarkodBaslat);
    el.barkodKameraKapatBtn.addEventListener("click", canliBarkodKapat);
    el.barkodKameraModal.addEventListener("click", (e) => {
      if (e.target === el.barkodKameraModal) canliBarkodKapat();
    });

    el.ilacTabloGovde.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      if (action === "take") ilaciAldim(id);
      if (action === "more") detayModalAc(id);
      if (action === "delete") ilacSil(id);
    });

    el.hatirlaticiListesi.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === "take-dose") {
        ilaciAldim(btn.dataset.id, btn.dataset.key);
      } else if (action === "snooze-dose") {
        dozuErtele(btn.dataset.key, Number(btn.dataset.min) || 30);
      }
    });
  }

  async function init() {
    temaBaslat();
    mobilKurulumBaslat();
    serviceWorkerKaydet();
    yereldenYukle();
    bindEvents();
    await jsonVeritabaniniYukle();
    renderAll();
  }

  init();
})();
