import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
    Mail, Phone, MapPin, Camera,
    Shield, ShieldCheck, ShoppingBag, Heart, Star, Wallet,
    Settings, LogOut, ChevronRight, Pencil, RefreshCw, Copy,
    User as UserIcon, BarChart3, Info, Lock
} from "lucide-react";

import { useUser } from "../hooks/useUser";
import api from "../api";
import toast from "react-hot-toast";
import "./ProfilePage.css";

function getLocalFavoritesCount(): number {
    try {
        const raw = localStorage.getItem("linhostyle_favorites") || localStorage.getItem("favorites") || "[]";
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.length : 0;
    } catch {
        return 0;
    }
}

export default function ProfilePage() {
    const navigate = useNavigate();
    const { currentUser, logout, switchRole, refreshUser, getInitials, getAvatarSrc } = useUser();
    const [isEditing, setIsEditing] = useState(false);
    const [formData, setFormData] = useState({
        name: "",
        city: "",
        description: "",
        phone: ""
    });
    const [isSaving, setIsSaving] = useState(false);

    const [stats, setStats] = useState<{
        purchases: number;
        favorites: number;
        avgRating: number | null;
        balance: number;
    }>({
        purchases: 0,
        favorites: getLocalFavoritesCount(),
        avgRating: null,
        balance: 0,
    });

    useEffect(() => {
        if (currentUser) {
            setFormData({
                name: currentUser.name || "",
                city: currentUser.city || "",
                description: currentUser.description || "",
                phone: currentUser.phone || ""
            });
        }
    }, [currentUser]);

    useEffect(() => {
        if (!currentUser) return;
        const loadStats = async () => {
            const [walletRes, ordersRes] = await Promise.allSettled([
                api.get("/wallet/"),
                api.get("/orders/my"),
            ]);
            const balance =
                walletRes.status === "fulfilled"
                    ? Number(walletRes.value.data?.balance || 0)
                    : 0;
            let purchases = 0;
            if (ordersRes.status === "fulfilled") {
                const payload = ordersRes.value.data;
                if (Array.isArray(payload)) purchases = payload.length;
                else if (Array.isArray(payload?.orders)) purchases = payload.orders.length;
                else if (Array.isArray(payload?.items)) purchases = payload.items.length;
            }
            const ratingRaw = (currentUser as any)?.average_rating ?? (currentUser as any)?.avg_rating;
            const avgRating =
                typeof ratingRaw === "number" && ratingRaw > 0 ? ratingRaw : null;

            setStats({
                purchases,
                favorites: getLocalFavoritesCount(),
                avgRating,
                balance,
            });
        };
        loadStats();
    }, [currentUser]);

    const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const uploadData = new FormData();
        uploadData.append("file", file);

        const loadingId = toast.loading("Mise à jour de la photo...");
        try {
            const res = await api.post("/media/upload", uploadData, {
                headers: { "Content-Type": "multipart/form-data" }
            });
            const avatarUrl = res.data.url;
            await api.put("/auth/me", { avatar_url: avatarUrl });
            await refreshUser();
            toast.success("Photo de profil mise à jour !", { id: loadingId });
        } catch (err: any) {
            console.error("Détails de l'erreur upload:", err.response?.data || err);
            const errMsg = err.response?.data?.detail || "Erreur lors de l'envoi de la photo";
            toast.error(errMsg, { id: loadingId });
        }
    };

    const handleSave = async () => {
        setIsSaving(true);
        try {
            await api.put("/auth/me", formData);
            await refreshUser();
            setIsEditing(false);
            toast.success("Profil mis à jour avec succès !");
        } catch {
            toast.error("Erreur lors de la mise à jour du profil");
        } finally {
            setIsSaving(false);
        }
    };

    if (!currentUser) return <div className="profile-loader">Chargement...</div>;

    const roleLabel =
        currentUser.role === "admin"
            ? "Administrateur"
            : currentUser.role === "seller"
            ? "Vendeur"
            : currentUser.role === "deliverer"
            ? "Livreur"
            : "Acheteur";

    return (
        <div className="profile-page-wrapper">
            <div className="profile-container">
                <header className="profile-header">
                    <div className="profile-header-title">
                        <UserIcon size={24} />
                        <h1>Mon Profil</h1>
                    </div>
                    <button className="logout-btn" onClick={logout} title="Déconnexion" aria-label="Déconnexion">
                        <LogOut size={18} />
                        <span>Déconnexion</span>
                    </button>
                </header>

                <main className="profile-grid">
                    {/* Colonne gauche : Carte Profil */}
                    <section className="profile-card">
                        <div className="profile-card-banner" aria-hidden="true">
                            <div className="profile-banner-wave" />
                        </div>

                        <div className="profile-avatar-wrap" onClick={() => document.getElementById("avatar-input")?.click()}>
                            <input
                                type="file"
                                id="avatar-input"
                                hidden
                                accept="image/*"
                                onChange={handleAvatarChange}
                            />
                            {currentUser.avatar_url ? (
                                <img src={getAvatarSrc(currentUser.avatar_url) || ""} alt={currentUser.name} />
                            ) : (
                                <div className="profile-avatar-initials">{getInitials(currentUser.name)}</div>
                            )}
                            <span className="profile-avatar-cam" title="Changer la photo">
                                <Camera size={16} />
                            </span>
                        </div>

                        {!isEditing ? (
                            <div className="profile-card-body">
                                <div className="profile-name-row">
                                    <h2>{currentUser.name}</h2>
                                    {currentUser.is_verified && (
                                        <ShieldCheck size={19} className="profile-verified-check" />
                                    )}
                                </div>

                                <button
                                    type="button"
                                    className="profile-edit-pill"
                                    onClick={() => setIsEditing(true)}
                                >
                                    <Pencil size={13} /> Modifier
                                </button>

                                <div className="profile-contact-list">
                                    <p><Phone size={14} /> <span>{currentUser.phone || "Aucun numéro"}</span></p>
                                    <p><Mail size={14} /> <span>{currentUser.email}</span></p>
                                </div>

                                <div className="profile-divider" />

                                <div className="profile-chips-row">
                                    <span className="profile-chip id-chip">
                                        #{currentUser.id?.slice(0, 8)}
                                    </span>
                                    <button
                                        type="button"
                                        className="profile-chip copy-chip"
                                        onClick={() => {
                                            navigator.clipboard.writeText(currentUser.id);
                                            toast.success("ID copié !");
                                        }}
                                    >
                                        Copier l'ID <Copy size={12} />
                                    </button>
                                </div>

                                <div className="profile-chips-row">
                                    <span className="profile-chip location-chip">
                                        <MapPin size={13} /> {currentUser.city || "Cameroun"}
                                    </span>
                                    <span className={`profile-chip role-chip ${currentUser.role}`}>
                                        <Shield size={13} /> {roleLabel}
                                    </span>
                                </div>

                                {currentUser.is_verified ? (
                                    <div className="profile-verify-pill verified">
                                        <ShieldCheck size={16} /> Vérifié
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        className="profile-verify-pill unverified"
                                        onClick={() => navigate("/verify-profile")}
                                    >
                                        <Shield size={16} /> Non vérifié — Vérifier
                                    </button>
                                )}
                            </div>
                        ) : (
                            <div className="profile-edit-form">
                                <div className="form-group">
                                    <label>Nom complet</label>
                                    <input
                                        type="text"
                                        className="profile-input"
                                        value={formData.name}
                                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                        placeholder="Nom complet"
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Téléphone</label>
                                    <input
                                        type="text"
                                        className="profile-input"
                                        value={formData.phone}
                                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                                        placeholder="+237 ..."
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Ville</label>
                                    <input
                                        type="text"
                                        className="profile-input"
                                        value={formData.city}
                                        onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                                        placeholder="Ville"
                                    />
                                </div>
                                <div className="profile-edit-actions">
                                    <button type="button" className="btn-save-profile" onClick={handleSave} disabled={isSaving}>
                                        {isSaving ? "Enregistrement..." : "Enregistrer"}
                                    </button>
                                    <button type="button" className="btn-cancel-profile" onClick={() => setIsEditing(false)}>
                                        Annuler
                                    </button>
                                </div>
                            </div>
                        )}
                    </section>

                    {/* Colonne droite */}
                    <div className="profile-right-col">
                        {/* Paramètres du compte */}
                        <section className="profile-section-card">
                            <div className="profile-section-head">
                                <div className="profile-section-icon">
                                    <Settings size={20} />
                                </div>
                                <div>
                                    <h3>Paramètres du compte</h3>
                                    <p>Gérez vos préférences et paramètres de sécurité</p>
                                </div>
                            </div>

                            <div className="profile-menu-list">
                                {(() => {
                                    const grantedRoles = currentUser.granted_roles ?? (currentUser.base_role ? [currentUser.base_role] : []);
                                    const hasAdminRights = grantedRoles.includes("admin");
                                    const proRoles = hasAdminRights
                                        ? ["seller", "deliverer"]
                                        : grantedRoles.filter((r) => r !== "buyer" && r !== "admin");
                                    const isInProMode = currentUser.role !== "buyer" && currentUser.role !== "admin";
                                    const isCurrentlyAdmin = currentUser.role === "admin";

                                    return (
                                        <>
                                            {(isInProMode || (isCurrentlyAdmin && hasAdminRights)) && (
                                                <MenuRow
                                                    icon={<Lock size={19} />}
                                                    title="Passer en mode Acheteur"
                                                    subtitle="Naviguez et achetez en toute tranquillité"
                                                    onClick={async () => {
                                                        try {
                                                            await switchRole("buyer");
                                                            toast.success("Mode Acheteur activé");
                                                            navigate("/feed");
                                                        } catch {
                                                            toast.error("Erreur - Impossible de basculer");
                                                        }
                                                    }}
                                                />
                                            )}

                                            {hasAdminRights && !isCurrentlyAdmin && (
                                                <MenuRow
                                                    icon={<Shield size={19} />}
                                                    title="Revenir au Panel Admin"
                                                    subtitle="Reprendre les commandes globales"
                                                    onClick={async () => {
                                                        try {
                                                            await switchRole("admin");
                                                            toast.success("Console d'administration activée");
                                                            navigate("/admin/dashboard");
                                                        } catch {
                                                            toast.error("Échec de l'activation Admin");
                                                        }
                                                    }}
                                                />
                                            )}

                                            {proRoles.map(
                                                (role) =>
                                                    role !== currentUser.role && (
                                                        <MenuRow
                                                            key={role}
                                                            icon={<RefreshCw size={19} />}
                                                            title={`Passer en mode ${role === "seller" ? "Vendeur" : "Livreur"}`}
                                                            subtitle={`Accéder au tableau de bord ${role === "seller" ? "vendeur" : "livreur"}`}
                                                            onClick={async () => {
                                                                try {
                                                                    await switchRole(role);
                                                                    toast.success(`Mode ${role} activé`);
                                                                    navigate(role === "seller" ? "/seller/dashboard" : "/deliverer/dashboard");
                                                                } catch {
                                                                    toast.error("Erreur - Vérifiez vos droits");
                                                                }
                                                            }}
                                                        />
                                                    )
                                            )}
                                        </>
                                    );
                                })()}

                                {currentUser.role === "buyer" && (
                                    <MenuRow
                                        icon={<ShoppingBag size={19} />}
                                        title="Mes achats"
                                        subtitle="Suivi et historique des commandes"
                                        onClick={() => navigate("/history")}
                                    />
                                )}

                                <MenuRow
                                    icon={<ShieldCheck size={19} />}
                                    title="Paramètres & Sécurité"
                                    subtitle="Notifications, mot de passe et plus"
                                    onClick={() => navigate("/settings")}
                                />
                            </div>
                        </section>

                        {/* Liaison vendeur pour les livreurs */}
                        {currentUser.role === "deliverer" && (
                            <section className="profile-section-card">
                                <div className="profile-section-head">
                                    <div className="profile-section-icon">
                                        <Shield size={20} />
                                    </div>
                                    <div>
                                        <h3>Liaison Vendeur</h3>
                                        <p>{currentUser.managed_by_id ? "Déjà lié à un marchand" : "Non lié à un marchand"}</p>
                                    </div>
                                </div>
                                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                                    <input
                                        type="text"
                                        placeholder="Coller l'ID du vendeur ici..."
                                        className="profile-input"
                                        style={{ flex: 1, minWidth: "180px" }}
                                        id="seller-id-input"
                                    />
                                    <button
                                        type="button"
                                        className="btn-save-profile"
                                        onClick={async () => {
                                            const input = document.getElementById("seller-id-input") as HTMLInputElement;
                                            const sid = input?.value.trim();
                                            if (!sid) return toast.error("Veuillez saisir un ID");
                                            try {
                                                await api.post("/auth/link-deliverer", { seller_id: sid });
                                                toast.success("Liaison réussie !");
                                                refreshUser();
                                            } catch (err: any) {
                                                toast.error(err.response?.data?.detail || "ID invalide ou erreur");
                                            }
                                        }}
                                    >
                                        Lier
                                    </button>
                                </div>
                            </section>
                        )}

                        {/* Mes informations (KPI réels) */}
                        <section className="profile-section-card">
                            <div className="profile-section-head compact">
                                <BarChart3 size={18} color="#A68A64" />
                                <h3>Mes informations</h3>
                            </div>
                            <div className="profile-stats-grid">
                                <div className="profile-stat-item" onClick={() => navigate("/history")}>
                                    <ShoppingBag size={20} color="#A68A64" />
                                    <strong>{stats.purchases}</strong>
                                    <span>Achats</span>
                                </div>
                                <div className="profile-stat-item">
                                    <Heart size={20} color="#A68A64" />
                                    <strong>{stats.favorites}</strong>
                                    <span>Favoris</span>
                                </div>
                                <div className="profile-stat-item">
                                    <Star size={20} color="#A68A64" />
                                    <strong>{stats.avgRating !== null ? stats.avgRating.toFixed(1) : "—"}</strong>
                                    <span>Note moyenne</span>
                                </div>
                                <div className="profile-stat-item" onClick={() => navigate("/wallet")}>
                                    <Wallet size={20} color="#A68A64" />
                                    <strong>{stats.balance.toLocaleString("fr-FR")} FCFA</strong>
                                    <span>Solde portefeuille</span>
                                </div>
                            </div>
                        </section>

                        {/* Bandeau Sécurité & Vérification */}
                        <section
                            className={`profile-security-banner ${currentUser.is_verified ? "verified" : "unverified"}`}
                            onClick={() => {
                                if (!currentUser.is_verified) navigate("/verify-profile");
                            }}
                        >
                            <div className="profile-security-left">
                                <Info size={20} />
                                <div>
                                    <strong>
                                        {currentUser.is_verified
                                            ? "Votre profil est sécurisé et vérifié par LinhoStyle"
                                            : "Votre identité n'est pas encore vérifiée"}
                                    </strong>
                                    <span>
                                        {currentUser.is_verified
                                            ? "Vos informations sont protégées."
                                            : "Appuyez ici pour soumettre votre vérification d'identité."}
                                    </span>
                                </div>
                            </div>
                            <ShieldCheck size={24} className="profile-security-shield" />
                        </section>
                    </div>
                </main>
            </div>
        </div>
    );
}

function MenuRow({
    icon,
    title,
    subtitle,
    onClick,
}: {
    icon: React.ReactNode;
    title: string;
    subtitle: string;
    onClick: () => void;
}) {
    return (
        <button type="button" className="profile-menu-row" onClick={onClick}>
            <div className="profile-menu-icon">{icon}</div>
            <div className="profile-menu-text">
                <strong>{title}</strong>
                <span>{subtitle}</span>
            </div>
            <ChevronRight size={18} className="profile-menu-arrow" />
        </button>
    );
}
