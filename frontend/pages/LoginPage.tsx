import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, ArrowRight, User, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../utils/format';

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginFormValues) => {
    try {
      await login(values.username, values.password);
      showToast('Welcome back to Notexa.', 'success');
      navigate('/dashboard');
    } catch (err) {
      showToast(getErrorMessage(err, 'Invalid username or password.'), 'error');
    }
  };

  return (
    <div className="relative min-h-[100dvh] w-full flex items-center justify-center overflow-hidden bg-[#0b1020] px-4 py-10 sm:px-6">
      {/* Full-bleed background artwork */}
      <img
        src="/frontend/assets/images/background.png"
        alt=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full object-cover object-center select-none"
      />
      {/* Soft atmospheric radial vignette to keep center card crisp */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_center,rgba(10,14,28,0.28)_0%,rgba(8,11,22,0.58)_100%)]"
      />

      {/* Centered frosted-glass sign-in card */}
      <div className="relative z-10 w-full max-w-[420px] rounded-3xl border border-white/15 bg-[#0f1426]/65 backdrop-blur-xl shadow-[0_24px_80px_-16px_rgba(0,0,0,0.65)] p-7 sm:p-9 text-white">
        {/* Top subtle edge sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent"
        />

        {/* Brand lockup */}
        <div className="flex flex-col items-center text-center">
          <Link to="/" className="inline-flex flex-col items-center gap-2.5 group">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white overflow-hidden shadow-[0_8px_24px_rgba(120,100,220,0.35)] ring-1 ring-white/25 transition-transform duration-200 group-hover:scale-105">
              <img
                src="/frontend/assets/images/logo.jpg"
                alt="Notexa logo"
                className="h-full w-full object-cover scale-[1.28]"
              />
            </span>
            <span className="leading-tight">
              <span className="block font-display text-2xl font-bold tracking-tight text-white">
                Notexa
              </span>
              <span className="block text-[11px] font-medium tracking-[0.14em] uppercase text-[#B7D0CC]/90 mt-0.5">
                Think. Write. Understand.
              </span>
            </span>
          </Link>

          <h1 className="mt-6 font-display text-xl sm:text-2xl font-semibold tracking-tight text-white">
            Welcome back
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-white/65">
            Sign in to access your notes, PDFs, and AI workspace.
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit(onSubmit)} className="mt-7 space-y-4" noValidate>
          <div>
            <label
              htmlFor="login-username"
              className="block text-xs font-medium text-white/80 mb-1.5"
            >
              Username
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/45" />
              <input
                id="login-username"
                type="text"
                autoComplete="username"
                placeholder="Enter your username"
                {...register('username')}
                className="w-full rounded-xl border border-white/15 bg-white/[0.07] pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#AF8EB1] focus:bg-white/[0.11] focus:outline-none focus:ring-2 focus:ring-[#AF8EB1]/25 transition-colors"
              />
            </div>
            {errors.username && (
              <p className="mt-1.5 text-xs text-rose-300">{errors.username.message}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-medium text-white/80 mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/45" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                {...register('password')}
                className="w-full rounded-xl border border-white/15 bg-white/[0.07] pl-10 pr-10 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#AF8EB1] focus:bg-white/[0.11] focus:outline-none focus:ring-2 focus:ring-[#AF8EB1]/25 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50 hover:text-white transition-colors"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && (
              <p className="mt-1.5 text-xs text-rose-300">{errors.password.message}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#4f6ce1] via-[#774D78] to-[#9b6ca3] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_28px_-8px_rgba(119,77,120,0.7)] hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-55"
          >
            <span>{isSubmitting ? 'Signing in...' : 'Sign In'}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <p className="mt-6 text-center text-xs sm:text-sm text-white/65">
          New to Notexa?{' '}
          <Link
            to="/register"
            className="font-semibold text-[#d3b6d6] hover:text-white hover:underline transition-colors"
          >
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
