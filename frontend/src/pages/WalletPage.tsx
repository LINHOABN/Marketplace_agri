import api from "../api";
import { useUser } from "../hooks/useUser";
import { toast } from "react-hot-toast";
import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  ChevronLeft,
  Wallet,
  Send,
  ArrowLeftRight,
  RefreshCw,
  Info,
  History,
  Clock,
  ArrowDownToLine,
  ShoppingCart,
  List,
  ChevronDown,
} from "lucide-react";
import ManualMomoPaymentBox from "../components/ManualMomoPaymentBox";
import "./WalletPage.css";

type TxFilter = "all" | "in" | "out" | "deposit" | "purchase" | "withdrawal";

function getTxMeta(t: any) {
  const amt = Number(t.amount || 0);
  const typeStr = String(t.type || "").toLowerCase();
  const descStr = String(t.description || "").toLowerCase();

  if (typeStr.includes("withdraw") || descStr.includes("retrait")) {
    return {
      label: "Retrait de fonds",
      category: "withdrawal" as TxFilter,
      kind: "withdrawal",
      isPositive: amt >= 0,
    };
  }
  if (
    typeStr.includes("deposit") ||
    typeStr.includes("recharge") ||
    descStr.includes("recharge")
  ) {
    return {
      label: "Recharge de compte",
      category: "deposit" as TxFilter,
      kind: "deposit",
      isPositive: amt >= 0,
    };
  }
  if (
    typeStr.includes("escrow") ||
    typeStr.includes("purchase") ||
    descStr.includes("achat") ||
    descStr.includes("commande")
  ) {
    return {
      label: "Achat de produit",
      category: "purchase" as TxFilter,
      kind: "purchase",
      isPositive: amt >= 0,
    };
  }
  return {
    label: amt >= 0 ? "Entrée de fonds" : "Sortie de fonds",
    category: amt >= 0 ? ("in" as TxFilter) : ("out" as TxFilter),
    kind: amt >= 0 ? "deposit" : "purchase",
    isPositive: amt >= 0,
  };
}

function formatTxDate(dateStr: string) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";
  const datePart = d.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const timePart = d.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${datePart} • ${timePart}`;
}

export default function WalletPage() {
  const navigate = useNavigate();
  const { currentUser } = useUser();
  const [data, setData] = useState({
    balance: 0,
    in_transit_balance: 0,
    locked_balance: 0,
  });
  const [userRole, setUserRole] = useState<string>("buyer");
  const [transactions, setTransactions] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [showAmountStep, setShowAmountStep] = useState(false);
  const [customAmount, setCustomAmount] = useState("");
  const [confirmedAmount, setConfirmedAmount] = useState<number | null>(null);
  const [showWithdrawInfo, setShowWithdrawInfo] = useState(false);

  const [filter, setFilter] = useState<TxFilter>("all");
  const [visibleCount, setVisibleCount] = useState(10);

  const fetchWalletData = async () => {
    try {
      const [walletRes, transRes, reqRes] = await Promise.all([
        api.get("/wallet/"),
        api.get("/wallet/transactions"),
        api.get("/subscriptions/my-requests").catch(() => ({ data: [] })),
      ]);
      setData(walletRes.data);
      setTransactions(Array.isArray(transRes.data) ? transRes.data : []);
      setRequests(Array.isArray(reqRes.data) ? reqRes.data : []);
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

  const filteredTransactions = useMemo(() => {
    return transactions.filter((t) => {
      const amt = Number(t.amount || 0);
      const meta = getTxMeta(t);
      if (filter === "all") return true;
      if (filter === "in") return amt >= 0;
      if (filter === "out") return amt < 0;
      return meta.category === filter;
    });
  }, [transactions, filter]);

  const displayedTransactions = filteredTransactions.slice(0, visibleCount);
  const hasMore = filteredTransactions.length > visibleCount;

  if (loading) {
    return (
      <div className="wallet-page-wrapper">
        <div className="wallet-loading">Chargement du portefeuille...</div>
      </div>
    );
  }

  return (
    <div className="wallet-page-wrapper">
      <div className="wallet-container">
        <header className="wallet-top-bar">
          <button
            onClick={() => navigate(-1)}
            className="wallet-back-btn"
            aria-label="Retour"
          >
            <ChevronLeft size={20} />
          </button>
          <div className="wallet-title-group">
            <span className="wallet-title-icon">
              <Wallet size={20} />
            </span>
            <h1>Mon Portefeuille</h1>
          </div>
        </header>

        {/* Grande carte premium */}
        <section className="wallet-hero-card">
          <div className="wallet-hero-glow" aria-hidden="true" />
          <div className="wallet-hero-ribbon" aria-hidden="true" />

          <div className="wallet-hero-left">
            <div className="wallet-hero-top">
              <div className="wallet-icon-tile">
                <Wallet size={30} strokeWidth={1.8} />
              </div>
              <div className="wallet-balance-block">
                <span className="wallet-balance-label">Solde disponible</span>
                <h2 className="wallet-balance-value">
                  {(data.balance ?? 0).toLocaleString("fr-FR")} FCFA
                </h2>
                <div className="wallet-transit-row">
                  <RefreshCw size={14} />
                  <span>
                    {userRole === "seller"
                      ? `Fonds en transit : ${(data.in_transit_balance ?? 0).toLocaleString("fr-FR")} FCFA`
                      : `Fonds sécurisés (Escrow) : ${(data.locked_balance ?? 0).toLocaleString("fr-FR")} FCFA`}
                  </span>
                  <Info
                    size={14}
                    className="wallet-transit-info"
                    title="Montants réservés pour vos commandes en cours."
                  />
                </div>
              </div>
            </div>

            <div className="wallet-hero-actions">
              <button
                type="button"
                className="wallet-btn-recharge"
                onClick={() => {
                  setShowAmountStep(true);
                  setShowWithdrawInfo(false);
                  setConfirmedAmount(null);
                }}
              >
                <Send size={16} /> Recharger mon compte
              </button>
              <button
                type="button"
                className="wallet-btn-withdraw"
                onClick={() => {
                  setShowWithdrawInfo((prev) => !prev);
                  setShowAmountStep(false);
                }}
              >
                <ArrowLeftRight size={16} /> Retirer des fonds
              </button>
            </div>
          </div>

          <div className="wallet-hero-divider" aria-hidden="true" />

          <div className="wallet-hero-right">
            <p className="wallet-tagline">
              Votre portefeuille LinhoStyle,
              <br />
              toujours avec vous !
            </p>
            <div className="wallet-illustration" aria-hidden="true">
              <div className="wallet-illust-body">
                <div className="wallet-illust-clasp" />
              </div>
              <span className="wallet-coin wallet-coin-1" />
              <span className="wallet-coin wallet-coin-2" />
            </div>
          </div>
        </section>

        {/* Panneau d'information Retrait */}
        {showWithdrawInfo && (
          <section className="wallet-panel-card">
            <div className="wallet-panel-header">
              <h3>Retirer des fonds</h3>
              <button
                type="button"
                className="wallet-panel-close"
                onClick={() => setShowWithdrawInfo(false)}
              >
                Fermer
              </button>
            </div>
            <p className="wallet-panel-text">
              Les retraits manuels sont traités par l'administration via Mobile
              Money (MTN MoMo ou Orange Money). Solde disponible actuel :{" "}
              <strong>{(data.balance ?? 0).toLocaleString("fr-FR")} FCFA</strong>.
              Pour demander un retrait sécurisé, contactez le support depuis
              votre profil ou vos paramètres.
            </p>
          </section>
        )}

        {/* Formulaire Recharge Mobile Money */}
        {showAmountStep && !confirmedAmount && (
          <section className="wallet-panel-card">
            <h3 style={{ marginTop: 0, marginBottom: "14px" }}>
              Recharger mon compte (Mobile Money)
            </h3>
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
            <div className="quick-amounts">
              {[1000, 3000, 5000, 10000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  className="amt-chip"
                  onClick={() => setCustomAmount(amt.toString())}
                >
                  {amt.toLocaleString("fr-FR")} FCFA
                </button>
              ))}
            </div>
            <div className="wallet-panel-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const amt = parseInt(customAmount, 10) || 0;
                  if (amt < 100) {
                    toast.error(
                      "Veuillez saisir un montant valide (min 100 FCFA)."
                    );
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
          <div style={{ marginBottom: "20px" }}>
            <ManualMomoPaymentBox
              requestType="recharge"
              amountFcfa={confirmedAmount}
              title={`Recharger mon compte (${confirmedAmount.toLocaleString("fr-FR")} FCFA)`}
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

        {/* Demandes Mobile Money en cours / passées */}
        {requests.length > 0 && (
          <section className="wallet-history-card" style={{ marginBottom: "20px" }}>
            <div className="wallet-history-header">
              <div className="wallet-history-title">
                <Clock size={18} />
                <h3>Mes demandes Mobile Money</h3>
              </div>
            </div>
            <div className="wallet-tx-list">
              {requests.map((r) => (
                <div key={r.id} className="wallet-tx-row">
                  <div className="wallet-tx-icon pending">
                    <Clock size={18} />
                  </div>
                  <div className="wallet-tx-info">
                    <p className="wallet-tx-type">
                      {r.request_type === "recharge"
                        ? "Recharge de compte"
                        : `Abonnement ${(r.plan_code || "").toUpperCase()}`}
                    </p>
                    <p className="wallet-tx-desc">
                      TX : {r.transaction_ref} • {r.operator}
                    </p>
                    {r.rejection_reason && (
                      <p className="wallet-tx-error">
                        Motif : {r.rejection_reason}
                      </p>
                    )}
                  </div>
                  <div className="wallet-tx-date">
                    {formatTxDate(r.created_at)}
                  </div>
                  <div
                    className={`wallet-tx-badge ${
                      r.status === "approved"
                        ? "pos"
                        : r.status === "rejected"
                        ? "neg"
                        : "pending"
                    }`}
                  >
                    {r.status === "approved"
                      ? `+ ${(r.received_amount_fcfa || r.amount_fcfa)?.toLocaleString("fr-FR")} FCFA`
                      : r.status === "rejected"
                      ? "Refusé"
                      : "En attente"}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Historique des Transactions */}
        <section className="wallet-history-card">
          <div className="wallet-history-header">
            <div className="wallet-history-title">
              <History size={20} />
              <h3>Historique des Transactions</h3>
            </div>
            <div className="wallet-filter-wrap">
              <select
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value as TxFilter);
                  setVisibleCount(10);
                }}
                aria-label="Filtrer les opérations"
                className="wallet-filter-select"
              >
                <option value="all">Toutes les opérations</option>
                <option value="in">Entrées (+)</option>
                <option value="out">Sorties (-)</option>
                <option value="deposit">Recharges</option>
                <option value="purchase">Achats</option>
                <option value="withdrawal">Retraits</option>
              </select>
              <ChevronDown size={15} className="wallet-filter-chevron" />
            </div>
          </div>

          <div className="wallet-tx-list">
            {displayedTransactions.length === 0 ? (
              <div className="wallet-empty-state">
                <History size={32} />
                <p>Aucune transaction pour le moment.</p>
                <span>
                  Vos recharges, achats et retraits apparaîtront ici
                  automatiquement.
                </span>
              </div>
            ) : (
              displayedTransactions.map((t) => {
                const meta = getTxMeta(t);
                const amt = Number(t.amount || 0);
                return (
                  <div key={t.id} className="wallet-tx-row">
                    <div className={`wallet-tx-icon ${meta.kind}`}>
                      {meta.kind === "deposit" ? (
                        <ArrowDownToLine size={18} />
                      ) : meta.kind === "withdrawal" ? (
                        <Send size={17} />
                      ) : (
                        <ShoppingCart size={18} />
                      )}
                    </div>
                    <div className="wallet-tx-info">
                      <p className="wallet-tx-type">{meta.label}</p>
                      <p className="wallet-tx-desc">
                        {t.description || t.type || "Opération portefeuille"}
                      </p>
                    </div>
                    <div className="wallet-tx-date">
                      {formatTxDate(t.created_at)}
                    </div>
                    <div
                      className={`wallet-tx-badge ${amt >= 0 ? "pos" : "neg"}`}
                    >
                      {amt >= 0 ? "+ " : "- "}
                      {Math.abs(amt).toLocaleString("fr-FR")} FCFA
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {hasMore && (
            <div className="wallet-history-footer">
              <button
                type="button"
                className="wallet-more-btn"
                onClick={() => setVisibleCount((c) => c + 10)}
              >
                <List size={16} /> Voir plus d'historique
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
