import { useState } from "react";
import { Heart, ShoppingCart } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { API_URL } from "../config";
import api from "../api";
import toast from "react-hot-toast";
import "./CompactProductCard.css";

interface CompactProductCardProps {
    product: {
        id: string;
        name: string;
        price: number;
        image: string;
        sellerName: string;
        category?: string;
        likes?: number;
        isLiked?: boolean;
    };
}

export default function CompactProductCard({ product }: CompactProductCardProps) {
    const navigate = useNavigate();
    const [isLiked, setIsLiked] = useState(product.isLiked || false);
    const [likesCount, setLikesCount] = useState(product.likes || 0);

    const handleLike = async () => {
        const token = localStorage.getItem("access_token") || sessionStorage.getItem("access_token");
        if (!token) {
            toast.error("Connectez-vous pour aimer ce produit.");
            navigate("/login", { state: { from: `/product/${product.id}` } });
            return;
        }

        const optimisticLiked = !isLiked;
        setIsLiked(optimisticLiked);
        setLikesCount(prev => optimisticLiked ? prev + 1 : Math.max(0, prev - 1));

        try {
            const res = await api.post(`/products/${product.id}/like`);
            if (res.data && res.data.status === "success") {
                setIsLiked(res.data.isLiked);
                setLikesCount(res.data.likes);
            }
        } catch (err) {
            setIsLiked(!optimisticLiked);
            setLikesCount(prev => !optimisticLiked ? prev + 1 : Math.max(0, prev - 1));
            toast.error("Impossible d'enregistrer le like.");
        }
    };

    const getImageUrl = (url: string) => {
        if (!url) return "";
        if (url.startsWith("http")) return url;
        if (url.startsWith("/uploads")) return url;
        return `${API_URL}${url}`;
    };

    const openProduct = () => navigate(`/product/${product.id}`);

    return (
        <div className="compact-product-card" onClick={openProduct}>
            <div className="compact-image-container">
                <img src={getImageUrl(product.image)} alt={product.name} className="compact-image" loading="lazy" />
                <button
                    className="compact-like-btn"
                    onClick={(e) => { e.stopPropagation(); handleLike(); }}
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '2px',
                        width: 'auto',
                        minWidth: '26px',
                        height: '26px',
                        padding: '0 4px',
                        borderRadius: '0px'
                    }}
                >
                    <Heart size={14} fill={isLiked ? "#D32F2F" : "none"} color={isLiked ? "#D32F2F" : "#171717"} />
                    {likesCount > 0 && <span style={{ fontSize: '10px', fontWeight: '800', color: 'var(--text-main)' }}>{likesCount}</span>}
                </button>
            </div>
            <div className="compact-info">
                <h3 className="compact-title">{product.name}</h3>
                <div className="compact-footer">
                    <span className="compact-price">{product.price.toLocaleString("fr-FR")} F</span>
                    <button className="compact-cart-btn" onClick={(e) => { e.stopPropagation(); openProduct(); }}>
                        <ShoppingCart size={14} />
                    </button>
                </div>
                <span className="compact-category">{product.category || ""}</span>
            </div>
        </div>
    );
}
