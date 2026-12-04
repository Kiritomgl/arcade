// =====================================================================
//  arcade.js — compte joueur, sauvegardes et classements (via Supabase)
//  Chargé par la page d'accueil ET par chaque jeu.
//
//  Utilisation dans un jeu :
//    await Arcade.ready;
//    Arcade.user()                         -> le joueur connecté (ou null)
//    Arcade.submitScore("monjeu:niveau1", 1234)
//    Arcade.save("monjeu", { niveau: 3 })  -> local + en ligne si connecté
//    await Arcade.load("monjeu")
//    await Arcade.top("monjeu:niveau1", { asc: false, limit: 10 })
//
//  La connexion est OPTIONNELLE : sans compte, tout marche en local.
// =====================================================================
(function () {
  const cfg = window.ARCADE_CONFIG || {};
  const enabled = !!(cfg.supabaseUrl && cfg.supabaseKey &&
    !/TON-PROJET|COLLE_TA_CLE/.test(cfg.supabaseUrl + cfg.supabaseKey));

  let sb = null, user = null;
  const listeners = new Set();
  const PENDING = "arcade-scores-en-attente";

  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } },
  };

  function setUser(u) {
    user = u || null;
    listeners.forEach((cb) => { try { cb(user); } catch (e) { console.error(e); } });
    if (user) setTimeout(flushPending, 0);
  }

  // Traduction des erreurs les plus courantes
  function fr(err) {
    const m = String((err && (err.message || err.error_description)) || err || "");
    if (/Invalid login credentials/i.test(m)) return "Email ou mot de passe incorrect.";
    if (/Email not confirmed/i.test(m)) return "Confirme d'abord ton email (regarde ta boîte mail).";
    if (/already registered|already been registered/i.test(m)) return "Un compte existe déjà avec cet email.";
    if (/Password should be|weak/i.test(m)) return "Mot de passe trop faible (6 caractères minimum).";
    if (/rate limit|too many/i.test(m)) return "Trop de tentatives, réessaie dans quelques minutes.";
    if (/invalid.*email|email.*invalid/i.test(m)) return "Adresse email invalide.";
    if (/Database error saving new user/i.test(m)) return "Ce pseudo est déjà pris ou invalide.";
    if (/Failed to fetch|NetworkError|network/i.test(m)) return "Pas de connexion internet.";
    return m || "Erreur inconnue.";
  }

  const ready = (async () => {
    if (!enabled) return;
    try {
      const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
      sb = createClient(cfg.supabaseUrl, cfg.supabaseKey);
      const { data } = await sb.auth.getSession();
      setUser(data.session ? data.session.user : null);
      sb.auth.onAuthStateChange((_event, session) => setUser(session ? session.user : null));
    } catch (e) {
      console.warn("Arcade : comptes indisponibles (hors ligne ?)", e);
      sb = null;
    }
  })();

  async function flushPending() {
    if (!sb || !user) return;
    const list = store.get(PENDING) || [];
    if (!list.length) return;
    const { error } = await sb.from("scores").insert(list.map(({ board, score }) => ({ board, score })));
    if (!error) store.set(PENDING, []);
  }

  const PSEUDO_RE = /^[A-Za-z0-9_-]{3,20}$/;

  window.Arcade = {
    enabled,
    ready,
    online: () => !!sb,
    user: () => user,
    pseudo: () => (user && user.user_metadata && user.user_metadata.pseudo) || null,
    onChange(cb) { listeners.add(cb); return () => listeners.delete(cb); },

    async signUp(email, password, pseudo) {
      await ready;
      if (!sb) return { error: "Comptes indisponibles pour le moment." };
      if (!PSEUDO_RE.test(pseudo)) return { error: "Pseudo : 3 à 20 caractères, lettres, chiffres, - ou _." };
      const { data: taken } = await sb.from("profiles").select("id").eq("pseudo", pseudo).maybeSingle();
      if (taken) return { error: "Ce pseudo est déjà pris." };
      const { data, error } = await sb.auth.signUp({
        email, password,
        options: { data: { pseudo }, emailRedirectTo: location.origin + "/" },
      });
      if (error) return { error: fr(error) };
      return { needsConfirm: !data.session };
    },

    async signIn(email, password) {
      await ready;
      if (!sb) return { error: "Comptes indisponibles pour le moment." };
      const { error } = await sb.auth.signInWithPassword({ email, password });
      return error ? { error: fr(error) } : {};
    },

    async resetPassword(email) {
      await ready;
      if (!sb) return { error: "Comptes indisponibles pour le moment." };
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + "/?reset=1" });
      return error ? { error: fr(error) } : {};
    },

    async updatePassword(password) {
      await ready;
      if (!sb) return { error: "Comptes indisponibles pour le moment." };
      const { error } = await sb.auth.updateUser({ password });
      return error ? { error: fr(error) } : {};
    },

    async signOut() { await ready; if (sb) await sb.auth.signOut(); },

    // Envoie un score. Sans réseau, il est gardé et renvoyé plus tard.
    async submitScore(board, score) {
      await ready;
      if (!user) return { ok: false, reason: "non connecté" };
      if (!sb) { const l = store.get(PENDING) || []; l.push({ board, score }); store.set(PENDING, l); return { ok: false, reason: "hors ligne" }; }
      const { error } = await sb.from("scores").insert({ board, score });
      if (error) {
        const l = store.get(PENDING) || []; l.push({ board, score }); store.set(PENDING, l);
        return { ok: false, reason: fr(error) };
      }
      return { ok: true };
    },

    // Meilleur score de chaque joueur. asc: true pour les chronos.
    async top(board, opts) {
      await ready;
      if (!sb) return { error: "Classement indisponible hors ligne.", rows: [] };
      const o = opts || {};
      const { data, error } = await sb.rpc("top_scores", { p_board: board, p_asc: !!o.asc, p_limit: o.limit || 10 });
      return error ? { error: fr(error), rows: [] } : { rows: data || [] };
    },

    // Sauvegarde : toujours en local, et en ligne si connecté.
    async save(game, data) {
      store.set("arcade-save-" + game, data);
      await ready;
      if (!sb || !user) return { ok: false };
      const { error } = await sb.from("saves")
        .upsert({ game, data, updated_at: new Date().toISOString() }, { onConflict: "user_id,game" });
      return { ok: !error };
    },

    // Chargement : version en ligne si connecté, sinon locale.
    async load(game) {
      await ready;
      if (sb && user) {
        const { data, error } = await sb.from("saves").select("data").eq("game", game).maybeSingle();
        if (!error && data) return data.data;
      }
      return store.get("arcade-save-" + game);
    },
  };
})();
