# Demo videosu: çekim listesi ve metin

Hedef: 2,5–3 dakika, tek çekim ya da birkaç kısa parça. Ekran kaydı + senin sesin (İngilizce). Phantom ya da Backpack cüzdanı devnet'te, içinde biraz test SOL olsun.

Çekmeden önce:
- Show, botlar, agent ve Blink tüneli çalışıyor olsun (`collab/logs/` içindeki loglar akıyor mu bak).
- Tarayıcıda sekmeler hazır: `/#/live`, `/#/blink`, `/#/stats`, `/#/agents`, Explorer'da program sayfası.
- Bildirimleri kapat, tarayıcı yakınlaştırmasını %110–125 yap.

| # | Süre | Ekranda | Söylenecek (İngilizce) |
|---|------|---------|------------------------|
| 1 | 0:00–0:15 | Ana sayfa: üstteki canlı tur kartı (kamera, saat, üç havuz). Karta tıkla, `/#/live` açılır | "Crossline turns a live traffic camera into a market every 80 seconds. How many vehicles will cross the line in the next 30 seconds: under, range or over?" |
| 2 | 0:15–0:45 | Canlı tur: oranlar, çarpanlar, bir tarafa 0.01 SOL bahis, cüzdan onayı | "Each side shows its live chance and payout. My bet carries the payout I just saw: if other bets cut it by more than 10% before it lands, the program rejects it and I pay nothing." |
| 3 | 0:45–1:10 | Sayım başlıyor, araçlar çizgiyi geçiyor, sonuç kartı ve "Round proof" | "When betting closes, a vision oracle counts the vehicles and writes the count and the hash of its evidence on-chain. After a short challenge window, batched transactions pay every winner straight to their wallet, and the round account is closed so no rent stays locked." |
| 4 | 1:10–1:35 | `/#/blink`: kart, butonlar, bir butona bas, cüzdan imzası | "The same round is a Solana Action. A link in a post or a chat becomes this card, and any wallet can sign the bet. The transaction is built by our worker with the same odds math and price protection." |
| 5 | 1:35–2:05 | `/#/stats`: ilk sürüm arşivi, kalibrasyon grafiği, "What this data taught us" | "Every finished round is published as open data, including 1,087 rounds from our first version. It taught us something: under won 45% of rounds, because 30-second counts are small, and the crowd did not price that in." |
| 6 | 2:05–2:35 | `/#/agents`: bütçe formu ve "Örnek agent, şu an çalışıyor" kartı (kalan bütçe, bahis sayısı); ardından terminalde `agent.log` | "Agents get a budget, not your keys. I lock test SOL with a per-bet cap and an expiry; the agent can only bet, winnings come to me, and I can revoke at any time. Our example agent reads the open data; replayed on past rounds, it priced outcomes better than the crowd did." |
| 7 | 2:35–2:50 | Explorer'da program ve bir `payout_batch` işlemi | "Everything runs on a Solana program on devnet: escrow, odds protection, batch payouts and budgets. Fast, cheap transactions are what make one-minute markets possible." |
| 8 | 2:50–3:00 | Ana sayfa + repo linki | "Crossline. Live markets on real-world counts. Code and data are open on GitHub." |

İpuçları:
- Bahis süresi 45 saniye. 2. adımı tur yeni açıldığında başlat, yoksa beklemen gerekir.
- Kendi cüzdanınla Blink'ten (4. adım) gerçek bir bahis yap. Bu, cüzdanla imzanın tarayıcıda ilk kez denenmesi olur.
- Başlığın altındaki "Get 0.2 test SOL" butonunu göster (her cüzdan günde bir kez alabilir): jüri de böyle başlayacak.
- Kazanırsan kazanç kartını (win card) paylaş butonuyla göster; sonra `/#/leaderboard`'da cüzdanının yerini.
- Bir şey ters giderse kesip o parçayı yeniden çek. Tek çekim şart değil.
- Video "DEMO, devnet, test SOL" uyarısını bir kez göstersin (sitede zaten yazıyor).
