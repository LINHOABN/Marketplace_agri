import { useState, useEffect } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import api from "../api";
import {
  Leaf,
  AlertTriangle,
  Loader2,
  Eye,
  EyeOff,
} from "lucide-react";
import { useUser } from "../hooks/useUser";
import "./RegisterPage.css";

const CAROUSEL_IMAGES = [
  "https://images.unsplash.com/photo-1483985988635-f93a335b8e11?auto=format&fit=crop&w=1000&q=80",
  "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1000&q=80",
  "https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=1000&q=80",
];

const CAROUSEL_TEXTS = [
  {
    title: "Rejoignez LinhoStyle",
    subtitle: "La marketplace de mode au Cameroun.",
  },
  {
    title: "Vendez votre style",
    subtitle: "Trouvez des acheteurs dans tout le pays facilement.",
  },
  {
    title: "Achetez en confiance",
    subtitle: "Vêtements, chaussures, sacs et accessoires vérifiés.",
  },
];

export default function RegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { refreshUser } = useUser();
  const [apiError, setApiError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [currentSlide, setCurrentSlide] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % CAROUSEL_IMAGES.length);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    defaultValues: {
      name: "",
      phone: "",
      password: "",
      consent_terms: false,
      marketing_opt_in: false,
    },
    mode: "onTouched",
  });

  const onSubmit = async (data: any) => {
    setIsLoading(true);
    setApiError(null);
    const cleanPhone = String(data.phone || "").replace(/[\s.()-]/g, "");
    try {
      const response = await api.post("/auth/register", {
        name: data.name,
        phone: cleanPhone,
        password: data.password,
        consent_terms: Boolean(data.consent_terms),
        marketing_opt_in: Boolean(data.marketing_opt_in),
      });
      const { access_token, refresh_token, session_id, user } = response.data;
      if (access_token) {
        sessionStorage.setItem("access_token", access_token);
        if (refresh_token) sessionStorage.setItem("refresh_token", refresh_token);
        if (session_id) sessionStorage.setItem("session_id", session_id);

        await refreshUser();
        if (user) {
          const { saveAccount } = await import("../utils/accounts");
          saveAccount({
            id: String(user.id),
            name: user.name || data.name,
            email: user.email || cleanPhone,
            role: user.role || "buyer",
            access_token,
            refresh_token,
            session_id,
          });
        }
      }
      const fromPath = (location.state as { from?: string } | null)?.from;
      if (fromPath && fromPath !== "/login" && fromPath !== "/register") {
        navigate(fromPath, { replace: true });
      } else {
        navigate("/feed", { replace: true });
      }
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      if (err.response && err.response.status === 400) {
        setApiError(typeof detail === "string" ? detail : "Ce numéro de téléphone est déjà utilisé.");
      } else {
        setApiError("Une erreur est survenue lors de la création du compte.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="register-page-wrapper">
      <div className="register-presentation">
        <div className="carousel-container">
          {CAROUSEL_IMAGES.map((img, idx) => (
            <img
              key={idx}
              src={img}
              alt={`Slide ${idx}`}
              className={`carousel-image ${idx === currentSlide ? "active" : ""}`}
            />
          ))}
          <div className="carousel-overlay"></div>
        </div>
        <div className="presentation-content">
          <h2 className="presentation-title">
            {CAROUSEL_TEXTS[currentSlide].title}
          </h2>
          <p className="presentation-subtitle">
            {CAROUSEL_TEXTS[currentSlide].subtitle}
          </p>
        </div>
        <div className="carousel-indicators">
          {CAROUSEL_IMAGES.map((_, idx) => (
            <div
              key={idx}
              className={`indicator ${idx === currentSlide ? "active" : ""}`}
              onClick={() => setCurrentSlide(idx)}
            />
          ))}
        </div>
      </div>
      <div className="register-form-container">
        <div className="register-logo">
          <Leaf size={32} color="#171717" />
          <span>LinhoStyle</span>
        </div>
        <div className="register-card">
          <h1 className="register-title">Créer un compte</h1>
          <p className="register-subtitle" style={{ marginBottom: "18px" }}>
            Inscription rapide en 30 secondes.
          </p>
          {apiError && (
            <div className="register-error">
              <AlertTriangle size={20} />
              <span>{apiError}</span>
            </div>
          )}
          <form onSubmit={handleSubmit(onSubmit)} className="register-form">
            <div className="register-field">
              <label className="register-label">Nom complet</label>
              <input
                type="text"
                {...register("name", { required: "Le nom est requis" })}
                className={`register-input ${errors.name ? "error" : ""}`}
                placeholder="Ex: Aminata Bello"
              />
              {errors.name && (
                <span className="field-error-msg">
                  {errors.name.message as string}
                </span>
              )}
            </div>
            <div className="register-field">
              <label className="register-label">Numéro de téléphone</label>
              <input
                type="tel"
                {...register("phone", {
                  required: "Le numéro est requis",
                  validate: (value) => {
                    const clean = String(value || "").replace(/[\s.()-]/g, "");
                    return /^(?:\+237|237)?[62]\d{8}$/.test(clean) || "Format invalide (ex: 6XXXXXXXX)";
                  },
                })}
                className={`register-input ${errors.phone ? "error" : ""}`}
                placeholder="6XX XX XX XX"
              />
              {errors.phone && (
                <span className="field-error-msg">
                  {errors.phone.message as string}
                </span>
              )}
            </div>
            <div className="register-field">
              <label className="register-label">Mot de passe</label>
              <div style={{ position: "relative" }}>
                <input
                  type={showPassword ? "text" : "password"}
                  {...register("password", {
                    required: "Le mot de passe est requis",
                    minLength: {
                      value: 6,
                      message: "Au moins 6 caractères",
                    },
                  })}
                  className={`register-input ${errors.password ? "error" : ""}`}
                  placeholder="Au moins 6 caractères"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={{
                    position: "absolute",
                    right: "12px",
                    top: "50%",
                    transform: "translateY(-50%)",
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    color: "#64748b",
                  }}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {errors.password && (
                <span className="field-error-msg">
                  {errors.password.message as string}
                </span>
              )}
            </div>
            <div className="register-field" style={{ gap: "8px", marginTop: "4px" }}>
              <label style={{ display: "flex", alignItems: "flex-start", gap: "8px", fontSize: "13px", color: "#171717", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  {...register("consent_terms", {
                    required: "Vous devez accepter les conditions et la politique de confidentialité.",
                  })}
                  style={{ marginTop: "3px" }}
                />
                <span>
                  J'accepte les{" "}
                  <Link to="/terms" style={{ color: "#A68A64", fontWeight: 700 }}>conditions d'utilisation</Link>{" "}
                  et la{" "}
                  <Link to="/privacy" style={{ color: "#A68A64", fontWeight: 700 }}>politique de confidentialité</Link>{" "}
                  (Loi n° 2024/017).
                </span>
              </label>
              {errors.consent_terms && (
                <span className="field-error-msg">
                  {errors.consent_terms.message as string}
                </span>
              )}

              <label style={{ display: "flex", alignItems: "flex-start", gap: "8px", fontSize: "13px", color: "#5E5A54", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  {...register("marketing_opt_in")}
                  style={{ marginTop: "3px" }}
                />
                <span>J'accepte de recevoir les nouveautés et offres LinhoStyle (facultatif).</span>
              </label>
            </div>
            <div className="form-navigation">
              <button
                type="submit"
                className="btn btn-primary"
                style={{ width: "100%" }}
                disabled={isLoading}
              >
                {isLoading ? (
                  <Loader2 className="spinner" size={20} />
                ) : (
                  "Créer mon compte"
                )}
              </button>
            </div>
          </form>
        </div>
        <div
          className="register-divider"
          style={{ maxWidth: "380px", width: "100%" }}
        >
          Déjà un compte ?
        </div>
        <Link
          to="/login"
          state={location.state}
          className="btn btn-secondary"
          style={{ maxWidth: "380px", width: "100%", textDecoration: "none" }}
        >
          Connectez-vous
        </Link>
      </div>
    </div>
  );
}
