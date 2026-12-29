import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useParams, useNavigate } from "react-router-dom";
import api from "../api";
import {
  Star,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  ShoppingBag,
  BadgeCheck,
  Share2,
  X,
  Clock,
  ShieldCheck,
  Pencil,
  Flag,
} from "lucide-react";
import ProductCard from "../components/ProductCard";
import ReportModal from "../components/ReportModal";
import { addToCart } from "../utils/cartStorage";
import { toast } from "react-hot-toast";
import { API_URL } from "../config";
import { useUser } from '../hooks/useUser';
import { useGeolocation } from '../hooks/useGeolocation';
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// Correction des icônes Leaflet par défaut
const DefaultIcon = L.icon({
  iconUrl: "https://unpkg.com/leaflet@1.7.1/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.7.1/dist/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});
L.Marker.prototype.options.icon = DefaultIcon;
import "./ProductDetailPage.css";

export default function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { currentUser, getInitials } = useUser();
  const [product, setProduct] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeSlide, setActiveSlide] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [similarProducts, setSimilarProducts] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const coords = useGeolocation();

  useEffect(() => {
    const fetchProduct = async () => {
      setLoading(true);
      try {
        const res = await api.get(`/products/${id}`);
        setProduct(res.data);
      } catch (err) {
        console.error("Erreur chargement produit");
      } finally {
        setLoading(false);
      }
      try {
        const revRes = await api.get(`/products/${id}/reviews`);
        setReviews(Array.isArray(revRes.data) ? revRes.data : []);
      } catch {
        setReviews([]);
      }
    };
    fetchProduct();
    window.scrollTo(0, 0);
  }, [id]);

  useEffect(() => {
    const fetchSimilar = async () => {
      try {
        const params = new URLSearchParams();
        if (coords?.lat) params.set("lat", String(coords.lat));
        if (coords?.lng) params.set("lng", String(coords.lng));
        const qs = params.toString() ? `?${params.toString()}` : "";
        const simRes = await api.get(`/products/${id}/similar${qs}`);
        setSimilarProducts(simRes.data);
      } catch {
        // ignore similar products failure
      }
    };
    fetchSimilar();
  }, [id, coords?.lat, coords?.lng]);

  const handleStartChat = async () => {
    const token = localStorage.getItem("access_token") || sessionStorage.getItem("access_token");
    if (!token) {
      navigate("/login");
      return;
    }
    const sellerId = product.seller_id || product.vendor_id;
    if (!sellerId) {
      toast.error("Vendeur introuvable pour ce produit.");
      return;
    }
    const loadingToast = toast.loading("Ouverture de la discussion...");
    try {
      const res = await api.post("/chat/conversations", {
        product_id: product.id,
        seller_id: sellerId,
      });
      const chatId = res.data?.id;
      toast.dismiss(loadingToast);
      navigate("/conversations", { state: { openChatId: String(chatId) } });
    } catch (err: any) {
      toast.dismiss(loadingToast);
      const detail = err?.response?.data?.detail;
      toast.error(typeof detail === "string" ? detail : "Impossible de créer la conversation.");
    }
  };

  const handleNegotiate = async () => {
    const token = sessionStorage.getItem("access_token") || localStorage.getItem("access_token");
    if (!token) {
      navigate("/login", { state: { from: `/product/${product.id}` } });
      return;
    }
    const sellerId = product.seller_id || product.vendor_id;
    const loadingToast = toast.loading("Ouverture de la négociation...");
    try {
      const res = await api.post("/chat/conversations", {
        product_id: product.id,
        seller_id: sellerId,
      });
      const chatId = res.data?.id;
      toast.dismiss(loadingToast);
      navigate("/conversations", { state: { openChatId: String(chatId), startNegotiation: true } });
    } catch (err) {
      toast.dismiss(loadingToast);
      toast.error("Impossible d'ouvrir la négociation.");
    }
  };

  const formatUrl = (url: string) => {
    if (!url) return "https://images.unsplash.com/photo-1592924357228-91a4daadcfea?w=800";
    if (url.startsWith("http")) return url;
    if (url.startsWith("/api/") && API_URL.endsWith("/api")) {
      return `${API_URL.slice(0, -4)}${url}`;
    }
    return `${API_URL}${url}`;
  };

  if (loading)
    return (
      <div className="loader-container dashboard-wrapper" style={{ padding: "100px", textAlign: "center", display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p>Chargement des détails...</p>
      </div>
    );
  if (!product)
    return (
      <div className="loader-container dashboard-wrapper" style={{ padding: "100px", textAlign: "center" }}>
        Produit introuvable.
      </div>
    );

  const medias =
    product.media_urls?.length > 0
      ? product.media_urls.map(formatUrl)
      : [formatUrl(product.image_url)];

  const isVideoUrl = (url: string) => {
    if (!url) return false;
    const ext = url.split("?")[0].split(".").pop()?.toLowerCase();
    return ["mp4", "webm", "ogg", "mov", "avi"].includes(ext || "");
  };

  const isSeller = !!(currentUser && currentUser.id && product &&
    (String(currentUser.id) === String(product.seller_id) ||
      String(currentUser.id) === String(product.vendor_id)));

  return (
    <div className="product-detail-wrapper dashboard-wrapper">
      {isLightboxOpen &&
        createPortal(
          <div className="lightbox-overlay" onClick={() => setIsLightboxOpen(false)}>
            <button type="button" className="lightbox-close" aria-label="Fermer" onClick={() => setIsLightboxOpen(false)}>
              <X size={28} />
            </button>
            {medias.length > 1 && (
              <button
                type="button"
                className="lightbox-nav left"
                aria-label="Photo précédente"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveSlide((prev) => (prev > 0 ? prev - 1 : medias.length - 1));
                }}
              >
                <ChevronLeft size={28} />
              </button>
            )}
            <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
              {isVideoUrl(medias[activeSlide]) ? (
                <video src={medias[activeSlide]} controls autoPlay className="lightbox-media" />
              ) : (
                <img src={medias[activeSlide]} className="lightbox-media" alt={`${product.name} — photo ${activeSlide + 1}`} />
              )}
              <div className="lightbox-counter">
                {activeSlide + 1} / {medias.length}
              </div>
            </div>
            {medias.length > 1 && (
              <button
                type="button"
                className="lightbox-nav right"
                aria-label="Photo suivante"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveSlide((prev) => (prev < medias.length - 1 ? prev + 1 : 0));
                }}
              >
                <ChevronRight size={28} />
              </button>
            )}
          </div>,
          document.body
        )}

      <div className="detail-top-nav">
        <button className="nav-back-inner" onClick={() => navigate(-1)}>
          <ChevronLeft size={24} />
        </button>
        <div style={{ display: 'flex', gap: '12px' }}>
          <button className="nav-share-inner" onClick={() => {
            navigator.share?.({ title: product.name, url: window.location.href });
          }}>
            <Share2 size={24} />
          </button>
        </div>
      </div>

      <div className="product-split-layout dashboard-content">
        <div className="product-gallery-side">
          {(() => {
            const totalMedias = medias.length;
            const visibleCount = Math.min(totalMedias, 5);
            const extraCount = totalMedias - visibleCount;
            const visibleMedias = medias.slice(0, visibleCount);
            const gridClass = `multi-gallery-grid count-${visibleCount}`;
            return (
              <div className="multi-gallery-wrapper">
                <div className={gridClass}>
                  {visibleMedias.map((url: string, idx: number) => {
                    const isLastWithMore = idx === visibleCount - 1 && extraCount > 0;
                    return (
                      <div
                        key={idx}
                        className={`multi-gallery-tile tile-${idx} ${isLastWithMore ? "has-more" : ""}`}
                        onClick={
                          isLastWithMore
                            ? () => {
                                setActiveSlide(idx);
                                setIsLightboxOpen(true);
                              }
                            : undefined
                        }
                        role={isLastWithMore ? "button" : undefined}
                        tabIndex={isLastWithMore ? 0 : undefined}
                      >
                        {isVideoUrl(url) ? (
                          <video src={url} className="multi-gallery-media" controls muted playsInline />
                        ) : (
                          <img src={url} className="multi-gallery-media" alt={`${product.name} — photo ${idx + 1}`} />
                        )}
                        {isLastWithMore && (
                          <div className="multi-gallery-more-overlay">
                            <span>+{extraCount} photo{extraCount > 1 ? "s" : ""}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {totalMedias > 1 && (
                  <button
                    type="button"
                    className="btn-view-all-photos"
                    onClick={() => {
                      setActiveSlide(0);
                      setIsLightboxOpen(true);
                    }}
                  >
                    Voir toutes les photos ({totalMedias})
                  </button>
                )}
              </div>
            );
          })()}
        </div>

        <div className="product-info-side">
          <div className="detail-content">
            <div className="detail-category">
              {product.category_name || "MODE"} • {product.condition === "friperie" ? "FRIPERIE" : "NEUF"}
            </div>
            <h1 className="detail-title">
              {product.name.replace(/\.(jpg|jpeg|png|webp|mp4|mov)$/i, "").replace(/_/g, " ")}
            </h1>

            <div className="rating-row">
              <div className="stars">
                {[...Array(5)].map((_, i) => {
                  const ratingVal = product.average_rating ? parseFloat(product.average_rating) : 0;
                  return (
                    <Star
                      key={i}
                      size={16}
                      fill={i < Math.round(ratingVal) ? "var(--secondary)" : "none"}
                      color="var(--secondary)"
                    />
                  );
                })}
              </div>
              <span className="reviews-count">
                ({product.reviews_count !== undefined ? product.reviews_count : 0} avis)
              </span>
            </div>

            <div className="detail-price-row">
              <span className="detail-price">{product.price?.toLocaleString()} FCFA</span>
              <span className="detail-unit">/ {product.unit || "unit"}</span>
            </div>

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", margin: "12px 0" }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  addToCart(product, 1);
                  toast.success("Ajouté au panier !");
                }}
                style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "13px", padding: "8px 14px" }}
              >
                <ShoppingBag size={16} /> Ajouter au panier
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`Découvre ${product.name} à ${product.price?.toLocaleString()} FCFA sur LinhoStyle : ${window.location.href}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary"
                style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#25D366", color: "#fff", borderColor: "#25D366", fontSize: "13px", padding: "8px 12px" }}
              >
                <Share2 size={16} /> Partager sur WhatsApp
              </a>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowReportModal(true)}
                style={{ display: "inline-flex", alignItems: "center", gap: "6px", color: "#DC2626", fontSize: "13px", padding: "8px 12px" }}
              >
                <Flag size={16} /> Signaler
              </button>
            </div>
            {showReportModal && (
              <ReportModal
                targetType="product"
                targetId={String(product.id)}
                targetName={product.name}
                onClose={() => setShowReportModal(false)}
              />
            )}

            <div className="dashboard-section detail-description">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Clock size={18} color="var(--primary)" /> Détails du produit
              </h3>
              <p>{product.description || "Aucune description fournie pour ce produit."}</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '20px', marginTop: '1.5rem', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                <div>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'block' }}>État</span>
                  <strong style={{ fontSize: '15px' }}>{product.condition === "friperie" ? "Friperie" : "Neuf"}</strong>
                </div>
                <div>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'block' }}>Stock disponible</span>
                  <strong style={{ fontSize: '15px' }}>{product.quantity_available}</strong>
                </div>
                <div>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'block' }}>Localisation</span>
                  <strong style={{ fontSize: '15px' }}>
                    {[product.city, product.neighborhood].filter(Boolean).join(", ") || "Cameroun"}
                  </strong>
                </div>
              </div>
              {Array.isArray(product.sizes) && product.sizes.length > 0 && (
                <div style={{ marginTop: '12px' }}>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>Tailles</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {product.sizes.map((sz: string) => (
                      <span key={sz} style={{ padding: '4px 10px', border: '1px solid var(--border-color)', borderRadius: '6px', fontSize: '12px', fontWeight: 700 }}>{sz}</span>
                    ))}
                  </div>
                </div>
              )}
              {Array.isArray(product.colors) && product.colors.length > 0 && (
                <div style={{ marginTop: '12px' }}>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>Couleurs</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {product.colors.map((col: string) => (
                      <span key={col} style={{ padding: '4px 10px', background: 'var(--primary-muted)', color: 'var(--primary)', borderRadius: '6px', fontSize: '12px', fontWeight: 700 }}>{col}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="seller-card">
              {product.vendor_avatar ? (
                <img src={product.vendor_avatar.startsWith("http") ? product.vendor_avatar : `${API_URL}${product.vendor_avatar}`} className="seller-avatar" alt="Seller" />
              ) : (
                <div className="sidebar-avatar-initials" style={{ width: "56px", height: "56px", fontSize: "20px", background: 'var(--primary)', color: 'white' }}>
                  {getInitials(product.vendor_name || product.seller_name || "V")}
                </div>
              )}
              <div className="seller-info-content">
                <div style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 800, fontSize: "16px" }}>
                  {product.vendor_name || product.seller_name || "Vendeur LinhoStyle"}{" "}
                  {product.vendor_is_verified && <BadgeCheck size={18} color="#171717" fill="#F5F0E8" />}
                </div>
                <div style={{ fontSize: "12px", color: "#666" }}>
                  Membre vérifié {product.shop_name ? `• Boutique ${product.shop_name}` : ""}
                </div>
              </div>
              <button className="btn-visit-shop" onClick={() => navigate(`/shop/${product.shop_id}`)}>
                Visiter
              </button>
            </div>

            <div className="dashboard-section" style={{ marginTop: "1rem" }}>
              <h3 style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px", fontSize: "15px", fontWeight: 800 }}>
                <Star size={18} color="#A68A64" fill="#A68A64" />
                Avis clients ({reviews.length})
              </h3>
              {reviews.length === 0 ? (
                <p style={{ fontSize: "13px", color: "var(--text-muted)", margin: 0 }}>
                  Aucun avis pour le moment. Les acheteurs pourront laisser un commentaire après livraison.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  {reviews.map((rev: any) => (
                    <div
                      key={rev.id}
                      style={{
                        padding: "12px",
                        borderRadius: "10px",
                        border: "1px solid #E8E1D7",
                        background: "#FAF7F2",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "6px" }}>
                        <strong style={{ fontSize: "13px", color: "#171717" }}>
                          {rev.author_name || "Client LinhoStyle"}
                        </strong>
                        <span style={{ fontSize: "11px", color: "#77736D" }}>
                          {rev.created_at ? new Date(rev.created_at).toLocaleDateString("fr-FR") : ""}
                        </span>
                      </div>
                      <div style={{ display: "flex", gap: "2px", marginBottom: rev.comment ? "6px" : 0 }}>
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            size={13}
                            fill={s <= Number(rev.rating || 0) ? "#A68A64" : "none"}
                            color={s <= Number(rev.rating || 0) ? "#A68A64" : "#cbd5e1"}
                          />
                        ))}
                      </div>
                      {rev.comment && (
                        <p style={{ margin: 0, fontSize: "13px", color: "#171717", lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
                          {rev.comment}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="map-section" style={{ marginTop: '1rem' }}>
              <h4 style={{ marginBottom: '10px', fontSize: '14px', fontWeight: 800 }}>Emplacement du stock</h4>
              <div className="map-wrapper" style={{ height: "200px", width: "100%", borderRadius: "12px", overflow: "hidden", border: '1px solid var(--border-color)' }}>
                <MapContainer
                  center={[product.latitude || 4.0511, product.longitude || 9.7679]}
                  zoom={12}
                  scrollWheelZoom={false}
                  style={{ height: "100%", width: "100%" }}
                >
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  <Marker position={[product.latitude || 4.0511, product.longitude || 9.7679]}>
                    <Popup>{product.name}</Popup>
                  </Marker>
                </MapContainer>
              </div>
            </div>

            <div className="fixed-actions">
              {isSeller ? (
                <button
                  className="btn-buy-detail"
                  style={{ width: "100%", backgroundColor: "var(--text-muted)" }}
                  onClick={() => navigate(`/product/edit/${product.id}`)}
                >
                  <Pencil size={20} style={{ marginRight: "10px" }} />
                  Modifier ce produit
                </button>
              ) : currentUser?.role === "admin" ? (
                <div style={{ width: "100%", textAlign: "center", color: "var(--primary)", fontWeight: 800, padding: "10px", background: "rgba(23, 23, 23,0.1)", borderRadius: "8px" }}>
                  Mode Administrateur : Liste consultable uniquement
                </div>
              ) : currentUser?.role === "deliverer" ? (
                <div style={{ width: "100%", textAlign: "center", color: "var(--primary)", fontWeight: 800, padding: "10px", background: "rgba(23, 23, 23,0.1)", borderRadius: "8px" }}>
                  Mode Livreur : Achat désactivé
                </div>
              ) : (
                <>
                  <button className="btn btn-icon btn-chat-detail" onClick={handleStartChat}>
                    <MessageCircle size={22} />
                    <span>Discuter</span>
                  </button>
                  <button className="btn btn-icon btn-negotiate-detail" onClick={handleNegotiate} style={{ background: 'rgba(245, 158, 11, 0.1)', color: '#D97706', border: '1px solid rgba(245, 158, 11, 0.3)' }}>
                    <Share2 size={22} style={{ transform: 'rotate(-45deg)' }} />
                    <span>Négocier</span>
                  </button>
                  <button
                    className="btn btn-primary btn-buy-detail"
                    disabled={product.quantity_available <= 0}
                    onClick={() => {
                      const token = localStorage.getItem("access_token") || sessionStorage.getItem("access_token");
                      if (!token) {
                        navigate("/login", { state: { from: `/order/create/${product.id}` } });
                        return;
                      }
                      navigate(`/order/create/${product.id}`, { state: { product } });
                    }}
                  >
                    <ShoppingBag size={22} style={{ marginRight: "10px" }} />
                    Acheter maintenant
                  </button>
                </>
              )}
            </div>

            <div style={{ padding: '1.5rem', background: 'rgba(23, 23, 23, 0.05)', borderRadius: '12px', display: 'flex', gap: '12px', marginTop: '1rem' }}>
              <ShieldCheck color="var(--primary)" size={24} />
              <div>
                <h5 style={{ margin: 0, fontWeight: 800, fontSize: '14px' }}>Garanti LinhoStyle</h5>
                <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>Votre paiement est sécurisé jusqu'à la réception de la marchandise.</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {similarProducts.length > 0 && (
        <div className="dashboard-content" style={{ marginTop: '2rem', paddingBottom: '100px' }}>
          <h2 style={{ fontSize: '20px', fontWeight: 900, marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <ShoppingBag size={24} color="var(--primary)" />
            Produits similaires
          </h2>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
            gap: '20px'
          }}>
            {similarProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
