/** Libellés français des statuts de commande */
export const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: "Reçue",
  accepted: "Confirmée",
  prepared: "En préparation",
  in_progress: "En préparation",
  shipped: "En livraison",
  delivered: "Livrée",
  completed: "Livrée",
  disputed: "Litige",
  dispute: "Litige",
  cancelled: "Annulée",
};

export function getOrderStatusLabel(status: string): string {
  return ORDER_STATUS_LABELS[status] || status;
}
