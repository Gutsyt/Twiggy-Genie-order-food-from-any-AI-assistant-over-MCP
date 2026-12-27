"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  Star,
  Clock,
  MapPin,
  Flame,
  Plus,
  X,
  ShieldAlert,
  Loader2,
  SlidersHorizontal,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import type { Dish, Restaurant } from "@/lib/types";

const CUISINE_GRADIENTS: Record<string, string> = {
  "South Indian": "from-amber-100 to-orange-100",
  "North Indian": "from-orange-100 to-rose-100",
  Biryani: "from-yellow-100 to-amber-200",
  Chinese: "from-red-100 to-orange-100",
  Desserts: "from-pink-100 to-rose-100",
  Healthy: "from-emerald-100 to-teal-100",
  Seafood: "from-sky-100 to-cyan-100",
  "Street Food": "from-orange-100 to-yellow-100",
};

export default function DiscoveryView() {
  const { user, setCart, setPreview, showToast } = useAppStore();

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [city, setCity] = useState(user?.city || "all");
  const [cuisine, setCuisine] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [minRating, setMinRating] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(false);

  const [cities, setCities] = useState<string[]>([]);
  const [cuisines, setCuisines] = useState<string[]>([]);

  const [selectedRest, setSelectedRest] = useState<Restaurant | null>(null);
  const [menuDishes, setMenuDishes] = useState<Dish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [onlyCompatible, setOnlyCompatible] = useState(true);
  const [addingId, setAddingId] = useState<string | null>(null);

  useEffect(() => {
    api
      .getFilterMeta()
      .then((m) => {
        setCities(m.cities);
        setCuisines(m.cuisines);
      })
      .catch(() => {});
  }, []);

  const loadRestaurants = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.searchRestaurants({
        query: query || undefined,
        city: city || "all",
        cuisine: cuisine || undefined,
        max_price: maxPrice ? Number(maxPrice) : undefined,
        min_rating: minRating ? Number(minRating) : undefined,
        only_open: onlyOpen,
        limit: 40,
      });
      setRestaurants(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load restaurants");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRestaurants();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, cuisine, onlyOpen]);

  const openMenu = async (rest: Restaurant) => {
    setSelectedRest(rest);
    setMenuLoading(true);
    try {
      const res = await api.getMenu(rest.id, false);
      setMenuDishes(res.dishes);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to load menu");
    } finally {
      setMenuLoading(false);
    }
  };

  const handleAdd = async (dish: Dish) => {
    setAddingId(dish.id);
    try {
      const updated = await api.addToCart(dish.id, 1);
      setCart(updated);
      setPreview(null);
      showToast("success", `Added ${dish.name} to cart`);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Blocked by safety guardrails");
    } finally {
      setAddingId(null);
    }
  };

  const visibleDishes = onlyCompatible
    ? menuDishes.filter((d) => d.compatible_with_profile)
    : menuDishes;

  return (
    <div className="h-full overflow-y-auto px-5 sm:px-8 py-6">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Discover Restaurants
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Filtered safely for <strong className="capitalize text-slate-700">{user?.diet}</strong>
              {user?.allergens?.length ? ` • avoiding ${user.allergens.join(", ")}` : ""}
            </p>
          </div>
          <span className="text-xs font-semibold text-orange-600 bg-orange-50 px-3 py-1.5 rounded-full border border-orange-200 self-start">
            {restaurants.length} matches
          </span>
        </div>

        {/* Search & Filters */}
        <div className="bg-white rounded-2xl border border-[#F1E6DA] shadow-soft p-4 mb-6 space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadRestaurants();
            }}
            className="flex gap-2.5"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search biryani, dosa, paneer, or restaurant name…"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#FFFBF7] border border-[#E7D8C9] focus:border-orange-500 outline-none text-sm"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition"
            >
              Search
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white outline-none"
            >
              <option value="all">All cities</option>
              {cities.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select
              value={cuisine}
              onChange={(e) => setCuisine(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white outline-none"
            >
              <option value="">All cuisines</option>
              {cuisines.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <input
              type="number"
              placeholder="Max ₹"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              className="w-24 px-3 py-1.5 rounded-lg border border-slate-200 outline-none"
            />
            <input
              type="number"
              step="0.1"
              max="5"
              min="0"
              placeholder="Min ★"
              value={minRating}
              onChange={(e) => setMinRating(e.target.value)}
              className="w-20 px-3 py-1.5 rounded-lg border border-slate-200 outline-none"
            />

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cream-100 border border-[#F1E6DA] cursor-pointer">
              <input
                type="checkbox"
                checked={onlyOpen}
                onChange={(e) => setOnlyOpen(e.target.checked)}
                className="accent-orange-600"
              />
              Open only
            </label>
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-52 rounded-2xl bg-white border border-[#F1E6DA] animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="p-6 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        ) : restaurants.length === 0 ? (
          <div className="p-12 rounded-2xl bg-white border border-[#F1E6DA] text-center">
            <p className="text-sm font-semibold text-slate-800">No restaurants match these filters.</p>
            <p className="text-xs text-slate-500 mt-1">Try broadening your city, cuisine, or max price.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {restaurants.map((r) => (
              <motion.div
                key={r.id}
                whileHover={{ y: -3 }}
                onClick={() => openMenu(r)}
                className="bg-white rounded-2xl border border-[#F1E6DA] overflow-hidden shadow-soft hover:shadow-card cursor-pointer transition flex flex-col"
              >
                <div
                  className={`h-28 bg-gradient-to-br ${
                    CUISINE_GRADIENTS[r.cuisine] || "from-orange-100 to-amber-100"
                  } p-4 flex flex-col justify-between relative`}
                >
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-1 rounded-full bg-white/90 text-[11px] font-bold text-slate-800 shadow-sm">
                      {r.cuisine}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        r.is_open
                          ? "bg-emerald-500 text-white"
                          : "bg-slate-800 text-white"
                      }`}
                    >
                      {r.is_open ? "OPEN" : "CLOSED"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                    <span className="inline-flex items-center gap-1 bg-white/85 px-2 py-0.5 rounded-lg">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      {r.rating.toFixed(1)}
                    </span>
                    <span className="inline-flex items-center gap-1 bg-white/85 px-2 py-0.5 rounded-lg">
                      <Clock className="w-3 h-3 text-orange-600" />
                      {r.estimated_eta_minutes} min
                    </span>
                  </div>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{r.name}</h3>
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">{r.description}</p>
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3" /> {r.city} • {r.distance_km} km
                    </span>
                    <span className="font-semibold text-slate-700">
                      {"₹".repeat(r.price_band)}
                    </span>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>

      {/* Menu Modal */}
      <AnimatePresence>
        {selectedRest && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setSelectedRest(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl border border-[#F1E6DA] shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-[#F1E6DA] flex items-center justify-between bg-[#FFF8F1]">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-slate-900">{selectedRest.name}</h2>
                    {!selectedRest.is_open && (
                      <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold">
                        CLOSED
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedRest.cuisine} • {selectedRest.city} • ⭐ {selectedRest.rating} • ~{selectedRest.estimated_eta_minutes} min
                  </p>
                </div>
                <button
                  onClick={() => setSelectedRest(null)}
                  className="p-2 rounded-xl hover:bg-white text-slate-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-6 py-2.5 border-b border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">{visibleDishes.length} dishes shown</span>
                <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyCompatible}
                    onChange={(e) => setOnlyCompatible(e.target.checked)}
                    className="accent-orange-600"
                  />
                  Show only safe for my profile
                </label>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-3">
                {menuLoading ? (
                  <div className="py-12 flex items-center justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
                  </div>
                ) : visibleDishes.length === 0 ? (
                  <p className="text-sm text-slate-500 text-center py-8">
                    No dishes match your dietary/allergen profile here.
                  </p>
                ) : (
                  visibleDishes.map((d) => (
                    <div
                      key={d.id}
                      className={`p-4 rounded-2xl border flex items-center justify-between gap-4 ${
                        d.compatible_with_profile
                          ? "bg-[#FFFDFB] border-[#F1E6DA]"
                          : "bg-slate-50 border-slate-200 opacity-75"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                              d.veg_type === "veg"
                                ? "bg-emerald-100 text-emerald-700"
                                : d.veg_type === "egg"
                                ? "bg-amber-100 text-amber-700"
                                : "bg-red-100 text-red-700"
                            }`}
                          >
                            {d.veg_type}
                          </span>
                          <h4 className="text-sm font-bold text-slate-900">{d.name}</h4>
                          {d.jain_friendly && (
                            <span className="px-1.5 py-0.5 rounded bg-lime-100 text-lime-800 text-[10px] font-semibold">
                              Jain
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center gap-3 text-[11px] text-slate-500 flex-wrap">
                          <span className="font-bold text-slate-900">₹{d.price.toFixed(0)}</span>
                          <span className="inline-flex items-center gap-0.5">
                            <Flame className="w-3 h-3 text-orange-500" />
                            Spice {d.spice_level}/5
                          </span>
                          <span>⭐ {d.rating.toFixed(1)}</span>
                          <span>{d.eta_minutes} min</span>
                          {d.allergens && d.allergens.length > 0 && (
                            <span className="text-red-600 font-medium">
                              Contains: {d.allergens.join(", ")}
                            </span>
                          )}
                        </div>
                        {!d.compatible_with_profile && d.incompatibility_reasons.length > 0 && (
                          <div className="mt-1.5 flex items-center gap-1 text-[11px] text-red-600">
                            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                            <span>{d.incompatibility_reasons[0]}</span>
                          </div>
                        )}
                      </div>

                      <button
                        disabled={!selectedRest.is_open || !d.compatible_with_profile || addingId === d.id}
                        onClick={() => handleAdd(d)}
                        className="px-3.5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold flex items-center gap-1 shrink-0 disabled:opacity-40 transition"
                      >
                        {addingId === d.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" /> Add
                          </>
                        )}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
