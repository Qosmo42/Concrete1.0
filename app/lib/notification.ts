// app/lib/notification.ts
"use server";

import { notificationTypeResponse } from "../types/notification.type";
import { apiFetch } from "./api";

const P = "/notification/notifications";

// app/lib/notification.ts
export const notif = {
  notifications: (token: string) =>
    apiFetch<notificationTypeResponse>(`${P}`, { token }),
};
