// app/types/notification.type.ts

export interface notificationType {
  id: number;
  title: string;
  content: string;
  url_link: string;
  is_read: boolean;
  user_id: number;
}

export interface notificationResponse {
  items: notificationType[];
  count: number;
}
