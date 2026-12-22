export interface SessionUser {
  sub: string;
  username: string;
  display_name: string;
  roles: string[];
  is_admin: boolean;
  exp: number;
}

export interface PaginatedData<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface PublicConfig {
  base_path: string;
  auth_enabled: boolean;
  challenge_enabled: boolean;
  android_available: boolean;
}

export interface InitialData {
  config: PublicConfig;
  user: SessionUser | null;
}

export interface ApiResponse<T> {
  code: number;
  message: string;
  data?: T;
}

declare global {
  interface Window {
    __INITIAL_DATA__?: InitialData;
  }
}
