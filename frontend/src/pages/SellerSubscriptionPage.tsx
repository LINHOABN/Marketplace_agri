import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, Check, AlertTriangle, Clock, ShieldCheck, Wallet } from "lucide-react";
import api from "../api";
import toast from "react-hot-toast";
import ManualMomoPaymentBox from "../components/ManualMomoPaymentBox";

export default function SellerSubscriptionPage() {
  const navigate = useNavigate();
  const [plans, setPlans] = useState<any[]>([]);
  const [launchOfferEnabled, setLaunchOfferEnabled] = useState(false);
  const [subInfo, setSubInfo] = useState<any>(null);
  const [usage, setUsage] = useState<any>({ active_products: 0, hidden_products: 0 });
  const [requests, setRequests] = useState<any[]>([]);
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const [showRechargeForm, setShowRechargeForm] = useState(false);
  const [rechargeInput, setRechargeInput] = useState("");
  const [rechargeAmount, setRechargeAmount] = useState<number | null>(null);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [plansRes, meRes, walRes] = await Promise.all([
        api.get("/subscriptions/plans"),
        api.get("/subscriptions/me"),
        api.get("/wallet/").catch(() => ({ data: { balance: 0 } })),
      ]);
      setPlans(plansRes.data.plans || []);
      setLaunchOfferEnabled(Boolean(plansRes.data.launch_offer_enabled));
      setSubInfo(meRes.data.subscription);
      setUsage(meRes.data.usage || { active_products: 0, hidden_products: 0 });
      setRequests(meRes.data.payment_requests || []);
      setWalletBalance(Number(walRes.data?.balance || 0));
    } catch {
      toast.error("Impossible de charger votre abonnement.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const handlePayWithWallet = async (planCode: string, price: number) => {
    if (walletBalance < price) {
      toast.error("Solde insuffisant. Rechargez votre compte ou payez par Mobile Money.");
      return;
    }
    try {
      const res = await api.post("/subscriptions/pay-with-wallet", { plan_code: planCode });
      toast.success(res.data.message || "Abonnement activé !");
      fetchAll();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Impossible de payer avec le solde.");
    }
  };

  if (loading) return <div style={{ padding: "3rem", textAlign: "center" }}>Chargement de l'abonnement...</div>;

  return (
    <div className="dashboard-wrapper" style={{ maxWidth: "1000px", margin: "0 auto", padding: "20px" }}>
      <header style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "24px", flexWrap: "wrap" }}>
        <button onClick={() => navigate(-1)} className="back-btn-round">
          <ChevronLeft size={22} />
        </button>
        <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 900 }}>Mon Abonnement Vendeur</h1>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <span style={{ fontSize: "13px", fontWeight: 700, background: "#FFFFFF", border: "1px solid #E8E1D7", padding: "8px 12px", borderRadius: "999px" }}>
            <Wallet size={14} style={{ verticalAlign: "middle", marginRight: "6px" }} />
            Solde : {walletBalance.toLocaleString()} FCFA
          </span>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setSelectedPlan(null);
              setShowRechargeForm(true);
              setRechargeAmount(null);
            }}
          >
            Recharger mon compte
          </button>
        </div>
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
                <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: "8px" }}>
                  <button
                    className="btn btn-primary"
                    onClick={() => {
                      setShowRechargeForm(false);
                      setRechargeAmount(null);
                      setSelectedPlan(p.code);
                    }}
                  >
                    Payer l'abonnement
                  </button>
                  {walletBalance >= p.price_fcfa && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => handlePayWithWallet(p.code, p.price_fcfa)}
                    >
                      Payer avec mon solde ({p.price_fcfa.toLocaleString()} F)
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {showRechargeForm && !rechargeAmount && (
        <div style={{ background: "var(--surface)", border: "2px solid #A68A64", borderRadius: "14px", padding: "20px", marginBottom: "24px" }}>
          <h3 style={{ margin: "0 0 12px" }}>Recharger mon compte</h3>
          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
            <input
              type="number"
              min={100}
              className="form-input"
              placeholder="Montant en FCFA (ex: 5000)"
              value={rechargeInput}
              onChange={(e) => setRechargeInput(e.target.value)}
              style={{ maxWidth: "260px" }}
            />
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                const amt = parseInt(rechargeInput, 10) || 0;
                if (amt < 100) {
                  toast.error("Montant minimum : 100 FCFA.");
                  return;
                }
                setRechargeAmount(amt);
              }}
            >
              Continuer
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setShowRechargeForm(false)}>
              Annuler
            </button>
          </div>
        </div>
      )}

      {showRechargeForm && rechargeAmount && (
        <ManualMomoPaymentBox
          requestType="recharge"
          amountFcfa={rechargeAmount}
          title={`Recharger mon compte (${rechargeAmount.toLocaleString()} FCFA)`}
          onSubmitted={() => {
            setShowRechargeForm(false);
            setRechargeAmount(null);
            setRechargeInput("");
            fetchAll();
          }}
          onCancel={() => {
            setShowRechargeForm(false);
            setRechargeAmount(null);
          }}
        />
      )}

      {selectedPlan && (
        <ManualMomoPaymentBox
          requestType="subscription"
          planCode={selectedPlan}
          title={`Payer l'abonnement (${selectedPlan.toUpperCase()})`}
          onSubmitted={() => {
            setSelectedPlan(null);
            fetchAll();
          }}
          onCancel={() => setSelectedPlan(null)}
        />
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
                  <strong>{r.request_type === "recharge" ? "RECHARGE SOLDE" : (r.plan_code || "").toUpperCase()}</strong> — {(r.received_amount_fcfa || r.amount_fcfa)?.toLocaleString()} FCFA ({r.operator})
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
