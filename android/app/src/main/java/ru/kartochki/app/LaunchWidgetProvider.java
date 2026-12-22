package ru.kartochki.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

/** Виджет 1×1: быстрый запуск карты по умолчанию. */
public class LaunchWidgetProvider extends AppWidgetProvider {

    private static final int PENDING_REQUEST = 2002;

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new android.content.ComponentName(context, LaunchWidgetProvider.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews views = buildViews(context);
        for (int id : ids) manager.updateAppWidget(id, views);
    }

    static RemoteViews buildViews(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_launch);
        QuickAccessStore.QuickCard card = QuickAccessStore.primaryCard(context);
        String label = card == null ? "Карта" : card.name;
        if (label.length() > 12) label = label.substring(0, 11) + "…";
        views.setTextViewText(R.id.widget_launch_label, label);
        PendingIntent pending = PendingIntent.getActivity(
            context,
            PENDING_REQUEST,
            QuickAccessStore.openIntent(context, "kartochki://fav"),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_launch_root, pending);
        return views;
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        RemoteViews views = buildViews(context);
        for (int id : appWidgetIds) appWidgetManager.updateAppWidget(id, views);
    }
}
