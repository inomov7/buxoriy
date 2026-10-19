"use client";

import { useState } from "react";
import { Search, Bell, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface HeaderProps {
  title: string;
  subtitle?: string;
}

export function Header({ title, subtitle }: HeaderProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  return (
    <header className="h-16 border-b border-[hsl(var(--border))] bg-[hsl(var(--background))] flex items-center justify-between px-4 lg:px-6 flex-shrink-0">
      {/* Left side - Title */}
      <div className="pl-12 lg:pl-0">
        <h1 className="text-lg font-bold text-[hsl(var(--foreground))]">{title}</h1>
        {subtitle && (
          <p className="text-sm text-[hsl(var(--muted-foreground))]">{subtitle}</p>
        )}
      </div>

      {/* Right side */}
      <div className="flex items-center gap-2">
        {/* Search */}
        <div className={cn(
          "relative transition-all duration-200",
          searchOpen ? "w-64" : "w-auto"
        )}>
          {searchOpen ? (
            <div className="flex items-center bg-[hsl(var(--secondary))] rounded-xl">
              <Search className="w-4 h-4 ml-3 text-[hsl(var(--muted-foreground))]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Qidirish..."
                className="w-full h-10 px-2 bg-transparent text-sm text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none"
                autoFocus
              />
              <button
                onClick={() => {
                  setSearchOpen(false);
                  setSearchQuery("");
                }}
                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[hsl(var(--accent))] mr-1"
              >
                <X className="w-4 h-4 text-[hsl(var(--muted-foreground))]" />
              </button>
            </div>
          ) : (
            <button
              id="search-button"
              onClick={() => setSearchOpen(true)}
              className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-[hsl(var(--secondary))] text-[hsl(var(--muted-foreground))] transition-colors"
            >
              <Search className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Notifications */}
        <button
          id="notifications-button"
          className="relative w-10 h-10 rounded-xl flex items-center justify-center hover:bg-[hsl(var(--secondary))] text-[hsl(var(--muted-foreground))] transition-colors"
        >
          <Bell className="w-5 h-5" />
          <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-red-500" />
        </button>
      </div>
    </header>
  );
}
