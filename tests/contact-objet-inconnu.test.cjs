/* Revue du 02/01/2027 (Sidy : « corrige juste pour que ça ne se reproduise plus ») : un portail connu qui envoie un contact sous un objet
   nouveau était écarté sans alerte (estimations de Bien'ici, formulaires des sites le 13/12, appels manqués SeLoger, CessionPME…).
   1. les formes vues depuis octobre sont lues comme les autres contacts ; 2. toute autre forme qui porte les coordonnées d'une personne part
   « à vérifier » au lieu d'être ignorée ; 3. publicités, factures et rapports restent écartés. Mails fictifs sur la forme des vrais. */
"use strict";
const assert = require("node:assert/strict"), Module = require("node:module");
const orig = Module._load;
Module._load = function (n, ...rest) { if (n.startsWith("@saltcorn/")) return {}; return orig.call(this, n, ...rest); };
const { extraire } = require("../src/lib/leads/extraire"), { traiter } = require("../src/lib/leads/traiter"), M = require("../src/lib/leads/crm/memoire");
const conf = { domaines_agence: ["agence-exemple.fr"], portails: [], routage: { personnes: [] } };
const lis = (expediteur, objet, texte) => extraire({ expediteur, objet, texte, destinataire: "contact@agence-exemple.fr" }, conf);
const nom = (r) => [r.contact.prenom, r.contact.nom].filter(Boolean).join(" ");

/* 1. formes connues */
const bi = lis("Bien'ici <no_reply@bienici.com>", "Un internaute vous a contacté depuis Bien’ici", "Bien’iciCher partenaire,\nUn internaute vous a contacté depuis Bien’ici.\nVoici son messageBonjour nous recherchons en location une maison sur Pamiers\net environ, 2 chambres minimum. Merci d\navance\nVoici ses coordonnéesPaul Durand\nTéléphone : 06 11 22 33 44\nE-mail : paul.durand@exemple.fr\nBien’ici vous remercie par avance d’accorder toute votre attention à cette\ndemande.\nUne question ? Contactez-nous : support@bienici.com");
assert.equal(bi.nature, "lead"); assert.equal(bi.contact.telephone, "+33611223344"); assert.equal(bi.contact.email, "paul.durand@exemple.fr"); assert.match(nom(bi), /^Paul Durand$/i);
assert.match(bi.message, /^Bonjour nous recherchons en location[\s\S]*avance$/);

const cp = lis("cessionpme.com <pacontact@cessionpme.com>", "CessionPME - Contact sur l'annonce référence CessionPME 320099999_61000001", "CessionPME - Contact sur l'annonce référence CessionPME 320099999_61000001\nBonjour,\nSuite à sa prise de contact concernant votre annonce :\nréférence CessionPME 320099999_61000001,\nMonsieur ou Madame Durand\nEmail : p.durand@exemple.fr [Durand<p.durand@exemple.fr>] -\nN° téléphone : +33611223344 [tel:+33611223344]\nvous envoie le message suivant :\nBonjour, Je souhaiterais avoir plus de renseignements sur ce bien visible sur\nwww.cessionpme.com. Cordialement.\nPour consulter l'historique des demandes acheteur, connectez-vous à votre espace\nde gestion.\nJe me connecte\nRappel de votre annonce\nRéférenceréférence CessionPME 320099999_61000001Type de transactionVenteTitreImmeuble lumineux à\nCondomLocalisationCondomSurface350 m²Prix de vente350 000 €DescriptionAu coeur de Condom");
assert.equal(cp.nature, "lead"); assert.equal(cp.contact.email, "p.durand@exemple.fr"); assert.equal(cp.contact.telephone, "+33611223344"); assert.match(nom(cp), /^Durand$/i);
assert.equal(cp.bien.reference, "320099999_61000001"); assert.equal(cp.bien.prix, 350000); assert.equal(cp.bien.surface, 350); assert.equal(cp.bien.ville, "Condom");
assert.match(cp.message, /^Bonjour, Je souhaiterais[\s\S]*Cordialement\.$/);
assert.equal(lis("x <p@cessionpme.com>", "CessionPME : Récapitulatif mensuel de Décembre 2026", "Bonjour,\n12 contacts reçus.\nService client : 01 40 00 00 00").nature, "non_lead");

const sl = lis("My SeLoger Pro <info@myslp.seloger.com>", "Un client potentiel a tenté de vous joindre", "Un client potentiel a tenté de vous joindre\nVoir la version en ligne\nCher partenaire,\nUn lead a tenté de vous joindre à propos d'une de vos annonces.\nAppel manqué du\ntel:++33611223344\n+33611223344\nCe contact a tenté de vous joindre aujourd’hui à 15h33\nsur votre numéro (\ntel:++33500000000\n+33500000000 ), à propos de\nvotre annonce (\n252000111 ),\npubliée sur Groupe SeLoger.\nMe connecter à mon espace pro\nDigital Classifieds France - RCS Paris 000 000 000");
assert.equal(sl.nature, "lead"); assert.equal(sl.appel_manque, true); assert.equal(sl.contact.telephone, "+33611223344"); assert.equal(sl.bien.reference_portail, "252000111"); assert.ok(!sl.bien.reference); assert.match(sl.message, /appel manqué/i);

const rm = lis("Rightmove <callemailmonitoring@rightmove.co.uk>", "Missed Call from +447700900123", "CALL DETAILS\n-----\nYou missed a telephone lead at 14:28 on Saturday, 7 November 2026 from +447700900123.\nThe call was not answered.\nplease contact your customer services team on +44 (0)1900 000 000.\nRightmove Group Limited (RMG), Firm Reference No. 400000, is an Appointed Representative");
assert.equal(rm.nature, "lead"); assert.equal(rm.appel_manque, true); assert.equal(rm.contact.telephone, "+447700900123"); assert.ok(!rm.bien.reference);
assert.equal(lis("x <a@rightmove.co.uk>", "Our festive opening times", "Call us on +44 1900 000 000").nature, "non_lead");

const pied = "\nRépondre\nMaison de village à Condom\nRéf. 19009999999\nCode de l'annonce 1200001\n160 000 €\nS'ils vous\ncontactent par chat, essayez d'y répondre.\nidealista sur votre portable ou tabletteApple\n© 2026";
const rep = lis("idealista <reply@idealista.fr>", "Réponse de Paul Durand concernant votre bien, Maison de village à Condom", "]\nidealista.fr\nVous avez de nouveaux messages en attente de votre réponse\nPaul Durand\n+34 600 11 22 33 [tel:+34600112233]\nVotre dernier\nmessage:\nBonjour,\nMalheureusement, ce bien n'est plus disponible,...\nMessages de Paul\nDurandnouveaux\nPerfecto, hablamos." + pied);
assert.equal(rep.nature, "relance", "le prospect répond à l'agence"); assert.equal(rep.contact.telephone, "+34600112233"); assert.match(nom(rep), /^Paul Durand$/i); assert.equal(rep.message, "Perfecto, hablamos."); assert.equal(rep.bien.prix, 160000);
/* même heure que « Nouveau message de… » et aucune réponse de l'agence : c'est le double du premier message, déjà transmis */
assert.equal(lis("idealista <reply@idealista.fr>", "Réponse de Paul Durand concernant votre bien, Maison de village à Condom", "]\nidealista.fr\nVous avez de nouveaux messages en attente de votre réponse\nPaul Durand\n+34 600 11 22 33 [tel:+34600112233]\nMessages de\nPaul Durandnouveaux\nBonjour" + pied).nature, "non_lead", "double");
const off = lis("idealista <reply@idealista.fr>", "Nouvelle offre de Durand pour votre bien, avec réf. : 3999, Appartement à Condom", "]\nidealista.fr\nUn nouveau message attend votre réponse\nVous avez une offre pour l'un de vos biens\nDurand\n06 11 22 33 44 [tel:+33611223344]\np.durand@exemple.fr [p.durand@exemple.fr]\nIl/Elle a effectué effectué une offre\nIl/Elle proposé un prix de: 60.000 €\nRéponse depuis idealista/tools\nAppartement à Condom\nRéf. 3999\nCode de l'annonce: 1700001\n75.000 €\n© 2026");
assert.equal(off.nature, "lead"); assert.equal(off.contact.email, "p.durand@exemple.fr"); assert.equal(off.bien.reference, "3999"); assert.equal(off.bien.prix, 75000, "prix de l'annonce, pas l'offre"); assert.match(off.message, /60\.000 €/);

/* 2. forme jamais vue, portail connu : jamais ignorée en silence */
const ga = lis("Green-Acres <service@green-acres.com>", "M. Durand – villa à Condom (220 000 €)", "Bonjour,\nM. Paul Durand vous a contactés le 19 novembre 2026 via Green-Acres au sujet de la villa à Condom, proposée à 220 000 € :\nhttps://www.green-acres.fr/fr/properties/Exemple.htm\nIl nous indique ne pas avoir eu de retour à ce jour.\nTéléphone : +44 7700 900123\nE-mail : p.durand@exemple.fr\nMerci d'avance.\nLe service\nGreen-acres.com\nParis");
assert.equal(ga.nature, "lead"); assert.equal(ga.contact.email, "p.durand@exemple.fr"); assert.equal(ga.contact.telephone, "+447700900123"); assert.ok(ga.objet_inconnu);
const loc = lis("Le service <service@green-acres.com>", "M. Durand vous a demandé la localisation de la maison (132 500 €)", "Bonjour,\nM. Durand, en copie, vous a demandé le 7 octobre la localisation de la maison (132 500 €).\nVous pouvez le joindre directement au +1 514 555-0123.\nMerci d'avance !");
assert.equal(loc.nature, "lead"); assert.equal(loc.contact.telephone, "+15145550123"); assert.ok(loc.objet_inconnu);
/* « la recontacter directement au … », reçu directement puis transféré par quelqu'un de l'agence */
const VIS = "Bonjour,\nMme Durand, en copie, vous a demandé le 8 octobre une visite du manoir à Condom, mais n'a pas eu de retour.\nPourriez-vous la recontacter directement au +49 1511 0000123 ?\nMerci d'avance !\nGreen-acres.com";
const vis = lis("Le service <service@green-acres.com>", "Demande de visite de Mme Durand - manoir à Condom", VIS);
assert.equal(vis.nature, "lead"); assert.equal(vis.contact.telephone, "+4915110000123");
const tr = lis("Agent <agent@agence-exemple.fr>", "Fwd: Demande de visite de Mme Durand - manoir à Condom", "Début du message transféré :\n\nDe: Le service <service@green-acres.com>\nDate: 14 octobre 2026 à 15:42:18 UTC+2\nÀ: agent@agence-exemple.fr\nObjet: Demande de visite de Mme Durand - manoir à Condom\n\n" + VIS);
assert.equal(tr.nature, "lead"); assert.equal(tr.contact.telephone, "+4915110000123");
/* même filet pour un expéditeur rangé « service » : le cas du 13/12 */
const svc = lis("no-reply@immo-facile.com", "Nouvelle forme du formulaire", "Une personne vous a contacté depuis votre site.\nNom : Durand\nE-mail : p.durand@exemple.fr\nTéléphone : 06 11 22 33 44");
assert.equal(svc.nature, "lead"); assert.ok(svc.objet_inconnu);

/* 3. inchangé : rien de tout cela n'est un contact */
for (const [e, o, t] of [
  ["p <p@paruvendupro.fr>", "-50 % : votre tarif est garanti", "Bonjour,\nProfitez de -50 %.\nVotre conseiller : Julie Martin, j.martin@exemple.fr, 01 40 00 00 00\nContactez-nous"],
  ["Green-Acres <info@green-acres.com>", "Récapitulatif mensuel de votre compte 1000a", "Vos contacts du mois :\np.durand@exemple.fr +33611223344\na.petit@exemple.fr +33611223355\nb.grand@exemple.fr +33611223366"],
  ["Ma Propriété <b@ma-propriete.fr>", "ma-propriete.fr : Ne répondez pas à M. Durand", "Bonjour,\nVous avez reçu samedi un message de la part de M. Durand : \"Please email me on p.durand@exemple.fr\". Ne répondez surtout pas à ce message. Il s'agit d'un SPAM, une tentative d'arnaque."],
  ["no-reply@ac3-groupe.com", "Recrutement", "Une personne vous a contacté depuis votre site.\nNom : Durand\nE-mail : p.durand@exemple.fr\nTéléphone : 06 11 22 33 44\nCV en pièce jointe"],
  ["x <a@notaires.fr>", "VENTE DURAND / PETIT", "Cher Maître,\nMon client vous a demandé la copie de l'acte.\nEtude de Me Martin, 05 61 00 00 00, e.martin@notaires.fr"],
  ["Clerc <clerc@77000.notaires.fr>", "[1025000] DURAND / PETIT", "Madame, Monsieur,\nDans le cadre du dossier en référence, vous voudrez bien me communiquer les coordonnées téléphonique et mail des vendeurs.\nEtude de Me Martin\nTel : 01 60 00 00 00\nCourriel : clerc@77000.notaires.fr"],
  ["rgpd@paruvendu.fr", "ParuVendu.fr (compte pro : X12) : 1201110000 / Durand Paul (p.durand@exemple.fr) - Transmission d’une demande d’exercice de droit - RGPD", "Vous devez répondre à cette demande d'exercice de droit directement à l'utilisateur\nBonjour,\nUn internaute vous a contacté pour l'annonce 1201110000 en date du 24/07/2019\nses coordonnées vous ont été transmises par mail\nOr en date du 27/11/2026, Durand Paul (p.durand@exemple.fr) a demandé à exercer son droit d'effacement de ses données."],
  ["x <a@seloger.com>", "Mandat potentiel auprès d'un acquéreur", "Un acquéreur a mentionné être actuellement propriétaire.\nVoir le contact\n01 40 00 00 00 (Appel non surtaxé)"],
]) assert.equal(lis(e, o, t).nature, "non_lead", o);

(async () => {
  const mail = (objet, texte) => ({ expediteur: "Le service <service@green-acres.com>", objet, texte, destinataire: "contact@agence-exemple.fr" });
  const T = "Bonjour,\nM. Paul Durand vous a contactés via Green-Acres au sujet de la villa à Condom.\nTéléphone : +44 7700 900123\nE-mail : p.durand@exemple.fr\nMerci d'avance.";
  /* personne inconnue : une personne vérifie, rien n'est écrit tout seul dans le CRM */
  const inconnu = await traiter(mail("M. Durand – villa à Condom", T), M.creer ? M.creer({}) : M({}), conf, {});
  assert.equal(inconnu.statut, "a_verifier"); assert.ok(inconnu.motifs.some((m) => /objet inconnu/.test(m)), inconnu.motifs.join(" ; "));
  /* personne déjà suivie : relance au négociateur du bien demandé. Le premier mail ne donnait qu'une adresse relais, le rappel donne la vraie :
     même téléphone, même demande → la fiche du dossier, jamais une deuxième fiche ni un deuxième projet */
  const bien = { id: "61500001", reference: "33001", type: "maison", ville: "Condom", code_postal: "32100", prix: 220000, negociateur_id: "7" };
  const fiche = (x) => ({ id: "c1", nom: "Durand", prenom: "Paul", email: "relais.1@email.green-acres.com", telephone: "+447700900123", telephones: ["+447700900123"], recherches: [{ id: "r1" }], ...x });
  const dossier = { id: 5, bien_id: "61500001", reference: "33001", contact_id: "c1", recherche_id: "r1", negociateur: "7", nom: "Paul Durand", maj_le: "2026-11-19", messages: [] };
  const passe = (contacts, t = T) => traiter(mail("M. Durand – villa à Condom", t), M.creer({ biens: [bien], contacts }), conf, { dossiers: { trouver: async () => [dossier] } });
  const connu = await passe([fiche()]);
  assert.equal(connu.extraction.nature, "relance"); assert.equal(connu.bien && connu.bien.id, "61500001"); assert.equal(connu.negociateur, "7");
  assert.equal(connu.contact.action, "mettre_a_jour", "pas de deuxième fiche"); assert.equal(connu.contact.id, "c1");
  assert.ok(!connu.actions.some((x) => ["creerContact", "creerRecherche"].includes(x.op)), connu.actions.map((x) => x.op).join(","));
  /* règle du client : l'adresse connue du CRM l'emporte */
  const parMail = await passe([fiche(), fiche({ id: "c2", email: "p.durand@exemple.fr", telephone: "", telephones: [] })]);
  assert.equal(parMail.contact.id, "c2");
  /* autre téléphone et autre adresse que la fiche du dossier : on ne mélange pas deux personnes */
  const autre = await passe([fiche({ telephone: "+447700900999", telephones: ["+447700900999"] })]);
  assert.equal(autre.contact.action, "creer");
  console.log("contact sous un objet inconnu : OK");
})().catch((e) => { console.error(e); process.exitCode = 1; });
