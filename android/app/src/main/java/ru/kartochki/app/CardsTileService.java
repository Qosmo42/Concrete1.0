package ru.kartochki.app;

import android.app.PendingIntent;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

/** Плитка Quick Settings: открывает карту по умолчанию (/fav) или добавление карты. */
public class CardsTileService extends TileService {

    @Override
    public void onStartListening() {
        super.onStartListening();
        updateTile();
    }

    @Override
    public void onClick() {
        super.onClick();
        QuickAccessStore.QuickCard card = QuickAccessStore.primaryCard(this);
        String deepLink = card == null ? "kartochki://add" : "kartochki://fav";
        Intent intent = QuickAccessStore.openIntent(this, deepLink);
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                PendingIntent pending = PendingIntent.getActivity(
                    this,
                    1001,
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                startActivityAndCollapse(pending);
            } else {
                //noinspection deprecation
                startActivityAndCollapse(intent);
            }
        } catch (Exception ignored) {
            // система может запретить сворачивание панели — не критично
        }
    }

    private void updateTile() {
        Tile tile = getQsTile();
        if (tile == null) return;
        QuickAccessStore.QuickCard card = QuickAccessStore.primaryCard(this);
        String label = card == null ? "Карточка" : card.name;
        String subtitle = card == null ? "Добавьте карту в приложении" : card.maskedNumber;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            tile.setLabel(label);
            if (subtitle != null && !subtitle.isEmpty()) tile.setSubtitle(subtitle);
        } else {
            tile.setContentDescription(label);
        }
        tile.setIcon(Icon.createWithResource(this, R.drawable.ic_tile_card));
        tile.setState(Tile.STATE_ACTIVE);
        tile.updateTile();
    }
}
