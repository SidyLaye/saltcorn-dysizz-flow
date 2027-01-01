/* Second passage d'un même mail (reprise). Le dossier garde le bien demandé même quand le lien a raté dans le CRM : sans
   cette mémoire, le lien n'était plus jamais redemandé. Même chose pour une recherche partie sans réponse (elle existe
   peut-être) et pour une ligne d'historique déjà écrite. Gardé avec l'exécution tant que l'écriture n'a pas abouti. */
"use strict";
const avant = (execution) => {
  const ex = execution || {}, p = ex.passage || {}, de = (op) => (ex.resultats || []).find((x) => x && x.op === op) || {};
  const lien = de("lierBien"), recherche = de("creerRecherche");
  return {
    relier: lien.op ? !lien.fait : !!p.relier, // raté, ou prévu sans être écrit (lead d'abord « à vérifier »)
    recherche_perdue: recherche.fait ? false : /résultat d'écriture inconnu/i.test(recherche.erreur || "") || !!p.recherche_perdue,
    action_faite: de("ajouterAction").fait === true || !!p.action_faite,
  };
};
const duLead = (row) => { let d = row && row.dossier; try { if (typeof d === "string") d = JSON.parse(d); } catch (e) { d = null; } return avant(d && d.execution); };
/* La recherche du CRM qui porte déjà cette conversation : même texte, ou son début si un message est arrivé depuis
   (la première ligne, « Conversation — n message(s) », change). */
const rechercheDeja = (recherches, comment) => {
  const corps = (t) => { const s = String(t || ""), i = s.indexOf("\n"); return i < 0 ? "" : s.slice(i).replace(/\s+/g, " ").trim(); };
  const voulu = corps(comment);
  return (voulu && (recherches || []).find((x) => x && x.id != null && corps(x.comment) && voulu.startsWith(corps(x.comment)))) || null;
};
module.exports = { avant, duLead, rechercheDeja };
