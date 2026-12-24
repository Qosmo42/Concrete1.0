# GaksMC Launcher

Electron + minecraft-launcher-core + msmc ile yapılmış açık kaynak Minecraft launcher.

## Çalıştırma
    npm install
    npm start

## .exe derleme
    npm run build      # dist/ klasörüne çıkar
veya GitHub'a yükle, Actions > Build GaksMC > Artifacts'tan indir.

## Notlar
- Java gerekir (1.20.5+ için Java 21, 1.17-1.20.4 için Java 17, eskiler için Java 8). Java yolunu launcher'dan girebilirsin.
- Oyun dosyaları %appdata%\.gaksmc içine iner, modlar %appdata%\.gaksmc\mods klasörüne kurulur.
- Mod Kur sekmesi Modrinth API kullanır; sadece Fabric modları (yükleyiciyi Fabric seç).
- Microsoft girişi için hesabın Minecraft Java satın almış olmalı. Yoksa offline kullanıcı adıyla girilir.
- Hesaplar sekmesi: birden fazla Microsoft/offline hesap eklenir, Oyna sekmesinden hesap değiştirilir. Microsoft oturumları şifreli saklanır.
- Kozmetik sekmesi: sadece Microsoft hesaplarında skin (PNG yükle / başka oyuncunun skinini kopyala) ve pelerin seçimi.
- Discord durumu: main.js içindeki DISCORD_CLIENT_ID'yi doldur (discord.com/developers/applications > New Application > "GaksMC Launcher" > Application ID). Durumda YouTube butonu görünür. Resim için Rich Presence > Art Assets'e "logo" adıyla görsel yükle.
- Java yolu boşsa launcher, sürümün istediği Java'yı (Adoptium) %appdata%\.gaksmc\runtime içine kendisi indirir.
- Fabric modları sürüme göre ayrı klasörde tutulur: %appdata%\.gaksmc\instances\<sürüm>-fabric\mods
- Logo: icon.png / build/icon.ico (.exe ve pencere ikonu olarak kullanılır). Discord Rich Presence için icon.png'yi 'logo' adıyla Art Assets'e yükle.
