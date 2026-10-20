"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { 
  GraduationCap, 
  Phone, 
  Lock, 
  Eye, 
  EyeOff, 
  Loader2,
  Sparkles
} from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  // Sessiya administrator tomonidan tugatilgan yoki muddati o'tgan bo'lsa — sababini ko'rsatamiz
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("reason") !== "session_ended") return;
    const t = setTimeout(
      () => setError("Sessiyangiz tugatildi yoki muddati o'tdi. Iltimos, qayta kiring."),
      0
    );
    return () => clearTimeout(t);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      // Normalize phone
      let normalizedPhone = phone.replace(/\s/g, "");
      if (!normalizedPhone.startsWith("+")) {
        normalizedPhone = "+" + normalizedPhone;
      }

      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: normalizedPhone, password }),
      });

      const data = await res.json();

      if (!data.success) {
        setError(data.error || "Xatolik yuz berdi");
        return;
      }

      router.push(data.data.redirectTo);
      router.refresh();
    } catch {
      setError("Serverga ulanishda xatolik yuz berdi");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex">
      {/* Left Side - Branding */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden gradient-primary items-center justify-center p-12">
        {/* Decorative circles */}
        <div className="absolute top-[-10%] right-[-10%] w-[500px] h-[500px] rounded-full bg-white/5" />
        <div className="absolute bottom-[-15%] left-[-10%] w-[600px] h-[600px] rounded-full bg-white/5" />
        <div className="absolute top-[40%] left-[20%] w-[200px] h-[200px] rounded-full bg-white/5" />
        
        <div className="relative z-10 max-w-lg text-white">
          <div className="flex items-center gap-3 mb-8">
            <div className="w-14 h-14 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center">
              <GraduationCap className="w-8 h-8" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">Ta&apos;lim Markazi</h1>
              <p className="text-white/70 text-sm">CRM Platformasi</p>
            </div>
          </div>
          
          <h2 className="text-4xl font-bold leading-tight mb-6">
            Professional ta&apos;lim markazi boshqaruv tizimi
          </h2>
          
          <p className="text-lg text-white/80 mb-8 leading-relaxed">
            O&apos;quvchilar, o&apos;qituvchilar, to&apos;lovlar va barcha jarayonlarni 
            bitta platformada boshqaring.
          </p>

          <div className="space-y-4">
            {[
              "Leadlarni kuzatish va boshqarish",
              "O'quvchilar va guruhlarni boshqarish",
              "To'lovlar va abonementlar nazorati",
              "Video darslar va chat tizimi",
            ].map((feature, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center flex-shrink-0">
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
                <span className="text-white/90">{feature}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right Side - Login Form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12 bg-[hsl(var(--background))]">
        <div className="w-full max-w-md animate-fade-in">
          {/* Mobile Logo */}
          <div className="lg:hidden flex items-center gap-3 mb-8 justify-center">
            <div className="w-12 h-12 rounded-2xl gradient-primary flex items-center justify-center">
              <GraduationCap className="w-7 h-7 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[hsl(var(--foreground))]">Ta&apos;lim Markazi</h1>
              <p className="text-[hsl(var(--muted-foreground))] text-sm">CRM Platformasi</p>
            </div>
          </div>

          <div className="text-center mb-8">
            <h2 className="text-2xl font-bold text-[hsl(var(--foreground))]">
              Tizimga kirish
            </h2>
            <p className="text-[hsl(var(--muted-foreground))] mt-2">
              Telefon raqamingiz va parolingizni kiriting
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Error */}
            {error && (
              <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 text-sm animate-scale-in">
                {error}
              </div>
            )}

            {/* Phone */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-[hsl(var(--foreground))]">
                Telefon raqami
              </label>
              <div className="relative">
                <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[hsl(var(--muted-foreground))]" />
                <input
                  id="phone-input"
                  type="tel"
                  placeholder="+998 90 123 45 67"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full h-12 pl-12 pr-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))] focus:border-transparent transition-all"
                  required
                />
              </div>
            </div>

            {/* Password */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-[hsl(var(--foreground))]">
                Parol
              </label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[hsl(var(--muted-foreground))]" />
                <input
                  id="password-input"
                  type={showPassword ? "text" : "password"}
                  placeholder="Parolni kiriting"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-12 pl-12 pr-12 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))] focus:border-transparent transition-all"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
                >
                  {showPassword ? (
                    <EyeOff className="w-5 h-5" />
                  ) : (
                    <Eye className="w-5 h-5" />
                  )}
                </button>
              </div>
            </div>

            {/* Submit */}
            <button
              id="login-button"
              type="submit"
              disabled={isLoading}
              className="w-full h-12 rounded-xl gradient-primary text-white font-semibold text-base hover:opacity-90 active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-blue-500/25"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Kirish...
                </>
              ) : (
                "Kirish"
              )}
            </button>
          </form>

          {/* Quick Login Cards — faqat ishlab chiqishda; production build'ga test parollari tushmaydi */}
          {process.env.NODE_ENV === "development" && (
          <div className="mt-8 pt-6 border-t border-[hsl(var(--border))]">
            <p className="text-xs font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))] mb-3 text-center">
              Tezkor kirish (Tizim akkauntlari)
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPhone("+998901234567");
                  setPassword("123456");
                }}
                className="p-2.5 rounded-xl border border-[hsl(var(--border))] hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/20 text-center transition-all group cursor-pointer"
              >
                <div className="text-xs font-bold text-[hsl(var(--foreground))] group-hover:text-blue-600">
                  Owner
                </div>
                <div className="text-[10px] text-[hsl(var(--muted-foreground))]">
                  Direktor
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPhone("+998911234567");
                  setPassword("123456");
                }}
                className="p-2.5 rounded-xl border border-[hsl(var(--border))] hover:border-amber-500 hover:bg-amber-50/50 dark:hover:bg-amber-950/20 text-center transition-all group cursor-pointer"
              >
                <div className="text-xs font-bold text-[hsl(var(--foreground))] group-hover:text-amber-600">
                  Call Center
                </div>
                <div className="text-[10px] text-[hsl(var(--muted-foreground))]">
                  Operator
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPhone("+998931234567");
                  setPassword("123456");
                }}
                className="p-2.5 rounded-xl border border-[hsl(var(--border))] hover:border-emerald-500 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20 text-center transition-all group cursor-pointer"
              >
                <div className="text-xs font-bold text-[hsl(var(--foreground))] group-hover:text-emerald-600">
                  O&apos;qituvchi
                </div>
                <div className="text-[10px] text-[hsl(var(--muted-foreground))]">
                  Teacher
                </div>
              </button>
            </div>
            <p className="text-[11px] text-center text-[hsl(var(--muted-foreground))] mt-2">
              Standart kirish paroli: <code className="px-1.5 py-0.5 rounded bg-muted text-foreground font-mono">123456</code>
            </p>
          </div>
          )}

          <p className="text-center text-xs text-[hsl(var(--muted-foreground))] mt-6">
            Ta&apos;lim Markazi ERP & CRM © 2026. Barcha huquqlar himoyalangan.
          </p>
        </div>
      </div>
    </div>
  );
}
