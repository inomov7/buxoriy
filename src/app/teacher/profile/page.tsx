"use client";

import { useState, useEffect } from "react";
import { User, Phone, Mail, Award, BookOpen, Star, Save, CheckCircle2 } from "lucide-react";

export default function TeacherProfilePage() {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [bio, setBio] = useState("");
  const [isSaved, setIsSaved] = useState(false);

  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/v1/teacher/profile")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        setFullName(`${data.firstName} ${data.lastName}`.trim());
        setPhone(data.phone || "");
        setSpecialty(data.specialty || "");
        setBio(data.bio || "");
      })
      .catch((err) => console.error("Error fetching teacher profile:", err));
  }, []);

  const initials = fullName
    ? fullName
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : "TQ";

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    const [firstName, ...rest] = fullName.trim().split(/\s+/);
    const res = await fetch("/api/v1/teacher/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ firstName, lastName: rest.join(" "), specialty, bio }),
    }).catch(() => null);
    if (res?.ok) {
      setIsSaved(true);
      setTimeout(() => setIsSaved(false), 3000);
    } else {
      const data = await res?.json().catch(() => ({}));
      setSaveError(data?.error || "Saqlashda xatolik yuz berdi");
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
          O&apos;qituvchi Profili
        </h1>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">
          Shaxsiy ma&apos;lumotlar, mutaxassislik va sertifikatlar
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl gradient-primary flex items-center justify-center text-white text-2xl font-bold">
              {initials}
            </div>
            <div>
              <h3 className="font-bold text-lg text-[hsl(var(--foreground))]">
                {fullName}
              </h3>
              <p className="text-xs text-[hsl(var(--muted-foreground))]">
                Bosh o&apos;qituvchi (Senior Instructor)
              </p>
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t border-[hsl(var(--border))]">
            <div>
              <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                To&apos;liq ism
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                Telefon raqami
              </label>
              <input
                type="tel"
                value={phone}
                readOnly
                title="Telefon raqam — login. O'zgartirish uchun administratorga murojaat qiling"
                className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                Mutaxassislik yo&apos;nalishi
              </label>
              <input
                type="text"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                Bio / Tajriba haqida
              </label>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full p-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none resize-none"
              />
            </div>
          </div>
        </div>

        {saveError && <p className="text-sm text-red-600">{saveError}</p>}
        <button
          type="submit"
          className="flex items-center gap-2 px-6 py-3 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-95 shadow-md shadow-blue-500/20 active:scale-[0.98] transition-all cursor-pointer"
        >
          {isSaved ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-300" />
              Profil yangilandi!
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              Saqlash
            </>
          )}
        </button>
      </form>
    </div>
  );
}
