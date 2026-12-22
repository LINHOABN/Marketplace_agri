import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Search, MapPin, Leaf, ArrowRight, ChevronRight } from "lucide-react";
import api from "../api";
import CompactProductCard from "../components/CompactProductCard";
import Footer from "../components/Footer/Footer";
import "./WelcomePage.css";

type FeedItem = {
  id: string;
  name?: string;
  content?: string;
  price?: number;
  image?: string;
  media_url?: string;
  created_at: string;
  item_type: 'product' | 'post';
  shop_name?: string;
  author_name?: string;
  author_avatar?: string;
  vendor_avatar?: string;
  category?: string;
};

export default function WelcomePage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [regionQuery, setRegionQuery] = useState("");
  const laneRef = useRef<HTMLDivElement>(null);

  const LIMIT = 20;

  const handleSearch = () => {
    const q = searchQuery.trim();
    const r = regionQuery.trim();
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (r) params.set("region", r);
    navigate(`/search/results?${params.toString()}`);
  };

  const fetchFeed = useCallback(async (pageNum: number, replace = false) => {
    try {
      const res = await api.get(`/feed?page=${pageNum}&limit=${LIMIT}`);
      const newItems: FeedItem[] = (res.data.items || []).filter(
        (item: FeedItem) => item.item_type === 'product'
      );
      if (newItems.length < LIMIT) setHasMore(false);
      setItems(prev => replace ? newItems : [...prev, ...newItems]);
    } catch (err) {
      console.error("Failed to fetch feed:", err);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    fetchFeed(1, true);
  }, [fetchFeed]);

  // Infinite scroll: load next page when user scrolls near the right end
  const handleLaneScroll = useCallback(() => {
    const lane = laneRef.current;
    if (!lane || loadingMore || !hasMore) return;
    const nearEnd = lane.scrollLeft + lane.clientWidth >= lane.scrollWidth - 200;
    if (nearEnd) {
      const nextPage = page + 1;
      setPage(nextPage);
      setLoadingMore(true);
      fetchFeed(nextPage);
    }
  }, [fetchFeed, hasMore, loadingMore, page]);

  useEffect(() => {
    const lane = laneRef.current;
    if (!lane) return;
    lane.addEventListener("scroll", handleLaneScroll, { passive: true });
    return () => lane.removeEventListener("scroll", handleLaneScroll);
  }, [handleLaneScroll]);

  return (
    <div className="booking-welcome-container">
      {/* Navigation Header */}
      <nav className="booking-header">
        <div className="header-content">
          <div className="brand" onClick={() => navigate("/")}>
            <Leaf size={32} className="brand-icon" />
            <span>AgriMarché</span>
          </div>
          <div className="header-actions">
            <button className="nav-btn secondary" onClick={() => navigate("/register")}>S'inscrire</button>
            <button className="nav-btn primary" onClick={() => navigate("/login")}>Connexion</button>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="booking-hero">
        <div className="hero-content">
          <h1>Le meilleur de la terre, en un clic.</h1>
          <p>La première plateforme agricole du Cameroun pour acheter et vendre en toute confiance.</p>
        </div>
      </section>

      {/* Search Bar */}
      <div className="search-bar-wrapper">
        <div className="search-bar-container">
          <div className="search-field">
            <Search size={24} className="field-icon" />
            <input
              type="text"
              placeholder="Tomates, Volaille, Engrais..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            />
          </div>
          <div className="search-field border-left">
            <MapPin size={24} className="field-icon" />
            <input
              type="text"
              placeholder="Toutes les régions"
              value={regionQuery}
              onChange={(e) => setRegionQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            />
          </div>
          <button className="search-submit-btn" onClick={handleSearch}>
            Découvrir
          </button>
        </div>
      </div>

      {/* Main Content */}
      <main className="booking-main-content" style={{ flex: 1 }}>
        {/* Featured Section */}
        <section className="featured-section">
          <div className="section-header">
            <div>
              <h2>Publications Récentes</h2>
              <p style={{ color: 'var(--agri-text-muted)' }}>Découvrez les nouveautés de nos producteurs</p>
            </div>
            <button className="view-btn" style={{ fontSize: '16px' }} onClick={() => navigate("/search/results")}>
              Tout voir <ArrowRight size={18} />
            </button>
          </div>

          {loading ? (
            <div style={{ display: 'flex', gap: '12px', padding: '8px 0', overflowX: 'hidden' }}>
              {[1, 2, 3, 4].map(i => <div key={i} className="welcome-card-skeleton" />)}
            </div>
          ) : (
            <div className="welcome-h-lane" ref={laneRef}>
              {items.map((item) => (
                <div key={`${item.item_type}-${item.id}`} className="welcome-h-lane-item">
                  <CompactProductCard
                    product={{
                      id: item.id,
                      name: item.name || "Produit",
                      price: item.price || 0,
                      image: item.image || "",
                      sellerName: item.shop_name || item.author_name || "",
                      category: item.category,
                    }}
                  />
                </div>
              ))}

              {/* Loading more skeleton */}
              {loadingMore && (
                <>
                  <div className="welcome-card-skeleton" />
                  <div className="welcome-card-skeleton" />
                </>
              )}

              {/* Voir plus / end card */}
              {!hasMore && items.length > 0 && (
                <div className="welcome-see-more-card" onClick={() => navigate("/search/results")}>
                  <ChevronRight size={28} />
                  <span>Voir tout</span>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Promo Banner */}
        <section className="promo-banner">
          <div className="promo-text">
            <h2 className="promo-title">Devenez acteur du changement</h2>
            <p className="promo-subtitle">Vendez vos récoltes au meilleur prix sans intermédiaire.</p>
            <div className="promo-actions">
              <button
                className="nav-btn primary promo-btn"
                onClick={() => navigate("/register")}
              >
                Ouvrir ma boutique
              </button>
              <button
                className="nav-btn secondary promo-btn-outline"
                onClick={() => navigate("/search/results")}
              >
                Parcourir le marché
              </button>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
