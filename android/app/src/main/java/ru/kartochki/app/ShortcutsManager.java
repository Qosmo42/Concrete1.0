package ru.kartochki.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.drawable.Icon;
import android.net.Uri;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Динамические ярлыки (по умолчанию + избранные карты) в дополнение к статическим fav/add. */
final class ShortcutsManager {

    private ShortcutsManager() {}

    static void update(Context context) {
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.N_MR1) return;
        ShortcutManager manager = context.getSystemService(ShortcutManager.class);
        if (manager == null) return;
        int max = manager.getMaxShortcutCountPerActivity();
        // Два места резервируем под статические ярлыки «Карта» и «Добавить».
        int limit = Math.max(1, Math.min(4, max - 2));
        List<ShortcutInfo> shortcuts = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (QuickAccessStore.QuickCard card : QuickAccessStore.cards(context)) {
            if (shortcuts.size() >= limit) break;
            if (!seen.add(card.id)) continue;
            String deepLink = "kartochki://c/" + Uri.encode(card.id);
            Intent intent = QuickAccessStore.openIntent(context, deepLink);
            try {
                ShortcutInfo info = new ShortcutInfo.Builder(context, "card_" + QuickAccessStore.safeId(card.id))
                    .setShortLabel(card.shortLabel())
                    .setLongLabel(card.name)
                    .setIcon(Icon.createWithBitmap(QuickAccessStore.monogramBitmap(context, card)))
                    .setIntent(intent)
                    .build();
                shortcuts.add(info);
            } catch (Exception ignored) {
                // пропускаем карту, если лаунчер не принял ярлык
            }
        }
        try {
            manager.setDynamicShortcuts(shortcuts);
        } catch (Exception ignored) {
            // лаунчер может не поддерживать динамические ярлыки
        }
    }
}
