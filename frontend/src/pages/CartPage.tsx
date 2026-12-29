import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ShoppingBag, Trash2, Plus, Minus, ChevronLeft, ArrowRight } from "lucide-react";
import {
  getCartItems,
  updateCartQuantity,
  removeFromCart,
  type CartItem,
} from "../utils/cartStorage";
import { API_URL } from "../config";
import toast from "react-hot-toast";

export default function CartPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<CartItem[]>(() => getCartItems());

  useEffect(() => {
    const sync = () => setItems(getCartItems());
    window.addEventListener("linhostyle-cart-updated", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("linhostyle-cart-updated", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const total = items.reduce((sum, item) => sum + Number(item.price || 0) * (item.quantity || 1), 0);

  return (
    <div style={{ background: "#F5F0E8", minHeight: "100vh", padding: "20px 16px 90px" }}>
      <div style={{ maxWidth: "960px", margin: "0 auto" }}>
        <header style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "20px" }}>
          <button
            type="button"
            onClick={() => navigate(-1)}
            style={{
              width: "38px",
              height: "38px",
              borderRadius: "50%",
              border: "1px solid #E8E1D7",
              background: "#FFFFFF",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              color: "#171717",
            }}
          >
            <ChevronLeft size={20} />
          </button>
          <h1 style={{ margin: 0, fontSize: "1.45rem", fontWeight: 800, color: "#171717", display: "flex", alignItems: "center", gap: "8px" }}>
            <ShoppingBag size={22} color="#A68A64" /> Mon Panier ({items.length})
          </h1>
        </header>

        {items.length === 0 ? (
          <div
            style={{
              background: "#FFFFFF",
              border: "1px solid #E8E1D7",
              borderRadius: "18px",
              padding: "48px 20px",
              textAlign: "center",
            }}
          >
            <ShoppingBag size={42} color="#A68A64" style={{ marginBottom: "12px" }} />
            <h2 style={{ margin: "0 0 8px", fontSize: "1.15rem", color: "#171717" }}>
              Votre panier est vide
            </h2>
            <p style={{ margin: "0 0 18px", fontSize: "14px", color: "#77736D" }}>
              Ajoutez des articles même sans compte — ils restent sauvegardés sur votre téléphone.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate("/feed")}
            >
              Découvrir les articles
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            {items.map((item) => {
              const imgSrc = item.image_url
                ? item.image_url.startsWith("http")
                  ? item.image_url
                  : `${API_URL}${item.image_url}`
                : "";
              return (
                <div
                  key={item.id}
                  style={{
                    background: "#FFFFFF",
                    border: "1px solid #E8E1D7",
                    borderRadius: "16px",
                    padding: "14px",
                    display: "flex",
                    alignItems: "center",
                    gap: "14px",
                    flexWrap: "wrap",
                  }}
                >
                  <div
                    onClick={() => navigate(`/product/${item.id}`)}
                    style={{
                      width: "76px",
                      height: "76px",
                      borderRadius: "12px",
                      overflow: "hidden",
                      background: "#F5F0E8",
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    {imgSrc ? (
                      <img src={imgSrc} alt={item.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    ) : (
                      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <ShoppingBag size={24} color="#A68A64" />
                      </div>
                    )}
                  </div>

                  <div style={{ flex: 1, minWidth: "150px" }}>
                    <h3
                      onClick={() => navigate(`/product/${item.id}`)}
                      style={{ margin: "0 0 4px", fontSize: "15px", fontWeight: 800, color: "#171717", cursor: "pointer" }}
                    >
                      {item.name}
                    </h3>
                    <div style={{ fontSize: "14px", fontWeight: 700, color: "#A68A64" }}>
                      {Number(item.price || 0).toLocaleString("fr-FR")} FCFA
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <button
                      type="button"
                      onClick={() => setItems(updateCartQuantity(item.id, (item.quantity || 1) - 1))}
                      style={{ width: "32px", height: "32px", borderRadius: "8px", border: "1px solid #E8E1D7", background: "#FAF7F2", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                    >
                      <Minus size={14} />
                    </button>
                    <strong style={{ minWidth: "22px", textAlign: "center" }}>{item.quantity || 1}</strong>
                    <button
                      type="button"
                      onClick={() => setItems(updateCartQuantity(item.id, (item.quantity || 1) + 1))}
                      style={{ width: "32px", height: "32px", borderRadius: "8px", border: "1px solid #E8E1D7", background: "#FAF7F2", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                    >
                      <Plus size={14} />
                    </button>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ padding: "8px 14px", fontSize: "13px", display: "inline-flex", alignItems: "center", gap: "5px" }}
                      onClick={() => navigate(`/product/${item.id}`)}
                    >
                      Voir <ArrowRight size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setItems(removeFromCart(item.id));
                        toast.success("Article retiré du panier");
                      }}
                      style={{ width: "36px", height: "36px", borderRadius: "8px", border: "1px solid #FEE2E2", background: "#FEECEC", color: "#DC2626", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                      aria-label="Retirer"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              );
            })}

            <div
              style={{
                background: "#171717",
                color: "#FFFFFF",
                borderRadius: "16px",
                padding: "20px 22px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "12px",
                marginTop: "6px",
              }}
            >
              <div>
                <span style={{ fontSize: "12px", color: "#D9D2C7", display: "block" }}>
                  Total estimé (hors livraison)
                </span>
                <strong style={{ fontSize: "1.4rem", color: "#F5F0E8" }}>
                  {total.toLocaleString("fr-FR")} FCFA
                </strong>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ background: "#A68A64", color: "#171717", border: "none", fontWeight: 800 }}
                onClick={() => navigate("/feed")}
              >
                Continuer mes achats
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
