package ru.kartochki.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.graphics.Bitmap;
import android.net.Uri;
import android.widget.RemoteViews;

/** Виджет 2×1: код карты по умолчанию (или первой карты) + название. Нажатие открывает карту. */
public class CardWidgetProvider extends AppWidgetProvider {

    public static final String ACTION_REFRESH = "ru.kartochki.app.action.REFRESH";
    private static final int PENDING_REQUEST = 2001;

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new android.content.ComponentName(context, CardWidgetProvider.class));
        if (ids == null || ids.length == 0) return;
        QuickAccessStore.QuickCard card = QuickAccessStore.primaryCard(context);
        RemoteViews views = buildViews(context, card);
        for (int id : ids) manager.updateAppWidget(id, views);
    }

    static RemoteViews buildViews(Context context, QuickAccessStore.QuickCard card) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_card);
        String deepLink;
        if (card == null) {
            views.setTextViewText(R.id.widget_card_name, "Добавьте карту");
            views.setImageViewBitmap(R.id.widget_card_barcode, null);
            views.setViewVisibility(R.id.widget_card_empty, android.view.View.VISIBLE);
            deepLink = "kartochki://add";
        } else {
            views.setTextViewText(R.id.widget_card_name, card.name);
            views.setViewVisibility(R.id.widget_card_empty, android.view.View.GONE);
            Bitmap bmp = QuickAccessStore.barcodeBitmap(context, card.id);
            if (bmp != null) {
                views.setImageViewBitmap(R.id.widget_card_barcode, bmp);
            } else {
                views.setImageViewBitmap(R.id.widget_card_barcode, null);
                views.setViewVisibility(R.id.widget_card_empty, android.view.View.VISIBLE);
            }
            deepLink = "kartochki://c/" + Uri.encode(card.id);
        }
        PendingIntent pending = PendingIntent.getActivity(
            context,
            PENDING_REQUEST,
            QuickAccessStore.openIntent(context, deepLink),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_card_root, pending);
        return views;
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        QuickAccessStore.QuickCard card = QuickAccessStore.primaryCard(context);
        RemoteViews views = buildViews(context, card);
        for (int id : appWidgetIds) appWidgetManager.updateAppWidget(id, views);
    }

    @Override
    public void onReceive(Context context, android.content.Intent intent) {
        super.onReceive(context, intent);
        if (intent != null && ACTION_REFRESH.equals(intent.getAction())) updateAll(context);
    }
}
