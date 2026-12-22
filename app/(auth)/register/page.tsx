// app/(auth)/register/page.tsx
import { RegisterFlow } from "./register-flow";

export const metadata = {
  title: "ثبت‌نام در کوی یار",
  description: "با شماره موبایل ثبت‌نام کن و به محله هوشمند بپیوند",
};

export default function RegisterPage() {
  return <RegisterFlow />;
}
