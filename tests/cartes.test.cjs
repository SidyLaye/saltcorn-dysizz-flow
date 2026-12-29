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
/* phrases réelles du bien 60476835 (essai du 26/12) : la phrase dont le sujet est le premier propos, jamais une suite de la phrase d'avant ni le local technique */
const VRAI = "Elle est composée d'une maison principale, d'un gîte indépendant, d'une grange et de diverses dépendances (four à pain, caves, local technique pour la piscine...). Une belle terrasse ombragée par un généreux figuier permet d'admirer la vue. On accède à la maison principale directement dans le séjour doté d'un insert performant. Du séjour, un escalier mène au premier étage. On y accède par un joli porche- terrasse en pierre. On entre alors dans un séjour-cuisine de 30 m² environ. Une piscine naturelle avec vue sur la campagne environnante permet de se détendre.";
const VRAI_EN = "It comprises a main house, a separate gîte, a barn, and various outbuildings (cellars, pool equipment room, etc.). A lovely terrace shaded by a generous fig tree offers a perfect vantage point to admire the view. The main house is accessed directly into the living room, which features a built-in fireplace. From the living room, a staircase leads to the first floor. Access is via a charming stone porch/terrace. A natural swimming pool with views of the surrounding countryside provides a relaxing space.";
assert.deepEqual(D(bien(VRAI, VRAI_EN), tri("terrasse", "piscine", "sejour")).map((x) => x.texte.split(" ").slice(0, 4).join(" ")), ["Une belle terrasse ombragée", "Une piscine naturelle avec", "On accède à la"]);
assert.deepEqual(D(bien(VRAI, VRAI_EN), tri("terrasse", "piscine", "sejour"), "en").map((x) => x.texte.split(" ").slice(0, 4).join(" ")), ["A lovely terrace shaded", "A natural swimming pool", "The main house is"]);
assert.deepEqual(D(bien("Les pièces ouvrent sur un salon de jardin et une cuisine d'été."), tri("sejour")), [], "le salon de jardin n'est pas le séjour");
assert.deepEqual(D(bien("Grange aménagée avec une cuisine d'été. La maison du haut offre, au premier niveau, une cuisine équipée."), tri("cuisine")).map((x) => x.texte), ["La maison du haut offre, au premier niveau, une cuisine équipée."]);
assert.deepEqual(D(bien("PROPRIÉTÉ AVEC PISCINE ET VERGER. La maison dispose aussi d'une belle piscine chauffée."), tri("piscine")).map((x) => x.texte), ["La maison dispose aussi d'une belle piscine chauffée."]);
assert.deepEqual(D(bien("Il bénéficie également d'un agréable jardin clos et arboré. Au rez-de-jardin, une première pièce de réception bénéficie d'une grande baie ouvrant sur le jardin."), tri("jardin")).map((x) => x.texte), ["Il bénéficie également d'un agréable jardin clos et arboré."]);
assert.deepEqual(D(bien("Chauffage : pompe à chaleur dans le salon. Salon à réinventer : laissez libre cours à vos envies. La maison se compose, au rez-de-chaussée, d'une belle pièce de vie lumineuse."), tri("sejour")).map((x) => x.texte), ["La maison se compose, au rez-de-chaussée, d'une belle pièce de vie lumineuse."]);
assert.deepEqual(D(bien("Caves et local technique pour la piscine."), tri("piscine")), [], "le local technique n'est pas la piscine");
for (const t of ["Maison sans garage ni voisin.", "Surface de 90 m² hors dépendances.", "Possibilité de créer un garage.", "La création d'un grand garage.", "Garage : frais à prévoir.", "Garage à 9 000 €.", "Contactez l'agence pour le garage."]) assert.deepEqual(D(bien(t), tri("dependance")), [], t);
/* phrase longue : extrait exact, coupé à une virgule, « … » à la coupure ; parenthèse coupée : refusé */
const longue = "Au rez-de-chaussée se trouvent une entrée avec placards, un bureau donnant sur la rue, un couloir qui dessert les pièces, une cuisine aménagée de 14 m², un cellier, puis un escalier de bois menant au palier";
const [x] = D(bien(longue + "."), tri("cuisine")); assert.ok(x.texte.length <= 160); assert.ok(longue.includes(x.texte.replace(/^… | …$/g, "")) && /cuisine/.test(x.texte), x.texte); assert.ok(!x.texte.startsWith("…"), x.texte);
assert.ok(C.phrases(bien(longue.replace("placards,", "placards (chêne,").replace("rue,", "rue),")), "fr").every((p) => p.split("(").length === p.split(")").length));
/* suite d'une phrase trop longue (Sidy, 29/12 : « Phrase parfois coupée sous une photo oui corrige ceci ») : jamais un texte qui commence au milieu
   d'une phrase ; seulement le groupe de mots qui nomme le sujet, mot pour mot, avec sa majuscule. Phrases réelles du catalogue de SH */
const DEBUT = "Située à proximité immédiate du village et de toutes ses commodités, au calme, sans aucun vis-à-vis et sans travaux à prévoir pour ses futurs occupants, cette propriété se tient là, ";
const suite = (fin, sujet, debut = DEBUT) => D(bien(debut + fin), tri(sujet)).map((y) => y.texte);
assert.deepEqual(suite("posée sur un beau terrain typique du Causse.", "jardin"), ["Un beau terrain typique du Causse."]);
assert.deepEqual(suite("jouxtant une cuisine lumineuse et conviviale entièrement équipée.", "cuisine"), ["Une cuisine lumineuse et conviviale entièrement équipée."]);
assert.deepEqual(suite("composée d'une douche à l'italienne, d'un cellier.", "bain"), ["Une douche à l'italienne"]);
assert.deepEqual(suite("et quatre chambres dont une suite parentale avec dressing, un deuxième salon.", "chambre"), ["Quatre chambres dont une suite parentale avec dressing"]);
assert.deepEqual(suite("exposé au sud avec piscine.", "piscine"), [], "aucun groupe de mots complet : pas de photo");
assert.deepEqual(suite("à 10 minutes de la piscine municipale.", "piscine"), [], "une distance n'est pas une description");
assert.deepEqual(suite("avec la possibilité de créer une piscine à débordement.", "piscine"), [], "un projet reste refusé, même coupé");
assert.deepEqual(suite("sans toutefois disposer pour le moment d'un garage fermé pour les voitures.", "dependance"), [], "ce que le bien n'a pas reste refusé");
assert.deepEqual(suite("d'une agréable terrasse d'environ 30 m² et d'un cellier.", "terrasse"), ["Une agréable terrasse d'environ 30 m²"], "« et d'un… » ne se lit pas seul");
assert.deepEqual(suite("support idéal pour la création de gîtes, d'un atelier de belle taille.", "dependance"), [], "un projet annoncé juste avant");
assert.deepEqual(suite("ses restaurants, ses terrasses animées toute l'année.", "terrasse"), [], "« ses » : celles du village, pas du bien");
assert.deepEqual(suite("d'une salle d'eau et d'un WC indépendant.", "bain"), ["Une salle d'eau"], "court mais juste : la photo reste");
assert.deepEqual(suite("ce vaste séjour accueille un îlot central.", "sejour"), ["Ce vaste séjour accueille un îlot central."]);
assert.deepEqual(suite("avec un vaste séjour de 106 m² et sa cuisine équipée (plaques, four, frigo).", "sejour"), ["Un vaste séjour de 106 m² et sa cuisine équipée"], "parenthèse coupée : enlevée");
assert.deepEqual(D(bien("", "Set just outside the village within walking distance of every shop and service, in a quiet lane without any passing traffic at all, the property stands there, with a fully equipped country kitchen."), tri("cuisine"), "en").map((y) => y.texte), ["A fully equipped country kitchen."]);
assert.deepEqual(D(bien(DEBUT + "avec une cuisine et une salle d'eau prêtes à être personnalisées."), tri("cuisine", "bain")).length, 1, "un même morceau ne sert pas deux fois");
assert.deepEqual(suite("avec une cuisine équipée ouverte sur le séjour. La cuisine d'origine est restée intacte.", "cuisine"), ["La cuisine d'origine est restée intacte."], "une phrase entière passe toujours avant");
/* la réponse de l'IA : incertain, inconnu, hors liste ou en double = pas montré ; aucun texte de l'IA gardé */
const t = C.lireTri(b, { photos: [{ photo: 1, sujet: "chambre", certain: true, texte: "Superbe !" }, { photo: 2, sujet: "cuisine", certain: false }, { photo: 3, sujet: "licorne", certain: true }, { photo: 99, sujet: "bain", certain: true }, { photo: 1, sujet: "bain", certain: true }] });
assert.deepEqual(t.sujets, [{ image: P[1], sujet: "chambre" }]); assert.equal(C.lireTri(b, "n'importe quoi"), null); assert.equal(C.lireTri(b, { photos: [] }), null);
assert.equal(C.photosATrier(b).length, 20); assert.equal(C.demandeTri(C.photosATrier(b)).filter((y) => y.type === "image").length, 20);
/* tri gardé tant que les photos ne changent pas ; phrases reprises dans la description du moment */
const avec = { ...b, cartes: t }; assert.equal(B.cartesPourBot(avec).photos_decrites.fr.length, 1);
assert.equal(B.cartesPourBot({ ...bien(FR.replace("Quatre", "Cinq")), cartes: t }).photos_decrites.fr[0].texte, "Cinq chambres à l'étage.");
assert.deepEqual(B.cartesPourBot({ ...avec, photos: P.slice(3) }), {}); assert.deepEqual(B.cartesPourBot({ ...b, cartes: { empreinte: "x", fr: { cartes: [] } } }), {}, "anciens textes de l'IA ignorés");
console.log("photos décrites (triées par l'IA, phrases de la description) OK");
