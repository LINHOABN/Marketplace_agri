import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, X } from "lucide-react";
import api from "../api";
import toast from "react-hot-toast";

interface ReportModalProps {
  isOpen?: boolean;
  targetType?: "product" | "shop" | "order";
  targetId?: string;
  targetName?: string;
  onClose: () => void;
}

export default function ReportModal({
  isOpen = true,
  targetType = "product",
  targetId = "",
  targetName,
  onClose,
}: ReportModalProps) {
  const navigate = useNavigate();
  const [reason, setReason] = useState("Contrefaçon ou article trompeur");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleClose = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = sessionStorage.getItem("access_token") || localStorage.getItem("access_token");
    if (!token) {
      toast.error("Connectez-vous pour signaler.");
      navigate("/login");
      return;
    }
    setSubmitting(true);
    try {
      await api.post("/reports", {
        target_type: targetType,
        target_id: targetId,
        reason,
        details,
      });
      toast.success("Signalement envoyé à notre équipe.");
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Impossible d'envoyer le signalement.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.55)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 99999,
        padding: "16px",
      }}
      onClick={handleClose}
    >
      <div
        style={{
          background: "#fff",
          borderRadius: "16px",
          padding: "20px",
          maxWidth: "420px",
          width: "100%",
          boxShadow: "0 12px 32px rgba(0,0,0,0.25)",
          position: "relative",
          zIndex: 100000,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
          <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: "8px", fontSize: "16px", color: "#171717" }}>
            <AlertTriangle size={18} color="#DC2626" /> Signaler {targetName ? `« ${targetName} »` : ""}
          </h3>
          <button
            type="button"
            aria-label="Fermer"
            onClick={handleClose}
            style={{ background: "none", border: "none", cursor: "pointer", padding: "4px", color: "#171717" }}
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div>
            <label style={{ display: "block", fontSize: "13px", fontWeight: 700, marginBottom: "6px", color: "#171717" }}>Motif</label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #d1d5db", color: "#171717", background: "#fff" }}
            >
              <option value="Contrefaçon ou article trompeur">Contrefaçon ou article trompeur</option>
              <option value="Prix abusif ou arnaque">Prix abusif ou arnaque</option>
              <option value="Contenu inapproprié">Contenu inapproprié</option>
              <option value="Vendeur non joignable / mauvais comportement">Vendeur non joignable / mauvais comportement</option>
              <option value="Autre">Autre</option>
            </select>
          </div>
          <div>
            <label style={{ display: "block", fontSize: "13px", fontWeight: 700, marginBottom: "6px", color: "#171717" }}>Détails (facultatif)</label>
            <textarea
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Décrivez brièvement le problème..."
              style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #d1d5db", color: "#171717", background: "#fff" }}
            />
          </div>
          <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
            <button type="button" className="btn btn-secondary" onClick={handleClose}>Annuler</button>
            <button type="submit" className="btn btn-primary" disabled={submitting} style={{ background: "#DC2626", borderColor: "#DC2626", color: "#fff" }}>
              {submitting ? "Envoi..." : "Envoyer le signalement"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
