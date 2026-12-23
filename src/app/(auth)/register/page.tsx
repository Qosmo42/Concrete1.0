
import type { Metadata } from "next";

import RegisterForm from "@/components/RegisterForm";

export const metadata: Metadata = {
  title: "Register",
  description:
    "Create your CampusMart buyer or vendor account.",
};

export default function RegisterPage() {
  return <RegisterForm />;
}
