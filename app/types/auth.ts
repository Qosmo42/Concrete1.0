// app/types/auth.ts

export type OtpType = "login" | "reset_password" | "register";
export type UserRole = "Resident" | "Manager";

export interface UserOut {
  id?: number;
  phone: string;
  username: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  role: UserRole;
  is_verified?: boolean;
  is_staff: boolean;
}

export interface UpdateProfilePayload {
  username?: string;
  email?: string;
  first_name?: string;
  last_name?: string;
}

export interface UserResponse {
  id?: number;
  phone: string;
  username?: string | null;
  email: string;
  role: UserRole;
  is_staff: boolean;
  first_name?: string;
  last_name?: string;
  is_verified?: boolean;
}

export interface TokenResponse {
  refresh: string;
  access: string;
  access_token_life_time: string;
  refresh_token_life_time: string;
  user: UserResponse;
}

export interface MessageResponse {
  message: string;
}

export interface OtpRequestResponse {
  otp_time: number;
  message: string;
}

/* ─── Request payloads ─── */

export interface RegisterPayload {
  phone: string;
  password: string;
  confirm_password: string;
  email: string;
  username?: string;
}

export interface LoginPayload {
  phone: string;
  password: string;
}

export interface RequestOtpPayload {
  phone: string;
  otp_type: OtpType;
}

export interface VerifyOtpPayload {
  phone: string;
  code: string;
}

export interface VerifyResetPasswordPayload {
  phone: string;
  password: string;
  confirm_password: string;
  code: string;
}

export interface ResetPasswordPayload {
  old_password: string;
  new_password: string;
  confirm_password: string;
}

export interface UserVerifyPayload {
  nation_code: string;
}
