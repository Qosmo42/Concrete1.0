// app/lib/auth.ts
import { apiFetch } from "./api";
import type {
  LoginPayload,
  OtpRequestResponse,
  RegisterPayload,
  RequestOtpPayload,
  ResetPasswordPayload,
  TokenResponse,
  UserOut,
  UserVerifyPayload,
  VerifyOtpPayload,
  VerifyResetPasswordPayload,
  MessageResponse,
  UpdateProfilePayload,
} from "@/app/types/auth";

const P = "/auth";

export const authApi = {
  register: (payload: RegisterPayload) =>
    apiFetch<TokenResponse>(`${P}/user_create/`, {
      method: "POST",
      body: payload,
    }),

  login: (payload: LoginPayload) =>
    apiFetch<TokenResponse>(`${P}/login/`, {
      method: "POST",
      body: payload,
    }),

  requestOtp: (payload: RequestOtpPayload) =>
    apiFetch<OtpRequestResponse>(`${P}/request_otp_phone/`, {
      method: "POST",
      body: payload,
    }),

  verifyOtp: (payload: VerifyOtpPayload) =>
    apiFetch<TokenResponse>(`${P}/verify_otp_phone/`, {
      method: "POST",
      body: payload,
    }),

  verifyResetPassword: (payload: VerifyResetPasswordPayload) =>
    apiFetch<TokenResponse>(`${P}/verify_reset_password/`, {
      method: "POST",
      body: payload,
    }),

  registerOtpPhone: (phone: string) =>
    apiFetch<OtpRequestResponse>(`${P}/register-otp-phone/`, {
      method: "POST",
      body: { phone },
    }),

  verifyRegisterOtp: (payload: VerifyOtpPayload) =>
    apiFetch<TokenResponse>(`${P}/verify-otp-phone-register/`, {
      method: "POST",
      body: payload,
    }),

  resetPassword: (payload: ResetPasswordPayload, token: string) =>
    apiFetch<MessageResponse>(`${P}/reset-password/`, {
      method: "POST",
      body: payload,
      token,
    }),

  userVerify: (payload: UserVerifyPayload, token: string) =>
    apiFetch<{
      user: number;
      nation_code: string;
      is_verify_phone_and_nation_code: boolean;
    }>(`${P}/user_verify/`, {
      method: "POST",
      body: payload,
      token,
    }),

  userVerifyStatus: (token: string) =>
    apiFetch<{
      user: number;
      nation_code: string;
      is_verify_phone_and_nation_code: boolean;
    }>(`${P}/user_verify`, { token }),

  me: (token: string) => apiFetch<UserOut>(`${P}/me`, { token }),

  updateMe: (payload: UpdateProfilePayload, token: string) =>
    apiFetch<UserOut>(`${P}/me`, { method: "PATCH", body: payload, token }),
};
