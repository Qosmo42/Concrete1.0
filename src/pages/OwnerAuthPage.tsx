import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Upload, ArrowLeft, Clock, Eye, EyeOff } from 'lucide-react';
import { loginStaffUser, registerCafeOwner, uploadAssetFile } from '../services/database';
import { useAuth } from '../context/AuthContext';
import { CURATED_DISH_GALLERY, DISH_IMAGES } from '../lib/defaultData';
import { isPlatformAdminUser } from '../lib/constants';
import type { BusinessCategory } from '../types/models';
import { SafeImage } from '../components/common/SafeImage';
import { BrandLogo } from '../components/common/BrandLogo';

interface OwnerAuthPageProps {
  initialMode?: 'login' | 'register';
}

const CATEGORIES: BusinessCategory[] = [
  'Specialty Cafe',
  'Restaurant',
  'Bakery & Patisserie',
  'Roastery',
  'Dessert Bar',
  'Bistro',
];

export const OwnerAuthPage: React.FC<OwnerAuthPageProps> = ({ initialMode = 'login' }) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const navigate = useNavigate();
  const { setStaffSession } = useAuth();

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Registration state
  const [ownerName, setOwnerName] = useState('');
  const [cafeName, setCafeName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [address, setAddress] = useState('');
  const [businessCategory, setBusinessCategory] = useState<BusinessCategory>('Specialty Cafe');
  const [openingHours, setOpeningHours] = useState('8:00 AM – 10:30 PM');
  const [googleReviewUrl, setGoogleReviewUrl] = useState('');
  const [logoUrl, setLogoUrl] = useState<string>(DISH_IMAGES.espressoLatte);
  const [coverUrl, setCoverUrl] = useState<string>(DISH_IMAGES.almondCroissant);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const [pendingApprovalCafe, setPendingApprovalCafe] = useState<{
    name: string;
    email: string;
  } | null>(null);

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (url: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await uploadAssetFile(file, 'cafe-branding');
      setter(url);
    } catch {
      setError('Could not process uploaded image.');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const user = await loginStaffUser(loginEmail, loginPassword);
      setStaffSession(user);
      if (isPlatformAdminUser(user)) {
        navigate('/admin', { replace: true });
      } else {
        navigate('/owner', { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      const { cafe } = await registerCafeOwner({
        ownerName,
        cafeName,
        email,
        phone,
        password,
        address,
        logoUrl,
        coverUrl,
        businessCategory,
        openingHours,
        googleReviewUrl,
      });
      // Do NOT log in or enter dashboard until Admin explicitly approves this cafe
      setStaffSession(null);
      setPendingApprovalCafe({ name: cafe.name, email: cafe.email });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF6F0] flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-[#E8DFD3] sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link
            to="/cafe/roast-and-bloom"
            className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0"
            aria-label="CremaStamp Home"
          >
            <BrandLogo variant="header" />
          </Link>
          <div className="flex items-center gap-4 text-sm font-medium text-[#6B472E]">
            <Link
              to="/cafe/roast-and-bloom"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E8DFD3] hover:bg-[#FAF6F0] hover:text-[#2C1E16] whitespace-nowrap shrink-0 text-xs sm:text-sm"
            >
              <ArrowLeft className="w-4 h-4" />
              Customer Menu
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10">
        <div className="max-w-2xl mx-auto space-y-6">
          {/* Exact CremaStamp Brand Banner */}
          <BrandLogo variant="banner" />

          {/* Mode Switcher Header */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#2C1E16]">
                {mode === 'login' ? 'Welcome Back to CremaStamp' : 'Register Your Cafe'}
              </h1>
              <p className="text-sm text-[#6B472E] mt-1">
                {mode === 'login'
                  ? 'Sign in once to manage your QR menu, live orders, inventory, staff payroll, and loyalty rewards.'
                  : 'Submit your cafe details for Admin approval and launch your permanent QR menu URL.'}
              </p>
            </div>
          </div>

          <div className="inline-flex p-1 bg-[#F2EAE0] rounded-xl mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-[#2C1E16] shadow-xs'
                  : 'text-[#6B472E] hover:text-[#2C1E16]'
              }`}
            >
              Owner Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'register'
                  ? 'bg-white text-[#2C1E16] shadow-xs'
                  : 'text-[#6B472E] hover:text-[#2C1E16]'
              }`}
            >
              Register New Cafe
            </button>
          </div>

          {error && (
            <div className="mb-5 rounded-xl bg-[#FFF5F5] border border-[#E7B8B2] px-4 py-3 text-sm text-[#9B3426]">
              {error}
            </div>
          )}

          {pendingApprovalCafe ? (
            <div className="bg-white border-2 border-[#EAD4BA] rounded-2xl p-7 sm:p-8 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-[#FFF9F2] border border-[#EAD4BA] flex items-center justify-center mx-auto">
                <Clock className="w-7 h-7 text-[#B45309]" />
              </div>
              <h2 className="font-display text-2xl font-semibold text-[#2C1E16]">
                Approval Request Sent to Admin
              </h2>
              <p className="text-sm text-[#6B472E] leading-relaxed max-w-md mx-auto">
                Thank you for registering <strong>{pendingApprovalCafe.name}</strong> (
                <span className="font-mono text-xs">{pendingApprovalCafe.email}</span>).
                Your request has been sent to the Admin. Once approved, you can sign in to open
                your cafe dashboard and stay permanently logged in.
              </p>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setLoginEmail(pendingApprovalCafe.email);
                    setLoginPassword('');
                    setPendingApprovalCafe(null);
                    setMode('login');
                    setError('');
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-sm font-semibold hover:bg-[#2C1E16] cursor-pointer"
                >
                  Back to Sign In
                </button>
              </div>
            </div>
          ) : mode === 'login' ? (
            <form
              onSubmit={handleLogin}
              className="bg-white border border-[#E8DFD3] rounded-2xl p-6 sm:p-8 space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-[#6B472E] mb-1.5">
                  Owner Email
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="owner@yourcafe.com"
                  className="w-full rounded-xl border border-[#E8DFD3] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#4A2E1B]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6B472E] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showLoginPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-xl border border-[#E8DFD3] px-3.5 py-2.5 pr-11 text-sm focus:outline-none focus:border-[#4A2E1B]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((v) => !v)}
                    aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#8B654B] hover:text-[#2C1E16] cursor-pointer"
                  >
                    {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-[#8B654B]">
                You stay signed in automatically on this device after your first login.
              </p>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-sm font-semibold hover:bg-[#2C1E16] transition-colors disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          ) : (
            <form
              onSubmit={handleRegister}
              className="bg-white border border-[#E8DFD3] rounded-2xl p-6 sm:p-8 space-y-5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                    Owner Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="e.g. Devika Joshi"
                    className="w-full rounded-xl border border-[#E8DFD3] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#4A2E1B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                    Cafe / Business Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={cafeName}
                    onChange={(e) => setCafeName(e.target.value)}
                    placeholder="e.g. Velvet Bean Roastery"
                    className="w-full rounded-xl border border-[#E8DFD3] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#4A2E1B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                    Business Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@yourcafe.com"
                    className="w-full rounded-xl border border-[#E8DFD3] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#4A2E1B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-xl border border-[#E8DFD3] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#4A2E1B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                    Password *
                  </label>
                  <div className="relative">
                    <input
                      type={showRegisterPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full rounded-xl border border-[#E8DFD3] px-3.5 py-2.5 pr-10 text-sm focus:outline-none focus:border-[#4A2E1B]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegisterPassword((v) => !v)}
                      aria-label={showRegisterPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#8B654B] hover:text-[#2C1E16] cursor-pointer"
                    >
                      {showRegisterPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                    Business Category *
                  </label>
                  <select
                    value={businessCategory}
                    onChange={(e) => setBusinessCategory(e.target.value as BusinessCategory)}
                    className="w-full rounded-xl border border-[#E8DFD3] px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:border-[#4A2E1B]"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                  Cafe Street Address *
                </label>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Shop No., Street, Neighbourhood, City"
                  className="w-full rounded-xl border border-[#E8DFD3] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#4A2E1B]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                    Opening Hours *
                  </label>
                  <input
                    type="text"
                    required
                    value={openingHours}
                    onChange={(e) => setOpeningHours(e.target.value)}
                    placeholder="8:00 AM – 10:30 PM"
                    className="w-full rounded-xl border border-[#E8DFD3] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#4A2E1B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                    Google Review URL *
                  </label>
                  <input
                    type="url"
                    required
                    value={googleReviewUrl}
                    onChange={(e) => setGoogleReviewUrl(e.target.value)}
                    placeholder="https://g.page/r/your-cafe/review"
                    className="w-full rounded-xl border border-[#E8DFD3] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#4A2E1B]"
                  />
                </div>
              </div>

              {/* Logo & Cover Upload */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div className="border border-[#E8DFD3] rounded-xl p-3.5 bg-[#FAF6F0]">
                  <p className="text-xs font-semibold text-[#6B472E] mb-2">Cafe Logo</p>
                  <div className="flex items-center gap-3">
                    <SafeImage
                      src={logoUrl}
                      alt="Logo preview"
                      className="w-14 h-14 rounded-xl object-cover border border-[#E8DFD3]"
                    />
                    <div className="flex-1 space-y-1.5">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E8DFD3] text-xs font-semibold text-[#4A2E1B] hover:bg-[#F2EAE0] cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        Upload Logo
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleFileUpload(e, setLogoUrl)}
                        />
                      </label>
                      <select
                        value={logoUrl}
                        onChange={(e) => setLogoUrl(e.target.value)}
                        className="w-full text-xs rounded-lg border border-[#E8DFD3] bg-white px-2 py-1"
                      >
                        {CURATED_DISH_GALLERY.map((g) => (
                          <option key={g.url} value={g.url}>
                            {g.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="border border-[#E8DFD3] rounded-xl p-3.5 bg-[#FAF6F0]">
                  <p className="text-xs font-semibold text-[#6B472E] mb-2">Cover Photo</p>
                  <div className="flex items-center gap-3">
                    <SafeImage
                      src={coverUrl}
                      alt="Cover preview"
                      className="w-14 h-14 rounded-xl object-cover border border-[#E8DFD3]"
                    />
                    <div className="flex-1 space-y-1.5">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E8DFD3] text-xs font-semibold text-[#4A2E1B] hover:bg-[#F2EAE0] cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        Upload Cover
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleFileUpload(e, setCoverUrl)}
                        />
                      </label>
                      <select
                        value={coverUrl}
                        onChange={(e) => setCoverUrl(e.target.value)}
                        className="w-full text-xs rounded-lg border border-[#E8DFD3] bg-white px-2 py-1"
                      >
                        {CURATED_DISH_GALLERY.map((g) => (
                          <option key={g.url} value={g.url}>
                            {g.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3.5 rounded-xl bg-[#2E6F4E] text-white text-sm font-semibold hover:bg-[#23593D] transition-colors disabled:opacity-60 cursor-pointer"
              >
                {busy
                  ? 'Sending Approval Request...'
                  : 'Submit Cafe for Admin Approval'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
