import { StatusBar, Style } from '@capacitor/status-bar';
import { useEffect } from 'react';

export const useStatusBar = (style: 'light' | 'dark', backgroundColor?: string) => {
  useEffect(() => {
    const updateStatusBar = async () => {
      try {
        // Đổi style chữ: 'light' (chữ đen cho nền sáng), 'dark' (chữ trắng cho nền tối)
        await StatusBar.setStyle({ 
          style: style === 'light' ? Style.Light : Style.Dark 
        });

        // Đổi màu nền thanh trạng thái (Android)
        if (backgroundColor) {
          await StatusBar.setBackgroundColor({ color: backgroundColor });
        }
      } catch {
        console.warn("StatusBar không hỗ trợ trên trình duyệt");  // Chỉ hoạt động trên mobile
      }
    };

    updateStatusBar();
  }, [style, backgroundColor]);
};
