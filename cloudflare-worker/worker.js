// Cloudflare Worker: İlaç Fiyatı Sorgulama API
// Kurulum: Cloudflare Dashboard -> Workers & Pages -> Create Worker -> Bu kodu yapıştırıp Deploy edin.

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json; charset=utf-8"
};

function parseFiyatTL(html) {
  // Örn: "145,99 TL" veya "145.99 ₺"
  const eslesme = html.match(/(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:TL|₺)/i);
  if (!eslesme) return null;
  const sayi = Number(eslesme[1].replace(",", "."));
  return Number.isFinite(sayi) && sayi > 0 ? sayi : null;
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const q = (url.searchParams.get("q") || "").trim();
    if (!q) {
      return new Response(JSON.stringify({ hata: "q parametresi gerekli" }), {
        status: 400,
        headers: CORS_HEADERS
      });
    }

    try {
      const aramaUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q + " fiyat TL site:ilacabak.com OR site:vademecumonline.com.tr")}`;
      const yanit = await fetch(aramaUrl, {
        headers: { "User-Agent": "Mozilla/5.0" }
      });
      const html = await yanit.text();
      const fiyat = parseFiyatTL(html);

      return new Response(
        JSON.stringify({
          sorgu: q,
          fiyat,
          kaynak: fiyat ? "web" : null
        }),
        { headers: CORS_HEADERS }
      );
    } catch (err) {
      return new Response(
        JSON.stringify({ hata: "Fiyat sorgulanamadı", detay: String(err) }),
        { status: 500, headers: CORS_HEADERS }
      );
    }
  }
};
