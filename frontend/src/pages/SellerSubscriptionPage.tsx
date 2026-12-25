import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, Check, AlertTriangle, Clock, Smartphone, Upload, ShieldCheck } from "lucide-react";
import api from "../api";
import toast from "react-hot-toast";

export default function SellerSubscriptionPage() {
  const navigate = useNavigate();
  const [plans, setPlans] = useState<any[]>([]);
  const [launchOfferEnabled, setLaunchOfferEnabled] = useState(false);
  const [subInfo, setSubInfo] = useState<any>(null);
  const [usage, setUsage] = useState<any>({ active_products: 0, hidden_products: 0 });
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const [operator, setOperator] = useState<"mtn_momo" | "orange_money">("mtn_momo");
  const [instructions, setInstructions] = useState<any>(null);
  const [txRef, setTxRef] = useState("");
  const [senderPhone, setSenderPhone] = useState("");
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [plansRes, meRes] = await Promise.all([
        api.get("/subscriptions/plans"),
        api.get("/subscriptions/me"),
      ]);
      setPlans(plansRes.data.plans || []);
      setLaunchOfferEnabled(Boolean(plansRes.data.launch_offer_enabled));
      setSubInfo(meRes.data.subscription);
      setUsage(meRes.data.usage || { active_products: 0, hidden_products: 0 });
      setRequests(meRes.data.payment_requests || []);
    } catch {
      toast.error("Impossible de charger votre abonnement.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const loadInstructions = async (planCode: string, op: "mtn_momo" | "orange_money") => {
    setSelectedPlan(planCode);
    setOperator(op);
    try {
      const res = await api.post("/subscriptions/payment-instructions", { plan_code: planCode, operator: op });
      setInstructions(res.data.instructions);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Erreur chargement instructions");
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan || !instructions) return;
    setSubmitting(true);
    try {
      let screenshotUrl: string | null = null;
      if (screenshotFile) {
        const fd = new FormData();
        fd.append("file", screenshotFile);
        const upRes = await api.post("/media/upload", fd);
        screenshotUrl = upRes.data.url;
      }

      const res = await api.post("/subscriptions/manual-payment", {
        plan_code: selectedPlan,
        operator,
        transaction_ref: txRef.trim(),
        sender_phone: senderPhone.trim(),
        reference_code: instructions.reference_code,
        screenshot_url: screenshotUrl,
      });
      toast.success(res.data.message || "Demande envoyée !");
      setSelectedPlan(null);
      setInstructions(null);
      setTxRef("");
      setSenderPhone("");
      setScreenshotFile(null);
      fetchAll();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Erreur lors de l'envoi");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div style={{ padding: "3rem", textAlign: "center" }}>Chargement de l'abonnement...</div>;

  return (
    <div className="dashboard-wrapper" style={{ maxWidth: "1000px", margin: "0 auto", padding: "20px" }}>
      <header style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "24px" }}>
        <button onClick={() => navigate(-1)} className="back-btn-round">
          <ChevronLeft size={22} />
        </button>
        <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 900 }}>Mon Abonnement Vendeur</h1>
      </header>

      {subInfo && (
        <div style={{ background: "var(--surface)", border: "1px solid var(--border-color)", borderRadius: "12px", padding: "20px", marginBottom: "24px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "12px", alignItems: "center" }}>
            <div>
              <span style={{ fontSize: "12px", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 700 }}>Formule actuelle</span>
              <h2 style={{ margin: "4px 0", color: "var(--primary)" }}>
                {subInfo.plan_name} {subInfo.is_launch_offer ? "(Offre de lancement 3 mois)" : ""}
              </h2>
              <p style={{ margin: 0, fontSize: "13px", color: "var(--text-muted)" }}>
                Produits actifs : <strong>{usage.active_products} / {subInfo.max_products}</strong> • Max photos : <strong>{subInfo.max_photos} / produit</strong>
              </p>
              {usage.hidden_products > 0 && (
                <p style={{ margin: "6px 0 0", fontSize: "12px", color: "#d97706", fontWeight: 700 }}>
                  {usage.hidden_products} produit(s) masqué(s) suite au dépassement de limite (non supprimés). Passez à une formule supérieure pour les réafficher.
                </p>
              )}
            </div>
            {subInfo.expires_at && (
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>Expire le</div>
                <strong>{new Date(subInfo.expires_at).toLocaleDateString()}</strong>
              </div>
            )}
          </div>

          {subInfo.reminder_7d && (
            <div style={{ marginTop: "12px", padding: "10px 14px", background: "#fef3c7", color: "#92400e", borderRadius: "8px", fontSize: "13px", display: "flex", alignItems: "center", gap: "8px" }}>
              <AlertTriangle size={18} /> Votre abonnement expire dans moins de 7 jours. Pensez à le renouveler.
            </div>
          )}
          {subInfo.status === "grace" && (
            <div style={{ marginTop: "12px", padding: "10px 14px", background: "#fee2e2", color: "#991b1b", borderRadius: "8px", fontSize: "13px", display: "flex", alignItems: "center", gap: "8px" }}>
              <Clock size={18} /> Période de grâce de 7 jours en cours. Renouvelez avant le masquage des produits en trop.
            </div>
          )}
        </div>
      )}

      {launchOfferEnabled && (
        <div style={{ marginBottom: "20px", padding: "12px 16px", background: "var(--primary-muted)", color: "var(--primary)", borderRadius: "10px", fontSize: "13px", fontWeight: 700 }}>
          🎁 Offre de lancement : la formule Essentiel est offerte pendant 3 mois aux premiers vendeurs validés !
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "16px", marginBottom: "28px" }}>
        {plans.map((p) => {
          const isCurrent = subInfo?.plan_code === p.code;
          return (
            <div key={p.code} style={{ background: "var(--surface)", border: isCurrent ? "2px solid var(--primary)" : "1px solid var(--border-color)", borderRadius: "12px", padding: "20px", display: "flex", flexDirection: "column", gap: "12px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h3 style={{ margin: 0 }}>{p.name}</h3>
                {isCurrent && <span style={{ fontSize: "11px", padding: "3px 8px", background: "var(--primary)", color: "white", borderRadius: "999px", fontWeight: 700 }}>ACTUEL</span>}
              </div>
              <div style={{ fontSize: "24px", fontWeight: 900 }}>
                {p.price_fcfa === 0 ? "0 FCFA" : `${p.price_fcfa.toLocaleString()} FCFA / mois`}
              </div>
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "8px", fontSize: "13px" }}>
                <li style={{ display: "flex", gap: "8px", alignItems: "center" }}><Check size={16} color="var(--primary)" /> {p.max_products} produits actifs</li>
                <li style={{ display: "flex", gap: "8px", alignItems: "center" }}><Check size={16} color="var(--primary)" /> {p.max_photos} photos par produit</li>
                <li style={{ display: "flex", gap: "8px", alignItems: "center" }}><Check size={16} color="var(--primary)" /> Messagerie & commandes illimitées</li>
                {p.code === "essentiel" && <li style={{ display: "flex", gap: "8px", alignItems: "center" }}><Check size={16} color="var(--primary)" /> Statistiques simples & boutique personnalisée</li>}
                {p.code === "pro" && <li style={{ display: "flex", gap: "8px", alignItems: "center" }}><Check size={16} color="var(--primary)" /> Stats détaillées, promos & mise en avant Sponsorisé</li>}
              </ul>
              {p.price_fcfa > 0 && (
                <button
                  className="btn btn-primary"
                  style={{ marginTop: "auto" }}
                  onClick={() => loadInstructions(p.code, operator)}
                >
                  Choisir {p.name}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {selectedPlan && instructions && (
        <form onSubmit={handleSubmitPayment} style={{ background: "var(--surface)", border: "2px solid var(--primary)", borderRadius: "12px", padding: "20px", marginBottom: "28px" }}>
          <h3 style={{ margin: "0 0 12px" }}>Paiement manuel Mobile Money ({selectedPlan.toUpperCase()})</h3>
          <div style={{ display: "flex", gap: "10px", marginBottom: "16px" }}>
            <button type="button" onClick={() => loadInstructions(selectedPlan, "mtn_momo")} className={operator === "mtn_momo" ? "btn btn-primary" : "btn btn-secondary"}>
              <Smartphone size={16} /> MTN MoMo
            </button>
            <button type="button" onClick={() => loadInstructions(selectedPlan, "orange_money")} className={operator === "orange_money" ? "btn btn-primary" : "btn btn-secondary"}>
              <Smartphone size={16} /> Orange Money
            </button>
          </div>

          <div style={{ background: "#f8fafc", padding: "14px", borderRadius: "8px", marginBottom: "16px", fontSize: "14px", lineHeight: 1.7 }}>
            <div><strong>Opérateur :</strong> {instructions.operator_label}</div>
            <div><strong>Numéro à créditer :</strong> {instructions.recipient_number}</div>
            <div><strong>Titulaire :</strong> {instructions.recipient_name}</div>
            <div><strong>Montant exact :</strong> {instructions.amount_fcfa?.toLocaleString()} FCFA</div>
            <div><strong>Référence :</strong> <code>{instructions.reference_code}</code></div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px", marginBottom: "14px" }}>
            <div>
              <label style={{ display: "block", fontSize: "13px", fontWeight: 700, marginBottom: "4px" }}>Identifiant de transaction *</label>
              <input type="text" required className="form-input" placeholder="Ex: MP241225.1234.A98765" value={txRef} onChange={(e) => setTxRef(e.target.value)} />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "13px", fontWeight: 700, marginBottom: "4px" }}>Votre numéro Mobile Money *</label>
              <input type="tel" required className="form-input" placeholder="6XX XX XX XX" value={senderPhone} onChange={(e) => setSenderPhone(e.target.value)} />
            </div>
          </div>

          <div style={{ marginBottom: "16px" }}>
            <label style={{ display: "block", fontSize: "13px", fontWeight: 700, marginBottom: "4px" }}>Capture d'écran (facultative)</label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", padding: "8px 14px", border: "1px dashed var(--border-color)", borderRadius: "8px", cursor: "pointer", fontSize: "13px" }}>
              <Upload size={16} /> {screenshotFile ? screenshotFile.name : "Joindre une image"}
              <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => setScreenshotFile(e.target.files?.[0] || null)} />
            </label>
          </div>

          <div style={{ display: "flex", gap: "10px" }}>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? "Envoi..." : "Soumettre pour validation"}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => { setSelectedPlan(null); setInstructions(null); }}>
              Annuler
            </button>
          </div>
        </form>
      )}

      <div style={{ background: "var(--surface)", border: "1px solid var(--border-color)", borderRadius: "12px", padding: "20px" }}>
        <h3 style={{ margin: "0 0 12px", display: "flex", alignItems: "center", gap: "8px" }}>
          <ShieldCheck size={18} color="var(--primary)" /> Historique de mes paiements
        </h3>
        {requests.length === 0 ? (
          <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "13px" }}>Aucune demande de paiement enregistrée.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {requests.map((r) => (
              <div key={r.id} style={{ padding: "12px", border: "1px solid var(--border-color)", borderRadius: "8px", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", fontSize: "13px" }}>
                <div>
                  <strong>{r.plan_code.toUpperCase()}</strong> — {r.amount_fcfa?.toLocaleString()} FCFA ({r.operator})
                  <div style={{ color: "var(--text-muted)", fontSize: "12px" }}>TX : {r.transaction_ref} • Réf : {r.reference_code}</div>
                  {r.rejection_reason && <div style={{ color: "#dc2626", fontSize: "12px" }}>Motif : {r.rejection_reason}</div>}
                </div>
                <span style={{
                  fontWeight: 700,
                  color: r.status === "approved" ? "#171717" : r.status === "rejected" ? "#dc2626" : "#d97706"
                }}>
                  {r.status === "approved" ? "Validé" : r.status === "rejected" ? "Refusé" : "En attente"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
