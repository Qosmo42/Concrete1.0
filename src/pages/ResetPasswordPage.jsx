import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '@/api/apiClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lock, KeyRound, Loader2 } from 'lucide-react';
import AuthLayout from '@/components/AuthLayout';

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const [token, setToken] = useState(params.get('token') || '');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.auth.resetPassword(token, password);
      setSuccess(true);
    } catch (err) {
      setError(err.message || 'Reset failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Reset Password" subtitle="Set a new password for your account">
      {success ? (
        <div className="space-y-4 text-center">
          <div className="p-3 rounded-xl bg-green-50 border border-green-200 text-green-800 text-sm">
            Password updated successfully!
          </div>
          <Link to="/login">
            <Button className="w-full gradient-primary border-0 text-white">Sign In Now</Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <div className="p-3 rounded-xl bg-destructive/10 text-destructive text-xs">{error}</div>}
          <div className="space-y-1.5">
            <Label htmlFor="token">Reset Token</Label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
              <Input id="token" value={token} onChange={(e) => setToken(e.target.value)} className="pl-9" required />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">New Password</Label>
            <div className="relative">
              <Lock className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
              <Input id="password" type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} className="pl-9" required />
            </div>
          </div>
          <Button type="submit" className="w-full gradient-primary border-0 text-white" disabled={loading}>
            {loading && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
            Update Password
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
