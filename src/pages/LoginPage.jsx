import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '@/api/apiClient';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import GoogleIcon from '@/components/GoogleIcon';
import { Mail, Lock, Loader2 } from 'lucide-react';
import { motion } from 'framer-motion';

const DEMO_ACCOUNTS = [
  { label: 'Citizen (Madhapur)', email: 'citizen@sadaksaathi.in' },
  { label: 'Junior Officer', email: 'junior@sadaksaathi.in' },
  { label: 'Road Inspector', email: 'inspector@sadaksaathi.in' },
  { label: 'Executive Engineer', email: 'engineer@sadaksaathi.in' },
  { label: 'District Authority', email: 'district@sadaksaathi.in' },
  { label: 'State Authority', email: 'state@sadaksaathi.in' },
  { label: 'Contractor', email: 'contractor@sadaksaathi.in' },
  { label: 'Admin', email: 'admin@sadaksaathi.in' },
  { label: 'Super Admin', email: 'superadmin@sadaksaathi.in' },
];

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleOpen, setGoogleOpen] = useState(false);
  const [googleEmail, setGoogleEmail] = useState('');
  const [googleName, setGoogleName] = useState('');
  const [googleLoading, setGoogleLoading] = useState(false);
  const gsiRef = useRef(null);
  const { checkUserAuth } = useAuth();
  const navigate = useNavigate();

  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

  useEffect(() => {
    if (!googleClientId) return;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.accounts?.id && gsiRef.current) {
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: async (response) => {
            setError('');
            setGoogleLoading(true);
            try {
              await api.auth.googleLogin({ id_token: response.credential });
              await checkUserAuth();
              navigate('/profile');
            } catch (err) {
              setError(err.message || 'Google Sign-In failed');
            } finally {
              setGoogleLoading(false);
            }
          },
        });
        window.google.accounts.id.renderButton(gsiRef.current, {
          theme: 'outline',
          size: 'large',
          width: 360,
          text: 'continue_with',
        });
      }
    };
    document.body.appendChild(script);
    return () => {
      document.body.removeChild(script);
    };
  }, [googleClientId, checkUserAuth, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.auth.login(email, password);
      await checkUserAuth();
      navigate('/profile');
    } catch (err) {
      setError(err.message || 'Invalid email or password');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoGoogleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setGoogleLoading(true);
    try {
      await api.auth.googleLogin({
        email: googleEmail.trim(),
        full_name: googleName.trim() || googleEmail.split('@')[0],
      });
      setGoogleOpen(false);
      await checkUserAuth();
      navigate('/profile');
    } catch (err) {
      setError(err.message || 'Google Sign-In failed');
    } finally {
      setGoogleLoading(false);
    }
  };

  const fillDemo = (demoEmail) => {
    setEmail(demoEmail);
    setPassword('Sadak@2026');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md"
      >
        <div className="text-center mb-5 flex flex-col items-center">
          <img src="/logo.svg" alt="Sadak Saathi" className="w-12 h-12 rounded-xl shadow-xl mb-2" />
          <h1 className="text-2xl font-bold text-white font-sora">Sadak Saathi</h1>
          <p className="text-blue-200/70 mt-0.5 text-xs">Your road companion. Roads made accountable.</p>
        </div>

        <div className="bg-white/95 backdrop-blur-xl rounded-3xl shadow-2xl p-6 space-y-5">
          <h2 className="text-xl font-bold text-foreground font-sora text-center">Sign In</h2>

          {error && (
            <div className="p-3 rounded-xl bg-destructive/10 text-destructive text-xs font-medium">
              {error}
            </div>
          )}

          {/* Google Sign-In */}
          <div>
            {googleClientId ? (
              <div ref={gsiRef} className="flex justify-center" />
            ) : (
              <Button
                type="button"
                variant="outline"
                className="w-full h-11 text-sm font-medium border border-border hover:bg-gray-50 flex items-center justify-center gap-2.5"
                onClick={() => setGoogleOpen(true)}
                disabled={googleLoading}
              >
                <GoogleIcon className="w-4 h-4" />
                Continue with Google
              </Button>
            )}
          </div>

          <div className="relative flex items-center">
            <div className="flex-grow border-t border-border/60" />
            <span className="mx-3 text-[11px] uppercase text-muted-foreground">or with email</span>
            <div className="flex-grow border-t border-border/60" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <div className="relative">
                <Mail className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
                <Input
                  id="email"
                  type="email"
                  placeholder="citizen@sadaksaathi.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-9"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                <Link to="/forgot-password" className="text-xs text-primary hover:underline">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
                <Input
                  id="password"
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-9"
                  required
                />
              </div>
            </div>

            <Button type="submit" className="w-full gradient-primary border-0 text-white h-11" disabled={loading}>
              {loading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              Sign In
            </Button>
          </form>

          <div className="pt-2 border-t border-border/60">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase mb-2">
              Quick-Fill Hyderabad Demo Logins (Password: Sadak@2026)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => fillDemo(acc.email)}
                  className="text-[11px] px-2 py-1 rounded-md bg-secondary hover:bg-accent text-foreground transition-colors"
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>

          <p className="text-center text-xs text-muted-foreground">
            New to Sadak Saathi?{' '}
            <Link to="/register" className="text-primary font-semibold hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </motion.div>

      {/* Demo Google Sign-In Dialog when VITE_GOOGLE_CLIENT_ID is not set */}
      <Dialog open={googleOpen} onOpenChange={setGoogleOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <GoogleIcon className="w-5 h-5" /> Sign in with Google
            </DialogTitle>
            <DialogDescription className="text-xs">
              Enter your Google email to sign in or create a Citizen account. (Set <code>VITE_GOOGLE_CLIENT_ID</code> for live Google OAuth.)
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleDemoGoogleSubmit} className="space-y-3 pt-2">
            <div className="space-y-1">
              <Label htmlFor="g-email">Google Email</Label>
              <Input
                id="g-email"
                type="email"
                placeholder="yourname@gmail.com"
                value={googleEmail}
                onChange={(e) => setGoogleEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="g-name">Full Name</Label>
              <Input
                id="g-name"
                placeholder="Your Name"
                value={googleName}
                onChange={(e) => setGoogleName(e.target.value)}
              />
            </div>
            <Button type="submit" className="w-full gradient-primary border-0 text-white" disabled={googleLoading}>
              {googleLoading && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              Continue with Google
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
