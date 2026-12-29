/* Liaison : un autre outil de la maison (tableau de pilotage…) lit des données de l'application.
     GET /dzf/liaison/<sujet>?…        en-tête « Authorization: Bearer <jeton> » (secret LIAISON_JETON : environnement ou coffre)
   Une seule porte, en lecture seule. Une nouvelle demande = un sujet de plus dans SUJETS (paramètres, requête, champs rendus) :
   rien d'autre à ouvrir, ni compte, ni accès à la base.
   Le détail d'une demande ne passe jamais ici : l'autre outil ouvre à la personne les écrans de l'application, limités à son périmètre (« entree »).
   Réponse : { contrat, sujet, lu_le, donnees }. « contrat » change seulement si un champ existant change de sens ou disparaît. */
"use strict";
const CONTRAT = 1;
const SECRET = "LIAISON_JETON";
const PAR_MINUTE = 240;
const JOUR = 864e5;

const erreur = (statut, message) => Object.assign(new Error(message), { statut });
const entier = (x) => { const n = Number(x); return x !== null && x !== undefined && x !== "" && Number.isSafeInteger(n) && n > 0 ? n : null; };
const entiers = (x, nom) => {
  const l = String(x).split(",").map((s) => s.trim()).filter(Boolean), n = l.map(entier);
  if (!n.length || n.length > 2000 || n.some((v) => !v)) throw erreur(400, `« ${nom} » : numéros séparés par des virgules`);
  return n;
};
const date = (x, nom) => { const d = new Date(String(x)); if (!/^\d{4}-\d{2}-\d{2}/.test(String(x)) || isNaN(d)) throw erreur(400, `« ${nom} » : date AAAA-MM-JJ`); return d; };
const propre = (x, max) => { const s = String(x == null ? "" : x).replace(/\s+/g, " ").trim().slice(0, max); return s || null; };

/* Leads comptés : ceux de la page des statistiques, envoyés à un négociateur (statut « pret »).
   Agence : l'identifiant du CRM quand c'est une agence connue, sinon celle que montre la page des statistiques, retrouvée par son nom ou son enseigne. */
const CLE = (c) => `upper(btrim(regexp_replace(${c}, '\\s+', ' ', 'g')))`;
const LEADS = (S) => `select v.lead, v.recu, v.nego, v.origine, v.canal, v.bien, v.bien_ref, v.type_bien, v.ville, v.customer_id, coalesce(
      (select a.agency_id from "${S}".agence a where a.agency_id = v.agence limit 1),
      (select a.agency_id from "${S}".agence a where a.agency_id is not null and ${CLE("v.agence_stat")} <> '' and ${CLE("v.agence_stat")} in (${CLE("a.nom")}, ${CLE("a.enseigne")}) order by a.id desc limit 1)) as agence_id
    from "${S}".vue_lead v where v.stat and v.statut = 'pret' and v.lead is not null and v.recu is not null`;
/* une source qui est une adresse e-mail (demande écrite directement à une boîte) n'est jamais donnée : son canal à la place */
const sourceDe = (x) => [x.origine, x.canal].map((s) => propre(s, 80)).find((s) => s && !/@/.test(s)) || null;
const resume = (x) => ({ id: Number(x.lead), recu: new Date(x.recu).toISOString(), agence_id: entier(x.agence_id), nego_id: entier(x.nego), source: sourceDe(x), bien: entier(x.bien),
  reference: propre(x.bien_ref, 60), type: propre(x.type_bien, 60), ville: propre(x.ville, 120), contact: entier(x.customer_id) });

/* « tout=1 », ou « agences=1,2 » et / ou « negos=3 » (les deux : il faut les deux) ; vide ou illisible : refusé, jamais « tout » */
const portee = (q) => {
  if (String(q.tout || "") === "1") return { tout: true };
  const par = Object.fromEntries(["agences", "negos"].filter((k) => q[k] != null).map((k) => [k, entiers(q[k], k)]));
  if (!Object.keys(par).length) throw erreur(400, "périmètre manquant : tout=1, agences=… ou negos=…");
  return { par };
};

const SUJETS = {
  /* leads d'une période : de quoi compter et relier, aucun nom ni coordonnée ; « contact » est le numéro de la fiche dans le CRM */
  leads: async ({ q, lire, S }) => {
    const depuis = q.depuis ? date(q.depuis, "depuis") : new Date(Date.now() - 3 * JOUR), jusqua = q.jusqua ? date(q.jusqua, "jusqua") : null;
    const l = await lire(`${LEADS(S)} and v.recu >= $1 ${jusqua ? "and v.recu < $2" : ""} order by v.recu, v.lead`, jusqua ? [depuis, jusqua] : [depuis]);
    return l.map(resume);
  },
  /* ouvrir les écrans de l'application à une personne de l'autre outil, limités à son périmètre : rend l'adresse à ouvrir dans la minute.
     Le module d'écrans (dysizz-ui, src/espace.js) signe l'adresse et applique la limite */
  entree: async ({ q }) => {
    const p = portee(q), ecrans = globalThis[Symbol.for("dysizz-ui.espace")];
    if (!ecrans) throw erreur(503, "module d'écrans absent");
    try { return { adresse: (await ecrans.ouvrir({ portee: p, profil: propre(q.profil, 30), nom: propre(q.nom, 80) })).adresse }; } catch (e) { throw [400, 503].includes(e.code) ? erreur(e.code, e.message) : e; }
  },
};

const repondre = (res, statut, corps) => { res.status(statut); res.setHeader("Cache-Control", "no-store"); res.json(corps); };
const adresse = (req) => String(req.ip || (req.socket && req.socket.remoteAddress) || "").replace(/^::ffff:/, "");

/* débit par adresse, en mémoire : rien n'est écrit en base pour une simple lecture */
const COMPTE = new Map();
const tropVite = (cle, t = Date.now()) => {
  const m = Math.floor(t / 60e3), c = COMPTE.get(cle);
  if (COMPTE.size > 2000) COMPTE.clear();
  if (!c || c.m !== m) { COMPTE.set(cle, { m, n: 1 }); return false; }
  return ++c.n > PAR_MINUTE;
};

const traiter = async (req, res) => {
  try {
    if (tropVite(adresse(req))) { res.setHeader("Retry-After", "60"); return repondre(res, 429, { erreur: "trop de requêtes" }); }
    const recu = String((req.headers || {}).authorization || "").replace(/^Bearer\s+/i, "");
    if (!recu || !(await require("./api").secretEgal(SECRET, recu))) return repondre(res, 401, { erreur: "jeton invalide" });
    const nom = String((req.params && req.params.sujet) || "");
    if (!Object.hasOwn(SUJETS, nom)) return repondre(res, 404, { erreur: "sujet inconnu", sujets: Object.keys(SUJETS) });
    const db = require("@saltcorn/data/db"), S = String(db.getTenantSchema()).replace(/"/g, "");
    const donnees = await SUJETS[nom]({ q: req.query || {}, S, lire: async (sql, p) => (await db.query(sql, p)).rows });
    return repondre(res, 200, { contrat: CONTRAT, sujet: nom, lu_le: new Date().toISOString(), donnees });
  } catch (e) {
    if (e && e.statut) return repondre(res, e.statut, { erreur: e.message });
    console.error("liaison :", e && e.message);
    return repondre(res, 500, { erreur: "erreur interne" });
  }
};

module.exports = { traiter, SUJETS, CONTRAT, sourceDe, tropVite };
