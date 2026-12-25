import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, Check, X, Save, Eye } from "lucide-react";
import api from "../api";
import toast from "react-hot-toast";

export default function AdminSubscriptionsPage() {
  const navigate = useNavigate();
  const [requests, setRequests] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>({
    ADMIN_NOM: "",
    ADMIN_MTN: "",
    ADMIN_ORANGE: "",
    USSD_MTN_FORMAT: "tel:*126*9*{ADMIN_MTN}*{MONTANT}%23",
    USSD_ORANGE_FORMAT: "tel:%23150*1*1*{ADMIN_ORANGE}*{MONTANT}%23",
    launch_offer_enabled: "true",
    launch_offer_slots: "50",
  });
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [receivedAmounts, setReceivedAmounts] = useState<Record<string, string>>({});
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [reqRes, planRes] = await Promise.all([
        api.get("/subscriptions/admin/requests"),
        api.get("/subscriptions/plans"),
      ]);
      const reqList = reqRes.data.requests || [];
      setRequests(reqList);
      const initAmt: Record<string, string> = {};
      reqList.forEach((r: any) => {
        initAmt[r.id] = String(r.amount_fcfa || "");
      });
      setReceivedAmounts(initAmt);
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

  const handleOpenScreenshot = async (requestId: string) => {
    try {
      const res = await api.get(`/subscriptions/requests/${requestId}/screenshot`, {
        responseType: "blob",
      });
      const objUrl = URL.createObjectURL(res.data);
      setPreviewUrl(objUrl);
    } catch {
      toast.error("Impossible d'afficher la capture.");
    }
  };

  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
  };

  const handleDecide = async (id: string, approve: boolean) => {
    const reason = (rejectReasons[id] || "").trim();
    if (!approve && !reason) {
      toast.error("Veuillez saisir un motif de refus.");
      return;
    }
    const receivedVal = parseInt(receivedAmounts[id] || "0", 10);
    try {
      await api.post(`/subscriptions/admin/requests/${id}/decide`, {
        approve,
        reason,
        received_amount_fcfa: approve && receivedVal > 0 ? receivedVal : undefined,
      });
      toast.success(approve ? "Paiement validé !" : "Demande refusée.");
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
        ADMIN_NOM: settings.ADMIN_NOM,
        ADMIN_MTN: settings.ADMIN_MTN,
        ADMIN_ORANGE: settings.ADMIN_ORANGE,
        USSD_MTN_FORMAT: settings.USSD_MTN_FORMAT,
        USSD_ORANGE_FORMAT: settings.USSD_ORANGE_FORMAT,
        launch_offer_enabled: String(settings.launch_offer_enabled) === "true",
        launch_offer_slots: Number(settings.launch_offer_slots || 50),
      });
      toast.success("Configuration Mobile Money enregistrée !");
    } catch {
      toast.error("Erreur sauvegarde configuration");
    }
  };

  if (loading) return <div style={{ padding: "3rem", textAlign: "center" }}>Chargement...</div>;

  return (
    <div className="dashboard-wrapper" style={{ maxWidth: "1050px", margin: "0 auto", padding: "20px" }}>
      <header style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "24px" }}>
        <button onClick={() => navigate(-1)} className="back-btn-round"><ChevronLeft size={22} /></button>
        <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 900 }}>Validation Mobile Money & Abonnements</h1>
      </header>

      {previewUrl && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 1200, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}
          onClick={closePreview}
        >
          <div style={{ background: "#FFFFFF", padding: "14px", borderRadius: "14px", maxWidth: "560px", width: "100%" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
              <strong>Capture d'écran (privée)</strong>
              <button type="button" onClick={closePreview} className="btn btn-secondary" style={{ padding: "6px 10px" }}>Fermer</button>
            </div>
            <img src={previewUrl} alt="Preuve Mobile Money" style={{ width: "100%", maxHeight: "70vh", objectFit: "contain", borderRadius: "8px" }} />
          </div>
        </div>
      )}

      <section style={{ background: "white", padding: "20px", borderRadius: "12px", marginBottom: "24px", border: "1px solid #E8E1D7" }}>
        <h2 style={{ margin: "0 0 8px", fontSize: "1.1rem" }}>Demandes de paiement (Abonnements & Recharges)</h2>
        <p style={{ fontSize: "12px", color: "#5E5A54", marginTop: 0 }}>
          Vérifiez toujours la transaction dans l'historique de votre téléphone MTN MoMo / Orange Money. Vous pouvez corriger le montant réellement reçu avant de valider.
        </p>
        {requests.length === 0 ? (
          <p style={{ color: "#5E5A54", margin: 0 }}>Aucune demande.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {requests.map((r) => (
              <div key={r.id} style={{ border: "1px solid #E8E1D7", borderRadius: "10px", padding: "14px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "12px" }}>
                <div style={{ flex: 1, minWidth: "260px" }}>
                  <div>
                    <span style={{ fontSize: "11px", fontWeight: 800, padding: "2px 8px", borderRadius: "999px", background: "#F5F0E8", color: "#171717", marginRight: "8px" }}>
                      {r.request_type === "recharge" ? "RECHARGE SOLDE" : `ABONNEMENT ${(r.plan_code || "").toUpperCase()}`}
                    </span>
                    <strong>{r.seller_name}</strong> ({r.seller_phone || r.seller_email})
                  </div>
                  <div style={{ fontSize: "13px", color: "#171717", marginTop: "6px" }}>
                    Montant déclaré : <strong>{Number(r.amount_fcfa || 0).toLocaleString()} FCFA</strong>
                    {r.received_amount_fcfa ? ` • Reçu validé : ${Number(r.received_amount_fcfa).toLocaleString()} FCFA` : ""}
                  </div>
                  <div style={{ fontSize: "12px", color: "#5E5A54", marginTop: "4px" }}>
                    Opérateur : <strong>{r.operator}</strong> • Numéro payeur : <strong>{r.sender_phone}</strong> • ID TX : <strong>{r.transaction_ref}</strong> • Date : {r.created_at ? new Date(r.created_at).toLocaleString() : ""}
                  </div>
                  {r.screenshot_url && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ marginTop: "8px", padding: "5px 10px", fontSize: "12px" }}
                      onClick={() => handleOpenScreenshot(r.id)}
                    >
                      <Eye size={14} /> Voir la capture
                    </button>
                  )}
                </div>

                {r.status === "pending" ? (
                  <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                    <div>
                      <label style={{ display: "block", fontSize: "11px", color: "#5E5A54" }}>Montant reçu (FCFA)</label>
                      <input
                        type="number"
                        value={receivedAmounts[r.id] || ""}
                        onChange={(e) => setReceivedAmounts({ ...receivedAmounts, [r.id]: e.target.value })}
                        style={{ width: "120px", padding: "7px 8px", border: "1px solid #E8E1D7", borderRadius: "6px", fontSize: "13px" }}
                      />
                    </div>
                    <button className="btn btn-primary" style={{ padding: "8px 12px", fontSize: "13px" }} onClick={() => handleDecide(r.id, true)}>
                      <Check size={14} /> Valider
                    </button>
                    <input
                      type="text"
                      placeholder="Motif si refus..."
                      value={rejectReasons[r.id] || ""}
                      onChange={(e) => setRejectReasons({ ...rejectReasons, [r.id]: e.target.value })}
                      style={{ padding: "7px 10px", border: "1px solid #E8E1D7", borderRadius: "6px", fontSize: "12px" }}
                    />
                    <button className="btn btn-secondary" style={{ padding: "8px 12px", fontSize: "13px", color: "#dc2626" }} onClick={() => handleDecide(r.id, false)}>
                      <X size={14} /> Refuser
                    </button>
                  </div>
                ) : (
                  <span style={{ fontWeight: 700, fontSize: "13px", color: r.status === "approved" ? "#171717" : "#dc2626" }}>
                    {r.status === "approved" ? "Validé" : `Refusé (${r.rejection_reason || ""})`}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section style={{ background: "white", padding: "20px", borderRadius: "12px", marginBottom: "24px", border: "1px solid #E8E1D7" }}>
        <h2 style={{ margin: "0 0 12px", fontSize: "1.1rem" }}>Tarifs et limites des formules</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "12px" }}>
          {plans.map((p, idx) => (
            <div key={p.code} style={{ border: "1px solid #E8E1D7", borderRadius: "8px", padding: "14px" }}>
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

      <form onSubmit={handleSaveSettings} style={{ background: "white", padding: "20px", borderRadius: "12px", marginBottom: "24px", border: "1px solid #E8E1D7" }}>
        <h2 style={{ margin: "0 0 12px", fontSize: "1.1rem" }}>Configuration Mobile Money & Formats USSD</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px", marginBottom: "14px" }}>
          <div><label style={{ fontSize: "12px" }}>ADMIN_NOM (Titulaire)</label><input className="form-input" value={settings.ADMIN_NOM} onChange={(e) => setSettings({ ...settings, ADMIN_NOM: e.target.value })} /></div>
          <div><label style={{ fontSize: "12px" }}>ADMIN_MTN (Numéro MTN)</label><input className="form-input" value={settings.ADMIN_MTN} onChange={(e) => setSettings({ ...settings, ADMIN_MTN: e.target.value })} /></div>
          <div><label style={{ fontSize: "12px" }}>ADMIN_ORANGE (Numéro Orange)</label><input className="form-input" value={settings.ADMIN_ORANGE} onChange={(e) => setSettings({ ...settings, ADMIN_ORANGE: e.target.value })} /></div>
          <div><label style={{ fontSize: "12px" }}>Format USSD MTN</label><input className="form-input" value={settings.USSD_MTN_FORMAT} onChange={(e) => setSettings({ ...settings, USSD_MTN_FORMAT: e.target.value })} /></div>
          <div><label style={{ fontSize: "12px" }}>Format USSD Orange</label><input className="form-input" value={settings.USSD_ORANGE_FORMAT} onChange={(e) => setSettings({ ...settings, USSD_ORANGE_FORMAT: e.target.value })} /></div>
          <div>
            <label style={{ fontSize: "12px" }}>Offre lancement (Essentiel 3 mois)</label>
            <select className="form-input" value={String(settings.launch_offer_enabled)} onChange={(e) => setSettings({ ...settings, launch_offer_enabled: e.target.value })}>
              <option value="true">Activée</option>
              <option value="false">Désactivée</option>
            </select>
          </div>
          <div><label style={{ fontSize: "12px" }}>Places offre lancement</label><input type="number" className="form-input" value={settings.launch_offer_slots} onChange={(e) => setSettings({ ...settings, launch_offer_slots: e.target.value })} /></div>
        </div>
        <button type="submit" className="btn btn-primary"><Save size={14} /> Sauvegarder</button>
      </form>

      <section style={{ background: "white", padding: "20px", borderRadius: "12px", border: "1px solid #E8E1D7" }}>
        <h2 style={{ margin: "0 0 12px", fontSize: "1.1rem" }}>Journal complet des opérations</h2>
        {logs.slice(0, 30).map((l) => (
          <div key={l.id} style={{ padding: "8px 0", borderBottom: "1px solid #f1f5f9", fontSize: "12px", display: "flex", justifyContent: "space-between", gap: "8px" }}>
            <span><strong>{l.action}</strong> — {l.seller_name || l.seller_id} ({l.plan_code}, {l.amount_fcfa} F) {l.note ? `• ${l.note}` : ""}</span>
            <span style={{ color: "#5E5A54" }}>{l.admin_name ? `par ${l.admin_name}` : ""} • {l.created_at ? new Date(l.created_at).toLocaleString() : ""}</span>
          </div>
        ))}
      </section>
    </div>
  );
}
