import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, Eye, EyeOff, LockKeyhole, Mail, Phone, User } from 'lucide-react';
import { api, errorMessage, setToken } from '../api';
import { AuthLayout } from '../components/AuthLayout';
import { Alert, Button, Field, Input } from '../components/ui';
import { useAuth } from '../context';
import type { Tenant } from '../types';

export function RegisterPage() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const [businessName, setBusinessName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ token: string; tenant: Tenant }>('/auth/register', {
        method: 'POST',
        json: {
          businessName: businessName.trim() || undefined,
          ownerName: ownerName.trim() || undefined,
          email: email.trim(),
          phone: phone.trim() || undefined,
          password,
        },
        auth: false,
      });
      setToken(res.token);
      await refresh();
      navigate('/onboarding', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Create your account."
      subtitle="Set up your business, connect WhatsApp and switch on your AI assistant — free to start."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-ink">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <Alert>{error}</Alert>}
        <Field label="Business name" hint="Optional. You can add or change it later.">
          <div className="relative">
            <Building2 size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <Input
              autoFocus
              maxLength={120}
              placeholder="e.g. Sizwe’s Barbershop"
              value={businessName}
              onChange={(event) => setBusinessName(event.target.value)}
              className="pl-10"
            />
          </div>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your name">
            <div className="relative">
              <User size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <Input
                maxLength={120}
                autoComplete="name"
                placeholder="Owner name"
                value={ownerName}
                onChange={(event) => setOwnerName(event.target.value)}
                className="pl-10"
              />
            </div>
          </Field>
          <Field label="Business phone" hint="Optional">
            <div className="relative">
              <Phone size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <Input
                type="tel"
                autoComplete="tel"
                maxLength={40}
                placeholder="+27 82 000 0000"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                className="pl-10"
              />
            </div>
          </Field>
        </div>
        <Field label="Email address">
          <div className="relative">
            <Mail size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <Input
              type="email"
              required
              autoComplete="email"
              placeholder="you@business.co.za"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="pl-10"
            />
          </div>
        </Field>
        <Field label="Password" hint="At least 8 characters.">
          <div className="relative">
            <LockKeyhole size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <Input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="Create a strong password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="pl-10 pr-11"
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted hover:text-ink"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </Field>
        <Button type="submit" size="lg" loading={busy} className="mt-2 w-full" icon={<ArrowRight size={16} />}>
          {busy ? 'Creating your account…' : 'Create account & continue'}
        </Button>
        <p className="text-center text-xs leading-relaxed text-muted">
          By creating an account you agree to use Lwazi responsibly and in line with WhatsApp’s business policies.
        </p>
      </form>
    </AuthLayout>
  );
}
