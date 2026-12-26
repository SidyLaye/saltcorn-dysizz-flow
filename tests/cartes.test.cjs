"use strict";
/* Photos décrites (Sidy, 26/12) : l'IA trie, le texte est toujours une phrase de la description Immofacile, sous la bonne photo */
const assert = require("node:assert/strict");
const C = require("../src/lib/leads/cartes"), B = require("../src/lib/leads/bot");
const P = Array.from({ length: 25 }, (_, i) => `https://x.fr/${i + 1}.jpg`);
const bien = (fr, en, photos = P) => ({ id: 1, photos, annonce: { criteres: [], pieces: [], descriptions: [{ langue: "fr", titre: "Maison au calme", texte: fr }, ...(en ? [{ langue: "en", titre: "", texte: en }] : [])] } });
const tri = (...sujets) => ({ sujets: sujets.map((sujet, i) => ({ image: P[i + 1], sujet })) });
const D = (b, t, l = "fr") => C.photosDecrites(b, t, l);

const FR = "Maison au calme. La cuisine équipée ouvre sur la terrasse. Quatre chambres à l'étage. Une salle d'eau récente. Le jardin est clos. Honoraires de 5 % pour la cuisine.";
const b = bien(FR, "The kitchen opens onto the terrace. Four bedrooms upstairs.");
/* 4, 3, 2, 1 photos (la principale en plus), dans l'ordre des photos, un sujet et une phrase différents par photo */
assert.deepEqual(D(b, tri("chambre", "cuisine", "jardin", "bain")), [{ image: P[1], texte: "Quatre chambres à l'étage." }, { image: P[2], texte: "La cuisine équipée ouvre sur la terrasse." }, { image: P[3], texte: "Le jardin est clos." }]);
assert.equal(D(b, tri("chambre", "cuisine")).length, 2); assert.equal(D(b, tri("chambre", "chambre")).length, 1, "un seul par sujet"); assert.deepEqual(D(b, tri("piscine")), [], "sujet absent du texte : pas de photo");
assert.deepEqual(D(b, tri("cuisine", "terrasse")).length, 1, "une même phrase ne sert pas deux fois");
assert.deepEqual(D(b, tri("cuisine", "chambre"), "en").map((x) => x.texte), ["The kitchen opens onto the terrace.", "Four bedrooms upstairs."]);
assert.deepEqual(D(bien(FR), tri("cuisine"), "en"), [], "pas de description anglaise : jamais de texte français");
/* une phrase déjà prise est cédée quand l'autre photo n'en a pas d'autre */
assert.deepEqual(D(bien("Le séjour touche la cuisine. Un séjour avec poêle."), tri("sejour", "cuisine")).map((x) => x.texte), ["Un séjour avec poêle.", "Le séjour touche la cuisine."]);
/* jamais une phrase qui nie ou projette, ni prix, agence ou contact, ni plus de 160 caractères */
for (const t of ["Maison sans garage ni voisin.", "Surface de 90 m² hors dépendances.", "Possibilité de créer un garage.", "La création d'un grand garage.", "Garage : frais à prévoir.", "Garage à 9 000 €.", "Contactez l'agence pour le garage."]) assert.deepEqual(D(bien(t), tri("dependance")), [], t);
/* phrase longue : extrait exact, coupé à une virgule, « … » à la coupure ; parenthèse coupée : refusé */
const longue = "Au rez-de-chaussée se trouvent une entrée avec placards, un bureau donnant sur la rue, un couloir qui dessert les pièces, une cuisine aménagée de 14 m², un cellier, puis un escalier de bois menant au palier";
const [x] = D(bien(longue + "."), tri("cuisine")); assert.ok(x.texte.length <= 160); assert.ok(longue.includes(x.texte.replace(/^… | …$/g, "")) && /cuisine/.test(x.texte), x.texte);
assert.ok(C.phrases(bien(longue.replace("placards,", "placards (chêne,").replace("rue,", "rue),")), "fr").every((p) => p.split("(").length === p.split(")").length));
/* la réponse de l'IA : incertain, inconnu, hors liste ou en double = pas montré ; aucun texte de l'IA gardé */
const t = C.lireTri(b, { photos: [{ photo: 1, sujet: "chambre", certain: true, texte: "Superbe !" }, { photo: 2, sujet: "cuisine", certain: false }, { photo: 3, sujet: "licorne", certain: true }, { photo: 99, sujet: "bain", certain: true }, { photo: 1, sujet: "bain", certain: true }] });
assert.deepEqual(t.sujets, [{ image: P[1], sujet: "chambre" }]); assert.equal(C.lireTri(b, "n'importe quoi"), null); assert.equal(C.lireTri(b, { photos: [] }), null);
assert.equal(C.photosATrier(b).length, 20); assert.equal(C.demandeTri(C.photosATrier(b)).filter((y) => y.type === "image").length, 20);
/* tri gardé tant que les photos ne changent pas ; phrases reprises dans la description du moment */
const avec = { ...b, cartes: t }; assert.equal(B.cartesPourBot(avec).photos_decrites.fr.length, 1);
assert.equal(B.cartesPourBot({ ...bien(FR.replace("Quatre", "Cinq")), cartes: t }).photos_decrites.fr[0].texte, "Cinq chambres à l'étage.");
assert.deepEqual(B.cartesPourBot({ ...avec, photos: P.slice(3) }), {}); assert.deepEqual(B.cartesPourBot({ ...b, cartes: { empreinte: "x", fr: { cartes: [] } } }), {}, "anciens textes de l'IA ignorés");
console.log("photos décrites (triées par l'IA, phrases de la description) OK");
