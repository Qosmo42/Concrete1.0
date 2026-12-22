# Termux لوکل سیٹ اپ

یہ اسکرپٹ Android کے Termux میں Model Studio کو clone/update کرتا ہے، Node dependencies انسٹال کرتا ہے، اور local web server چلاتا ہے۔

## ایک کمانڈ

Termux میں یہ چلائیں:

```bash
pkg update -y && pkg install -y curl
curl -fsSL https://raw.githubusercontent.com/rajahaider50/model-studio/main/termux-start.sh -o ~/termux-start.sh
bash ~/termux-start.sh
```

اس کے بعد Chrome میں یہ لنک کھولیں:

```text
http://127.0.0.1:3000
```

اگر فون اور دوسرا کمپیوٹر ایک ہی Wi‑Fi پر ہوں تو اسکرپٹ جو `http://PHONE_IP:3000` دکھائے، وہ لنک دوسرے device پر بھی کھل سکتا ہے۔

## دوبارہ چلانا یا بند کرنا

```bash
bash ~/model-studio/termux-start.sh
bash ~/model-studio/termux-start.sh --status
bash ~/model-studio/termux-start.sh --stop
```

اگر logs دیکھنے ہوں:

```bash
tail -f ~/model-studio/termux-server.log
```

## Kaggle GPU کے ساتھ Full AI 3D

فون میں Hunyuan3D 2.1 کے تقریباً 17.8 GB weights یا CUDA GPU درکار نہیں۔ Full AI generation Kaggle کے GPU T4×2 notebook میں چلتی ہے:

1. Kaggle notebook کھولیں: `kaggle-hunyuan3d/hunyuan3d_2_1_kaggle_dual_t4.ipynb`
2. Settings میں **GPU T4 x2** اور **Internet On** کریں۔
3. Notebook کے setup cells مکمل چلائیں۔
4. Model Studio کے **3D Gen → Kaggle GPU API setup** میں Server Cell copy کر کے Kaggle میں چلائیں۔
5. Kaggle سے ملنے والا `https://*.trycloudflare.com` URL local website کے **GPU API URL** میں paste کریں، پھر **Check GPU** دبائیں۔

Browser GPU صرف WebGL/browser-side Instant 3D اور model viewing کے لیے ہے؛ یہ Kaggle کا Hunyuan3D inference فون کے GPU پر منتقل نہیں کرتا۔

## پورا server terminal میں چلانا

Background کے بجائے موجودہ Termux window میں server دیکھنے کے لیے:

```bash
bash ~/model-studio/termux-start.sh --foreground
```

اسے روکنے کے لیے `Ctrl+C` دبائیں۔
