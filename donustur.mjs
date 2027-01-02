import fs from "fs";

const INPUT = "ilaclar.txt";
const OUTPUT = "ilaclar.json";

function parseTSVLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];

    if (ch === '"') {
      // Çift tırnak kaçışı: ""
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

function clean(value) {
  return String(value ?? "")
    .replace(/\r/g, "")
    .trim()
    .replace(/^"(.*)"$/s, "$1")
    .trim();
}

function parsePrice(value) {
  let s = clean(value);
  if (!s) return null;

  // Bilimsel notasyon veya boş/hatalı değerleri yakala
  // (örn. Excel'den gelen 8,69982E+12 barkod karışmaları fiyatta olmasın)
  if (/e[+-]?\d+$/i.test(s) && !s.includes(" ")) {
    const nSci = Number(s.replace(",", "."));
    return Number.isFinite(nSci) ? nSci : null;
  }

  // Türkçe format: 1.234,56 veya 229,98
  if (s.includes(",") && s.includes(".")) {
    // Nokta binlik, virgül ondalık kabul et
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (s.includes(",")) {
    s = s.replace(",", ".");
  }

  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function isProbablyBarcodeScientific(value) {
  const s = clean(value);
  return /^[0-9],[0-9]+E\+[0-9]+$/i.test(s);
}

const raw = fs.readFileSync(INPUT, "utf8");
const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);

if (lines.length === 0) {
  console.error("ilaclar.txt boş görünüyor.");
  process.exit(1);
}

// Başlık satırını at
lines.shift();

const seen = new Set();
const ilaclar = [];

for (let i = 0; i < lines.length; i++) {
  const cols = parseTSVLine(lines[i]);

  const barkodHam = clean(cols[0]);
  const ad = clean(cols[1]);
  const fiyat = parsePrice(cols[2]);
  const firma = clean(cols[3]);

  if (!ad) continue;

  // İstersen deneme satırlarını atmak için bu satırı aç:
  // if (/^deneme|^test/i.test(ad)) continue;

  // Excel bilimsel notasyonuna düşmüş barkodları olduğu gibi bırakma yerine boşalt
  const barkod = isProbablyBarcodeScientific(barkodHam) ? "" : barkodHam;

  const key = `${barkod.toLowerCase()}|${ad.toLocaleLowerCase("tr-TR")}`;
  if (seen.has(key)) continue;
  seen.add(key);

  ilaclar.push({
    id: `ilc-${String(ilaclar.length + 1).padStart(5, "0")}`,
    ad,
    etkenMadde: "",
    barkod,
    firma,
    toplamTablet: 20,
    gunlukDoz: 1,
    saatler: ["09:00"],
    acTok: "Tok",
    fiyat,
    skt: "",
    not: ""
  });
}

const output = {
  ilaclar,
  etkilesimler: []
};

fs.writeFileSync(OUTPUT, JSON.stringify(output, null, 2), "utf8");
console.log(`Bitti: ${ilaclar.length} ilaç -> ${OUTPUT}`);
