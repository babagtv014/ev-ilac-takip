# Ev İlaç ve Reçete Takip Sistemi

Ücretli API veya AI gerektirmeden tarayıcıda çalışan, mobil uyumlu, koyu yeşil ve siyah minimalist arayüze sahip ev ilaç ve reçete takip uygulaması.

## Özellikler
- İlaç ekleme / listeleme (`localStorage` ile kalıcı saklama)
- **İlacı Aldım** takibi (kalan tablet sayısı, toplam içilen sayı ve son alım saati)
- Mevcut stok ve özelleştirilebilir kritik stok uyarısı
- Kural tabanlı etken madde etkileşim kontrolü (`ilaclar.json`)
- SKT kontrolü (30 gün kala sarı, geçmişse kırmızı uyarı)
- Günlük saat hatırlatıcı ve erteleme / kaydırma
- Ücretsiz tarayıcı içi OCR (Tesseract.js) ile eczane etiketi fotoğrafı tarama
- Mobil uyum ve tek tıkla yazdırılabilir / PDF rapor

## Çalıştırma
```bash
python -m http.server 5500
```
Tarayıcıda `http://localhost:5500` adresini açın. (Windows'ta `baslat.bat` dosyasını da kullanabilirsiniz.)
