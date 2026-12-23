import { useEffect, useState } from 'react'
import { useI18n } from './i18n'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { applySchedule, isNative, loadReminders, saveReminders, syncItemNotifications, webItemTick, webTick, type Reminder } from './notify'

export const useDefaultTexts = () => {
  const { t } = useI18n()
  return { materials: t.rem_materials, tools: t.rem_tools, morning: t.rem_morning, endday: t.rem_endday, friday: t.rem_friday } as Record<string, string>
}
export function useReminderState() {
  const [list, setList] = useState<Reminder[]>(loadReminders)
  const update = (l: Reminder[]) => { setList(l); saveReminders(l) }
  return [list, update] as const
}

/** Mount once (App): re-schedules on start / language change (native), or ticks while open (web). */
export function useReminderEngine() {
  const { t } = useI18n(); const defaults = useDefaultTexts()
  const lang = JSON.stringify(defaults)
  useEffect(() => {
    if (isNative()) { applySchedule(loadReminders(), defaults, t.appName).catch(() => { /* shown on the Notifications page */ }); return }
    const tick = () => { webTick(loadReminders(), defaults, t.appName); void webItemTick(t.appName, t.itemRemBody) }
    const iv = setInterval(tick, 20000)
    return () => clearInterval(iv)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang])
  // Items with a notification: re-sync Android's alarms whenever an item is added, edited, prepared, deleted or synced.
  const withReminder = useLiveQuery(() => db.items.filter(i => !!i.remindAt).toArray(), [])
  const key = JSON.stringify((withReminder ?? []).map(i => [i.id, i.remindAt, i.prepared, i.deletedAt ?? 0, i.name]))
  useEffect(() => {
    if (withReminder && isNative()) syncItemNotifications(withReminder, t.appName, t.itemRemBody).catch(() => { /* permission problems are shown when the reminder is set */ })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, lang])
}
