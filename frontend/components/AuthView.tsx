"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  ShieldCheck,
  Sparkles,
  Utensils,
  Zap,
  Lock,
  ArrowRight,
  Loader2,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import type { DietType } from "@/lib/types";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const ALLERGEN_OPTIONS = [
  "peanut",
  "tree_nut",
  "dairy",
  "egg",
  "gluten",
  "shellfish",
  "soy",
];

export default function AuthView() {
  const setAuth = useAppStore((s) => s.setAuth);
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [address, setAddress] = useState("Indiranagar 100 Feet Road");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState("500");

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "login") {
        const res = await api.login({ email, password });
        setAuth(res.token, res.user);
      } else {
        const res = await api.signup({
          name,
          email,
          password,
          city,
          address,
          diet,
          allergens,
          default_budget: Number(budget) || 500,
        });
        setAuth(res.token, res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = () => {
    setMode("login");
    setEmail("demo@twiggygenie.app");
    setPassword("TwiggyDemo123!");
    setError(null);
  };

  return (
    <div className="min-h-screen bg-[#FFFBF7] flex flex-col lg:flex-row">
      {/* Left Hero Section */}
      <div className="lg:w-[56%] relative overflow-hidden bg-gradient-to-br from-[#FFF4E8] via-[#FFE9D6] to-[#FFFBF7] p-8 sm:p-12 lg:p-16 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#F1E6DA]">
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-orange-400/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-amber-300/20 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-orange-500 to-orange-600 text-white flex items-center justify-center shadow-lg shadow-orange-500/25">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xl font-bold tracking-tight text-slate-900">
              Twiggy <span className="text-orange-600">Genie</span>
            </span>
            <p className="text-xs text-slate-500 font-medium">
              AI-Powered Food Ordering
            </p>
          </div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="relative z-10 my-12 lg:my-0 max-w-xl"
        >
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/80 border border-orange-200 text-orange-700 text-xs font-semibold mb-6 shadow-sm">
            <ShieldCheck className="w-3.5 h-3.5" />
            Guardrail-Enforced • MCP Streamable HTTP
          </div>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.12]">
            Crave it in plain English.{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-500 to-rose-500">
              Ordered safely.
            </span>
          </h1>
          <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed">
            Tell Genie what you want—diet, spice, allergens, budget, and delivery
            time. Our AI searches 120 restaurants and 3,000 dishes using the
            exact same secure MCP tools, enforcing every safety rule in code.
          </p>

          <div className="mt-9 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              {
                icon: ShieldCheck,
                title: "Strict Allergen & Diet Locks",
                desc: "Veg, Jain, Egg & allergen checks enforced in backend code—never just prompts.",
              },
              {
                icon: Lock,
                title: "Verified Confirmation Flow",
                desc: "Every order requires a single-use preview confirmation ID bound to your cart hash.",
              },
              {
                icon: Utensils,
                title: "120 Restaurants • 3,000 Dishes",
                desc: "Live dataset across 6 Indian cities with deterministic distance-based ETA.",
              },
              {
                icon: Zap,
                title: "Visible MCP Tool Traces",
                desc: "Watch every search, menu check, cart update & preview stream in real time.",
              },
            ].map((f) => (
              <div
                key={f.title}
                className="p-4 rounded-2xl bg-white/75 backdrop-blur-sm border border-[#F1E6DA] shadow-sm"
              >
                <f.icon className="w-5 h-5 text-orange-600 mb-2" />
                <h3 className="text-sm font-semibold text-slate-900">{f.title}</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {f.desc}
                </p>
              </div>
            ))}
          </div>
        </motion.div>

        <div className="relative z-10 text-xs text-slate-500 flex items-center gap-4">
          <span>FastAPI + PostgreSQL</span>
          <span>•</span>
          <span>Official Python MCP SDK</span>
          <span>•</span>
          <span>Google Gemini</span>
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="lg:w-[44%] flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.08 }}
          className="w-full max-w-md bg-white rounded-3xl border border-[#F1E6DA] shadow-soft p-7 sm:p-8"
        >
          <div className="flex p-1 rounded-xl bg-cream-100 border border-[#F1E6DA] mb-6">
            {(["login", "signup"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setError(null);
                }}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-all ${
                  mode === m
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {m === "login" ? "Sign In" : "Create Account"}
              </button>
            ))}
          </div>

          <h2 className="text-2xl font-bold text-slate-900">
            {mode === "login" ? "Welcome back" : "Set up your food profile"}
          </h2>
          <p className="text-sm text-slate-500 mt-1 mb-6">
            {mode === "login"
              ? "Sign in to chat with Genie and track live orders."
              : "Your diet & allergens are enforced on every order."}
          </p>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Full Name
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 outline-none text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Email
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 outline-none text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <input
                required
                type="password"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 outline-none text-sm"
              />
            </div>

            {mode === "signup" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      City
                    </label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:border-orange-500 outline-none"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Budget (₹)
                    </label>
                    <input
                      type="number"
                      min={50}
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-orange-500 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Delivery Address
                  </label>
                  <input
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Street, Area"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-orange-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Dietary Preference
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {(["veg", "jain", "eggetarian", "nonveg"] as DietType[]).map(
                      (d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setDiet(d)}
                          className={`py-2 px-1 rounded-xl text-xs font-semibold border transition ${
                            diet === d
                              ? "bg-orange-500 text-white border-orange-500 shadow-sm"
                              : "bg-white text-slate-600 border-slate-200 hover:border-orange-300"
                          }`}
                        >
                          {d === "eggetarian" ? "Egg" : d.charAt(0).toUpperCase() + d.slice(1)}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Allergens to Block
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {ALLERGEN_OPTIONS.map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAllergen(a)}
                        className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                          allergens.includes(a)
                            ? "bg-red-50 text-red-700 border-red-300"
                            : "bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        {a.replace("_", " ")}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 text-white font-semibold text-sm shadow-md shadow-orange-500/25 flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  {mode === "login" ? "Sign In" : "Create Account & Start"}
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-5 pt-5 border-t border-slate-100 flex items-center justify-between">
            <span className="text-xs text-slate-500">Just exploring?</span>
            <button
              type="button"
              onClick={fillDemo}
              className="text-xs font-semibold text-orange-600 hover:text-orange-700 underline-offset-2 hover:underline"
            >
              Use Demo Account
            </button>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
