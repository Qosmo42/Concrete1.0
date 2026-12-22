import axios, { AxiosError } from 'axios';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/authStore';
import type { ApiErrorBody } from '@/types';
import { staticDemoAdapter } from './staticDemo';

/** 前端仅暴露 VITE_ 前缀的公开配置；为空时走同源 /api（开发期由 Vite 代理） */
const baseURL = `${import.meta.env.VITE_API_BASE_URL ?? ''}/api`;
const isStaticDemo = import.meta.env.VITE_STATIC_DEMO === 'true';

export const http = axios.create({
  baseURL,
  timeout: 15000,
  // 仅在 GitHub Pages 等纯静态公网演示构建时启用本地数据闭环适配器
  ...(isStaticDemo ? { adapter: staticDemoAdapter } : {}),
});

// 请求拦截器：自动挂载 Bearer Token
http.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// 响应拦截器：401 自动登出并全局提示
http.interceptors.response.use(
  (res) => res,
  (error: AxiosError<ApiErrorBody>) => {
    const status = error.response?.status;
    const isAuthCall = error.config?.url?.startsWith('/auth/login') || error.config?.url?.startsWith('/auth/register');
    if (status === 401 && !isAuthCall && useAuthStore.getState().token) {
      useAuthStore.getState().logout();
      toast.error('登录已过期，请重新登录');
    } else if (!error.response) {
      toast.error('网络异常，无法连接服务器');
    }
    return Promise.reject(error);
  },
);

export function getErrorMessage(err: unknown, fallback = '操作失败'): string {
  if (err instanceof AxiosError) {
    const body = err.response?.data as ApiErrorBody | undefined;
    const detail = body?.error?.details?.[0]?.message;
    return detail || body?.error?.message || fallback;
  }
  return err instanceof Error ? err.message : fallback;
}
