export type SavedAccount = {
  id: string;
  name: string;
  email: string;
  role: string;
  access_token: string;
  refresh_token?: string;
  session_id?: string;
};

const STORAGE_KEY = "agrimarche_saved_accounts";
const ACTIVE_KEY = "agrimarche_active_account_id";

export function getSavedAccounts(): SavedAccount[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveAccount(account: Omit<SavedAccount, "access_token" | "refresh_token" | "session_id">): void {
  const list = getSavedAccounts().filter((a) => a.id !== account.id);
  // On ne stocke JAMAIS les tokens dans le localStorage pour la sécurité
  list.unshift(account as SavedAccount);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 5)));
  localStorage.setItem(ACTIVE_KEY, account.id);
}

export function switchToAccount(accountId: string): SavedAccount | null {
  const acc = getSavedAccounts().find((a) => a.id === accountId);
  if (!acc) return null;

  // On redirige vers le login avec l'email pré-rempli au lieu de connecter automatiquement
  localStorage.setItem(ACTIVE_KEY, accountId);
  window.location.href = `/login?email=${encodeURIComponent(acc.email)}`;
  return null;
}

export function getActiveAccountId(): string | null {
  return localStorage.getItem(ACTIVE_KEY);
}

export function removeAccount(accountId: string): void {
  const list = getSavedAccounts().filter((a) => a.id !== accountId);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  if (getActiveAccountId() === accountId && list.length > 0) {
    switchToAccount(list[0].id);
  }
}
