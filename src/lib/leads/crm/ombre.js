/* Mode ombre : les lectures passent, les écritures sont seulement notées. */
"use strict";
const ECRITURES = ["creerContact", "majContact", "lierBien", "ajouterConsentement", "creerRecherche", "majRecherche", "ajouterAction", "couleurContact"];
const ombre = (crm) => {
  const notees = [];
  const o = { ...crm, nom: crm.nom + " (ombre)", ombre: true, notees };
  for (const k of ECRITURES) o[k] = async (...args) => { notees.push({ op: k, args: args.map((a) => (a && a.preuves ? { ...a, preuves: a.preuves.map((p) => p.nom) } : a)) }); return { id: k === "creerContact" ? "ombre-" + notees.length : args[0], ombre: true }; };
  /* deux logiciels : la vue d'un lead ne doit pas rendre les vraies écritures */
  if (crm.pourBien) o.pourBien = (...a) => { const v = crm.pourBien(...a), vue = { ...v.crm }; for (const k of ECRITURES) vue[k] = o[k]; return { ...v, crm: vue }; };
  if (crm.surImmofacile) o.surImmofacile = async (fn) => ombre(await crm.surImmofacile(fn));
  return o;
};
module.exports = { ombre, ECRITURES };
