package ru.kartochki.app;

import android.graphics.Bitmap;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.service.quicksettings.TileService;
import android.view.Window;
import android.view.WindowManager;
import org.json.JSONObject;

/**
 * Нативный мост «Карточек» для Android:
 * яркость/пробуждение экрана, синхронизация быстрого доступа (виджеты, плитка, ярлыки),
 * закрепление виджета на домашнем экране.
 */
@CapacitorPlugin(name = "CardsNative")
public class CardsNativePlugin extends Plugin {

    @PluginMethod
    public void setBrightness(PluginCall call) {
        Double raw = call.getDouble("value", 1.0);
        final float value = raw == null ? 1f : raw.floatValue();
        if (getActivity() == null) {
            call.resolve();
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                Window window = getActivity().getWindow();
                WindowManager.LayoutParams lp = window.getAttributes();
                lp.screenBrightness = value < 0 ? WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE : Math.max(0.01f, Math.min(1f, value));
                window.setAttributes(lp);
            } catch (Exception e) {
                // яркость не критична для показа кода
            }
        });
        call.resolve();
    }

    @PluginMethod
    public void setKeepAwake(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled", Boolean.FALSE);
        final boolean on = enabled != null && enabled;
        if (getActivity() == null) {
            call.resolve();
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                Window window = getActivity().getWindow();
                if (on) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            } catch (Exception e) {
                // не критично
            }
        });
        call.resolve();
    }

    @PluginMethod
    public void syncQuickAccess(PluginCall call) {
        String json = call.getString("json", "{}");
        JSObject images = call.getObject("images");
        try {
            QuickAccessStore.save(getContext(), json == null ? "{}" : json, images == null ? new JSONObject() : images);
            updateSurfaces();
            call.resolve();
        } catch (Exception e) {
            call.reject("Не удалось сохранить быстрый доступ", e);
        }
    }

    @PluginMethod
    public void pinWidget(PluginCall call) {
        JSObject result = new JSObject();
        try {
            if (getActivity() == null || android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.O) {
                result.put("pinned", false);
                call.resolve(result);
                return;
            }
            AppWidgetManager manager = AppWidgetManager.getInstance(getContext());
            ComponentName provider = new ComponentName(getContext(), CardWidgetProvider.class);
            boolean pinned = manager.isRequestPinAppWidgetSupported() && manager.requestPinAppWidget(provider, null, null);
            result.put("pinned", pinned);
        } catch (Exception e) {
            result.put("pinned", false);
        }
        call.resolve(result);
    }

    private void updateSurfaces() {
        try {
            CardWidgetProvider.updateAll(getContext());
            LaunchWidgetProvider.updateAll(getContext());
        } catch (Exception ignored) {
            // виджеты могли быть не добавлены
        }
        try {
            ShortcutsManager.update(getContext());
        } catch (Exception ignored) {
            // ярлыки не поддерживаются лаунчером
        }
        try {
            TileService.requestListeningState(getContext(), new ComponentName(getContext(), CardsTileService.class));
        } catch (Exception ignored) {
            // плитка ещё не добавлена
        }
    }
}
