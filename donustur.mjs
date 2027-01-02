import fs from "fs";

/**
 * donustur.mjs - Robust Veri Dönüştürücü
 * Bu script ilaclar.txt dosyasını okur, barkodları düzeltir, 
 * fiyatları sayıya çevirir ve ilaclar.json oluşturur.
 */

const INPUT = "ilaclar.txt";
const OUTPUT = "ilaclar.json";

// Excel'in bozduğu barkodları ve tırnaklı metinleri temizler
function clean(value) {
  return String(value ?? "")
    .replace(/\r/g, "")
    .trim()
    .replace(/^"(.*)"$/s, "$1") // Baş ve sondaki çift tırnakları kaldır
    .trim();
}

// Barkod numarasını bilimsel notasyondan normal sayıya çevirir
function cleanBarcode(value) {
  let s = clean(value);
  if (!s) return "";

  if (/^[\d.,]+E[+-]?\d+$/i.test(s)) {
    // Bilimsel gösterimde kaybolan haneler geri üretilemez; sahte barkod yazma.
    return "";
  }

  return s.replace(/\D/g, "").replace(/^0+/, "");
}

function validGtin(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (![8, 12, 13, 14].includes(digits.length)) return false;
  const body = digits.slice(0, -1).split("").reverse();
  const sum = body.reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === Number(digits.at(-1));
}

// Türkçe ve uluslararası fiyat yazımlarını sayıya çevirir.
function parsePrice(value) {
  let s = clean(value).replace(/[^\d.,]/g, "");
  if (!s) return null;

  const comma = s.lastIndexOf(",");
  const dot = s.lastIndexOf(".");
  if (comma !== -1 && dot !== -1) {
    const decimalIndex = Math.max(comma, dot);
    const decimalDigits = s.length - decimalIndex - 1;
    s = decimalDigits > 0 && decimalDigits <= 2
      ? `${s.slice(0, decimalIndex).replace(/[.,]/g, "")}.${s.slice(decimalIndex + 1)}`
      : s.replace(/[.,]/g, "");
  } else if (comma !== -1 || dot !== -1) {
    const decimalIndex = Math.max(comma, dot);
    const decimalDigits = s.length - decimalIndex - 1;
    s = decimalDigits > 0 && decimalDigits <= 2
      ? `${s.slice(0, decimalIndex)}.${s.slice(decimalIndex + 1)}`
      : s.replace(/[.,]/g, "");
  }

  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// Sekmelerle ayrılmış satırı akıllıca böler (tırnak içindeki sekmeleri korur)
function parseTSVLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "\t" && !inQuotes) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function donustur() {
  try {
    if (!fs.existsSync(INPUT)) {
      console.error(`Hata: ${INPUT} dosyası bulunamadı!`);
      return;
    }

    const raw = fs.readFileSync(INPUT, "utf8");
    const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);

    if (lines.length < 2) {
      console.error("Hata: Dosyada yeterli veri yok.");
      return;
    }

    // Başlık satırını analiz et (Opsiyonel: hangi sütun nerede bakılabilir)
    const header = lines.shift(); 

    const seen = new Set();
    const ilaclar = [];
    let bilimselGosterim = 0;
    let hataliKontrolHanesi = 0;

    for (let i = 0; i < lines.length; i++) {
      const cols = parseTSVLine(lines[i]);
      const hamBarkod = clean(cols[0]);
      const barkod = cleanBarcode(cols[0]);
      const ad = clean(cols[1]);
      const fiyat = parsePrice(cols[2]);
      const firma = clean(cols[3]);

      if (!ad) continue;
      if (/^[\d.,]+E[+-]?\d+$/i.test(hamBarkod)) bilimselGosterim++;
      else if (barkod && !validGtin(barkod)) hataliKontrolHanesi++;

      // Aynı ilacı/barkodu tekrar ekleme
      const key = `${barkod}|${ad.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);

      ilaclar.push({
        id: `ilc-${String(ilaclar.length + 1).padStart(5, "0")}`,
        ad: ad,
        etkenMadde: "", // Listede yoksa boş bırak
        barkod: barkod,
        firma: firma,
        toplamTablet: 20, // Varsayılan değer
        gunlukDoz: 1,      // Varsayılan değer
        saatler: ["09:00"],
        acTok: "Tok",
        fiyat: fiyat,
        skt: "",
        not: "",
        icilenSayi: 0,
        sonAlimZamani: null
      });
    }

    const finalData = {
      ilaclar: ilaclar,
      etkilesimler: []
    };

    fs.writeFileSync(OUTPUT, JSON.stringify(finalData, null, 2), "utf8");
    
    console.log("-----------------------------------------");
    console.log(`İşlem Başarılı!`);
    console.log(`Okunan Satır: ${lines.length}`);
    console.log(`Eklenen İlaç: ${ilaclar.length}`);
    console.log(`Bilimsel gösterim nedeniyle boş bırakılan barkod: ${bilimselGosterim}`);
    console.log(`GTIN kontrol hanesi hatalı barkod: ${hataliKontrolHanesi}`);
    console.log(`Dosya: ${OUTPUT}`);
    console.log("-----------------------------------------");

  } catch (err) {
    console.error("Dönüştürme sırasında bir hata oluştu:", err);
  }
}

donustur();
