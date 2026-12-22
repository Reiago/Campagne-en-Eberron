import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// En local (Wampserver, y compris via un vhost custom type "eberron"),
// on pointe vers le stack Supabase de dev, hébergé sur le serveur Ubuntu
// du réseau local (toujours allumé) pour ne jamais toucher la base de
// production. Les vhosts locaux n'ont pas de point dans leur nom d'hôte
// (contrairement à un vrai domaine), d'où le test ci-dessous. Sur le
// domaine réel, on garde la config prod.
const hostname = window.location.hostname;
const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || !hostname.includes('.');

const SUPABASE_URL      = isLocal
  ? 'http://192.168.0.25:54321'
  : 'https://prbpszazjxomjgrjheuz.supabase.co';

const SUPABASE_ANON_KEY = isLocal
  ? 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
  : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InByYnBzemF6anhvbWpncmpoZXV6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEyNzk5OTgsImV4cCI6MjA5Njg1NTk5OH0.dRNzJDrc-X6tLEJ7DnoI5eByWOm6T_w4IXuYLc9aB4Y';

// Les liens des mails (invitation, mot de passe oublié) peuvent arriver sur une autre
// page que login.html : une invitation ramène toujours sur l'accueil (Site URL). Seule
// login.html sait demander un mot de passe ou expliquer qu'un lien a expiré : on y
// renvoie donc le lien, sans laisser cette page-ci ouvrir la session.
const lienMail = new URLSearchParams(window.location.hash.slice(1));
const versLogin = !/\/login(?:\.html)?$/.test(window.location.pathname)
  && ((lienMail.has('access_token') && ['invite', 'recovery'].includes(lienMail.get('type')))
    || (lienMail.has('error') && lienMail.has('error_code')));
if (versLogin) {
  window.location.replace(new URL('login.html', import.meta.url).href + window.location.hash);
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { detectSessionInUrl: !versLogin },
});
