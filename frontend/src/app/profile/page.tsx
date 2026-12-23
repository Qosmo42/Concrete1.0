"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  Shield,
  User as UserIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/context/auth-context";
import { ApiError } from "@/lib/api";
import {
  changePasswordSchema,
  profileSchema,
  type ChangePasswordFormValues,
  type ProfileFormValues,
} from "@/lib/auth";

export default function ProfilePage() {
  const router = useRouter();
  const {
    user,
    isLoading,
    isAuthenticated,
    updateProfile,
    changePassword,
    logout,
  } = useAuth();
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pwStatusMsg, setPwStatusMsg] = useState<string | null>(null);
  const [pwErrorMsg, setPwErrorMsg] = useState<string | null>(null);
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: "",
      avatarUrl: "",
      shippingAddress: "",
    },
  });

  const {
    register: registerPw,
    handleSubmit: handleSubmitPw,
    reset: resetPw,
    formState: { errors: pwErrors, isSubmitting: isSubmittingPw },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmNewPassword: "",
    },
  });

  useEffect(() => {
    if (user) {
      reset({
        name: user.name,
        avatarUrl: user.avatarUrl ?? "",
        shippingAddress: user.shippingAddress ?? "",
      });
    }
  }, [user, reset]);

  async function onSubmit(values: ProfileFormValues) {
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await updateProfile({
        name: values.name,
        avatarUrl: values.avatarUrl || null,
        shippingAddress: values.shippingAddress || null,
      });
      setStatusMsg("Profile updated successfully.");
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Failed to update profile."
      );
    }
  }

  async function onPasswordSubmit(values: ChangePasswordFormValues) {
    setPwStatusMsg(null);
    setPwErrorMsg(null);
    try {
      await changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      resetPw();
      setPwStatusMsg(
        "Password updated. All other active sessions have been signed out."
      );
    } catch (err) {
      setPwErrorMsg(
        err instanceof ApiError ? err.message : "Failed to change password."
      );
    }
  }

  async function handleLogout() {
    await logout();
    router.push("/login");
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-12">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-72 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <Card>
          <CardHeader>
            <CardTitle>Sign in required</CardTitle>
            <CardDescription>
              You need an active account session to view and edit your profile.
            </CardDescription>
          </CardHeader>
          <CardFooter className="justify-center gap-3">
            <Link href="/login?next=/profile">
              <Button>Sign In</Button>
            </Link>
            <Link href="/register?next=/profile">
              <Button variant="outline">Create Account</Button>
            </Link>
          </CardFooter>
        </Card>
      </div>
    );
  }

  const memberSince = user.createdAt
    ? new Date(user.createdAt).toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--ink-primary)]">
            Account Profile
          </h1>
          <p className="text-sm text-[var(--ink-secondary)]">
            Manage your personal details, default shipping address, and
            password.
          </p>
        </div>
        <Button variant="outline" onClick={handleLogout}>
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign Out
        </Button>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
                <UserIcon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <CardTitle>{user.name}</CardTitle>
                <CardDescription className="font-mono text-xs">
                  {user.email}
                  {memberSince ? ` · Joined ${memberSince}` : ""}
                </CardDescription>
              </div>
            </div>
            <Badge
              variant={
                user.role === "SELLER" || user.role === "ADMIN"
                  ? "success"
                  : "secondary"
              }
            >
              <Shield className="mr-1 h-3 w-3" aria-hidden="true" />
              {user.role}
            </Badge>
          </div>
        </CardHeader>

        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <CardContent className="space-y-4">
            {statusMsg && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-md border border-[var(--accent-forest)] bg-[var(--accent-forest-soft)] px-3 py-2 text-sm text-[var(--accent-forest)]"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {statusMsg}
              </div>
            )}
            {errorMsg && (
              <div
                role="alert"
                className="rounded-md border border-[var(--accent-danger)] bg-[var(--accent-danger-soft)] px-3 py-2 text-sm text-[var(--accent-danger)]"
              >
                {errorMsg}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="name">Full Name</Label>
              <Input
                id="name"
                aria-invalid={Boolean(errors.name)}
                {...register("name")}
              />
              {errors.name && (
                <p className="text-xs text-[var(--accent-danger)]">
                  {errors.name.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="avatarUrl">Avatar Image URL (Optional)</Label>
              <Input
                id="avatarUrl"
                placeholder="https://..."
                aria-invalid={Boolean(errors.avatarUrl)}
                {...register("avatarUrl")}
              />
              {errors.avatarUrl && (
                <p className="text-xs text-[var(--accent-danger)]">
                  {errors.avatarUrl.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="shippingAddress">Default Shipping Address</Label>
              <Input
                id="shippingAddress"
                placeholder="42 University Ave, Apt 3B"
                aria-invalid={Boolean(errors.shippingAddress)}
                {...register("shippingAddress")}
              />
              {errors.shippingAddress && (
                <p className="text-xs text-[var(--accent-danger)]">
                  {errors.shippingAddress.message}
                </p>
              )}
            </div>
          </CardContent>

          <CardFooter className="justify-end">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              Save Changes
            </Button>
          </CardFooter>
        </form>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <KeyRound
              className="h-4 w-4 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
            Security &amp; Password
          </CardTitle>
          <CardDescription>
            Updating your password rotates your tokens and signs out other
            devices.
          </CardDescription>
        </CardHeader>

        <form onSubmit={handleSubmitPw(onPasswordSubmit)} noValidate>
          <CardContent className="space-y-4">
            {pwStatusMsg && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-md border border-[var(--accent-forest)] bg-[var(--accent-forest-soft)] px-3 py-2 text-sm text-[var(--accent-forest)]"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {pwStatusMsg}
              </div>
            )}
            {pwErrorMsg && (
              <div
                role="alert"
                className="rounded-md border border-[var(--accent-danger)] bg-[var(--accent-danger-soft)] px-3 py-2 text-sm text-[var(--accent-danger)]"
              >
                {pwErrorMsg}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="currentPassword">Current Password</Label>
              <div className="relative">
                <Input
                  id="currentPassword"
                  type={showCurrentPw ? "text" : "password"}
                  autoComplete="current-password"
                  className="pr-10"
                  aria-invalid={Boolean(pwErrors.currentPassword)}
                  {...registerPw("currentPassword")}
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPw((prev) => !prev)}
                  aria-label={
                    showCurrentPw
                      ? "Hide current password"
                      : "Show current password"
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-sm p-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                >
                  {showCurrentPw ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {pwErrors.currentPassword && (
                <p className="text-xs text-[var(--accent-danger)]">
                  {pwErrors.currentPassword.message}
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="newPassword">New Password</Label>
                <div className="relative">
                  <Input
                    id="newPassword"
                    type={showNewPw ? "text" : "password"}
                    placeholder="Minimum 8 characters"
                    autoComplete="new-password"
                    className="pr-10"
                    aria-invalid={Boolean(pwErrors.newPassword)}
                    {...registerPw("newPassword")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPw((prev) => !prev)}
                    aria-label={
                      showNewPw ? "Hide new password" : "Show new password"
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-sm p-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                  >
                    {showNewPw ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {pwErrors.newPassword && (
                  <p className="text-xs text-[var(--accent-danger)]">
                    {pwErrors.newPassword.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirmNewPassword">Confirm New Password</Label>
                <Input
                  id="confirmNewPassword"
                  type={showNewPw ? "text" : "password"}
                  placeholder="Re-enter new password"
                  autoComplete="new-password"
                  aria-invalid={Boolean(pwErrors.confirmNewPassword)}
                  {...registerPw("confirmNewPassword")}
                />
                {pwErrors.confirmNewPassword && (
                  <p className="text-xs text-[var(--accent-danger)]">
                    {pwErrors.confirmNewPassword.message}
                  </p>
                )}
              </div>
            </div>
          </CardContent>

          <CardFooter className="justify-end">
            <Button type="submit" variant="outline" disabled={isSubmittingPw}>
              {isSubmittingPw && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              Update Password
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
