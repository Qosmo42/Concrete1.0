import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '@/api/apiClient';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Mail, Lock, User, Loader2 } from 'lucide-react';
import AuthLayout from '@/components/AuthLayout';

const HYDERABAD_LOCALITIES = [
  'Madhapur', 'Gachibowli', 'Banjara Hills', 'Khairatabad',
  'Ameerpet', 'Mehdipatnam', 'Charminar', 'Dilsukhnagar',
  'LB Nagar', 'Uppal', 'Secunderabad', 'Kukatpally',
];

export default function RegisterPage() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [ward, setWard] = useState('Madhapur');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { checkUserAuth } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    setLoading(true);
    try {
      await api.auth.register({ full_name: fullName, email, password, ward });
      await checkUserAuth();
      navigate('/profile');
    } catch (err) {
      setError(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Create Citizen Account" subtitle="Join Sadak Saathi in Hyderabad">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-destructive/10 text-destructive text-xs font-medium">{error}</div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="fullName">Full Name</Label>
          <div className="relative">
            <User className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
            <Input id="fullName" placeholder="Aarav Reddy" value={fullName} onChange={(e) => setFullName(e.target.value)} className="pl-9" required />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <div className="relative">
            <Mail className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
            <Input id="email" type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} className="pl-9" required />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Hyderabad Locality / Ward</Label>
          <Select value={ward} onValueChange={setWard}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {HYDERABAD_LOCALITIES.map((w) => (
                <SelectItem key={w} value={w}>{w}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <div className="relative">
            <Lock className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
            <Input id="password" type="password" placeholder="Min 6 characters" value={password} onChange={(e) => setPassword(e.target.value)} className="pl-9" required minLength={6} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="confirmPassword">Confirm Password</Label>
          <div className="relative">
            <Lock className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
            <Input id="confirmPassword" type="password" placeholder="Repeat password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="pl-9" required minLength={6} />
          </div>
        </div>

        <Button type="submit" className="w-full gradient-primary border-0 text-white h-11" disabled={loading}>
          {loading && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
          Create Account
        </Button>

        <p className="text-center text-xs text-muted-foreground">
          Already have an account? <Link to="/login" className="text-primary font-semibold hover:underline">Sign In</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
