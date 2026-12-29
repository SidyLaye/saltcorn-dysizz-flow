/* Le message du client dans les demandes des sites d'agence (AC3), en français et en anglais, dans les deux mises en page.
   29/12 : « Message du client : » était coupé en deux avant « client : », et le message des demandes françaises était perdu.
   Données fictives. */
"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const { extraire } = require("../src/lib/leads/extraire");
const { CONF } = require("./fixtures-leads.cjs");

const TEXTE = "Bonjour, je voudrais visiter cette maison.\nEst-elle libre en janvier ?";
const lire = (corps, anglais) => extraire({ expediteur: "<no-reply@ac3-groupe.com>", destinataire: "info@agence-exemple.fr",
  objet: anglais ? "Request to AGENCE EXEMPLE" : "Demande auprès de AGENCE EXEMPLE", texte: corps }, CONF);
const tete = (anglais) => (anglais ? "Request to AGENCE EXEMPLE\nNego : AGENCE EXEMPLE CAHORS\nCustomer : Durand - Célia - 0652723071 - celia.d@example.org"
  : "Demande auprès de AGENCE EXEMPLE\nNego : AGENCE EXEMPLE CAHORS\nClient : Durand - Célia - 0652723071 - celia.d@example.org");
const pied = "[Nous contacter] mardi 03 novembre 2026 [Flux RSS des biens immobiliers à vendre/louer]\nDe: Célia Durand - celia.d@example.org";
/* mise en page 1 : le message, puis le bien */
const page1 = (message, anglais) => `${tete(anglais)}\n${anglais ? "Customer message" : "Message du client"} :\n${message}${message ? "\n" : ""}${anglais ? "Properties" : "Biens"} Maison de village 5 pièce(s) 110.5 m2 (${anglais ? "reference" : "reference"} : 90591)\n${pied}`;
/* mise en page 2 : le bien collé au titre, la date, puis « -> message », puis le bien une seconde fois */
const page2 = (message, anglais) => { const b = anglais ? "Properties" : "Biens"; return `${tete(anglais)}\n${anglais ? "Customer message" : "Message du client"} :${b}\nMaison 4 pièces (référence : 90591)\n3/11/2026\n-> ${message}\n${b}\nMaison 4 pièces (référence : 90591)\n${pied}`; };

for (const anglais of [false, true]) for (const [nom, page] of [["message puis bien", page1], ["bien puis message", page2]]) {
  const langue = anglais ? "anglais" : "français";
  test(`${langue}, ${nom} : le message est lu en entier, et lui seul`, () => {
    const r = lire(page(TEXTE, anglais), anglais);
    assert.equal(r.message, TEXTE);
    assert.equal(r.bien.reference, "90591");
    assert.equal(r.contact.nom, "Durand"); assert.equal(r.contact.prenom, "Célia");
    assert.equal(r.contact.email, "celia.d@example.org");
  });
  test(`${langue}, ${nom} : un client qui n'a rien écrit donne un message vide, jamais le titre du bien`, () => {
    assert.equal(lire(page("", anglais), anglais).message, "");
  });
  test(`${langue}, ${nom} : la fin du message n'est pas coupée par « Bien à vous » ou un téléphone`, () => {
    const long = "Bonjour,\nBien que je sois loin, je peux venir.\nTéléphone : le soir seulement\nBien à vous,\nCélia";
    assert.equal(lire(page(long, anglais), anglais).message, long);
  });
}
test("« Client : » collé derrière une autre rubrique est toujours séparé", () => {
  const r = extraire({ expediteur: "<no-reply@ac3-groupe.com>", destinataire: "info@agence-exemple.fr", objet: "Demande auprès de AGENCE EXEMPLE",
    texte: `Demande auprès de AGENCE EXEMPLE Nego : AGENCE EXEMPLE CAHORS Client : Durand - Célia Email: celia.d@example.org Téléphone : 0652723071 Message du client : Bonjour, visite possible ?\nBiens Maison (reference : 90591)` }, CONF);
  assert.equal(r.contact.nom, "Durand"); assert.equal(r.contact.telephone.replace(/\D/g, "").slice(-9), "652723071");
  assert.equal(r.message, "Bonjour, visite possible ?");
});
