import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '@/api/apiClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Mail, Loader2 } from 'lucide-react';
import AuthLayout from '@/components/AuthLayout';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.auth.forgotPassword(email);
      setResult(res);
    } catch (err) {
      setError(err.message || 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Forgot Password" subtitle="Generate a password reset token">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <div className="p-3 rounded-xl bg-destructive/10 text-destructive text-xs">{error}</div>}
        {result && (
          <div className="p-3 rounded-xl bg-green-50 border border-green-200 text-green-800 text-xs space-y-1">
            <p className="font-semibold">{result.message}</p>
            {result.reset_token && (
              <p>Demo Reset Token: <code className="font-mono font-bold">{result.reset_token}</code></p>
            )}
            <Link to={`/reset-password${result.reset_token ? `?token=${result.reset_token}` : ''}`} className="inline-block text-primary underline font-semibold mt-1">
              Proceed to Reset Password →
            </Link>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="email">Registered Email</Label>
          <div className="relative">
            <Mail className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="pl-9" required />
          </div>
        </div>

        <Button type="submit" className="w-full gradient-primary border-0 text-white" disabled={loading}>
          {loading && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
          Request Reset Token
        </Button>

        <p className="text-center text-xs text-muted-foreground">
          <Link to="/login" className="text-primary hover:underline">Back to Sign In</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
