/* Revue du 02/01/2027 : « Une nouvelle demande d'estimation dans votre secteur ! » (Bien'ici) et « Un utilisateur de Superimmo.com veut vous contacter »
   étaient écartés comme non-leads alors qu'ils portent une personne à rappeler. Mêmes règles que les autres demandes d'estimation (Maisons & Appartements,
   Jestimo). Mails fictifs, construits sur la forme des vrais (aucune donnée réelle). */
"use strict";
const assert = require("node:assert/strict"), Module = require("node:module");
const orig = Module._load;
Module._load = function (n, ...rest) { if (n.startsWith("@saltcorn/")) return {}; return orig.call(this, n, ...rest); };
const { extraire } = require("../src/lib/leads/extraire");
const conf = { domaines_agence: ["agence-exemple.fr"], portails: [], routage: { personnes: [] } };
const lis = (expediteur, objet, texte) => extraire({ expediteur, objet, texte, destinataire: "contact@agence-exemple.fr" }, conf);
const OBJET = "Une nouvelle demande d’estimation dans votre secteur !";
const corps = (personne, projet, bien) => ["Cher partenaire,", "", "Bien’ici a le plaisir de vous transmettre une demande d’estimation pour un bien", "situé dans votre secteur.", "",
  "Nous vous remercions par avance d’accorder la plus grande attention à cette", "demande.", "", "", personne, "Projet : " + projet, bien, "", "",
  "Évaluation réalisée par Bien’ici en fonction des critères fournisÉvaluation, à", "titre indicatif, à affiner avec le propriétaire : 222 820 € soit 1 238 €/m²",
  "Fourchette basse : 208 660 € soit 1 159 €/m²Fourchette haute : 236 970 € soit 1", "317 €/m²", "Nous vous souhaitons de belles transactions avec Bien’ici.", "", "L’équipe Bien’ici", "",
  "Une question ? Contactez-nous : clients@bienici.com"].join("\n");

/* un vendeur : nom, e-mail, téléphone, projet, bien à estimer */
const v = lis("Bien’ici <notification@bienici.com>", OBJET, corps("Voici les coordonnées du prospectClaire MARTINTéléphone : 06 11 22 33 44\nE-mail : claire.martin@exemple.fr", "vendre d’ici 6 mois",
  "Les détails du bien à estimerMaison 6 pièces et plus, 180 m²Les Hauts Bas\n12200 Villefranche-de-Rouergue * Terrain de 2000 m²\n * Maison sur 2 niveaux"));
assert.equal(v.portail, "bienici"); assert.equal(v.nature, "estimation");
assert.equal(v.contact.email, "claire.martin@exemple.fr"); assert.equal(v.contact.telephone, "+33611223344");
assert.match([v.contact.prenom, v.contact.nom].join(" "), /^Claire Martin$/i);
assert.equal(v.bien.type, "maison"); assert.equal(v.bien.surface, 180); assert.equal(v.bien.pieces, 6);
assert.equal(v.bien.code_postal, "12200"); assert.equal(v.bien.ville, "Villefranche-de-Rouergue");
assert.match(v.message, /vendre d’ici 6 mois/);
/* l'évaluation de Bien'ici n'est pas le prix d'un de nos biens : elle ferait retrouver un bien qui n'est pas le sien */
assert.ok(!v.bien.prix, "pas de prix tiré de l’évaluation : " + v.bien.prix); assert.ok(!v.bien.reference);

/* nom sur sa ligne, sans téléphone, adresse coupée par un retour à la ligne avant la commune */
const a = lis("Bien’ici <notification@bienici.com>", OBJET, corps("Voici les coordonnées du prospect\nPaul Durand\nE-mail : paul.durand@exemple.fr", "connaître la valeur du bien pour l’acheter",
  "Les détails du bien à estimerMaison 4 pièces, 70 m²4805 Route du Causse 46330\nCénevières * Terrain de 7000 m²"));
assert.equal(a.nature, "estimation"); assert.equal(a.contact.email, "paul.durand@exemple.fr"); assert.match([a.contact.prenom, a.contact.nom].join(" "), /^Paul Durand$/i);
assert.equal(a.bien.code_postal, "46330"); assert.equal(a.bien.ville, "Cénevières"); assert.equal(a.bien.surface, 70); assert.ok(!a.bien.prix);

/* inchangé : rapport d'activité écarté, contact et appel manqué traités */
assert.equal(lis("x <n@bienici.com>", "Rapport d’activité hebdomadaire du lundi 21 décembre 2026", "Bonjour").nature, "non_lead");
assert.equal(lis("x <n@bienici.com>", "Contact prospect-acquéreur pour votre annonce 32314 à LACANAU", "Bonjour").nature, "lead");
assert.equal(lis("x <n@bienici.com>", "Un prospect-acquéreur a tenté de vous contacter par téléphone. Rappelez-le au 06 11 22 33 44 !", "Bonjour").nature, "lead");

/* Superimmo : une personne qui écrit à l'agence sans annonce */
const s = lis("Superimmo <contact@contact.superimmopro.com>", "Un utilisateur de Superimmo.com veut vous contacter",
  ["Bonjour,", "Un internaute veut vous contacter.", "Ce contact vous est proposé par Superimmo.com.", "COORDONNÉES DU CONTACT", "", "Nom :", "DURAND Anne", "", "Email :", "anne.durand@exemple.fr", "", "Téléphone :", "06 11 22 33 44", "",
    "Message :", "Bonjour, je cherche à louer ou acheter un bien.", "Ce contact vous est proposé par Superimmo.com."].join("\n"));
assert.equal(s.nature, "lead"); assert.equal(s.contact.email, "anne.durand@exemple.fr"); assert.equal(s.contact.telephone, "+33611223344");
assert.equal(lis("x <c@contact.superimmopro.com>", "Votre facture Superimmo", "Bonjour").nature, "non_lead");
console.log("estimation Bien'ici et contact Superimmo : OK");
