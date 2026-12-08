# Crossline'ı sunucuda çalıştırma (Oracle Cloud, ücretsiz)

Amaç: show, botlar, agent ve Blink worker'ı (musluk dahil) bilgisayar kapalıyken de çalışsın. Sunucunun interneti iyi olduğu için 18 canlı kamera da çalışabilir. DEMO: devnet, test SOL.

Sunucuya sadece devnet anahtarları gider. `.env` içindeki öbür API anahtarları bilgisayarda kalır.

## 1. GitHub token (5 dk, sen)

Sunucu, açık veriyi ve Blink adresini `evidence` dalına yazacak. Bunun için sadece bu repoya yazabilen bir token gerekiyor.

1. github.com → sağ üstte profil → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. Ad: `crossline-server`, süre: 30 gün.
3. **Repository access:** Only select repositories → `hsankc/Cross-line`.
4. **Permissions → Repository permissions → Contents:** Read and write. Başka izin verme.
5. Token'ı kopyala, kimseyle paylaşma. 7. adımda kullanacaksın.

## 2. Oracle Cloud hesabı (15–20 dk, sen)

1. https://www.oracle.com/cloud/free → hesap aç. Kart doğrulaması istenir: ön ödemeli ya da sanal kart kabul edilmez, para çekilmez.
2. **Home region** seçimi sonradan değişmez. Avrupa'dan kalabalık olmayan bir bölge seç (ör. Italy Northwest, Milan). Frankfurt ve Amsterdam'da ücretsiz ARM makine çoğu zaman dolu.

## 3. Cloud Shell'de SSH anahtarı (2 dk, sen)

Yurtta 22. port kapalı olduğu için sunucuya Oracle'ın tarayıcıdaki **Cloud Shell**'inden bağlanacağız. Konsolda sağ üstteki `>_` simgesi Cloud Shell'i açar. Şunları yapıştır:

```
ssh-keygen -t rsa -b 4096 -N "" -f ~/.ssh/crossline
cat ~/.ssh/crossline.pub
```

Çıkan `ssh-rsa ...` satırını kopyala. (Cloud Shell FIPS modunda olduğu için ed25519 anahtarına izin vermiyor.)

## 4. Sunucuyu oluştur (5 dk, sen)

Menü → **Compute** → **Instances** → **Create instance**:

- **Image:** Canonical Ubuntu 24.04. "Always Free-eligible" etiketli olsun.
- **Shape:** Ampere → `VM.Standard.A1.Flex`, **2 OCPU, 12 GB**.
- **Networking:** varsayılan ağ, "Assign a public IPv4 address" açık.
- **Add SSH keys:** "Paste public keys" → 3. adımdaki satırı yapıştır.
- **Create**. Açılınca sayfadaki **Public IP address**'i not et.

"Out of host capacity" hatası alırsan o bölgede şu an boş makine yok demektir. Başka bir availability domain seç ya da biraz sonra tekrar dene.

## 5. Anahtar paketi (1 dk, ben)

Bilgisayarda `bash scripts/server/pack-secrets.sh` çalıştırırım. `crossline-secrets.tar.gz` dosyası oluşur (yaklaşık 3 KB, git'e girmez).

## 6. Paketi sunucuya taşı (3 dk, sen)

1. Cloud Shell'de sağ üstteki menüden **Upload** → `crossline-secrets.tar.gz` dosyasını seç.
2. Cloud Shell'e yapıştır (`IP` yerine sunucunun IP'si):

```
scp -i ~/.ssh/crossline -o StrictHostKeyChecking=accept-new crossline-secrets.tar.gz ubuntu@IP:~
rm crossline-secrets.tar.gz
ssh -i ~/.ssh/crossline ubuntu@IP
```

## 7. Kurulum (15 dk, tek komut)

**Bu adımdan önce bana haber ver.** Bilgisayardaki show'u, agent'ı ve Blink'i durduracağım. İkisi aynı anda çalışırsa turlar çakışır.

Sunucuya bağlıyken (`TOKEN` yerine 1. adımdaki token):

```
curl -fsSL https://raw.githubusercontent.com/hsankc/Cross-line/main/scripts/server/setup.sh -o setup.sh
GITHUB_TOKEN=TOKEN SHOW=live bash setup.sh
```

`SHOW=live` canlı kameraları açar. Kayıtlı kliplerle devam etmek için `SHOW=replay` yaz. Sonda beş satır `active` görmelisin: show, bots, agent, refill, blink.

## Sonra

- Loglar: `journalctl -u crossline-show -f` (ya da `crossline-blink`, `crossline-agent`, `crossline-bots`).
- Güncelleme ya da mod değişimi: `GITHUB_TOKEN=TOKEN SHOW=replay bash setup.sh` komutunu tekrar çalıştır.
- Durdurma: `sudo systemctl stop crossline-show crossline-bots crossline-agent crossline-refill crossline-blink`.
- Oracle, 7 gün boyunca işlemcisi, ağı ve belleği %20'nin altında kalan ücretsiz sunucuyu geri alabiliyor. Canlı kameralar işlemciyi yeterince kullanır. Replay show çok hafif kalır.
- Sunucu çalışmazsa bilgisayar yedek: `bash scripts/show.sh replay` ve Blink yeniden açılır.
