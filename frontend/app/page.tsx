"use client";

import { useEffect } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import AuthView from "@/components/AuthView";
import Dashboard from "@/components/Dashboard";

export default function HomePage() {
  const { authChecked, token, bootstrap } = useAppStore();

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  if (!authChecked) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#FFFBF7] gap-3">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-orange-500 to-orange-600 text-white flex items-center justify-center shadow-lg">
          <Sparkles className="w-6 h-6" />
        </div>
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
          Loading Twiggy Genie…
        </div>
      </div>
    );
  }

  return token ? <Dashboard /> : <AuthView />;
}
