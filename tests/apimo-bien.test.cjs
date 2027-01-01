"use strict";
/* Un bien d'Apimo dit avec les mots de l'application. Données inventées. */
const assert = require("node:assert/strict");
const X = require("../src/lib/leads/crm/apimo-bien"), B = require("../src/lib/leads/bot"), F = require("../src/lib/leads/fiche-modele");
const villa = (o = {}) => ({ id: 700001, reference: "V12", agency: 11, step: 1, status: 1, category: 1, type: 2, subtype: 14, user: { id: 9, active: true, firstname: "Ana", lastname: "Essai", email: "ana@agence.example" },
  agreement: { type: 1, reference: "77", start_at: "2026-10-02", end_at: null }, country: "FR", city: { id: 5, name: "Villedessai", zipcode: "06990" }, area: { unit: 1, value: 142.5 }, rooms: 5, bedrooms: 0, price: { value: 850000, hide: false, currency: "EUR" },
  exchanges: [{ provider: 5999 }, { provider: 40 }], floor: { type: null, value: null, levels: 2, floors: null }, heating: { device: 3, devices: ["3", "2"], access: 1, type: 7, types: ["7", "3"] }, water: { hot_device: 2, waste: 2 },
  view: { type: 3, landscape: ["1", "3"] }, construction: { method: ["3"], construction_year: "1998" }, condition: 3, standing: 5, orientations: ["4"], services: [11, 2, 8, 999, 136],
  pictures: [{ rank: 2, url: "https://images.example/b.jpg", internet: 1 }, { rank: 1, url: "https://images.example/a.jpg", internet: 1 }, { rank: 3, url: "https://images.example/prive.jpg", internet: 0 }],
  comments: [{ language: "fr", title: "Villa d'essai", comment: "Court.", comment_full: "Une villa calme. Le jardin est plat." }, { language: "en", title: "Test villa", comment: "A quiet villa.", comment_full: null }],
  areas: [{ type: 20, number: 1, area: 40, floor: { type: 1 }, comments: [] }, { type: 1, number: 3, area: 12, floor: { type: null }, comments: [{ language: "fr", comment: "Parquet" }] }, { type: 51, number: 1, area: 1500, floor: {} }, { type: 41, number: 1, area: 6, floor: {} }, { type: 16, number: 1, area: null, floor: {} }],
  regulations: [{ type: 1, value: "110", label: "C", date: "2026-09-03" }, { type: 2, value: "7", label: "B", date: "2026-09-03" }, { type: 120, value: "650" }, { type: 121, value: "900" }, { type: 22, value: "1200" }], updated_at: "2026-12-30 10:00:00", ...o });
const agences = { 11: "5001" }, conv = (o) => X.convertir(villa(o), { agences, connexions: ["5999"] });

/* faits */
const b = conv();
assert.equal(b.id, 15e8 + 700001); assert.equal(b.apimo, 700001); assert.equal(b.agence_id, 5001); assert.equal(b.type, "maison");
assert.deepEqual([b.prix, b.surface, b.pieces, b.chambres, b.ville, b.code_postal, b.statut, b.diffuse, b.date_mandat], [850000, 142.5, 5, null, "Villedessai", "06990", "EnCours", true, "2026-10-02"], "0 chambre = non renseigné, pas zéro");
assert.deepEqual(b.references, ["V12", "V12_V12", "700001", "700001_700001"]);
assert.equal(b.maj_le, "2026-12-30T09:00:00.000Z", "heure de Paris");
assert.equal(conv({ reference: 700001 }).reference, "700001", "bien sans référence : son numéro");
assert.equal(conv({ reference: "" }).reference, "700001");
assert.equal(conv({ price: { value: 900000, hide: true } }).prix, null, "prix sur demande : jamais dit");
assert.equal(conv({ exchanges: [{ provider: 5999 }] }).diffuse, null, "publié nulle part : inconnu, pas « non diffusé »");
assert.equal(conv({ status: 22, step: 2 }).statut, "SousOffre"); assert.equal(conv({ status: 30, step: 3 }).statut, "Vendu"); assert.equal(conv({ status: 1, step: 2 }).statut, "Suspendu"); assert.equal(conv({ step: 4 }).statut, "Archive"); assert.equal(conv({ status: 33, step: 3 }).statut, "Archive");
assert.equal(conv({ category: 2 }).transaction, "location");
const ile = conv({ country: "MU", city: { id: 6, name: "Baiedessai", zipcode: "30999" } });
assert.equal(ile.code_postal, null, "un code postal étranger n'est pas un département français"); assert.equal(ile.pays, "MU");
assert.ok(ile.annonce.criteres.some((c) => c.nom === "Pays" && c.valeur === "Maurice"));
assert.equal(conv({ subtype: null, type: 3 }).type, "terrain"); assert.equal(conv({ subtype: 13 }).type, "maison"); assert.equal(conv({ subtype: 9, type: 1 }).type, "appartement");
assert.ok(X.estApimo(b.id) && X.estApimo(String(b.id)) && !X.estApimo(61000000) && !X.estApimo("ombre-1") && !X.estApimo(null)); assert.equal(X.brut(b.id), 700001);

/* photos : dans l'ordre, sans celles qui ne vont pas sur internet */
assert.deepEqual(b.photos, ["https://images.example/a.jpg", "https://images.example/b.jpg"]);

/* annonce : mêmes numéros et mêmes noms qu'Immofacile */
const c = (id, x = b) => (x.annonce.criteres.find((k) => k.id === id) || {}).valeur;
assert.deepEqual([c(36), c(35), c(43), c(171), c(51), c(1831), c(1944), c(1832), c(1850), c(89), c(110), c(119), c(187)], [1500, 40, 1, 2, 1998, "C", 110, "B", "03/09/2026", 1200, true, "Oui", "Oui"]);
assert.equal(c(99), "Pompe à chaleur + Electrique"); assert.equal(c(154), "Dégagée, Mer, Collines"); assert.equal(c(97), "Sud"); assert.equal(c(40), 2);
assert.equal(c(1831, conv({ regulations: [{ type: 1, value: "-3", label: "Blank" }] })), undefined, "diagnostic vierge : rien"); assert.equal(c(1944, conv({ regulations: [{ type: 1, value: "-1", label: "Not applicable" }] })), undefined);
assert.equal(c(36, conv({ areas: [{ type: 51, number: 2, area: 700, floor: {} }] })), undefined, "deux terrains de 700 : on ne sait pas si c'est chacun ou le total");
assert.equal(new Set(b.annonce.criteres.map((k) => k.id)).size, b.annonce.criteres.length, "un critère une seule fois");
assert.deepEqual(b.annonce.pieces.map((x) => [x.piece, x.surface, x.niveau]), [["Chambre (3)", 12, ""], ["Terrain", 1500, ""], ["Salle de bains / toilettes", 6, ""], ["Toilettes", null, ""], ["Séjour", 40, "Rez-de-chaussée"]]);

/* ce que le bot dit : public seulement, dans les deux langues */
const an = B.annonce(b.annonce, { taxeFonciere: true });
assert.equal(an.details["Taxe Foncière"], "1200 €"); assert.equal(an.details.Vue, "Dégagée, Mer, Collines"); assert.equal(an.details_en.Vue, "Unobstructed, Sea, Hills"); assert.equal(an.details["Double vitrage"], "oui"); assert.equal(an.details_en["Double vitrage"], "yes");
assert.equal(an.description_annonce.fr, "Une villa calme. Le jardin est plat.", "description longue quand elle existe"); assert.equal(an.description_annonce.en, "A quiet villa.");
assert.ok(!JSON.stringify(an).includes("650") && !JSON.stringify(an).includes("ana@"), "ni dépenses d'énergie, ni coordonnées");
assert.deepEqual(B.enVente({ ...b, synchro_le: new Date() }).en_vente, true); assert.equal(B.enVente(conv({ status: 22, step: 2 })).en_vente, false);
/* la fiche PDF lit les mêmes noms */
for (const langue of ["fr", "en"]) { const f = F.donneesFiche(b, { langue, photos: b.photos }); assert.equal(f.dpe.dpe, "C"); assert.equal(f.dpe.date, "03/09/2026"); assert.ok(f.stats.some((s) => s.u === "m²" && /1.?500/.test(s.v)), "terrain sur la fiche"); assert.ok(f.titre.length > 3); }

/* fusion avec l'annonce d'Immofacile */
const i = { criteres: [{ id: 110, nom: "Piscine", valeur: false, nature: "case" }, { id: 142, nom: "Calme", valeur: true, nature: "case" }], descriptions: [{ langue: "fr", titre: "Ancien", texte: "Ancien texte." }, { langue: "de", titre: "", texte: "Text." }], pieces: [{ piece: "Salon" }] };
const m = X.fusionAnnonce(b.annonce, i);
assert.equal(m.criteres.filter((k) => k.nom === "Piscine").length, 1); assert.equal(m.criteres.find((k) => k.id === 110).valeur, true, "Apimo passe avant"); assert.ok(m.criteres.some((k) => k.nom === "Calme"), "ce qu'Apimo ne dit pas est gardé");
assert.deepEqual(m.descriptions.map((d) => d.langue), ["fr", "en", "de"]); assert.equal(m.pieces.length, 5);
assert.deepEqual(X.fusionAnnonce({ criteres: [], descriptions: [{ langue: "fr", texte: "" }], pieces: [] }, i).descriptions.map((d) => d.titre), ["Ancien", ""], "sans texte chez Apimo : celui d'Immofacile");
console.log("apimo-bien : ok");
