export interface CartItem {
  id: string;
  name: string;
  price: number;
  image_url?: string;
  quantity: number;
  unit?: string;
  shop_id?: string;
  vendor_name?: string;
}

const CART_KEY = "linhostyle_cart";

export function getCartItems(): CartItem[] {
  try {
    const raw = localStorage.getItem(CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCartItems(items: CartItem[]): void {
  localStorage.setItem(CART_KEY, JSON.stringify(items));
  window.dispatchEvent(new CustomEvent("linhostyle-cart-updated", { detail: items }));
}

export function addToCart(product: {
  id: string;
  name: string;
  price: number;
  image_url?: string;
  media_urls?: string[];
  unit?: string;
  shop_id?: string;
  vendor_name?: string;
}, qty = 1): CartItem[] {
  const items = getCartItems();
  const idStr = String(product.id);
  const existing = items.find((i) => i.id === idStr);
  if (existing) {
    existing.quantity += qty;
  } else {
    const img =
      product.image_url ||
      (Array.isArray(product.media_urls) && product.media_urls[0]) ||
      "";
    items.unshift({
      id: idStr,
      name: product.name,
      price: Number(product.price || 0),
      image_url: img,
      quantity: qty,
      unit: product.unit,
      shop_id: product.shop_id ? String(product.shop_id) : undefined,
      vendor_name: product.vendor_name,
    });
  }
  saveCartItems(items);
  return items;
}

export function updateCartQuantity(productId: string, quantity: number): CartItem[] {
  let items = getCartItems();
  if (quantity <= 0) {
    items = items.filter((i) => i.id !== String(productId));
  } else {
    items = items.map((i) =>
      i.id === String(productId) ? { ...i, quantity } : i
    );
  }
  saveCartItems(items);
  return items;
}

export function removeFromCart(productId: string): CartItem[] {
  const items = getCartItems().filter((i) => i.id !== String(productId));
  saveCartItems(items);
  return items;
}

export function getCartCount(): number {
  return getCartItems().reduce((sum, item) => sum + (item.quantity || 1), 0);
}
