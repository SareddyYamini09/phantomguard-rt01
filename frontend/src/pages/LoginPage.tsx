import React, { useState } from "react";
import { motion } from "framer-motion";
import {
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { PhantomGuardLogo } from "@/components/ui/Logo";
import { api } from "@/services/api";
import type { AuthSession } from "@/types/api";

interface LoginPageProps {
  onLoginSuccess: (session: AuthSession, rememberMe: boolean) => void;
}

const DEMO_ACCOUNTS = [
  {
    label: "Store Manager",
    scope: "STR-001",
    email: "manager@phantomguard.demo",
    pass: "Phantom@2026",
  },
  {
    label: "Regional Manager",
    scope: "3 Stores",
    email: "regional@phantomguard.demo",
    pass: "Regional@2026",
  },
  {
    label: "Admin / Analyst",
    scope: "Full Access",
    email: "admin@phantomguard.demo",
    pass: "Admin@2026",
  },
];

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [mode, setMode] = useState<"signin" | "invite">("signin");

  // Sign-in state
  const [email, setEmail] = useState("manager@phantomguard.demo");
  const [password, setPassword] = useState("Phantom@2026");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [touched, setTouched] = useState<{ email: boolean; password: boolean }>({
    email: false,
    password: false,
  });
  const [submitted, setSubmitted] = useState(false);

  // Invite registration state
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [invitePassword, setInvitePassword] = useState("");
  const [inviteSubmitted, setInviteSubmitted] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const emailError =
    (touched.email || submitted) && !email.trim().includes("@")
      ? "Enter a valid work email address."
      : null;

  const passwordError =
    (touched.password || submitted) && password.length === 0
      ? "Please enter your password."
      : null;

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    if (!email.trim().includes("@") || !password) return;

    setLoading(true);
    try {
      const session = await api.login(email.trim(), password, rememberMe);
      onLoginSuccess(session, rememberMe);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleInviteRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteSubmitted(true);
    setError(null);
    if (!inviteEmail.trim().includes("@") || !inviteCode.trim() || invitePassword.length < 8) {
      return;
    }

    setLoading(true);
    try {
      const session = await api.registerViaInvite(
        inviteEmail.trim(),
        inviteCode.trim(),
        invitePassword,
        inviteName.trim() || undefined
      );
      onLoginSuccess(session, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invitation activation failed.");
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (acc: (typeof DEMO_ACCOUNTS)[number]) => {
    setMode("signin");
    setEmail(acc.email);
    setPassword(acc.pass);
    setError(null);
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F5F3EF] px-4 py-10 text-[#202426]">
      {/* Subtle animated geometric backdrop */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <motion.div
          animate={{ x: [0, 18, 0], y: [0, -14, 0] }}
          transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -top-28 -right-24 h-96 w-96 rounded-full bg-[#373052]/[0.06] blur-3xl"
        />
        <motion.div
          animate={{ x: [0, -16, 0], y: [0, 16, 0] }}
          transition={{ duration: 16, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -bottom-32 -left-24 h-96 w-96 rounded-full bg-[#E98B45]/[0.10] blur-3xl"
        />
        <div
          className="absolute inset-0 opacity-[0.28]"
          style={{
            backgroundImage: "radial-gradient(#1B3540 0.75px, transparent 0.75px)",
            backgroundSize: "28px 28px",
          }}
        />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-[465px]"
      >
        <div className="rounded-3xl border border-[#E8ECEB] bg-[#FFFFFF] p-8 shadow-[0_8px_30px_rgba(27,53,64,0.06)] sm:p-9">
          {/* Header / Brand */}
          <div className="flex flex-col items-center text-center">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.08, duration: 0.35 }}
              className="mb-4"
            >
              <PhantomGuardLogo className="h-12 w-12" />
            </motion.div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E8ECEB] bg-[#F5F3EF] px-3 py-1 text-[11px] font-semibold tracking-wide text-[#373052]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#E98B45]" aria-hidden="true" />
              ZENITH&apos;2k26 · RT-01 Role-Secured Access
            </span>
            <h1 className="mt-4 font-heading text-2xl font-bold tracking-[-0.02em] text-[#1B3540]">
              {mode === "signin" ? "Sign in to PhantomGuard" : "Activate Employee Invite"}
            </h1>
            <p className="mt-1.5 text-xs text-[#5B6468]">
              {mode === "signin"
                ? "Your role and assigned stores are verified automatically by the backend."
                : "Enter the invitation code issued by your Admin / Data Analyst."}
            </p>
          </div>

          {/* Mode Tabs */}
          <div className="mt-6 grid grid-cols-2 rounded-xl border border-[#E8ECEB] bg-[#F5F3EF] p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition-colors cursor-pointer ${
                mode === "signin"
                  ? "bg-[#FFFFFF] text-[#1B3540] shadow-xs"
                  : "text-[#5B6468] hover:text-[#1B3540]"
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("invite");
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition-colors cursor-pointer ${
                mode === "invite"
                  ? "bg-[#FFFFFF] text-[#1B3540] shadow-xs"
                  : "text-[#5B6468] hover:text-[#1B3540]"
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Activate Invite
            </button>
          </div>

          {mode === "signin" ? (
            <form onSubmit={handleSignIn} noValidate className="mt-5 space-y-4">
              <div>
                <label htmlFor="pg-email" className="block text-xs font-semibold text-[#202426]">
                  Work Email
                </label>
                <div className="relative mt-1.5">
                  <Mail
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5B6468]"
                    aria-hidden="true"
                  />
                  <input
                    id="pg-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                    aria-invalid={emailError ? "true" : "false"}
                    aria-describedby={emailError ? "pg-email-err" : undefined}
                    placeholder="manager@phantomguard.demo"
                    className="pg-input w-full rounded-xl border border-[#E8ECEB] bg-[#FFFFFF] py-2.5 pl-10 pr-3.5 text-sm text-[#202426] placeholder:text-[#94A09D] focus:border-[#1B3540] focus:outline-none"
                  />
                </div>
                {emailError && (
                  <p id="pg-email-err" className="mt-1 text-xs text-[#9A4B12]">
                    {emailError}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="pg-password" className="block text-xs font-semibold text-[#202426]">
                  Password
                </label>
                <div className="relative mt-1.5">
                  <Lock
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5B6468]"
                    aria-hidden="true"
                  />
                  <input
                    id="pg-password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, password: true }))}
                    aria-invalid={passwordError ? "true" : "false"}
                    aria-describedby={passwordError ? "pg-password-err" : undefined}
                    placeholder="Enter password"
                    className="pg-input w-full rounded-xl border border-[#E8ECEB] bg-[#FFFFFF] py-2.5 pl-10 pr-10 text-sm text-[#202426] placeholder:text-[#94A09D] focus:border-[#1B3540] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#5B6468] hover:text-[#1B3540]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {passwordError && (
                  <p id="pg-password-err" className="mt-1 text-xs text-[#9A4B12]">
                    {passwordError}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between pt-0.5">
                <label className="inline-flex items-center gap-2 text-xs text-[#5B6468] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-[#E8ECEB] accent-[#1B3540]"
                  />
                  Remember session (7 days)
                </label>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#E98B45]/50 bg-[#E98B45]/10 px-3.5 py-2.5 text-xs font-medium text-[#9A4B12]"
                >
                  {error}
                </div>
              )}

              <motion.button
                type="submit"
                disabled={loading}
                whileHover={{ scale: loading ? 1 : 1.01 }}
                whileTap={{ scale: loading ? 1 : 0.985 }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1B3540] px-4 py-3 text-sm font-semibold text-[#FFFFFF] transition-colors hover:bg-[#142830] disabled:opacity-65 cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Authenticating...
                  </>
                ) : (
                  "Sign In to Workspace"
                )}
              </motion.button>
            </form>
          ) : (
            <form onSubmit={handleInviteRegister} noValidate className="mt-5 space-y-3.5">
              <div>
                <label htmlFor="inv-email" className="block text-xs font-semibold text-[#202426]">
                  Invited Email
                </label>
                <input
                  id="inv-email"
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="employee@store.com"
                  className="pg-input mt-1 w-full rounded-xl border border-[#E8ECEB] px-3.5 py-2 text-sm focus:border-[#1B3540] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="inv-code" className="block text-xs font-semibold text-[#202426]">
                  Invitation Code
                </label>
                <div className="relative mt-1">
                  <KeyRound
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5B6468]"
                    aria-hidden="true"
                  />
                  <input
                    id="inv-code"
                    type="text"
                    required
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    placeholder="XXXX-XXXX-XXXX"
                    className="pg-input w-full rounded-xl border border-[#E8ECEB] py-2 pl-10 pr-3.5 font-mono-num text-sm uppercase focus:border-[#1B3540] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="inv-name" className="block text-xs font-semibold text-[#202426]">
                  Full Name (optional override)
                </label>
                <input
                  id="inv-name"
                  type="text"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Your display name"
                  className="pg-input mt-1 w-full rounded-xl border border-[#E8ECEB] px-3.5 py-2 text-sm focus:border-[#1B3540] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="inv-pw" className="block text-xs font-semibold text-[#202426]">
                  Set Password (8+ chars, letter &amp; number)
                </label>
                <input
                  id="inv-pw"
                  type="password"
                  required
                  minLength={8}
                  value={invitePassword}
                  onChange={(e) => setInvitePassword(e.target.value)}
                  placeholder="Create a strong password"
                  className="pg-input mt-1 w-full rounded-xl border border-[#E8ECEB] px-3.5 py-2 text-sm focus:border-[#1B3540] focus:outline-none"
                />
                {inviteSubmitted && invitePassword.length < 8 && (
                  <p className="mt-1 text-xs text-[#9A4B12]">
                    Password must be at least 8 characters with a letter and a number.
                  </p>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#E98B45]/50 bg-[#E98B45]/10 px-3.5 py-2.5 text-xs font-medium text-[#9A4B12]"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1B3540] px-4 py-3 text-sm font-semibold text-[#FFFFFF] hover:bg-[#142830] disabled:opacity-65 cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Activating Account...
                  </>
                ) : (
                  "Activate Account & Sign In"
                )}
              </button>

              <p className="text-center text-[11px] text-[#5B6468]">
                Role and store access are pre-assigned by your administrator and cannot be self-selected.
              </p>
            </form>
          )}

          {/* Seeded Role Accounts for Hackathon Demonstration */}
          <div className="mt-6 rounded-2xl border border-[#E8ECEB] bg-[#F5F3EF]/85 p-3.5">
            <div className="text-[11px] font-semibold text-[#1B3540]">
              Demo Role Accounts (Click to Sign-In Form)
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => fillDemo(acc)}
                  className="rounded-xl border border-[#E8ECEB] bg-[#FFFFFF] p-2 text-left hover:border-[#1B3540] transition-colors cursor-pointer"
                >
                  <div className="text-[11px] font-semibold text-[#1B3540] leading-tight">
                    {acc.label}
                  </div>
                  <div className="mt-0.5 text-[10px] font-medium text-[#E98B45]">{acc.scope}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
