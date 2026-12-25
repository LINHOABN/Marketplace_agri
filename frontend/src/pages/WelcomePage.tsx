import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search,
  MapPin,
  ShoppingBag,
  ArrowRight,
  ChevronRight,
  Heart,
  User,
  ShieldCheck,
  Truck,
  Headphones,
  Award,
  Crown,
} from "lucide-react";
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
  item_type: "product" | "post";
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
        (item: FeedItem) => item.item_type === "product"
      );
      if (newItems.length < LIMIT) setHasMore(false);
      setItems((prev) => (replace ? newItems : [...prev, ...newItems]));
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
    <div className="luxury-welcome">
      {/* Top Luxury Navbar */}
      <header className="lw-header">
        <div className="lw-header-inner">
          <div className="lw-brand" onClick={() => navigate("/")}>
            <svg width="28" height="22" viewBox="0 0 28 22" fill="none" aria-hidden="true">
              <path d="M14 5.5C14 3.5 15.6 2 17.5 2C19.4 2 20.5 3.6 19.8 5.2C19.3 6.3 18 6.8 16.5 7.4L14 8.5M14 8.5L3.2 15.4C2.1 16.1 2.6 17.8 3.9 17.8H24.1C25.4 17.8 25.9 16.1 24.8 15.4L14 8.5Z" stroke="#D4B483" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="lw-brand-name">LinhoStyle</span>
          </div>

          <div className="lw-header-sep" />

          <nav className="lw-nav-links">
            <button type="button" className="lw-nav-pill active" onClick={() => navigate("/")}>
              Accueil
            </button>
            <button type="button" className="lw-nav-link" onClick={() => navigate("/feed")}>
              Boutique ▾
            </button>
            <button type="button" className="lw-nav-link" onClick={() => navigate("/search")}>
              Catégories ▾
            </button>
            <button type="button" className="lw-nav-link" onClick={() => navigate("/about")}>
              À propos
            </button>
            <button type="button" className="lw-nav-link" onClick={() => navigate("/contact")}>
              Contact
            </button>
          </nav>

          <div className="lw-header-actions">
            <button type="button" className="lw-icon-btn" aria-label="Rechercher" onClick={() => navigate("/search")}>
              <Search size={19} />
            </button>
            <button type="button" className="lw-icon-btn" aria-label="Favoris" onClick={() => navigate("/feed")}>
              <Heart size={19} />
              <span className="lw-badge-dot">0</span>
            </button>
            <button type="button" className="lw-icon-btn" aria-label="Commandes" onClick={() => navigate("/history")}>
              <ShoppingBag size={19} />
              <span className="lw-badge-dot">0</span>
            </button>
            <div className="lw-header-sep" />
            <button type="button" className="lw-login-btn" onClick={() => navigate("/login")}>
              <User size={16} />
              <span>Connexion</span>
            </button>
          </div>
        </div>
      </header>

      {/* Editorial Hero Section */}
      <section className="lw-hero">
        <div className="lw-hero-bg" style={{ backgroundImage: "url('/images/hero-models.jpg')" }} />
        <div className="lw-hero-overlay" />
        <div className="lw-hero-inner">
          <div className="lw-hero-copy">
            <div className="lw-hero-badge">
              <Crown size={14} color="#D4B483" />
              <span>Mode • Élégance • Confiance</span>
            </div>

            <h1>
              Le meilleur de la <em>mode</em>, en un clic.
            </h1>

            <p className="lw-hero-subtitle">
              La première plateforme e-commerce du Cameroun pour acheter et vendre en toute confiance.
            </p>

            {/* Pill Search Bar */}
            <div className="lw-search-bar">
              <div className="lw-search-input">
                <Search size={18} color="#77736D" />
                <input
                  type="text"
                  placeholder="Robes, Chaussures, Sacs, Beauté..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                />
              </div>
              <div className="lw-search-divider" />
              <div className="lw-search-region">
                <MapPin size={18} color="#77736D" />
                <input
                  type="text"
                  placeholder="Toutes les villes"
                  value={regionQuery}
                  onChange={(e) => setRegionQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                />
              </div>
              <button type="button" className="lw-search-submit" onClick={handleSearch}>
                Découvrir <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>
        <svg className="lw-hero-wave" viewBox="0 0 1440 70" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0,18 C320,68 920,0 1440,36 L1440,70 L0,70 Z" fill="#F5F0E8" />
        </svg>
      </section>

      {/* Main Content on Cream Background */}
      <main className="lw-main">
        {/* Split Row: Publications Récentes + Seller Banner */}
        <section className="lw-split-section">
          <div className="lw-recent-intro">
            <span className="lw-eyebrow">PUBLICATIONS RÉCENTES</span>
            <h2>Découvrez les nouveautés de nos créateurs</h2>
            <button type="button" className="lw-gold-btn" onClick={() => navigate("/feed")}>
              Tout voir <ArrowRight size={16} />
            </button>
          </div>

          <div className="lw-seller-banner">
            <div className="lw-seller-banner-visual">
              <img src="/images/seller-rack.jpg" alt="Portant mode LinhoStyle" />
            </div>
            <div className="lw-seller-banner-copy">
              <h3>
                Devenez acteur <span>du changement</span>
              </h3>
              <p>Vendez vos articles au meilleur prix sans intermédiaire.</p>
              <div className="lw-seller-banner-actions">
                <button type="button" className="lw-btn-gold-solid" onClick={() => navigate("/register")}>
                  Ouvrir ma boutique
                </button>
                <button type="button" className="lw-btn-dark-outline" onClick={() => navigate("/feed")}>
                  Parcourir le marché
                </button>
              </div>
            </div>
            <div className="lw-seller-banner-visual lw-seller-bag">
              <img src="/images/seller-bag.jpg" alt="Sac boutique LinhoStyle" />
            </div>
          </div>
        </section>

        {/* Products Horizontal Lane */}
        {(loading || items.length > 0) && (
          <section className="lw-products-section">
            {loading ? (
              <div style={{ display: "flex", gap: "12px", overflowX: "hidden" }}>
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="welcome-card-skeleton" />
                ))}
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
                {loadingMore && (
                  <>
                    <div className="welcome-card-skeleton" />
                    <div className="welcome-card-skeleton" />
                  </>
                )}
                {!hasMore && items.length > 0 && (
                  <div className="welcome-see-more-card" onClick={() => navigate("/search/results")}>
                    <ChevronRight size={28} />
                    <span>Voir tout</span>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Trust Reassurance Strip */}
        <section className="lw-trust-strip">
          <div className="lw-trust-item">
            <div className="lw-trust-icon">
              <ShieldCheck size={22} color="#171717" />
            </div>
            <div>
              <strong>Paiement sécurisé</strong>
              <span>Transactions fiables</span>
            </div>
          </div>
          <div className="lw-trust-item">
            <div className="lw-trust-icon">
              <Truck size={22} color="#171717" />
            </div>
            <div>
              <strong>Livraison rapide</strong>
              <span>Partout au Cameroun</span>
            </div>
          </div>
          <div className="lw-trust-item">
            <div className="lw-trust-icon">
              <Headphones size={22} color="#171717" />
            </div>
            <div>
              <strong>Assistance 24/7</strong>
              <span>Toujours à votre écoute</span>
            </div>
          </div>
          <div className="lw-trust-item">
            <div className="lw-trust-icon">
              <Award size={22} color="#171717" />
            </div>
            <div>
              <strong>Qualité garantie</strong>
              <span>Des produits vérifiés</span>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
