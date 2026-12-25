import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, Check, X, Save } from "lucide-react";
import api from "../api";
import toast from "react-hot-toast";

export default function AdminSubscriptionsPage() {
  const navigate = useNavigate();
  const [requests, setRequests] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>({
    mtn_momo_number: "",
    mtn_momo_name: "",
    orange_money_number: "",
    orange_money_name: "",
    launch_offer_enabled: "true",
    launch_offer_slots: "50",
  });
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [reqRes, planRes] = await Promise.all([
        api.get("/subscriptions/admin/requests"),
        api.get("/subscriptions/plans"),
      ]);
      setRequests(reqRes.data.requests || []);
      setLogs(reqRes.data.audit_logs || []);
      setSettings((prev: any) => ({ ...prev, ...(reqRes.data.settings || {}) }));
      setPlans(planRes.data.plans || []);
    } catch {
      toast.error("Erreur chargement abonnements");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleDecide = async (id: string, approve: boolean) => {
    const reason = (rejectReasons[id] || "").trim();
    if (!approve && !reason) {
      toast.error("Veuillez saisir un motif de refus.");
      return;
    }
    try {
      await api.post(`/subscriptions/admin/requests/${id}/decide`, { approve, reason });
      toast.success(approve ? "Abonnement activé !" : "Demande refusée.");
      fetchData();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Erreur traitement");
    }
  };

  const handleSavePlan = async (plan: any) => {
    try {
      await api.put(`/subscriptions/admin/plans/${plan.code}`, {
        price_fcfa: Number(plan.price_fcfa),
        max_products: Number(plan.max_products),
        max_photos: Number(plan.max_photos),
      });
      toast.success(`Formule ${plan.name} mise à jour !`);
      fetchData();
    } catch {
      toast.error("Erreur mise à jour formule");
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.put("/subscriptions/admin/momo-settings", {
        mtn_momo_number: settings.mtn_momo_number,
        mtn_momo_name: settings.mtn_momo_name,
        orange_money_number: settings.orange_money_number,
        orange_money_name: settings.orange_money_name,
        launch_offer_enabled: String(settings.launch_offer_enabled) === "true",
        launch_offer_slots: Number(settings.launch_offer_slots || 50),
      });
      toast.success("Paramètres Mobile Money enregistrés !");
    } catch {
      toast.error("Erreur sauvegarde paramètres");
    }
  };

  if (loading) return <div style={{ padding: "3rem", textAlign: "center" }}>Chargement...</div>;

  return (
    <div className="dashboard-wrapper" style={{ maxWidth: "1050px", margin: "0 auto", padding: "20px" }}>
      <header style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "24px" }}>
        <button onClick={() => navigate(-1)} className="back-btn-round"><ChevronLeft size={22} /></button>
        <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 900 }}>Gestion des Abonnements & Paiements</h1>
      </header>

      <section style={{ background: "white", padding: "20px", borderRadius: "12px", marginBottom: "24px", border: "1px solid #e2e8f0" }}>
        <h2 style={{ margin: "0 0 12px", fontSize: "1.1rem" }}>Demandes de paiement Mobile Money</h2>
        <p style={{ fontSize: "12px", color: "#64748b", marginTop: 0 }}>Vérifiez toujours la transaction dans l'historique de votre compte MTN MoMo / Orange Money avant de valider.</p>
        {requests.length === 0 ? (
          <p style={{ color: "#64748b", margin: 0 }}>Aucune demande.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {requests.map((r) => (
              <div key={r.id} style={{ border: "1px solid #e2e8f0", borderRadius: "8px", padding: "14px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "12px" }}>
                <div>
                  <strong>{r.seller_name}</strong> ({r.seller_phone || r.seller_email}) — Formule <strong>{r.plan_code.toUpperCase()}</strong> ({r.amount_fcfa?.toLocaleString()} FCFA)
                  <div style={{ fontSize: "12px", color: "#475569", marginTop: "4px" }}>
                    Opérateur : {r.operator} • TX : <strong>{r.transaction_ref}</strong> • Tél payeur : {r.sender_phone} • Réf : {r.reference_code}
                  </div>
                </div>
                {r.status === "pending" ? (
                  <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                    <button className="btn btn-primary" style={{ padding: "8px 12px", fontSize: "13px" }} onClick={() => handleDecide(r.id, true)}>
                      <Check size={14} /> Valider
                    </button>
                    <input
                      type="text"
                      placeholder="Motif si refus..."
                      value={rejectReasons[r.id] || ""}
                      onChange={(e) => setRejectReasons({ ...rejectReasons, [r.id]: e.target.value })}
                      style={{ padding: "7px 10px", border: "1px solid #cbd5e1", borderRadius: "6px", fontSize: "12px" }}
                    />
                    <button className="btn btn-secondary" style={{ padding: "8px 12px", fontSize: "13px", color: "#dc2626" }} onClick={() => handleDecide(r.id, false)}>
                      <X size={14} /> Refuser
                    </button>
                  </div>
                ) : (
                  <span style={{ fontWeight: 700, fontSize: "13px", color: r.status === "approved" ? "#16a34a" : "#dc2626" }}>
                    {r.status === "approved" ? "Validé" : `Refusé (${r.rejection_reason || ""})`}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section style={{ background: "white", padding: "20px", borderRadius: "12px", marginBottom: "24px", border: "1px solid #e2e8f0" }}>
        <h2 style={{ margin: "0 0 12px", fontSize: "1.1rem" }}>Tarifs et limites des formules</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "12px" }}>
          {plans.map((p, idx) => (
            <div key={p.code} style={{ border: "1px solid #e2e8f0", borderRadius: "8px", padding: "14px" }}>
              <h3 style={{ margin: "0 0 10px" }}>{p.name}</h3>
              <label style={{ fontSize: "12px", display: "block" }}>Prix (FCFA)</label>
              <input type="number" className="form-input" style={{ marginBottom: "8px" }} value={p.price_fcfa}
                onChange={(e) => { const next = [...plans]; next[idx] = { ...p, price_fcfa: e.target.value }; setPlans(next); }} />
              <label style={{ fontSize: "12px", display: "block" }}>Max produits actifs</label>
              <input type="number" className="form-input" style={{ marginBottom: "8px" }} value={p.max_products}
                onChange={(e) => { const next = [...plans]; next[idx] = { ...p, max_products: e.target.value }; setPlans(next); }} />
              <label style={{ fontSize: "12px", display: "block" }}>Max photos / produit</label>
              <input type="number" className="form-input" style={{ marginBottom: "10px" }} value={p.max_photos}
                onChange={(e) => { const next = [...plans]; next[idx] = { ...p, max_photos: e.target.value }; setPlans(next); }} />
              <button className="btn btn-primary" style={{ width: "100%" }} onClick={() => handleSavePlan(p)}>
                <Save size={14} /> Enregistrer
              </button>
            </div>
          ))}
        </div>
      </section>

      <form onSubmit={handleSaveSettings} style={{ background: "white", padding: "20px", borderRadius: "12px", marginBottom: "24px", border: "1px solid #e2e8f0" }}>
        <h2 style={{ margin: "0 0 12px", fontSize: "1.1rem" }}>Numéros Mobile Money & Offre de lancement</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px", marginBottom: "14px" }}>
          <div><label style={{ fontSize: "12px" }}>Numéro MTN MoMo</label><input className="form-input" value={settings.mtn_momo_number} onChange={(e) => setSettings({ ...settings, mtn_momo_number: e.target.value })} /></div>
          <div><label style={{ fontSize: "12px" }}>Titulaire MTN MoMo</label><input className="form-input" value={settings.mtn_momo_name} onChange={(e) => setSettings({ ...settings, mtn_momo_name: e.target.value })} /></div>
          <div><label style={{ fontSize: "12px" }}>Numéro Orange Money</label><input className="form-input" value={settings.orange_money_number} onChange={(e) => setSettings({ ...settings, orange_money_number: e.target.value })} /></div>
          <div><label style={{ fontSize: "12px" }}>Titulaire Orange Money</label><input className="form-input" value={settings.orange_money_name} onChange={(e) => setSettings({ ...settings, orange_money_name: e.target.value })} /></div>
          <div>
            <label style={{ fontSize: "12px" }}>Offre lancement (Essentiel 3 mois gratuit)</label>
            <select className="form-input" value={String(settings.launch_offer_enabled)} onChange={(e) => setSettings({ ...settings, launch_offer_enabled: e.target.value })}>
              <option value="true">Activée</option>
              <option value="false">Désactivée</option>
            </select>
          </div>
          <div><label style={{ fontSize: "12px" }}>Places offre de lancement</label><input type="number" className="form-input" value={settings.launch_offer_slots} onChange={(e) => setSettings({ ...settings, launch_offer_slots: e.target.value })} /></div>
        </div>
        <button type="submit" className="btn btn-primary"><Save size={14} /> Sauvegarder</button>
      </form>

      <section style={{ background: "white", padding: "20px", borderRadius: "12px", border: "1px solid #e2e8f0" }}>
        <h2 style={{ margin: "0 0 12px", fontSize: "1.1rem" }}>Journal d'audit abonnements</h2>
        {logs.slice(0, 20).map((l) => (
          <div key={l.id} style={{ padding: "8px 0", borderBottom: "1px solid #f1f5f9", fontSize: "12px", display: "flex", justifyContent: "space-between", gap: "8px" }}>
            <span><strong>{l.action}</strong> — {l.seller_name || l.seller_id} ({l.plan_code}, {l.amount_fcfa} F) {l.note ? `• ${l.note}` : ""}</span>
            <span style={{ color: "#64748b" }}>{l.admin_name ? `par ${l.admin_name}` : ""} • {l.created_at ? new Date(l.created_at).toLocaleString() : ""}</span>
          </div>
        ))}
      </section>
    </div>
  );
}
