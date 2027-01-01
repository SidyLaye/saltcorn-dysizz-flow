"use strict";
/* Immofacile et Apimo ensemble : un bien et une personne une seule fois, le bon logiciel pour écrire, et chaque panne dite. Données inventées. */
const assert = require("node:assert/strict");
const Apimo = require("../src/lib/leads/crm/apimo"), Deux = require("../src/lib/leads/crm/deux"), { ombre } = require("../src/lib/leads/crm/ombre"), { creerCrm } = require("../src/lib/leads/crm");
const { rapprocher } = require("../src/lib/leads/rapprochement"), { resoudreContact } = require("../src/lib/leads/contact");
const { faux, bien } = require("./faux-apimo.cjs"), { fauxImmo, fiche } = require("./faux-immo.cjs");
const PERSONNES = [{ id: "501", nom: "ESSAI Ana", email: "ana@agence.example", role: "negociateur", actif: true }, { id: "502", nom: "Bob TEST", email: "bob@agence.example", role: "negociateur", actif: true }];
const N = (n) => 15e8 + n, refuse = (p, re, plus = {}) => p.then(() => assert.fail("aurait dû échouer"), (e) => { assert.match(e.message, re); for (const [k, v] of Object.entries(plus)) assert.equal(e[k], v); });
const monter = (o = {}) => {
  const A = faux(o.apimo), I = fauxImmo(o.immo), magasin = o.magasin || Apimo.magasinMemoire(), reglages = { agences: { 11: "5001" }, personnes: PERSONNES, ...(o.reglages || {}) };
  const neuf = () => Deux.creer({ immo: I.crm, reglages, magasin, maintenant: () => A.heure, apimo: Apimo.creer({ secret: async () => "5999:jetonsecret", fetch: A.fetch, attendre: async () => {}, maintenant: () => A.heure, magasin, apimo: reglages }) });
  return { A, I, magasin, crm: neuf(), neuf, plusTard: (h) => { A.heure += h * 3600e3; } };
};

(async () => {
  /* 1. Un bien présent dans les deux : une seule fiche, valeurs d'Apimo, numéro et référence d'Immofacile, le reste complété */
  let t = monter(), { crm, I, A } = t, b = await crm.bienParId(61000001);
  assert.deepEqual([b.id, b.reference, b.apimo, b.prix, b.surface, b.proprietaire_id, b.ville_reelle, b.code_postal_reel, String(b.agence_id), String(b.negociateur_id)], [61000001, "V12_V12", 700001, 850000, 142, 7777, "Villedessai-le-Haut", "06991", "5001", "501"]);
  assert.deepEqual(b.references, ["V12", "V12_V12", "700001", "700001_700001"]);
  for (const ref of ["V12", "v12_v12", "700001", "700001_700001"]) assert.deepEqual((await crm.biensParReference(ref)).map((x) => x.id), [61000001], ref + " : un seul bien");
  assert.deepEqual((await crm.bienParId(N(700001))).id, 61000001, "le numéro d'Apimo mène à la même fiche");
  b = await crm.bienEtPhotos(61000001, "pr_x"); assert.deepEqual(b.photos, ["https://images.example/apimo.jpg"]); assert.equal(b.annonce.descriptions[0].texte, "Une villa calme."); assert.ok(b.annonce.criteres.some((c) => c.nom === "Honoraires"), "ce qu'Apimo ne donne pas vient d'Immofacile");
  assert.deepEqual((await crm.biensParCriteres({ prix_min: 800000, prix_max: 900000 })).map((x) => x.id), [61000001]);
  /* prix masqué dans Apimo : jamais repris d'Immofacile */
  t = monter({ apimo: { biens: [bien({ price: { value: 850000, hide: true, currency: "EUR" } })] } }); assert.equal((await t.crm.bienParId(61000001)).prix, null);

  /* 2. Statut : Apimo fait foi ; un bien vendu là-bas n'est plus proposé même si Immofacile le dit encore en vente */
  t = monter({ apimo: { biens: [bien({ step: 3, status: 31 }), bien({ id: 700009, reference: "W9" })] }, immo: { biens: [fiche(), fiche({ id: 61000005, reference: "HORS", agence_fiche: 5002 })] } });
  assert.notEqual((await t.crm.bienParId(61000001)).statut, "EnCours"); let l = await t.crm.biensCorrespondants({ lieu: "06" }, { max: 5 }); assert.deepEqual(l.map((x) => x.id), [61000005, N(700009)]); assert.ok(l.every((x) => x.photos.length));
  assert.deepEqual((await t.crm.biensCorrespondants({ lieu: "06" }, { max: 5, exclure: [String(N(700009))] })).map((x) => x.id), [61000005]);
  /* le bien de la conversation est exclu sous ses deux numéros */
  t = monter(); for (const n of ["61000001", String(N(700001))]) assert.deepEqual(await t.crm.biensCorrespondants({ lieu: "06" }, { exclure: [n] }), [], n); assert.deepEqual((await t.crm.biensCorrespondants({ lieu: "06" })).map((x) => x.id), [61000001]);

  /* 3. Bien seulement dans Apimo ; référence de l'autre agence avec même date de mandat : Apimo écarté ; même référence mais autre date : deux biens */
  t = monter({ apimo: { biens: [bien({ id: 700002, reference: "SEUL", agreement: { type: 1, start_at: "2026-10-02" } }), bien({ id: 700003, reference: "32000", agreement: { type: 1, start_at: "2026-09-01" } }), bien({ id: 700004, reference: "1264", agreement: { type: 1, start_at: "2026-08-01" } })] },
    immo: { biens: [fiche({ id: 62000003, reference: "32000", agence_fiche: 5002 }), fiche({ id: 62000004, reference: "1264", agence_fiche: 5002, prix: 100000, code_postal: "33000", ville: "Ailleurs", ville_reelle: null, code_postal_reel: null })], mandats: { 62000003: "2026-09-01", 62000004: "2025-01-01" } } });
  assert.deepEqual((await t.crm.biensParReference("SEUL")).map((x) => x.id), [N(700002)]); assert.deepEqual((await t.crm.biensParReference("32000")).map((x) => x.id), [62000003]); assert.equal((await t.crm.biensParReference("32000"))[0].apimo, undefined, "le mandat de l'autre agence garde ses propres valeurs");
  assert.deepEqual((await t.crm.biensParReference("1264")).map((x) => x.id), [62000004, N(700004)]); assert.equal(await t.crm.bienParId(N(700003)), null);
  /* le verdict est gardé : pas de nouvelle lecture du mandat à chaque lead */
  t.I.appels.length = 0; await t.crm.biensParReference("32000"); assert.equal(t.I.appels.filter((x) => x.nom === "dateMandat").length, 0);
  /* le rapprochement départage les deux « 1264 » avec le mail ; sans aucun fait, il ne choisit pas au hasard */
  let r = await rapprocher({ bien: { reference: "1264", prix: 850000, code_postal: "06990" } }, t.crm); assert.equal(r.bien.id, N(700004)); r = await rapprocher({ bien: { reference: "1264", prix: 100000, code_postal: "33000" } }, t.crm); assert.equal(r.bien.id, 62000004);
  /* la référence courte du portail retrouve la fiche « V12_V12 » */
  /* même référence dans Apimo et dans une autre agence, mail sans aucun autre fait : la boîte qui l'a reçu départage ; sinon le bien d'Immofacile, comme avant Apimo */
  const nue = async (reference, agenceBoite) => { const x = await rapprocher({ bien: { reference } }, t.crm, { agenceBoite }); return [x.bien && x.bien.id, (x.alertes || []).filter((a) => a.includes(reference)).length]; };
  assert.deepEqual([await nue("1264"), await nue("1264", "5002"), await nue("1264", "5009"), await nue("1264", "5001")], [[62000004, 1], [62000004, 1], [62000004, 1], [N(700004), 1]]);
  t = monter({ immo: { biens: [fiche(), fiche({ id: 62000005, reference: "V12", agence_fiche: 5002, prix: 100000, code_postal: "33000", ville: "Ailleurs", ville_reelle: null, code_postal_reel: null })] } });
  assert.deepEqual([await nue("V12"), await nue("V12", "5001"), await nue("V12_V12"), await nue("V12_V12", "5002")], [[62000005, 1], [61000001, 1], [61000001, 0], [61000001, 0]]);
  /* deux biens d'Immofacile sans rapport avec Apimo : toujours « plusieurs biens possibles », même avec la boîte */
  t.I.biens.push(fiche({ id: 62000006, reference: "33000", agence_fiche: 5002, prix: 100000 }), fiche({ id: 62000007, reference: "33000", agence_fiche: 5003, prix: 200000 })); assert.deepEqual([await nue("33000"), await nue("33000", "5002")], [[null, 0], [null, 0]]);
  t = monter(); r = await rapprocher({ bien: { reference: "V12", prix: 850000 } }, t.crm); assert.deepEqual([r.bien.id, r.methode, r.confiance], [61000001, "reference_complete", "haute"]); r = await rapprocher({ bien: { reference: "700001" } }, t.crm); assert.equal(r.bien.id, 61000001);

  /* 4. Doublon chez Immofacile : la fiche qui porte la référence d'Apimo, pour les deux recherches */
  t = monter({ immo: { biens: [fiche({ id: 61000008, reference: "700001_700001" }), fiche()] } });
  for (const ref of ["V12", "700001", "700001_700001", "V12_V12"]) assert.deepEqual((await t.crm.biensParReference(ref)).map((x) => x.id), [61000001], ref);
  t = monter({ immo: { biens: [fiche({ id: 61000008, reference: "700001_700001" }), fiche({ statut: "ASupprimer" })] } }); assert.deepEqual((await t.crm.biensParReference("V12")).map((x) => x.id), [61000001]);
  /* les deux fiches Immofacile du même bien ressortent d'une recherche par critères : un seul bien proposé ; deux fiches à égalité : la plus récente */
  assert.deepEqual((await t.crm.biensParCriteres({ prix_min: 800000, prix_max: 900000 }, { max: 5 })).map((x) => x.id), [61000001]); assert.deepEqual((await t.crm.biensCorrespondants({ lieu: "06" }, { max: 5 })).map((x) => x.id), [61000001]);
  t = monter({ immo: { biens: [fiche(), fiche({ id: 61000009 })] } }); assert.deepEqual((await t.crm.biensParReference("V12")).map((x) => x.id), [61000009]);
  /* même référence deux fois dans Apimo, absente d'Immofacile : deux fiches, jamais fondues */
  t = monter({ apimo: { biens: [bien({ id: 700005, reference: "D1" }), bien({ id: 700006, reference: "D1" })] }, immo: { biens: [] } }); assert.equal((await t.crm.biensParReference("D1")).length, 2);

  /* 5. Le numéro d'un bien ne change jamais : fiche créée plus tard dans Immofacile, ou retirée */
  t = monter({ immo: { biens: [] } }); assert.equal((await t.crm.biensParReference("V12"))[0].id, N(700001)); t.I.biens.push(fiche());
  assert.equal((await t.crm.biensParReference("V12"))[0].id, 61000001, "fiche ajoutée dans Immofacile depuis : reliée tout de suite"); assert.equal((await t.crm.bienEtPhotos(N(700001))).id, N(700001), "le numéro demandé est rendu : le dossier ouvert avant garde le sien");
  t.I.biens.length = 0; b = await t.crm.bienParId(61000001); assert.deepEqual([b.id, b.apimo, b.prix], [61000001, 700001, 850000], "retiré d'Immofacile, toujours dans Apimo"); assert.equal((await t.crm.bienEtPhotos(61000001)).id, 61000001);
  await refuse(t.crm.bienEtPhotos(61999999), /introuvable/, { http: 404 }); t.plusTard(7); assert.equal((await t.crm.biensParReference("V12"))[0].id, 61000001, "lien gardé après relecture");
  /* fiche refaite dans Immofacile après un retrait : le lien suit la nouvelle */
  { const t = monter(); await t.crm.biensParReference("V12"); t.I.biens.length = 0; t.I.biens.push(fiche({ id: 61000020 })); assert.deepEqual((await t.crm.biensParReference("V12")).map((x) => x.id), [61000020]); assert.equal((await t.crm.bienParId(N(700001))).id, 61000020); }
  t.A.biens = [bien({ id: 1, reference: "AUTRE" })]; t.plusTard(25); assert.equal(await t.crm.bienParId(61000001).catch((e) => e.http), 404, "retiré des deux : introuvable");

  /* 6. Pannes : Apimo muet, Immofacile suffit et c'est dit ; bien inconnu d'Immofacile : erreur, jamais « introuvable » à tort ; Immofacile muet : erreur */
  t = monter(); t.A.panne = () => "reseau"; b = await t.crm.bienParId(61000001); assert.deepEqual([b.id, b.sans_apimo, b.prix], [61000001, true, 840000]); assert.deepEqual((await t.crm.biensParReference("V12_V12")).map((x) => x.id), [61000001]); await refuse(t.crm.biensParReference("SEUL"), /Apimo/);
  t.A.panne = null; t.plusTard(1); assert.equal((await t.crm.bienParId(61000001)).prix, 850000); t.A.panne = () => 503; t.plusTard(2); assert.equal((await t.crm.bienParId(61000001)).prix, 850000, "copie du jour");
  t.A.panne = null; t.I.panne = () => "coupé"; t.plusTard(1); await refuse(t.crm.biensParReference("V12"), /coupé/); await refuse(t.crm.bienParId(61000001), /coupé/); t.I.panne = null; assert.equal((await t.crm.biensParReference("V12"))[0].id, 61000001);

  /* 7. Où écrire : la vue d'un lead */
  const contactA = { id: 41, email: "jean@prospect.example", firstname: "Jean", lastname: "Deux" }, contactI = { id: 88, email: "jean@prospect.example", prenom: "Jean", nom: "Immo", cree_le: "2026-01-01", telephones: ["+33611223344"] };
  t = monter({ apimo: { contacts: [contactA] }, immo: { contacts: [contactI], biens: [fiche(), fiche({ id: 62000001, reference: "AUTRE", agence_fiche: 5002 })] } }); const commun = await t.crm.bienParId(61000001), autre = await t.crm.bienParId(62000001);
  let v = t.crm.pourBien(commun, null); assert.equal(v.logiciel, "apimo"); r = await resoudreContact({ email: "jean@prospect.example" }, v.crm); assert.equal(r.contact.id, N(41)); assert.equal(v.autre(), null, "connu ici : l'autre logiciel n'est pas relu"); assert.equal(v.crm.confirmerRgpd, undefined);
  v = t.crm.pourBien(autre, null); assert.equal(v.logiciel, "immofacile"); assert.equal((await resoudreContact({ email: "jean@prospect.example" }, v.crm)).contact.id, 88); assert.equal(typeof v.crm.confirmerRgpd, "function"); const plan = [{ op: "creerContact", donnees: { email: "x@y.example", origine: 3 } }]; assert.strictEqual(v.adapter(plan), plan, "plan d'Immofacile inchangé");
  /* dossier déjà ouvert dans Immofacile : on y reste ; dossier d'un autre logiciel : sa fiche n'est pas reprise pour ce bien */
  v = t.crm.pourBien(commun, { id: 1, contact_id: "88", recherche_id: "5" }); assert.deepEqual([v.logiciel, v.dos.contact_id], ["immofacile", "88"]); v = t.crm.pourBien(autre, { id: 1, contact_id: String(N(41)), recherche_id: "5" }); assert.deepEqual([v.logiciel, v.dos.contact_id, v.dos.recherche_id, v.dos.id], ["immofacile", null, null, 1]);
  assert.equal(monter({ reglages: { biens_communs: "immofacile" } }).crm.pourBien(commun, null).logiciel, "immofacile");
  /* personne connue seulement dans l'autre logiciel : créée ici, l'autre fiche est dite */
  t = monter({ immo: { contacts: [contactI] } }); v = t.crm.pourBien(await t.crm.bienParId(61000001), null); r = await resoudreContact({ email: "jean@prospect.example", telephone: "+33611223344" }, v.crm); assert.equal(r.action, "creer"); assert.deepEqual([v.autre().logiciel, v.autre().contact.id], ["Immofacile", 88]);
  const [creer, chercher] = v.adapter([{ op: "creerContact", donnees: { email: "jean@prospect.example", prenom: "Jean", nom: "Neuf", negociateur: "501", origine: 3, agence: "5001" } }, { op: "creerRecherche", donnees: { type: "maison", localisation: "06990 Villedessai" } }, { op: "majContact", id: 1, donnees: { origine: 3 } }], { negociateur: "501", portail: "Portail" });
  assert.deepEqual(creer.donnees, { email: "jean@prospect.example", prenom: "Jean", nom: "Neuf", negociateur: "501", logiciel: "apimo", utilisateur: 9 }); assert.deepEqual([chercher.donnees.ville_id, chercher.donnees.pays, chercher.donnees.portail, chercher.donnees.negociateur], [5, "FR", "Portail", "501"]);
  const id = (await t.crm.creerContact(creer.donnees)).id; assert.ok(id > 15e8); assert.equal(t.A.contacts.length, 1); assert.equal(t.I.ecritures().length, 0, "un seul logiciel est écrit");
  /* l'autre logiciel ne répond pas : dit, sans bloquer le lead ; le logiciel où l'on écrit ne répond pas : rien n'est créé */
  t.I.panne = (n) => (n === "contactsParEmail" ? "coupé" : null); v = t.crm.pourBien(commun, null); assert.equal((await resoudreContact({ email: "neuf@prospect.example" }, v.crm)).action, "creer"); assert.match(v.notes[0], /Immofacile impossible/); t.I.panne = null;
  t.A.panne = () => "reseau"; v = monter({ apimo: {} }).crm.pourBien(commun, null); t = monter(); t.A.panne = () => "reseau"; r = await resoudreContact({ email: "neuf@prospect.example" }, t.crm.pourBien(commun, null).crm); assert.equal(r.action, "impossible");

  /* 8. Chaque écriture part dans le logiciel de la fiche */
  t = monter({ apimo: { contacts: [contactA], biens: [bien(), bien({ id: 700002, reference: "SEUL" })] }, immo: { contacts: [contactI], biens: [fiche(), fiche({ id: 62000001, reference: "AUTRE", agence_fiche: 5002 })] } }); crm = t.crm;
  await crm.lierBien(N(41), 61000001); assert.deepEqual(t.A.actions[0].properties, [{ id: "700001" }], "numéro d'Immofacile traduit"); assert.deepEqual((await crm.suivis(N(41))).map((x) => x.bien), ["61000001", String(N(700001))], "relu sous ses deux numéros"); await crm.lierBien(N(41), 61000001); assert.equal(t.A.actions.length, 1);
  await crm.lierBien(N(41), 62000001); await crm.lierBien(N(41), 62000001); assert.equal(t.A.actions.length, 2, "bien d'une autre agence : écrit une fois dans l'historique"); assert.match(t.A.actions[1].subject, /AUTRE/); assert.equal(t.I.ecritures().length, 0);
  await crm.lierBien(88, N(700001)); assert.deepEqual(t.I.liens, [{ contact: 88, bien: 61000001 }]); await refuse(crm.lierBien(88, N(700002)), /que dans Apimo/, { permanent: true });
  const rec = await crm.creerRecherche(N(41), { localisation: "06990 Villedessai", ville_id: 5, negociateur: "501" }); await crm.couleurContact(N(41), 12, { recherche: rec.id, niveau: "HOT" }); assert.equal(t.A.demandes[0].ranking, 1); await crm.creerRecherche(88, { localisation: "06990", ville_id: 5, negociateur: "501", portail: "P" }); assert.deepEqual(Object.keys(t.I.recherches[0]), ["id", "contact", "localisation"], "Immofacile reçoit ce qu'il recevait");
  await crm.ajouterAction(N(41), { action_id: 3, texte: "a", negociateur: "501" }); await crm.ajouterAction(88, { action_id: 3, texte: "b" }); assert.equal(t.I.actions.length, 1); assert.equal((await crm.confirmerRgpd(N(41))).sans_objet, true); await crm.confirmerRgpd(88); assert.deepEqual(t.I.rgpd, [88]);
  assert.equal((await crm.contactsParEmail("jean@prospect.example"))[0].id, 88); assert.equal((await crm.contact(N(41))).nom, "Deux");

  /* 9. Mode ombre : lectures seulement, même par la vue d'un lead */
  t = monter(); const o = ombre(t.crm); v = o.pourBien(await o.bienParId(61000001), null); assert.ok((await v.crm.creerContact({ email: "a@b.example", logiciel: "apimo" })).ombre); assert.ok((await o.creerContact({ email: "a@b.example", logiciel: "apimo" })).ombre); await o.surImmofacile((i) => i).then((x) => x.creerContact({ email: "z@b.example" })); assert.equal(t.A.ecritures().length + t.I.ecritures().length, 0);

  /* 10. Branchement : seulement avec les réglages « apimo » */
  assert.equal(creerCrm("immofacile", { site_id: 1, secret: async () => "x" }).deux, undefined); assert.equal(creerCrm("immofacile", { site_id: 1, secret: async () => "x", apimo: { agences: {} } }).deux, undefined); assert.equal(creerCrm("immofacile", { site_id: 1, secret: async () => "x", apimo: { agences: { 11: "5001" }, actif: false } }).deux, undefined);
  const c = creerCrm("immofacile", { site_id: 1, secret: async () => "x", apimo: { agences: { 11: "5001" } } }); assert.ok(c.deux && c.ombre); assert.ok(!Object.keys(require("../src/lib/leads/crm").ADAPTATEURS).includes("apimo"));
  /* rafale : dix leads en même temps, une seule lecture d'Apimo */
  t = monter(); await Promise.all(Array.from({ length: 10 }, () => t.neuf().biensParReference("V12"))); assert.equal(t.A.appels.length, 1);

  /* 11. Immofacile ne sait pas lister une agence : chaque bien d'Apimo y est cherché par sa référence, le lien est gardé, « absent » revérifié une fois par jour */
  const cherches = () => t.I.appels.filter((x) => x.nom === "biensParReference").length, parc = [bien(), ...[2, 3, 4, 5, 6, 7, 8].map((n) => bien({ id: 700000 + n, reference: "S" + n }))];
  t = monter({ apimo: { biens: parc }, immo: { biens: [fiche(), fiche({ id: 61000007, reference: "700003_700003" }), fiche({ id: 62000009, reference: "S4_S4", agence_fiche: 5002 })] } });
  let rel = await t.crm.relierBiens(); assert.deepEqual([rel.biens, rel.relies, rel.absents, rel.restent], [8, 2, 6, 0]); assert.deepEqual((await t.magasin.lireEtat()).paires, { 700001: 61000001, 700003: 61000007 }, "jamais la fiche d'une autre agence");
  t.I.appels.length = 0; assert.equal((await t.crm.relierBiens()).cherches, 0); assert.equal(cherches(), 0, "rien n'est recherché une seconde fois");
  await t.crm.biensCorrespondants({ lieu: "06" }, { max: 5 }); assert.equal(cherches(), 0, "le bot n'attend aucune recherche de plus");
  t.plusTard(25); t.I.biens.push(fiche({ id: 61000006, reference: "S6_S6" })); rel = await t.crm.relierBiens(); assert.equal(rel.cherches, 6, "les absents seulement"); assert.equal((await t.crm.bienParId(N(700006))).id, 61000006);
  t = monter({ apimo: { biens: parc } }); rel = await t.crm.relierBiens({ max: 3 }); assert.deepEqual([rel.cherches, rel.restent], [3, 5]); rel = await t.crm.relierBiens(); assert.deepEqual([rel.cherches, rel.restent], [5, 0], "reprend où il s'est arrêté");
  /* panne au milieu : ce qui est trouvé est gardé, le reste n'est jamais noté « absent » */
  t = monter({ apimo: { biens: parc } }); let k = 0; t.I.panne = (n) => (n === "biensParReference" && ++k > 4 ? "coupé" : null); rel = await t.crm.relierBiens(); assert.ok(rel.erreur && rel.restent > 0, JSON.stringify(rel)); t.I.panne = null; rel = await t.crm.relierBiens(); assert.equal(rel.restent, 0); assert.equal((await t.magasin.lireEtat()).paires[700001], 61000001);
  /* en mode ombre aussi : ce n'est qu'une lecture ; sans Apimo : la fonction n'existe pas */
  assert.equal(typeof ombre(t.crm).relierBiens, "function"); assert.equal(fauxImmo().crm.relierBiens, undefined);
  console.log("immofacile + apimo : ok");
})().catch((e) => { console.error(e); process.exit(1); });
