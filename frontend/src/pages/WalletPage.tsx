import api from "../api";
import { useUser } from "../hooks/useUser";
import { toast } from "react-hot-toast";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  ChevronLeft,
  Plus,
  ArrowUpRight,
  Lock,
  History,
  Clock,
} from "lucide-react";
import ManualMomoPaymentBox from "../components/ManualMomoPaymentBox";
import "./WalletPage.css";

export default function WalletPage() {
  const navigate = useNavigate();
  const { currentUser } = useUser();
  const [data, setData] = useState({ balance: 0, in_transit_balance: 0, locked_balance: 0 });
  const [userRole, setUserRole] = useState<string>("buyer");
  const [transactions, setTransactions] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [showAmountStep, setShowAmountStep] = useState(false);
  const [customAmount, setCustomAmount] = useState("");
  const [confirmedAmount, setConfirmedAmount] = useState<number | null>(null);

  const fetchWalletData = async () => {
    try {
      const [walletRes, transRes, reqRes] = await Promise.all([
        api.get("/wallet/"),
        api.get("/wallet/transactions"),
        api.get("/subscriptions/my-requests").catch(() => ({ data: [] })),
      ]);
      setData(walletRes.data);
      setTransactions(transRes.data || []);
      setRequests(reqRes.data || []);
      if (currentUser?.role) setUserRole(currentUser.role);
    } catch (err) {
      console.error("Wallet error", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWalletData();
  }, []);

  if (loading)
    return <div className="loading">Chargement du portefeuille...</div>;

  return (
    <div className="wallet-page-wrapper dashboard-wrapper">
      <header className="wallet-header-main dashboard-header">
        <button onClick={() => navigate(-1)} className="back-btn">
          <ChevronLeft />
        </button>
        <h1>Mon Portefeuille</h1>
      </header>

      <main className="wallet-content dashboard-content">
        <section className="balance-card-premium">
          <div className="balance-info">
            <span>Solde disponible</span>
            <h2 className="balance-amount">
              {(data.balance ?? 0).toLocaleString()} FCFA
            </h2>
            <div className="locked-info">
              <Lock size={14} />
              <span>
                {userRole === "seller"
                  ? `Fonds en transit : ${(data.in_transit_balance ?? 0).toLocaleString()} FCFA`
                  : `Fonds sécurisés (Escrow) : ${(data.locked_balance ?? 0).toLocaleString()} FCFA`}
              </span>
            </div>
          </div>
          <div className="balance-actions">
            <button
              className="btn-deposit"
              onClick={() => {
                setShowAmountStep(true);
                setConfirmedAmount(null);
              }}
            >
              <Plus size={18} /> Recharger mon compte
            </button>
          </div>
        </section>

        {showAmountStep && !confirmedAmount && (
          <section className="dashboard-section" style={{ marginTop: "20px" }}>
            <h3 style={{ marginTop: 0 }}>Recharger mon compte (Mobile Money)</h3>
            <div className="input-group-deposit">
              <label>Montant à recharger (FCFA)</label>
              <input
                type="number"
                min={100}
                className="custom-deposit-input"
                placeholder="Ex: 5000"
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
              />
            </div>
            <div className="quick-amounts" style={{ marginTop: "10px" }}>
              {[1000, 3000, 5000, 10000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  className="amt-chip"
                  onClick={() => setCustomAmount(amt.toString())}
                >
                  {amt.toLocaleString()} FCFA
                </button>
              ))}
            </div>
            <div style={{ display: "flex", gap: "10px", marginTop: "14px" }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const amt = parseInt(customAmount, 10) || 0;
                  if (amt < 100) {
                    toast.error("Veuillez saisir un montant valide (min 100 FCFA).");
                    return;
                  }
                  setConfirmedAmount(amt);
                }}
              >
                Continuer
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowAmountStep(false)}
              >
                Annuler
              </button>
            </div>
          </section>
        )}

        {showAmountStep && confirmedAmount && (
          <div style={{ marginTop: "20px" }}>
            <ManualMomoPaymentBox
              requestType="recharge"
              amountFcfa={confirmedAmount}
              title={`Recharger mon compte (${confirmedAmount.toLocaleString()} FCFA)`}
              onSubmitted={() => {
                setShowAmountStep(false);
                setConfirmedAmount(null);
                setCustomAmount("");
                fetchWalletData();
              }}
              onCancel={() => {
                setShowAmountStep(false);
                setConfirmedAmount(null);
              }}
            />
          </div>
        )}

        {requests.length > 0 && (
          <section className="transactions-section" style={{ marginTop: "20px" }}>
            <div className="section-title">
              <Clock size={18} />
              <h3>Mes demandes Mobile Money</h3>
            </div>
            <div className="transaction-list">
              {requests.map((r) => (
                <div key={r.id} className="transaction-item">
                  <div className="t-info">
                    <p className="t-desc">
                      {r.request_type === "recharge" ? "Recharge compte" : `Abonnement ${(r.plan_code || "").toUpperCase()}`} — {(r.received_amount_fcfa || r.amount_fcfa)?.toLocaleString()} FCFA
                    </p>
                    <small>TX : {r.transaction_ref} • {r.operator}</small>
                    {r.rejection_reason && (
                      <div style={{ color: "#dc2626", fontSize: "12px" }}>Motif : {r.rejection_reason}</div>
                    )}
                  </div>
                  <div style={{ fontWeight: 800, fontSize: "13px", color: r.status === "approved" ? "#171717" : r.status === "rejected" ? "#dc2626" : "#A68A64" }}>
                    {r.status === "approved" ? "Validé" : r.status === "rejected" ? "Refusé" : "En attente"}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="transactions-section">
          <div className="section-title">
            <History size={18} />
            <h3>Historique des Transactions</h3>
          </div>
          <div className="transaction-list">
            {transactions.length === 0 ? (
              <div className="wallet-empty-state">
                <p>Aucune transaction pour le moment.</p>
              </div>
            ) : (
              transactions.map((t) => (
                <div key={t.id} className="transaction-item">
                  <div className={`type-icon ${t.amount > 0 ? "in" : "out"}`}>
                    {t.amount > 0 ? <Plus size={16} /> : <ArrowUpRight size={16} />}
                  </div>
                  <div className="t-info">
                    <p className="t-desc">{t.description || t.type}</p>
                    <small>{new Date(t.created_at).toLocaleDateString()}</small>
                  </div>
                  <div className={`t-amount ${t.amount > 0 ? "pos" : "neg"}`}>
                    {t.amount > 0 ? "+" : ""}
                    {t.amount.toLocaleString()} FCFA
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
