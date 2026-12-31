import './bootstrap';
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
    AlertCircle,
    ArrowRight,
    Building2,
    Eye,
    EyeOff,
    Loader2,
    Lock,
    LogOut,
    Mail,
    ShieldCheck,
    Store,
} from 'lucide-react';
import axios from 'axios';
import { ShopPortal } from './shop/ShopPortal';
import type { ShopAuthUser } from './shop/types';

interface AuthUserPayload {
    id?: number;
    name: string;
    email: string;
    role: 'super_admin' | 'distributor' | 'shop_owner';
    businessName?: string | null;
    distributorCode?: string | null;
    subscriptionPlan?: string | null;
    industry?: string | null;
    shopName?: string | null;
    shopLogo?: string | null;
    ownerName?: string | null;
    contactNo?: string | null;
    location?: string | null;
}

interface Bee2BixBootPayload {
    pageMode: 'login' | 'distributor' | 'shop';
    authUser: AuthUserPayload | null;
    csrfToken: string;
}

declare global {
    interface Window {
        __BEE2BIX__?: Bee2BixBootPayload;
    }
}

const csrfToken =
    window.__BEE2BIX__?.csrfToken ||
    document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
    '';

if (csrfToken) {
    axios.defaults.headers.common['X-CSRF-TOKEN'] = csrfToken;
}

function UnifiedLoginPage() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [remember, setRemember] = useState(true);
    const [showPassword, setShowPassword] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (isSubmitting) return;

        setErrorMessage(null);

        const trimmedEmail = email.trim();
        if (!trimmedEmail || !password) {
            setErrorMessage('Please enter both your email address and password.');
            return;
        }

        setIsSubmitting(true);

        try {
            const response = await axios.post('/login', {
                email: trimmedEmail,
                password,
                remember,
            });

            if (response.data?.ok && response.data?.redirect_to) {
                window.location.assign(response.data.redirect_to);
                return;
            }

            setErrorMessage('Unexpected server response. Please try again.');
        } catch (error) {
            if (axios.isAxiosError(error)) {
                const serverMessage =
                    error.response?.data?.message ||
                    error.response?.data?.errors?.email?.[0] ||
                    'Invalid email address or password.';
                setErrorMessage(serverMessage);
            } else {
                setErrorMessage('Unable to sign in right now. Please try again.');
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="min-h-screen bg-hero-mesh flex flex-col text-navy">
            <header className="border-b border-light-grey bg-white/95 backdrop-blur-md">
                <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:h-[72px] sm:px-6 lg:px-8">
                    <a href="/" className="flex items-center gap-2">
                        <img
                            src="/images/bee2bix-logo.png"
                            alt="Bee2Bix"
                            className="h-9 w-auto object-contain sm:h-10"
                        />
                    </a>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-light-grey px-3.5 py-1.5 font-heading text-xs font-bold uppercase tracking-wider text-navy">
                        <ShieldCheck className="h-3.5 w-3.5 text-honey-dark" />
                        Unified Portal Sign In
                    </span>
                </div>
            </header>

            <main className="flex-1 flex items-center py-10 sm:py-16">
                <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
                    <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
                        {/* Left Brand & Role Overview Column */}
                        <div className="lg:col-span-6">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-navy/10 bg-white px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-navy shadow-sm">
                                <ShieldCheck className="h-3.5 w-3.5 text-honey-dark" />
                                One Login • Smart Role Routing
                            </span>
                            <h1 className="mt-4 font-heading text-3xl font-extrabold leading-tight tracking-tight text-navy sm:text-4xl lg:text-[44px]">
                                Welcome Back to{' '}
                                <span className="text-honey-dark">Bee2Bix</span>
                            </h1>
                            <p className="mt-3 text-sm leading-relaxed text-navy/75 sm:text-base">
                                Sign in once with your email and password. Bee2Bix automatically
                                verifies your account role and directs you straight to your
                                workspace.
                            </p>

                            <div className="mt-7 space-y-3.5">
                                <div className="flex items-start gap-3.5 rounded-2xl border border-navy/10 bg-white/90 p-4 shadow-sm">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy text-honey">
                                        <ShieldCheck className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <h2 className="font-heading text-sm font-bold text-navy">
                                            Super Admin Portal
                                        </h2>
                                        <p className="mt-0.5 text-xs leading-relaxed text-navy/70">
                                            Review onboarding submissions, approve wholesale
                                            distributors, and control monthly subscriptions.
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-start gap-3.5 rounded-2xl border border-navy/10 bg-white/90 p-4 shadow-sm">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy text-honey">
                                        <Building2 className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <h2 className="font-heading text-sm font-bold text-navy">
                                            Distributor Dashboard
                                        </h2>
                                        <p className="mt-0.5 text-xs leading-relaxed text-navy/70">
                                            Manage stock, wholesale pricing, retail shop credit
                                            limits, order queues, PDF invoices, and payments.
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-start gap-3.5 rounded-2xl border border-navy/10 bg-white/90 p-4 shadow-sm">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy text-honey">
                                        <Store className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <h2 className="font-heading text-sm font-bold text-navy">
                                            Shop Owner Mobile Web
                                        </h2>
                                        <p className="mt-0.5 text-xs leading-relaxed text-navy/70">
                                            Place wholesale orders, 1-click re-order, track lorry
                                            deliveries, confirm OTP, and upload bank slips.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Right Login Form Card */}
                        <div className="lg:col-span-6">
                            <div className="overflow-hidden rounded-3xl border border-navy/10 bg-white shadow-dashboard">
                                <div className="h-2 w-full bg-gradient-to-r from-navy via-honey to-navy" />

                                <form onSubmit={handleSubmit} noValidate className="p-6 sm:p-9">
                                    <div className="border-b border-light-grey pb-5">
                                        <h2 className="font-heading text-2xl font-extrabold text-navy">
                                            Sign In to Your Account
                                        </h2>
                                        <p className="mt-1 text-xs text-navy/65">
                                            Enter your credentials to access your assigned dashboard.
                                        </p>
                                    </div>

                                    {errorMessage && (
                                        <div
                                            role="alert"
                                            className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
                                        >
                                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                                            <span>{errorMessage}</span>
                                        </div>
                                    )}

                                    <div className="mt-6 space-y-5">
                                        <div>
                                            <label
                                                htmlFor="login-email"
                                                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-navy/80"
                                            >
                                                <Mail className="h-3.5 w-3.5 text-honey-dark" />
                                                Email Address
                                            </label>
                                            <input
                                                id="login-email"
                                                name="email"
                                                type="email"
                                                autoComplete="email"
                                                required
                                                value={email}
                                                onChange={(e) => {
                                                    setEmail(e.target.value);
                                                    if (errorMessage) setErrorMessage(null);
                                                }}
                                                placeholder="name@company.com"
                                                className="w-full rounded-xl border border-navy/15 bg-white px-4 py-3 text-sm text-navy outline-none transition placeholder:text-navy/40 focus:border-honey focus:ring-2 focus:ring-honey/30"
                                            />
                                        </div>

                                        <div>
                                            <label
                                                htmlFor="login-password"
                                                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-navy/80"
                                            >
                                                <Lock className="h-3.5 w-3.5 text-honey-dark" />
                                                Password
                                            </label>
                                            <div className="relative">
                                                <input
                                                    id="login-password"
                                                    name="password"
                                                    type={showPassword ? 'text' : 'password'}
                                                    autoComplete="current-password"
                                                    required
                                                    value={password}
                                                    onChange={(e) => {
                                                        setPassword(e.target.value);
                                                        if (errorMessage) setErrorMessage(null);
                                                    }}
                                                    placeholder="Enter your password"
                                                    className="w-full rounded-xl border border-navy/15 bg-white px-4 py-3 pr-11 text-sm text-navy outline-none transition placeholder:text-navy/40 focus:border-honey focus:ring-2 focus:ring-honey/30"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => setShowPassword((prev) => !prev)}
                                                    aria-label={
                                                        showPassword
                                                            ? 'Hide password'
                                                            : 'Show password'
                                                    }
                                                    className="absolute inset-y-0 right-0 flex items-center px-3.5 text-navy/50 transition hover:text-navy"
                                                >
                                                    {showPassword ? (
                                                        <EyeOff className="h-4 w-4" />
                                                    ) : (
                                                        <Eye className="h-4 w-4" />
                                                    )}
                                                </button>
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-between">
                                            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-navy/75">
                                                <input
                                                    type="checkbox"
                                                    checked={remember}
                                                    onChange={(e) => setRemember(e.target.checked)}
                                                    className="h-4 w-4 rounded border-navy/25 text-navy focus:ring-honey"
                                                />
                                                <span>Keep me signed in</span>
                                            </label>
                                        </div>

                                        <button
                                            type="submit"
                                            disabled={isSubmitting}
                                            className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl bg-navy px-6 py-3.5 font-heading text-sm font-bold text-white shadow-sm transition hover:bg-navy-light disabled:cursor-not-allowed disabled:opacity-70"
                                        >
                                            {isSubmitting ? (
                                                <>
                                                    <Loader2 className="h-4 w-4 animate-spin text-honey" />
                                                    <span>Verifying &amp; Redirecting...</span>
                                                </>
                                            ) : (
                                                <>
                                                    <span>Sign In</span>
                                                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-honey text-navy">
                                                        <ArrowRight className="h-3.5 w-3.5" />
                                                    </span>
                                                </>
                                            )}
                                        </button>
                                    </div>
                                </form>
                            </div>
                        </div>
                    </div>
                </div>
            </main>

            <footer className="border-t border-light-grey bg-white py-5 text-center text-xs text-navy/60">
                &copy; {new Date().getFullYear()} Bee2Bix B2B Wholesale &amp; Inventory Platform
            </footer>
        </div>
    );
}

function RoleStarterDashboard({
    mode,
    user,
}: {
    mode: 'distributor' | 'shop';
    user: AuthUserPayload;
}) {
    const isDistributor = mode === 'distributor';

    return (
        <div className="min-h-screen bg-hero-mesh flex flex-col text-navy">
            <header className="border-b border-light-grey bg-white/95 backdrop-blur-md">
                <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:h-[72px] sm:px-6 lg:px-8">
                    <div className="flex items-center gap-3">
                        <img
                            src="/images/bee2bix-logo.png"
                            alt="Bee2Bix"
                            className="h-9 w-auto object-contain"
                        />
                        <span className="hidden rounded-full bg-honey/30 px-3 py-1 font-heading text-xs font-bold text-navy sm:inline-block">
                            {isDistributor ? 'Distributor Portal' : 'Shop Owner Portal'}
                        </span>
                    </div>

                    <div className="flex items-center gap-3">
                        <div className="hidden text-right sm:block">
                            <p className="font-heading text-xs font-bold text-navy">
                                {user.name}
                            </p>
                            <p className="text-[11px] text-navy/60">{user.email}</p>
                        </div>
                        <form method="POST" action="/logout">
                            <input type="hidden" name="_token" value={csrfToken} />
                            <button
                                type="submit"
                                className="inline-flex items-center gap-1.5 rounded-xl border border-navy/15 bg-white px-3.5 py-2 font-heading text-xs font-bold text-navy transition hover:bg-light-grey"
                            >
                                <LogOut className="h-3.5 w-3.5 text-honey-dark" />
                                <span>Sign Out</span>
                            </button>
                        </form>
                    </div>
                </div>
            </header>

            <main className="flex-1 flex items-center py-12">
                <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
                    <div className="overflow-hidden rounded-3xl border border-navy/10 bg-white shadow-dashboard">
                        <div className="h-2 w-full bg-gradient-to-r from-navy via-honey to-navy" />
                        <div className="p-7 sm:p-10">
                            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-navy text-honey">
                                {isDistributor ? (
                                    <Building2 className="h-7 w-7" />
                                ) : (
                                    <Store className="h-7 w-7" />
                                )}
                            </div>
                            <h1 className="mt-5 font-heading text-2xl font-extrabold text-navy sm:text-3xl">
                                {isDistributor
                                    ? user.businessName || 'Distributor Dashboard'
                                    : 'Shop Owner Dashboard'}
                            </h1>
                            <p className="mt-2 text-sm leading-relaxed text-navy/75">
                                Welcome, <strong className="text-navy">{user.name}</strong>! Role-based
                                authentication routed you directly to the{' '}
                                {isDistributor ? 'Distributor Portal' : 'Shop Owner Mobile Web Portal'}.
                            </p>

                            {isDistributor && (
                                <dl className="mt-6 grid grid-cols-1 gap-4 rounded-2xl border border-navy/10 bg-light-grey/40 p-5 text-xs sm:grid-cols-3">
                                    <div>
                                        <dt className="font-semibold uppercase tracking-wide text-navy/55">
                                            Distributor Code
                                        </dt>
                                        <dd className="mt-1 font-heading text-sm font-bold text-navy">
                                            {user.distributorCode || '—'}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="font-semibold uppercase tracking-wide text-navy/55">
                                            Industry
                                        </dt>
                                        <dd className="mt-1 font-medium text-navy">
                                            {user.industry || '—'}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="font-semibold uppercase tracking-wide text-navy/55">
                                            Subscription Plan
                                        </dt>
                                        <dd className="mt-1 font-heading text-sm font-bold text-honey-dark">
                                            {user.subscriptionPlan || 'Starter'}
                                        </dd>
                                    </div>
                                </dl>
                            )}
                        </div>
                    </div>
                </div>
            </main>
        </div>
    );
}

function App() {
    const boot = window.__BEE2BIX__;

    if (boot?.pageMode === 'distributor' && boot.authUser) {
        return <RoleStarterDashboard mode="distributor" user={boot.authUser} />;
    }

    if (boot?.pageMode === 'shop' && boot.authUser) {
        return (
            <ShopPortal
                user={boot.authUser as ShopAuthUser}
                csrfToken={csrfToken}
            />
        );
    }

    return <UnifiedLoginPage />;
}

const rootEl = document.getElementById('app');
if (rootEl) {
    createRoot(rootEl).render(
        <React.StrictMode>
            <App />
        </React.StrictMode>
    );
}
