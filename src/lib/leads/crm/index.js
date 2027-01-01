/* Choix de l'adaptateur CRM d'un client. Tous exposent la même interface :
   bienParId, biensParReference, biensParCriteres, contactsParEmail, contactsParTelephone,
   creerContact, majContact, lierBien, ajouterConsentement, tester.
   Immofacile avec des réglages « apimo » : les deux logiciels ensemble (deux.js). Sans ces réglages, rien ne change. */
"use strict";
const ADAPTATEURS = { immofacile: require("./immofacile"), salesforce: require("./salesforce"), memoire: require("./memoire") };
const { ombre } = require("./ombre");
/* sans la copie en base (bloc utilisé seul) : une copie en mémoire, partagée dans ce processus */
const MEMOIRES = new Map();
const enMemoire = (cfg) => { const k = JSON.stringify([cfg.site_id, cfg.apimo.agences]); if (!MEMOIRES.has(k)) MEMOIRES.set(k, require("./apimo").magasinMemoire()); return MEMOIRES.get(k); };
const creerCrm = (type, cfg = {}, { mode = "ombre" } = {}) => {
  const A = ADAPTATEURS[type];
  if (!A) throw Object.assign(new Error(`CRM inconnu : ${type} (disponibles : ${Object.keys(ADAPTATEURS).join(", ")})`), { permanent: true });
  const c = { ...cfg, lectureSeule: mode !== "reel" };
  let crm = A.creer(c);
  if (type === "immofacile" && cfg.apimo && cfg.apimo.actif !== false && Object.keys(cfg.apimo.agences || {}).length) {
    const Apimo = require("./apimo"), magasin = cfg.magasin || enMemoire(cfg);
    crm = require("./deux").creer({ immo: crm, apimo: Apimo.creer({ ...c, magasin }), reglages: cfg.apimo, magasin, maintenant: cfg.maintenant });
  }
  return mode === "reel" ? crm : ombre(crm);
};
module.exports = { creerCrm, ADAPTATEURS };
