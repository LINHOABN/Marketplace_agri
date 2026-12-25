import { useNavigate } from "react-router-dom";
import { ChevronLeft, ShieldCheck, FileText, Truck, Scale, Mail } from "lucide-react";
import Footer from "../components/Footer/Footer";

type LegalPageType =
  | "terms"
  | "privacy"
  | "seller-rules"
  | "shipping-returns"
  | "contact"
  | "about"
  | "faq";

const CONTENT: Record<
  LegalPageType,
  { title: string; updated: string; sections: { heading: string; body: string }[] }
> = {
  terms: {
    title: "Conditions d'utilisation",
    updated: "Mise à jour : Décembre 2026",
    sections: [
      {
        heading: "1. Objet de la plateforme LinhoStyle",
        body: "LinhoStyle est une marketplace dédiée à la mode au Cameroun (vêtements, chaussures, sacs, accessoires, beauté et tenues traditionnelles). Elle met en relation des vendeurs indépendants, des acheteurs et des livreurs.",
      },
      {
        heading: "2. Compte et responsabilité",
        body: "La navigation et la recherche sont libres sans compte. La création d'un compte (nom, téléphone, mot de passe) est requise pour commander, échanger par messagerie, vendre ou livrer. Chaque utilisateur s'engage à fournir des informations exactes.",
      },
      {
        heading: "3. Commandes et paiements",
        body: "Les prix sont affichés en Francs CFA (FCFA). Le paiement s'effectue à la livraison (espèces ou Mobile Money après vérification de l'article) ou via les solutions sécurisées proposées sur la plateforme.",
      },
      {
        heading: "4. Signalements et litiges",
        body: "Tout article contrefait, trompeur ou non conforme peut être signalé via le bouton « Signaler » ou via l'ouverture d'un litige depuis le suivi de commande.",
      },
    ],
  },
  privacy: {
    title: "Politique de confidentialité (Loi n° 2024/017)",
    updated: "Conforme aux principes de la Loi camerounaise n° 2024/017",
    sections: [
      {
        heading: "1. Collecte minimale des données",
        body: "LinhoStyle applique le principe de minimisation : lors de l'inscription, nous collectons uniquement votre nom complet, votre numéro de téléphone et votre mot de passe chiffré. L'adresse de livraison (quartier et point de repère) n'est demandée qu'au moment de la commande.",
      },
      {
        heading: "2. Consentement explicite et prospection",
        body: "Votre consentement est recueilli de manière explicite lors de l'inscription. Aucune case marketing n'est pré-cochée par défaut. Vous pouvez choisir librement de recevoir ou non des offres commerciales.",
      },
      {
        heading: "3. Vos droits d'accès, de rectification et de suppression",
        body: "Conformément à la loi n° 2024/017 relative à la protection des données à caractère personnel au Cameroun, vous pouvez à tout moment exporter vos données ou supprimer votre compte depuis Paramètres → Confidentialité & Données, ou contacter notre délégué à la protection des données.",
      },
      {
        heading: "4. Sécurité et conservation",
        body: "Les mots de passe sont hachés côté serveur, les échanges transitent en HTTPS chiffré, et les messages privés ne sont accessibles qu'aux deux participants de la conversation.",
      },
    ],
  },
  "seller-rules": {
    title: "Règles des vendeurs",
    updated: "Charte qualité LinhoStyle Cameroun",
    sections: [
      {
        heading: "1. Produits autorisés",
        body: "Seuls les articles de mode (vêtements neufs ou friperie soignée, chaussures, sacs, accessoires, beauté liée à la mode, tissus et tenues traditionnelles) sont autorisés. Les contrefaçons et produits dangereux sont strictement interdits.",
      },
      {
        heading: "2. Transparence des annonces",
        body: "Chaque fiche doit afficher de vraies photos du produit, le prix exact en FCFA, l'état réel (Neuf ou Friperie), les tailles disponibles, la ville et le quartier.",
      },
      {
        heading: "3. Abonnements et badge Vendeur vérifié",
        body: "Les formules Découverte (0 FCFA), Essentiel (3 000 FCFA/mois) et Pro (10 000 FCFA/mois) définissent le nombre maximal de produits actifs et de photos. Le badge « Vendeur vérifié » s'obtient uniquement après vérification d'identité (CNI et selfie), jamais par un paiement.",
      },
    ],
  },
  "shipping-returns": {
    title: "Livraison et retours",
    updated: "Conditions de livraison au Cameroun",
    sections: [
      {
        heading: "1. Frais et modes de livraison",
        body: "Les frais de livraison (ou le retrait gratuit chez le vendeur) sont affichés clairement avant la confirmation de toute commande.",
      },
      {
        heading: "2. Vérification avant paiement et code à 4 chiffres",
        body: "Avec le paiement à la livraison (espèces ou Mobile Money), l'acheteur inspecte son article devant le livreur avant de régler. La livraison est confirmée uniquement lorsque l'acheteur communique son code secret à 4 chiffres au livreur.",
      },
      {
        heading: "3. Retours et litiges",
        body: "Si l'article reçu ne correspond pas à l'annonce (taille, état ou défaut majeur), l'acheteur peut refuser la remise avant validation du code à 4 chiffres ou ouvrir un litige depuis la page de suivi.",
      },
    ],
  },
  contact: {
    title: "Contact & Assistance",
    updated: "Équipe LinhoStyle Cameroun",
    sections: [
      {
        heading: "Service Client",
        body: "Email : support@linhostyle.cm — Disponible du lundi au samedi de 8h à 20h pour toute question sur vos commandes, paiements ou comptes vendeurs.",
      },
      {
        heading: "Protection des données (Loi 2024/017)",
        body: "Pour toute demande relative à vos données personnelles (accès, rectification, opposition ou suppression), écrivez à privacy@linhostyle.cm ou utilisez les outils intégrés dans vos Paramètres.",
      },
      {
        heading: "Signalement d'abus",
        body: "Utilisez le bouton « Signaler » directement sur la fiche du produit ou de la boutique concernée pour une prise en charge prioritaire.",
      },
    ],
  },
  about: {
    title: "À propos de LinhoStyle",
    updated: "Marketplace de Mode au Cameroun",
    sections: [
      {
        heading: "Notre mission",
        body: "LinhoStyle connecte les créateurs, boutiques et vendeurs de mode au Cameroun avec des acheteurs à la recherche de pièces authentiques, accessibles et livrées en toute confiance.",
      },
      {
        heading: "Confiance et proximité",
        body: "Vérification d'identité des vendeurs, paiement à la livraison après contrôle de l'article, et suivi par code secret à 4 chiffres.",
      },
    ],
  },
  faq: {
    title: "Questions fréquentes (FAQ)",
    updated: "Aide LinhoStyle",
    sections: [
      {
        heading: "Dois-je créer un compte pour visiter ?",
        body: "Non. Vous pouvez parcourir le catalogue, rechercher et filtrer librement sans compte. L'inscription n'est demandée que pour commander, discuter ou vendre.",
      },
      {
        heading: "Comment fonctionne le code à 4 chiffres ?",
        body: "À chaque commande, un code secret à 4 chiffres apparaît sur votre suivi de commande. Ne le donnez au livreur qu'après avoir vérifié votre article.",
      },
    ],
  },
};

export default function LegalPage({ type }: { type: LegalPageType }) {
  const navigate = useNavigate();
  const data = CONTENT[type];

  const Icon =
    type === "privacy"
      ? ShieldCheck
      : type === "shipping-returns"
      ? Truck
      : type === "seller-rules"
      ? Scale
      : type === "contact"
      ? Mail
      : FileText;

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "#F5F0E8", color: "#171717" }}>
      <header style={{ background: "#171717", color: "#FFFFFF", padding: "16px 24px", borderBottom: "1px solid #2E2B27" }}>
        <div style={{ maxWidth: "960px", margin: "0 auto", display: "flex", alignItems: "center", gap: "12px" }}>
          <button
            type="button"
            onClick={() => navigate(-1)}
            style={{ background: "rgba(255,255,255,0.1)", color: "#FFFFFF", border: "none", borderRadius: "999px", width: "36px", height: "36px", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
          >
            <ChevronLeft size={20} />
          </button>
          <span style={{ fontWeight: 800, color: "#D4B483" }}>LinhoStyle</span>
        </div>
      </header>

      <main style={{ flex: 1, maxWidth: "900px", width: "100%", margin: "32px auto", padding: "0 20px" }}>
        <div style={{ background: "#FFFFFF", borderRadius: "16px", border: "1px solid #E8E1D7", padding: "28px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
            <Icon size={24} color="#A68A64" />
            <h1 style={{ margin: 0, fontSize: "26px", color: "#171717" }}>{data.title}</h1>
          </div>
          <p style={{ color: "#77736D", fontSize: "13px", marginBottom: "24px" }}>{data.updated}</p>

          <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
            {data.sections.map((s) => (
              <section key={s.heading} style={{ borderTop: "1px solid #E8E1D7", paddingTop: "16px" }}>
                <h2 style={{ fontSize: "17px", color: "#171717", margin: "0 0 8px" }}>{s.heading}</h2>
                <p style={{ margin: 0, color: "#5E5A54", lineHeight: 1.65, fontSize: "15px" }}>{s.body}</p>
              </section>
            ))}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
