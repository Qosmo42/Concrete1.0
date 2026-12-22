// app/(auth)/forgot-password/page.tsx
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata = {
  title: "فراموشی رمز عبور | کوی یار",
  description: "بازیابی رمز عبور با شماره موبایل",
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
