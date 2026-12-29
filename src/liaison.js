/* Liaison : un autre outil de la maison (tableau de pilotage…) lit des données de l'application.
     GET /dzf/liaison/<sujet>?…        en-tête « Authorization: Bearer <jeton> » (secret LIAISON_JETON : environnement ou coffre)
   Une seule porte, en lecture seule. Une nouvelle demande = un sujet de plus dans SUJETS (paramètres, requête, champs rendus) :
   rien d'autre à ouvrir, ni compte, ni accès à la base.
   Le demandeur dit de qui il s'agit : « tout », ou les agences / négociateurs de la personne. Ce qui est hors de ce périmètre
   répond 404, comme ce qui n'existe pas ; sans périmètre, 400.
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

/* lien public de l'annonce, seulement quand le mail du portail le donne tel quel (pas les adresses de suivi, qui compteraient un clic) */
const ANNONCES = /^https:\/\/(?:www\.leboncoin\.fr\/(?:ad|vi)\/[^\s"'<>]+|www\.rightmove\.co\.uk\/properties\/\d+|www\.idealista\.fr\/\d+|www\.bienici\.com\/annonce\/[^\s"'<>]+|www\.seloger\.com\/annonces\/[^\s"'<>]+)/i;
const annonceDe = (html) => {
  for (const m of String(html || "").matchAll(/href\s*=\s*["']([^"']+)["']/gi)) {
    const u = m[1].replace(/&amp;/gi, "&").trim(), t = ANNONCES.exec(u);
    if (t) return t[0].split(/[?#]/)[0];
  }
  return null;
};
/* texte du mail lisible : lignes vides et marges du HTML retirées */
const texteDe = (t) => String(t || "").replace(/\r/g, "").replace(/[\u200b-\u200f\u00ad\ufeff\u034f]/g, "").split("\n").map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 12000);

/* « tout=1 », ou « agences=1,2 » et / ou « negos=3 » (les deux : il faut les deux) */
const perimetre = (q) => {
  if (String(q.tout || "") === "1") return () => true;
  if (q.agences == null && q.negos == null) throw erreur(400, "périmètre manquant : tout=1, agences=… ou negos=…");
  const agences = q.agences == null ? null : entiers(q.agences, "agences"), negos = q.negos == null ? null : entiers(q.negos, "negos");
  return (x) => (!agences || agences.includes(x.agence_id)) && (!negos || negos.includes(x.nego_id));
};

const SUJETS = {
  /* leads d'une période : de quoi compter et relier, aucun nom ni coordonnée ; « contact » est le numéro de la fiche dans le CRM */
  leads: async ({ q, lire, S }) => {
    const depuis = q.depuis ? date(q.depuis, "depuis") : new Date(Date.now() - 3 * JOUR), jusqua = q.jusqua ? date(q.jusqua, "jusqua") : null;
    const l = await lire(`${LEADS(S)} and v.recu >= $1 ${jusqua ? "and v.recu < $2" : ""} order by v.recu, v.lead`, jusqua ? [depuis, jusqua] : [depuis]);
    return l.map(resume);
  },
  /* un lead en détail, seulement dans le périmètre donné ; à qui il a été envoyé n'est pas donné */
  lead: async ({ q, lire, S }) => {
    const id = entier(q.id), dedans = perimetre(q);
    if (!id) throw erreur(400, "« id » : numéro du lead");
    const [x] = await lire(`${LEADS(S)} and v.lead = $1`, [id]);
    if (!x || !dedans(resume(x))) throw erreur(404, "introuvable");
    const [v] = await lire(`select v.nom, v.mel, v.tel, v.msg, v.bien_ref, v.type_bien, v.ville, v.cp, v.prix, v.surface, v.pieces, v.photo, v.agence_nom, v.nego_nom, m.objet, m.corps_texte, m.corps_html
      from "${S}".vue_lead v left join "${S}".ld_mails m on m.id = v.email_brut where v.lead = $1 limit 1`, [id]);
    const nombre = (n) => (n == null || n === "" || !Number.isFinite(Number(n)) || Number(n) <= 0 ? null : Number(n));
    return { ...resume(x), agence: propre(v.agence_nom, 120), negociateur: propre(v.nego_nom, 120),
      personne: { nom: propre(v.nom, 160), email: propre(v.mel, 200), telephone: propre(v.tel, 60) },
      annonce: { reference: propre(v.bien_ref, 60), type: propre(v.type_bien, 60), ville: propre(v.ville, 120), code_postal: propre(v.cp, 12), prix: nombre(v.prix), surface: nombre(v.surface), pieces: nombre(v.pieces),
        photo: /^https:\/\//.test(String(v.photo || "")) ? String(v.photo).slice(0, 500) : null, lien: annonceDe(v.corps_html) },
      message: texteDe(v.msg) || null, mail: { objet: propre(v.objet, 300), texte: texteDe(v.corps_texte) || null } };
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

module.exports = { traiter, SUJETS, CONTRAT, annonceDe, texteDe, sourceDe, tropVite };
