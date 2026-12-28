import { supabase } from './supabase_config.js';

// Pages publiques : Accueil, BD, Relations (et comptes rendus de session).
// Pages réservées aux comptes connectés (joueurs, MJ) : Fiche, Livret à imprimer, Paramètres.
// Pages réservées au MJ : mj.html et les pages listées dans mj-menu.js.

// Page à rouvrir après la connexion. Gardée en sessionStorage plutôt qu'en ?next=,
// car certains serveurs (npx serve) perdent la query string en redirigeant login.html → /login.
const NEXT_KEY = 'eberron-login-next';

export function rememberCurrentPage() {
  try {
    sessionStorage.setItem(NEXT_KEY, window.location.pathname + window.location.search + window.location.hash);
  } catch { /* stockage indisponible : retour à la page par défaut */ }
}

function takeNext() {
  let next = null;
  try {
    next = sessionStorage.getItem(NEXT_KEY);
    sessionStorage.removeItem(NEXT_KEY);
  } catch { return null; }
  if (!next) return null;
  try {
    const url = new URL(next, window.location.href);
    if (url.origin !== window.location.origin || /\/login(?:\.html)?$/.test(url.pathname)) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}

export async function redirectAfterLogin(user) {
  const next = takeNext();
  if (next) {
    window.location.href = next;
    return;
  }
  const mj = await isMJ(user);
  window.location.href = mj ? 'mj.html' : 'fiche.html';
}

export async function login(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await redirectAfterLogin(data.user);
}

export async function updatePassword(password) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

export async function logout() {
  await supabase.auth.signOut();
  window.location.href = 'index.html';
}

export async function getCurrentUser() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

export async function isMJ(user) {
  if (!user) return false;
  const { data, error } = await supabase
    .from('profils')
    .select('is_mj')
    .eq('id', user.id)
    .maybeSingle();
  if (error) console.error('[auth] isMJ — erreur Supabase :', error);
  return data?.is_mj ?? false;
}

export async function requireAuth(redirectTo = 'login.html') {
  const user = await getCurrentUser();
  if (!user) {
    rememberCurrentPage();
    window.location.href = redirectTo;
    return null;
  }
  return user;
}

export async function requireMJ(redirectTo = 'index.html') {
  const user = await requireAuth();
  if (!user) return null;
  const mj = await isMJ(user);
  if (!mj) {
    window.location.href = redirectTo;
    return null;
  }
  return user;
}
