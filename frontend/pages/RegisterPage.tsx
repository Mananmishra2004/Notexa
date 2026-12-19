import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, ArrowRight, User, Mail, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../utils/format';

const registerSchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(3, 'Username must be at least 3 characters')
      .max(32, 'Username must be 32 characters or fewer')
      .regex(/^[a-zA-Z0-9._-]+$/, 'Letters, numbers, dots, underscores, and hyphens only'),
    email: z.string().trim().email('Invalid email address').optional().or(z.literal('')),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type RegisterFormValues = z.infer<typeof registerSchema>;

export function RegisterPage() {
  const { register: registerUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = async (values: RegisterFormValues) => {
    try {
      await registerUser(values);
      showToast('Account created. Welcome to Notexa.', 'success');
      navigate('/dashboard');
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to create account.'), 'error');
    }
  };

  return (
    <div className="relative h-[100dvh] w-full flex items-center justify-center overflow-y-auto overflow-x-hidden no-scrollbar bg-[#0b1020] px-4 py-6 sm:px-6">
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

      {/* Centered frosted-glass sign-up card */}
      <div className="relative z-10 my-auto w-full max-w-[430px] rounded-3xl border border-white/15 bg-[#0f1426]/65 backdrop-blur-xl shadow-[0_24px_80px_-16px_rgba(0,0,0,0.65)] p-6 sm:p-8 text-white">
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

          <h1 className="mt-4 font-display text-xl sm:text-2xl font-semibold tracking-tight text-white">
            Create your account
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-white/65">
            Keep your PDFs, notes, and AI chats private to your workspace.
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-3" noValidate>
          <div>
            <label
              htmlFor="register-username"
              className="block text-xs font-medium text-white/80 mb-1.5"
            >
              Username
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/45" />
              <input
                id="register-username"
                type="text"
                autoComplete="username"
                placeholder="e.g. alex.morgan"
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
              htmlFor="register-email"
              className="block text-xs font-medium text-white/80 mb-1.5"
            >
              Email address <span className="text-white/45 font-normal">(optional)</span>
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/45" />
              <input
                id="register-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                {...register('email')}
                className="w-full rounded-xl border border-white/15 bg-white/[0.07] pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#AF8EB1] focus:bg-white/[0.11] focus:outline-none focus:ring-2 focus:ring-[#AF8EB1]/25 transition-colors"
              />
            </div>
            {errors.email && (
              <p className="mt-1.5 text-xs text-rose-300">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="register-password"
              className="block text-xs font-medium text-white/80 mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/45" />
              <input
                id="register-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="At least 8 characters"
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

          <div>
            <label
              htmlFor="register-confirm-password"
              className="block text-xs font-medium text-white/80 mb-1.5"
            >
              Confirm password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/45" />
              <input
                id="register-confirm-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Re-enter your password"
                {...register('confirmPassword')}
                className="w-full rounded-xl border border-white/15 bg-white/[0.07] pl-10 pr-3.5 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#AF8EB1] focus:bg-white/[0.11] focus:outline-none focus:ring-2 focus:ring-[#AF8EB1]/25 transition-colors"
              />
            </div>
            {errors.confirmPassword && (
              <p className="mt-1.5 text-xs text-rose-300">{errors.confirmPassword.message}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#4f6ce1] via-[#774D78] to-[#9b6ca3] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_28px_-8px_rgba(119,77,120,0.7)] hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-55"
          >
            <span>{isSubmitting ? 'Creating account...' : 'Create Account'}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <p className="mt-4 text-center text-xs sm:text-sm text-white/65">
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-semibold text-[#d3b6d6] hover:text-white hover:underline transition-colors"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
