// Réglages de connexion à Supabase.
// Remplace les deux valeurs ci-dessous par celles de ton projet :
// Supabase > Project Settings > API Keys (et Data API pour l'URL).
//
// Ces deux valeurs sont PUBLIQUES par conception (elles sont visibles dans le site).
// Ce qui protège les données, ce sont les règles RLS du fichier supabase/schema.sql.
// Ne mets JAMAIS ici la clé "secret" (sb_secret_...).
window.ARCADE_CONFIG = {
  supabaseUrl: "https://TON-PROJET.supabase.co",
  supabaseKey: "sb_publishable_COLLE_TA_CLE_ICI",
};
