package ru.kartochki.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.net.Uri;
import android.util.Base64;
import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Хранилище данных «быстрого доступа» для Android-оболочки:
 * плитки Quick Settings, виджетов и ярлыков. Заполняется из JS (syncQuickAccess).
 */
final class QuickAccessStore {
    private static final String PREFS = "kartochki_quickaccess";
    private static final String KEY_JSON = "json";
    private static final String DIR = "quickaccess";
    private static final Pattern RGB = Pattern.compile("rgba?\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)");

    private QuickAccessStore() {}

    static final class QuickCard {
        String id = "";
        String name = "Карточка";
        String color = "rgb(52, 52, 58)";
        String foreground = "rgb(255, 255, 255)";
        String monogram = "К";
        String category = "";
        String maskedNumber = "";

        String shortLabel() {
            String m = monogram == null ? "" : monogram.trim();
            if (m.isEmpty()) return "К";
            return m.length() > 3 ? m.substring(0, 3) : m;
        }
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static String safeId(String id) {
        if (id == null) return "card";
        String out = id.replaceAll("[^A-Za-z0-9_-]", "_");
        return out.isEmpty() ? "card" : out;
    }

    private static File dir(Context ctx) {
        File d = new File(ctx.getApplicationContext().getFilesDir(), DIR);
        if (!d.exists()) {
            //noinspection ResultOfMethodCallIgnored
            d.mkdirs();
        }
        return d;
    }

    static File imageFile(Context ctx, String id) {
        return new File(dir(ctx), "barcode_" + safeId(id) + ".png");
    }

    /** Сохраняет JSON и PNG-коды карт. Старые файлы, которых больше нет в списке, удаляются. */
    static synchronized void save(Context ctx, String json, JSONObject images) throws Exception {
        JSONObject obj = new JSONObject(json);
        if (!obj.has("cards")) obj.put("cards", new JSONArray());
        prefs(ctx).edit().putString(KEY_JSON, obj.toString()).apply();

        Set<String> keep = new HashSet<>();
        JSONArray cards = obj.optJSONArray("cards");
        if (cards != null) {
            for (int i = 0; i < cards.length(); i++) {
                JSONObject c = cards.optJSONObject(i);
                if (c != null) keep.add("barcode_" + safeId(c.optString("id", "")) + ".png");
            }
        }
        if (images != null) {
            Iterator<String> keys = images.keys();
            while (keys.hasNext()) {
                String id = keys.next();
                String b64 = images.optString(id, "");
                if (b64 == null || b64.isEmpty()) continue;
                try {
                    byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
                    if (bytes == null || bytes.length == 0) continue;
                    String fileName = "barcode_" + safeId(id) + ".png";
                    File out = new File(dir(ctx), fileName);
                    FileOutputStream stream = new FileOutputStream(out);
                    try {
                        stream.write(bytes);
                    } finally {
                        stream.close();
                    }
                    keep.add(fileName);
                } catch (Exception ignored) {
                    // повреждённый base64 не должен ломать синхронизацию остальных карт
                }
            }
        }
        File[] files = dir(ctx).listFiles();
        if (files != null) {
            for (File f : files) {
                String n = f.getName();
                if (n.startsWith("barcode_") && !keep.contains(n)) {
                    //noinspection ResultOfMethodCallIgnored
                    f.delete();
                }
            }
        }
    }

    static JSONObject read(Context ctx) {
        String raw = prefs(ctx).getString(KEY_JSON, "");
        if (raw == null || raw.isEmpty()) return new JSONObject();
        try {
            return new JSONObject(raw);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    static String defaultCardId(Context ctx) {
        String id = read(ctx).optString("defaultCardId", "");
        return "null".equals(id) ? "" : id;
    }

    static List<QuickCard> cards(Context ctx) {
        List<QuickCard> list = new ArrayList<>();
        JSONArray arr = read(ctx).optJSONArray("cards");
        if (arr == null) return list;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject o = arr.optJSONObject(i);
            if (o == null) continue;
            QuickCard c = new QuickCard();
            c.id = o.optString("id", "");
            if (c.id.isEmpty()) continue;
            c.name = o.optString("name", c.name);
            c.color = o.optString("color", c.color);
            c.foreground = o.optString("foreground", c.foreground);
            c.monogram = o.optString("monogram", c.monogram);
            c.category = o.optString("category", "");
            c.maskedNumber = o.optString("maskedNumber", "");
            list.add(c);
        }
        return list;
    }

    static QuickCard primaryCard(Context ctx) {
        List<QuickCard> list = cards(ctx);
        if (list.isEmpty()) return null;
        String def = defaultCardId(ctx);
        if (!def.isEmpty()) {
            for (QuickCard c : list) {
                if (def.equals(c.id)) return c;
            }
        }
        return list.get(0);
    }

    static QuickCard cardById(Context ctx, String id) {
        if (id == null) return null;
        for (QuickCard c : cards(ctx)) {
            if (id.equals(c.id)) return c;
        }
        return null;
    }

    static Bitmap barcodeBitmap(Context ctx, String id) {
        File f = imageFile(ctx, id);
        if (!f.exists()) return null;
        try {
            return BitmapFactory.decodeFile(f.getAbsolutePath());
        } catch (Exception e) {
            return null;
        }
    }

    static Intent openIntent(Context ctx, String deepLink) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(deepLink));
        intent.setClass(ctx.getApplicationContext(), MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return intent;
    }

    static int parseColor(String value, int fallback) {
        if (value == null) return fallback;
        Matcher m = RGB.matcher(value);
        if (!m.find()) return fallback;
        try {
            return Color.rgb(
                Math.min(255, Integer.parseInt(m.group(1))),
                Math.min(255, Integer.parseInt(m.group(2))),
                Math.min(255, Integer.parseInt(m.group(3)))
            );
        } catch (Exception e) {
            return fallback;
        }
    }

    /** Квадратная иконка-монограмма для ярлыков и плитки. */
    static Bitmap monogramBitmap(Context ctx, QuickCard card) {
        int size = 192;
        Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);
        if (card == null) {
            Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
            bg.setColor(Color.rgb(52, 52, 58));
            canvas.drawRoundRect(new RectF(0, 0, size, size), 44, 44, bg);
            Paint txt = new Paint(Paint.ANTI_ALIAS_FLAG);
            txt.setColor(Color.WHITE);
            txt.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
            txt.setTextAlign(Paint.Align.CENTER);
            txt.setTextSize(112);
            Paint.FontMetrics fm = txt.getFontMetrics();
            canvas.drawText("К", size / 2f, size / 2f - (fm.ascent + fm.descent) / 2f, txt);
            return bmp;
        }
        int bgColor = parseColor(card.color, Color.rgb(52, 52, 58));
        int fgColor = parseColor(card.foreground, Color.WHITE);
        Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
        bg.setColor(bgColor);
        canvas.drawRoundRect(new RectF(0, 0, size, size), 44, 44, bg);
        String label = card.shortLabel();
        Paint txt = new Paint(Paint.ANTI_ALIAS_FLAG);
        txt.setColor(fgColor);
        txt.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        txt.setTextAlign(Paint.Align.CENTER);
        txt.setTextSize(label.length() >= 3 ? 78 : label.length() == 2 ? 96 : 124);
        Paint.FontMetrics fm = txt.getFontMetrics();
        canvas.drawText(label, size / 2f, size / 2f - (fm.ascent + fm.descent) / 2f, txt);
        return bmp;
    }
}
