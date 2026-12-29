import { useState, useEffect } from "react";
import { Smartphone, PhoneCall, Copy, Upload, Check } from "lucide-react";
import api from "../api";
import toast from "react-hot-toast";

interface ManualMomoPaymentBoxProps {
  requestType: "subscription" | "recharge";
  planCode?: string;
  amountFcfa?: number;
  orderId?: string | number;
  title: string;
  onSubmitted: () => void;
  onCancel: () => void;
}

export default function ManualMomoPaymentBox({
  requestType,
  planCode,
  amountFcfa,
  orderId,
  title,
  onSubmitted,
  onCancel,
}: ManualMomoPaymentBoxProps) {
  const [operator, setOperator] = useState<"mtn_momo" | "orange_money">("mtn_momo");
  const [instructions, setInstructions] = useState<any>(null);
  const [loadingInst, setLoadingInst] = useState(true);
  const [senderPhone, setSenderPhone] = useState("");
  const [txRef, setTxRef] = useState("");
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadInstructions = async (op: "mtn_momo" | "orange_money") => {
    setOperator(op);
    setLoadingInst(true);
    try {
      const res = await api.post("/subscriptions/payment-instructions", {
        request_type: requestType,
        plan_code: planCode,
        amount_fcfa: amountFcfa,
        operator: op,
        order_id: orderId ? String(orderId) : undefined,
      });
      setInstructions(res.data.instructions);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Impossible de charger les instructions.");
    } finally {
      setLoadingInst(false);
    }
  };

  useEffect(() => {
    loadInstructions(operator);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestType, planCode, amountFcfa]);

  const handleCopyCode = async () => {
    if (!instructions?.ussd_display_code) return;
    try {
      await navigator.clipboard.writeText(instructions.ussd_display_code);
      toast.success("Code USSD copié !");
    } catch {
      toast.error("Copie impossible, composez le code affiché.");
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) {
      setScreenshotFile(null);
      return;
    }
    const validTypes = ["image/jpeg", "image/jpg", "image/png"];
    if (!validTypes.includes(file.type.toLowerCase())) {
      toast.error("Capture invalide : choisissez une image JPG ou PNG.");
      e.target.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Capture trop volumineuse (5 Mo maximum).");
      e.target.value = "";
      return;
    }
    setScreenshotFile(file);
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!instructions) return;
    if (!senderPhone.trim() || !txRef.trim()) {
      toast.error("Veuillez saisir votre numéro et l'ID de transaction.");
      return;
    }
    if (!screenshotFile) {
      toast.error("La capture d'écran (JPG ou PNG) est obligatoire.");
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("file", screenshotFile);
      const upRes = await api.post("/subscriptions/upload-proof", fd);

      const res = await api.post("/subscriptions/manual-payment", {
        request_type: requestType,
        plan_code: planCode,
        amount_fcfa: instructions.amount_fcfa,
        operator,
        transaction_ref: txRef.trim(),
        sender_phone: senderPhone.trim(),
        reference_code: instructions.reference_code,
        screenshot_url: upRes.data.url,
      });

      toast.success(res.data.message || "Preuve envoyée (En attente).");
      onSubmitted();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Erreur lors de l'envoi de la preuve.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmitProof}
      style={{
        background: "var(--surface)",
        border: "2px solid #A68A64",
        borderRadius: "14px",
        padding: "20px",
        marginBottom: "24px",
      }}
    >
      <h3 style={{ margin: "0 0 14px", color: "#171717" }}>{title}</h3>

      {/* a) Choisir MTN ou Orange */}
      <div style={{ display: "flex", gap: "10px", marginBottom: "16px", flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={() => loadInstructions("mtn_momo")}
          className={operator === "mtn_momo" ? "btn btn-primary" : "btn btn-secondary"}
        >
          <Smartphone size={16} /> MTN Mobile Money
        </button>
        <button
          type="button"
          onClick={() => loadInstructions("orange_money")}
          className={operator === "orange_money" ? "btn btn-primary" : "btn btn-secondary"}
        >
          <Smartphone size={16} /> Orange Money
        </button>
      </div>

      {/* b) Afficher numéro, nom, montant + c) Bouton Payer + d) Copier le code */}
      {loadingInst || !instructions ? (
        <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>Chargement des instructions...</p>
      ) : (
        <div
          style={{
            background: "#F5F0E8",
            border: "1px solid #E8E1D7",
            padding: "16px",
            borderRadius: "10px",
            marginBottom: "16px",
            fontSize: "14px",
            lineHeight: 1.7,
            color: "#171717",
          }}
        >
          <div><strong>Opérateur :</strong> {instructions.operator_label}</div>
          <div><strong>Numéro à créditer :</strong> {instructions.recipient_number}</div>
          <div><strong>Nom du titulaire :</strong> {instructions.recipient_name}</div>
          <div><strong>Montant :</strong> {Number(instructions.amount_fcfa).toLocaleString()} FCFA</div>
          <div><strong>Référence :</strong> <code>{instructions.reference_code}</code></div>

          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "12px" }}>
            <a
              href={instructions.ussd_tel_uri}
              className="btn btn-primary"
              style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "8px" }}
            >
              <PhoneCall size={16} /> Payer
            </a>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleCopyCode}
              style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}
            >
              <Copy size={16} /> Copier le code ({instructions.ussd_display_code})
            </button>
          </div>
          <p style={{ margin: "10px 0 0", fontSize: "12px", color: "#5E5A54" }}>
            En secours (ou sur iPhone), composez manuellement le menu <strong>{instructions.fallback_menu}</strong> sur votre téléphone. Ne partagez jamais votre code secret Mobile Money.
          </p>
        </div>
      )}

      {/* e) Formulaire de preuve */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px", marginBottom: "14px" }}>
        <div>
          <label style={{ display: "block", fontSize: "13px", fontWeight: 700, marginBottom: "4px" }}>
            Numéro du payeur *
          </label>
          <input
            type="tel"
            required
            className="form-input"
            placeholder="Ex: 6XX XX XX XX"
            value={senderPhone}
            onChange={(e) => setSenderPhone(e.target.value)}
          />
        </div>
        <div>
          <label style={{ display: "block", fontSize: "13px", fontWeight: 700, marginBottom: "4px" }}>
            ID de transaction *
          </label>
          <input
            type="text"
            required
            className="form-input"
            placeholder="Ex: MP251225.1234.A98765"
            value={txRef}
            onChange={(e) => setTxRef(e.target.value)}
          />
        </div>
      </div>

      <div style={{ marginBottom: "16px" }}>
        <label style={{ display: "block", fontSize: "13px", fontWeight: 700, marginBottom: "6px" }}>
          Capture d'écran (obligatoire, JPG ou PNG, 5 Mo max) *
        </label>
        <label
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            padding: "10px 14px",
            border: "1.5px dashed #A68A64",
            borderRadius: "8px",
            cursor: "pointer",
            fontSize: "13px",
            background: "#FAF7F2",
          }}
        >
          {screenshotFile ? <Check size={16} color="#171717" /> : <Upload size={16} />}
          {screenshotFile ? screenshotFile.name : "Choisir une image JPG ou PNG"}
          <input
            type="file"
            accept=".jpg,.jpeg,.png,image/jpeg,image/png"
            style={{ display: "none" }}
            onChange={handleFileChange}
          />
        </label>
      </div>

      {/* f) Bouton Envoyer la preuve */}
      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? "Envoi en cours..." : "Envoyer la preuve"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </form>
  );
}
