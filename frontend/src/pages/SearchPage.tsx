import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search,
  X,
  History,
  TrendingUp,
  ChevronRight,
  SlidersHorizontal,
  Leaf,
  Sparkles,
  ArrowLeft,
  MapPin,
} from "lucide-react";
import axios from "axios";
import { API_URL } from "../config";
import { usePersistentState } from "../hooks/usePersistentState";
import "./SearchPage.css";

export default function SearchPage() {
  const navigate = useNavigate();
  const [query, setQuery] = usePersistentState("search_query", "");
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [popularQueries, setPopularQueries] = useState<string[]>([]);

  // Filtres persistants
  const [selectedCat, setSelectedCat] = usePersistentState("search_cat", "");
  const [region, setRegion] = usePersistentState("search_region", "");
  const [selectedSize, setSelectedSize] = usePersistentState("search_size", "");
  const [selectedCondition, setSelectedCondition] = usePersistentState("search_condition", "");
  const [priceRange, setPriceRange] = usePersistentState("search_price_range", { min: 0, max: 500000 });
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);

  // Load recent searches
  useEffect(() => {
    const saved = localStorage.getItem("recentSearches");
    if (saved) setRecentSearches(JSON.parse(saved));
  }, []);

  // Load real categories from backend
  useEffect(() => {
    axios.get(`${API_URL}/search/categories`).then(res => {
      setCategories(res.data || []);
    }).catch(() => { });
  }, []);

  // Load real popular/trending products from backend
  useEffect(() => {
    axios.get(`${API_URL}/search/?sort=popular&q=`).then(res => {
      const names: string[] = (res.data?.products || [])
        .slice(0, 8)
        .map((p: any) => p.name as string)
        .filter(Boolean);
      // Deduplicate
      setPopularQueries([...new Set(names)]);
    }).catch(() => { });
  }, []);

  // Fetch suggestions real-time
  useEffect(() => {
    if (!query.trim()) {
      setSuggestions([]);
      return;
    }
    const delayDebounce = setTimeout(async () => {
      try {
        const token = localStorage.getItem("access_token") || sessionStorage.getItem("access_token");
        const headers: Record<string, string> = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;
        const res = await axios.get(`${API_URL}/search/suggest?q=${query}`, { headers });
        setSuggestions(res.data);
      } catch (err) {
        console.error("Suggestions error", err);
      }
    }, 200);
    return () => clearTimeout(delayDebounce);
  }, [query]);

  const buildSearchUrl = (q: string) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (selectedCat) params.set("cat", selectedCat);
    if (region.trim()) params.set("region", region.trim());
    if (selectedSize) params.set("size", selectedSize);
    if (selectedCondition) params.set("condition", selectedCondition);
    if (priceRange.max < 500000) params.set("max", String(priceRange.max));
    if (priceRange.min > 0) params.set("min", String(priceRange.min));
    return `/search/results?${params.toString()}`;
  };

  const handleSearch = (searchTerm: string) => {
    const q = searchTerm || query;
    const hasActiveFilters = selectedCat || region.trim() || selectedSize || selectedCondition || priceRange.min > 0 || priceRange.max < 500000;
    if (!q.trim() && !hasActiveFilters) return;

    // Save to recent
    if (q.trim()) {
      const updated = [
        q,
        ...recentSearches.filter((s) => s !== q),
      ].slice(0, 5);
      setRecentSearches(updated);
      localStorage.setItem("recentSearches", JSON.stringify(updated));
    }

    navigate(buildSearchUrl(q));
  };

  return (
    <div className="search-page-container dashboard-wrapper">
      <header className="search-header-main dashboard-header">
        <button
          className="btn-back-to-explore"
          onClick={() => navigate(-1)}
          style={{
            background: "var(--surface-hover)",
            border: "none",
            width: "40px",
            height: "40px",
            borderRadius: "0px",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <ArrowLeft size={20} />
        </button>

        <div className="search-bar-wrapper">
          <Search size={20} color="var(--text-muted)" />
          <input
            type="text"
            placeholder="Robe, baskets, sac à main, pagne..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch(query)}
            autoFocus
          />
          {query && (
            <button onClick={() => setQuery("")} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px' }}>
              <X size={18} color="var(--text-muted)" />
            </button>
          )}
        </div>

        <button
          className="btn-filter-icon"
          onClick={() => setShowFilters(!showFilters)}
          style={{ background: showFilters ? 'var(--primary)' : 'var(--surface-hover)', color: showFilters ? 'white' : 'var(--text-main)' }}
        >
          <SlidersHorizontal size={22} />
        </button>
      </header>

      <main className="search-body dashboard-content">
        {/* Category chips — from real backend */}
        {categories.length > 0 && (
          <section className="filter-chips">
            {categories.map((cat) => (
              <button
                key={cat.id}
                className={`chip ${selectedCat === cat.name ? "active" : ""}`}
                onClick={() => setSelectedCat(selectedCat === cat.name ? "" : cat.name)}
              >
                {cat.name}
              </button>
            ))}
          </section>
        )}

        {/* Advanced filters panel */}
        {showFilters && (
          <section className="advanced-filters" style={{ animation: 'fadeInNotif 0.3s ease' }}>
            <div className="filter-group">
              <label>
                <MapPin size={14} style={{ marginRight: '6px' }} />
                Ville : <strong>{region || "Toutes"}</strong>
              </label>
              <input
                type="text"
                placeholder="ex: Douala, Yaoundé, Bafoussam..."
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  border: '1.5px solid var(--border-color)',
                  borderRadius: '0px',
                  fontSize: '14px',
                  marginTop: '8px',
                  outline: 'none',
                  fontFamily: 'inherit',
                }}
              />
            </div>
            <div style={{ display: 'flex', gap: '12px', marginTop: '14px', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: '140px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>Taille</label>
                <select
                  value={selectedSize}
                  onChange={(e) => setSelectedSize(e.target.value)}
                  style={{ width: '100%', padding: '10px', border: '1.5px solid var(--border-color)', background: 'var(--surface)' }}
                >
                  <option value="">Toutes tailles</option>
                  {["XS", "S", "M", "L", "XL", "XXL", "36", "37", "38", "39", "40", "41", "42", "43", "44", "45", "Taille unique"].map(sz => (
                    <option key={sz} value={sz}>{sz}</option>
                  ))}
                </select>
              </div>
              <div style={{ flex: 1, minWidth: '140px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>État</label>
                <select
                  value={selectedCondition}
                  onChange={(e) => setSelectedCondition(e.target.value)}
                  style={{ width: '100%', padding: '10px', border: '1.5px solid var(--border-color)', background: 'var(--surface)' }}
                >
                  <option value="">Neuf & Friperie</option>
                  <option value="neuf">Neuf</option>
                  <option value="friperie">Friperie</option>
                </select>
              </div>
            </div>
            <div className="filter-group" style={{ marginTop: '16px' }}>
              <label>
                Prix max : <strong>{priceRange.max.toLocaleString()} FCFA</strong>
              </label>
              <input
                type="range"
                min="500"
                max="500000"
                step="500"
                value={priceRange.max}
                onChange={(e) =>
                  setPriceRange({
                    ...priceRange,
                    max: parseInt(e.target.value),
                  })
                }
              />
            </div>
            <div className="filter-group" style={{ marginTop: '12px' }}>
              <label>
                Prix min : <strong>{priceRange.min.toLocaleString()} FCFA</strong>
              </label>
              <input
                type="range"
                min="0"
                max="200000"
                step="500"
                value={priceRange.min}
                onChange={(e) =>
                  setPriceRange({
                    ...priceRange,
                    min: parseInt(e.target.value),
                  })
                }
              />
            </div>
            <button
              onClick={() => handleSearch('')}
              style={{ marginTop: '16px', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: '0px', padding: '10px 20px', cursor: 'pointer', fontWeight: 700 }}
            >
              Appliquer les filtres
            </button>
          </section>
        )}

        {/* Autocomplete suggestions */}
        {query && (
          <div className="autocomplete-suggestions-premium" style={{ marginBottom: '2rem' }}>
            {suggestions.length > 0 ? (
              <div className="suggestions-list" style={{ background: 'var(--surface)', borderRadius: '0px', border: '1px solid var(--border-color)', overflow: 'hidden', boxShadow: 'var(--shadow-sm)' }}>
                <div style={{ padding: '12px 16px', fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '1px solid var(--border-color)' }}>
                  Suggestions intelligentes
                </div>
                {suggestions.map((s, idx) => (
                  <div
                    key={idx}
                    className="suggestion-item"
                    onClick={() => handleSearch(s.label)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "14px 16px",
                      cursor: "pointer",
                      borderBottom: idx < suggestions.length - 1 ? "1px solid var(--border-color)" : "none",
                      transition: 'background 0.2s'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.background = "var(--surface-hover)"}
                    onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                      <div style={{ width: '36px', height: '36px', borderRadius: '0px', background: 'var(--surface-hover)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {s.domain === "Agriculture" ? <Leaf size={18} color="var(--primary)" /> : <Sparkles size={18} color="#F59E0B" />}
                      </div>
                      <div>
                        <p style={{ margin: 0, fontWeight: 700, fontSize: '15px' }}>{s.label}</p>
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{s.domain}</span>
                      </div>
                    </div>
                    <ChevronRight size={16} color="var(--border-color)" />
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                <Sparkles size={40} style={{ marginBottom: '1rem', opacity: 0.2 }} />
                <p>Aucune suggestion directe — appuyez sur Entrée pour chercher dans tout LinhoStyle.</p>
              </div>
            )}
          </div>
        )}

        {/* Recent searches */}
        {!query && recentSearches.length > 0 && (
          <section className="search-history">
            <div className="section-title">
              <History size={18} />
              <h4>Récemment recherché</h4>
            </div>
            <div className="history-list">
              {recentSearches.map((s) => (
                <div
                  key={s}
                  className="history-item"
                  onClick={() => handleSearch(s)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <History size={16} color="var(--text-muted)" />
                    <span>{s}</span>
                  </div>
                  <ChevronRight size={16} />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Popular NOW — from real backend data */}
        {!query && popularQueries.length > 0 && (
          <section className="popular-suggestions">
            <div className="section-title">
              <TrendingUp size={18} />
              <h4>Populaires en ce moment</h4>
            </div>
            <div className="suggestion-grid">
              {popularQueries.map((s) => (
                <div
                  key={s}
                  className="suggest-card"
                  onClick={() => handleSearch(s)}
                >
                  {s}
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
