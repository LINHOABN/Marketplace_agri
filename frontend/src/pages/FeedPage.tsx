import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import api from "../api";
import {
  Search,
  Clock,
  TrendingUp,
  Leaf,
  PlusCircle,
  ChevronLeft,
  ChevronRight,
  Filter,
  Compass,
  Package,
  Fish,
  Tractor,
  Sprout,
  Egg,
  Lightbulb,
  ShoppingBag,
  ShoppingCart,
  Bell,
  ChevronDown
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import CompactProductCard from "../components/CompactProductCard";
import Footer from "../components/Footer/Footer";
import { usePersistentState } from "../hooks/usePersistentState";
import { useUser } from "../hooks/useUser";
import { API_URL } from "../config";
import "./FeedPage.css";

// ── Correspondance catégorie → icône par défaut ──────────────────────────────
const ICON_MAP: Record<string, React.ReactNode> = {
  "Leaf": <Leaf size={20} />,
  "Egg": <Egg size={20} />,
  "Sprout": <Sprout size={20} />,
  "Tractor": <Tractor size={20} />,
  "Fish": <Fish size={20} />,
  "Package": <Package size={20} />,
};

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  "Femme": ["robe", "jupe", "chemisier", "ensemble", "tailleur", "lingerie"],
  "Homme": ["chemise", "polo", "t-shirt", "costume", "veste", "jean"],
  "Enfant": ["enfant", "bébé", "fille", "garçon", "layette"],
  "Chaussures": ["chaussure", "basket", "talon", "sandale", "mocassin", "escarpin"],
  "Sacs": ["sac", "pochette", "valise", "cartable"],
  "Accessoires": ["montre", "bijou", "lunette", "ceinture", "chapeau", "casquette"],
  "Beauté": ["parfum", "maquillage", "perruque", "mèche", "crème", "soin"],
  "Tissus et tenues traditionnelles": ["ndop", "toghu", "kaba", "wax", "pagne", "bazin", "boubou"],
};

function guessCategory(name: string, catName?: string): string {
  if (catName && catName !== "Général") return catName;
  const lower = (name || "").toLowerCase();
  for (const [cat, kws] of Object.entries(CATEGORY_KEYWORDS)) {
    if (kws.some((k) => lower.includes(k))) return cat;
  }
  return "Femme";
}

// ── Aide : URL des images (compatible Vercel Blob privé + Proxy /uploads) ─────
function getImageUrl(url: string) {
  if (!url) return "https://images.unsplash.com/photo-1592924357228-91a4daadcfea?w=800";
  if (url.startsWith("http")) return url;
  if (url.startsWith("/api/") && API_URL.endsWith("/api")) {
    return `${API_URL.slice(0, -4)}${url}`;
  }
  if (url.startsWith("/media/") || url.startsWith("/uploads")) {
    return `${API_URL}${url}`;
  }
  return `${API_URL}/uploads/${url}`;
}

// ── Aide : Randomisation ──────────────────────────────────────────────────────
function shuffleArray(array: any[]) {
  const newArr = [...array];
  for (let i = newArr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [newArr[i], newArr[j]] = [newArr[j], newArr[i]];
  }
  return newArr;
}

// ── Conseils Mode ────────────────────────────────────────────────────────────
const AGRI_TIPS = [
  { img: "/images/tip-size.jpg", title: "Bien choisir sa taille", text: "Vérifiez toujours les mesures exactes en centimètres avant de passer commande." },
  { img: "/images/tip-tissus.jpg", title: "Tissus Camerounais", text: "Lavez le Ndop et le Wax à l'eau froide pour préserver l'éclat des couleurs." },
  { img: "/images/tip-shoes.jpg", title: "Neuf ou Friperie", text: "Utilisez le filtre État dans la recherche pour comparer les articles neufs et friperie." },
  { img: "/images/tip-secure.jpg", title: "Achat sécurisé", text: "Vérifiez toujours l'article à la livraison avant de valider votre commande." },
];

export default function FeedPage() {
  const navigate = useNavigate();
  const { currentUser, getAvatarSrc, getInitials } = useUser();

  // ── État ──────────────────────────────────────────────────────────────────────
  const [allProducts, setAllProducts] = useState<any[]>([]);
  const [popularProducts, setPopularProducts] = useState<any[]>([]);
  const [newProducts, setNewProducts] = useState<any[]>([]);
  const [stories, setStories] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const categoriesLoadedRef = useRef(false);

  // Use persistent state for the selected tab
  const [selectedTab, setSelectedTab] = usePersistentState("feed_selected_tab", "Tous");

  const [categories, setCategories] = useState<any[]>([]);
  const [tips] = useState<any[]>(AGRI_TIPS);

  // Slice stable pour le carrousel (évite re-shuffle à chaque render)
  const heroProducts = useMemo(() => popularProducts.slice(0, 5), [popularProducts]);

  const loadFeedPage = useCallback(async (pageNum: number, append = false) => {
    if (append) {
      setIsLoadingMore(true);
    } else {
      setIsLoading(true);
      setLoadError(null);
    }

    try {
      const requests: Promise<any>[] = [api.get(`/feed?page=${pageNum}&limit=20`)];
      if (!append && !categoriesLoadedRef.current) {
        requests.push(api.get("/categories").catch(() => ({ data: [] })));
      }

      const [feedRes, catRes] = await Promise.all(requests);
      const allItems = feedRes.data.items || [];
      const pageProducts = allItems.filter((i: any) => i.item_type === "product");

      if (append) {
        setAllProducts((prev) => {
          const map = new Map(prev.map((p: any) => [p.id, p]));
          pageProducts.forEach((p: any) => map.set(p.id, p));
          return Array.from(map.values());
        });
      } else {
        setAllProducts(pageProducts);
        const rawStories = allItems.filter((i: any) => i.item_type === "post" && i.type === "story");
        const grouped = rawStories.reduce((acc: any, s: any) => {
          const uid = s.user_id;
          if (!acc[uid]) {
            acc[uid] = {
              user_id: uid,
              author_name: s.author_name || "Utilisateur",
              author_avatar: s.author_avatar,
              stories: []
            };
          }
          acc[uid].stories.push(s);
          return acc;
        }, {});
        setStories(Object.values(grouped));

        const sortedByPop = [...pageProducts].sort((a, b) => (b.likes || 0) - (a.likes || 0));
        setPopularProducts(sortedByPop.slice(0, 12));
        setNewProducts(pageProducts.slice(0, 12));
        if (catRes?.data) {
          categoriesLoadedRef.current = true;
          setCategories(catRes.data);
        }
      }

      setHasMore(Boolean(feedRes.data.has_more));
      setPage(pageNum);
    } catch {
      if (!append) {
        setLoadError("Connexion impossible. Vérifiez votre réseau et réessayez.");
      }
    } finally {
      setIsLoading(false);
      setIsLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    loadFeedPage(1, false);
  }, [loadFeedPage]);

  useEffect(() => {
    if (!hasMore || isLoading || isLoadingMore || !loadMoreRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !isLoadingMore) {
          loadFeedPage(page + 1, true);
        }
      },
      { rootMargin: "200px" }
    );
    observer.observe(loadMoreRef.current);
    return () => observer.disconnect();
  }, [hasMore, isLoading, isLoadingMore, page, loadFeedPage]);

  // Save scroll position (throttled & passive)
  useEffect(() => {
    let timeoutId: number | undefined;
    const handleScroll = () => {
      if (timeoutId) return;
      timeoutId = window.setTimeout(() => {
        sessionStorage.setItem("feed_scroll_pos", window.scrollY.toString());
        timeoutId = undefined;
      }, 250);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, []);

  // ── Groupement par catégorie ──────────────────────────────────────────────────
  const productsByCategory = allProducts.reduce<Record<string, any[]>>((acc, prod) => {
    const cat = guessCategory(prod.name || "", prod.category_name);
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(prod);
    return acc;
  }, {});

  // ── Filtrage selon l'onglet sélectionné ──────────────────────────────────────
  const filteredCategories = selectedTab === "Tous"
    ? Object.keys(productsByCategory).sort()
    : [selectedTab];

  const filteredProducts = selectedTab === "Tous"
    ? []
    : (productsByCategory[selectedTab] || []);

  return (
    <div className="feed-page-wrapper">

      {/* ── Barre supérieure (Recherche + Panier + Notifications + Profil) ── */}
      <div className="feed-sticky-top">
        <div className="feed-top-bar-inner">
          <div className="search-pill" onClick={() => navigate("/search")} role="button" tabIndex={0}>
            <Search size={16} color="#171717" />
            <span>Rechercher un vêtement, chaussure, sac...</span>
          </div>
          <div className="feed-top-actions">
            <button type="button" className="feed-top-icon-btn" aria-label="Commandes" onClick={() => navigate("/history")}>
              <ShoppingCart size={20} />
              <span className="feed-top-badge">0</span>
            </button>
            <button type="button" className="feed-top-icon-btn" aria-label="Notifications" onClick={() => navigate("/settings")}>
              <Bell size={20} />
              <span className="feed-top-badge">0</span>
            </button>
            <button
              type="button"
              className="feed-top-avatar-btn"
              onClick={() => navigate(currentUser ? "/profile" : "/login")}
            >
              {currentUser?.avatar_url ? (
                <img src={getAvatarSrc(currentUser.avatar_url) || ""} alt={currentUser.name} className="feed-top-avatar-img" />
              ) : (
                <span className="feed-top-avatar-initials">
                  {currentUser ? getInitials(currentUser.name) : "?"}
                </span>
              )}
              <ChevronDown size={14} color="#171717" />
            </button>
          </div>
        </div>
      </div>

      {/* ── Onglets Catégories ───────────────────────────────────────────── */}
      <div className="category-tabs-bar">
        <button
          className={`cat-tab ${selectedTab === "Tous" ? "active" : ""}`}
          onClick={() => setSelectedTab("Tous")}
        >
          <Compass size={20} /> Tous
        </button>
        {categories.map(cat => (
          <button
            key={cat.id}
            className={`cat-tab ${selectedTab === cat.name ? "active" : ""}`}
            onClick={() => setSelectedTab(cat.name)}
          >
            {ICON_MAP[cat.icon_url] || <ShoppingBag size={20} />} {cat.name}
          </button>
        ))}
      </div>

      {/* ── Contenu ──────────────────────────────────────────────────────── */}
      {isLoading ? (
        <div className="feed-skeletons">
          {[1, 2, 3, 4].map(i => <div key={i} className="skeleton-section" />)}
        </div>
      ) : loadError ? (
        <div className="empty-state" style={{ padding: "40px 20px", textAlign: "center" }}>
          <p style={{ marginBottom: "16px", color: "#ef4444", fontWeight: 600 }}>{loadError}</p>
          <button className="btn-publish" onClick={() => loadFeedPage(1, false)}>
            Réessayer
          </button>
        </div>
      ) : (
        <div className="feed-body" style={{ flex: 1 }}>

          {/* ── Vue filtrée : catégorie spécifique ─────────────────────── */}
          {selectedTab !== "Tous" && (
            <div className="filtered-view">
              {filteredProducts.length === 0 ? (
                <EmptyState category={selectedTab} onReset={() => setSelectedTab("Tous")} />
              ) : (
                <div className="products-grid-compact">
                  {filteredProducts.map(prod => (
                    <CompactProductCard key={prod.id} product={prod} />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── Vue "Tous" : sections thématiques ──────────────────────── */}
          {selectedTab === "Tous" && (
            <>
              {/* Carrousel de présentation automatique (5 produits au hasard parmi les populaires) */}
              <HeroCarousel products={heroProducts} />

              {/* Lane des Stories (Style Instagram/Netflix) */}
              {stories.length > 0 && (
                <div className="feed-stories-lane">
                  <div className="story-pill add-story" onClick={() => navigate("/stories")}>
                    <div className="story-avatar-wrapper">
                      <PlusCircle size={20} />
                    </div>
                    <span>Ma story</span>
                  </div>
                  {stories.map((group: any) => (
                    <div
                      key={group.user_id}
                      className="story-pill"
                      onClick={() => navigate("/stories")} // Simplification : on va à la page stories
                    >
                      <div className="story-avatar-wrapper seen">
                        <img src={getImageUrl(group.author_avatar)} alt={group.author_name} loading="lazy" decoding="async" />
                      </div>
                      <span>{group.author_name.split(" ")[0]}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Produits populaires */}
              {popularProducts.length > 0 && (
                <HorizontalSection
                  title="🔥 Populaires cette semaine"
                  products={popularProducts}
                  onSeeAll={() => navigate("/search/results?sort=popular")}
                />
              )}

              {/* Nouveautés */}
              {newProducts.length > 0 && (
                <HorizontalSection
                  title="🆕 Nouvelles publications"
                  products={newProducts}
                  onSeeAll={() => navigate("/search/results?sort=newest")}
                />
              )}

              {/* Sections par catégories réelles */}
              {filteredCategories.map(cat =>
                productsByCategory[cat] && productsByCategory[cat].length > 0 ? (
                  <HorizontalSection
                    key={cat}
                    title={<>{ICON_MAP[categories.find(c => c.name === cat)?.icon_url] || "🌱"} {cat}</>}
                    products={productsByCategory[cat]}
                    onSeeAll={() => setSelectedTab(cat)}
                  />
                ) : null
              )}

              {/* Conseils Mode & Entretien */}
              {(tips.length > 0 || AGRI_TIPS.length > 0) && (
                <div className="tips-section">
                  <div className="tips-header-row">
                    <h3 className="section-title-feed" style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
                      <Lightbulb size={20} color="#A68A64" />
                      Conseils Mode & Entretien
                    </h3>
                    <div className="tips-header-line" />
                    <button type="button" className="tips-see-more-btn" onClick={() => navigate("/search")}>
                      Voir plus <ChevronRight size={15} />
                    </button>
                  </div>
                  <div className="tips-grid">
                    {(tips.length > 0 ? tips : AGRI_TIPS).map((tip, i) => (
                      <div key={i} className="tip-card" onClick={() => navigate("/search")} style={{ animationDelay: `${i * 0.08}s`, cursor: 'pointer' }}>
                        {tip.img ? (
                          <img src={tip.img} alt={tip.title} className="tip-thumb" />
                        ) : (
                          <span className="tip-emoji">{tip.emoji}</span>
                        )}
                        <div className="tip-body">
                          <strong>{tip.title}</strong>
                          <p>{tip.text}</p>
                        </div>
                        <span className="tip-arrow-circle" aria-hidden="true">
                          <ChevronRight size={14} />
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* État vide global */}
              {allProducts.length === 0 && (
                <EmptyState category="Tous" onReset={() => { }} />
              )}
            </>
          )}

          {/* Sentinelle de chargement au défilement */}
          <div ref={loadMoreRef} style={{ minHeight: "40px", display: "flex", justifyContent: "center", alignItems: "center", padding: "12px" }}>
            {isLoadingMore && <div className="skeleton-section" style={{ height: "90px", width: "100%" }} />}
          </div>

        </div>
      )}
      <Footer />
    </div>
  );
}

// ── Composant : Carrousel Hero Automatique (Sliding) ────────────────────────
function HeroCarousel({ products }: { products: any[] }) {
  const [index, setIndex] = useState(0);
  const navigate = useNavigate();
  const timerRef = useRef<any>(null);

  const startTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (products.length <= 1) return;
    timerRef.current = setInterval(() => {
      setIndex((prev) => (prev + 1) % products.length);
    }, 6000);
  }, [products]);

  useEffect(() => {
    startTimer();
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [startTimer]);

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIndex((prev) => (prev - 1 + products.length) % products.length);
    startTimer();
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIndex((prev) => (prev + 1) % products.length);
    startTimer();
  };

  if (products.length === 0) return null;

  return (
    <div className="hero-carousel-container">
      <div className="hero-carousel">
        <div
          className="hero-track"
          style={{ transform: `translateX(-${index * 100}%)` }}
        >
          {products.map((active) => {
            const cleanName = (active.name || "").replace(/_/g, " ");
            const imageUrl = getImageUrl(active.image || active.image_url);
            const bgStyle = active.image || active.image_url
              ? { backgroundImage: `linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.2) 60%, rgba(0,0,0,0.1) 100%), url(${imageUrl})` }
              : { background: `linear-gradient(135deg, var(--primary) 0%, var(--secondary) 100%)` };

            return (
              <div
                key={active.id}
                className="hero-slide"
                style={bgStyle}
                onClick={() => navigate(`/product/${active.id}`)}
              >
                <div className="hero-content">
                  <span className="hero-tag">🌟 À ne pas manquer</span>
                  <h2 className="hero-title">{cleanName}</h2>
                  <p className="hero-price">{active.price.toLocaleString()} FCFA</p>
                  <button className="hero-btn">Voir l'offre</button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Navigation Arrows */}
        <button className="hero-nav-btn prev" onClick={handlePrev} aria-label="Précédent">
          <ChevronLeft size={24} />
        </button>
        <button className="hero-nav-btn next" onClick={handleNext} aria-label="Suivant">
          <ChevronRight size={24} />
        </button>

        {/* Indicators */}
        <div className="hero-indicators">
          {products.map((_, i) => (
            <div
              key={i}
              className={`indicator ${i === index ? "active" : ""}`}
              onClick={(e) => { e.stopPropagation(); setIndex(i); startTimer(); }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Composant : Section horizontale style Netflix ─────────────────────────────
function HorizontalSection({ title, products, onSeeAll }: {
  title: React.ReactNode;
  products: any[];
  onSeeAll: () => void;
}) {
  return (
    <div className="h-section">
      <div className="h-section-header">
        <h3 className="section-title-feed">{title}</h3>
        {products.length > 5 && (
          <button className="see-all-link" onClick={onSeeAll}>
            Tout voir <ChevronRight size={14} />
          </button>
        )}
      </div>
      <div className="h-lane">
        {shuffleArray(products)
          // Élimination des doublons par ID
          .filter((v, i, a) => a.findIndex(t => t.id === v.id) === i)
          .slice(0, 10).map(prod => (
            <div key={prod.id} className="h-lane-item">
              <CompactProductCard product={prod} />
            </div>
          ))}
      </div>
    </div>
  );
}

// ── Composant : État vide intelligent ─────────────────────────────────────────
function EmptyState({ category, onReset }: { category: string; onReset: () => void }) {
  const navigate = useNavigate();
  return (
    <div className="empty-state-luxury">
      <div className="empty-state-visual">
        <img src="/images/empty-bag.jpg" alt="LinhoStyle Boutique" />
      </div>
      <div className="empty-state-content">
        <div className="empty-illustration" style={{ display: 'flex', justifyContent: 'center', marginBottom: '10px' }}>
          <Package size={38} color="#A68A64" />
        </div>
        <h4>Aucun produit en <em>{category}</em></h4>
        <p>Soyez le premier à publier dans cette catégorie !</p>
        <div className="empty-actions">
          <button className="btn-publish" onClick={() => navigate("/product/create")}>
            + Publier un produit
          </button>
          {category !== "Tous" && (
            <button className="btn-explore" onClick={onReset}>
              Explorer tout
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
