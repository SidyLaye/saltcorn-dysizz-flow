/* Contrôle de l'application du 29/12 : chaque défaut constaté en production a son essai (données fictives).
   1. surface d'une terrasse ou d'un terrain lue dans le titre d'une demande du site ; 2. prix écrit à l'anglaise ;
   3. recherche du CRM vide ou en panne ; 4. envois coupés en route ; 5. attente du verrou coupée à 30 s ;
   6. mail repris par la passe horaire : envoyé dans la même passe ; dossier à trier jamais transféré. */
"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const Module = require("module");
const orig = Module._load;

const MIN = 60000, JOUR = 1440 * MIN, ilya = (ms) => new Date(Date.now() - ms);
let LIGNES = []; const partis = []; let echouer = null;
const table = {
  getRow: async (w) => LIGNES.find((l) => Object.entries(w).every(([k, v]) => l[k] === v)) || null,
  getRows: async (w) => LIGNES.filter((l) => Object.entries(w).every(([k, v]) => (v && typeof v === "object" ? (v.gt === undefined || l[k] > v.gt) && (v.lt === undefined || l[k] < v.lt) : l[k] === v))),
  insertRow: async (r) => { const id = LIGNES.length + 1; LIGNES.push({ ...r, id }); return id; },
  updateRow: async (r, id) => Object.assign(LIGNES.find((l) => l.id === id), r),
};
let requetes = [], reponse = () => [];
Module._load = function (req, parent, ...rest) {
  if (req === "@saltcorn/data/models/email") return { getMailTransport: async () => ({ sendMail: async (m) => { if (echouer) throw echouer; partis.push(m.to); return {}; } }) };
  if (req === "@saltcorn/data/db/state") return { getState: () => ({ log: () => {}, getConfig: (k) => (k === "email_from" ? "leads@exemple.fr" : "") }) };
  if (req === "@saltcorn/data/db") return { getTenantSchema: () => "public", isSQLite: false, query: async (sql, p) => { requetes.push({ sql, p }); return { rows: reponse(sql, p) }; } };
  if (req.startsWith("@saltcorn/")) return class {};
  if (req === "./store" || req === "../store" || /[\\/]store$/.test(req)) return { ensureTables: async () => ({ envois: table, journal: { insertRow: async () => {} } }) };
  if (req === "./envoi" && parent && /taches\.js$/.test(parent.filename)) return { messages: async (d, l) => ({ simuler: false, liste: [{ cle: `ld_lead-${l.id}:x@exemple.fr`, a: "x@exemple.fr", sujet: "s", html: "h" }] }) };
  return orig.call(this, req, parent, ...rest);
};
const { extraire } = require("../src/lib/leads/extraire");
const { rapprocher } = require("../src/lib/leads/rapprochement");
const T = require("../src/lib/leads/traiter");
const { CONF } = require("./fixtures-leads.cjs");
const catalogue = (biens) => ({ bienParId: async () => null, biensParCriteres: async () => [],
  biensParReference: async (ref) => biens.filter((b) => b.reference.toLowerCase() === String(ref).toLowerCase()) });
const sansPause = { attendre: async () => {} };

/* 1 */
const demandeSite = (titre, ref) => extraire({ expediteur: "<no-reply@ac3-groupe.com>", objet: "Demande auprès de AGENCE EXEMPLE", destinataire: "info@agence-exemple.fr",
  texte: `Demande auprès de AGENCE EXEMPLE Nego : AGENCE EXEMPLE CAHORS Client : Durand - Célia Email: celia.d@example.org Téléphone : 0652723071\nMessage du client :\nBonjour, cette maison nous intéresse.\nBiens ${titre} (reference : ${ref})\n` }, CONF);
for (const [titre, ref, surface] of [["Maison de village avec 4 chambres, garage et terrasse de 25 m²", "90591", 92], ["Maison avec garage , terrain 250m2", "90231", 118], ["Corps de ferme avec 23 hectares et grange de 200 m²", "9499", 140]])
  test(`site de l'agence : « ${titre} » garde le bien de la référence exacte`, async () => {
    const lu = demandeSite(titre, ref);
    assert.equal(lu.bien.reference, ref);
    assert.ok(!Object.keys(lu.preuves).some((k) => /surface_titre/.test(k)), "la marque interne n'apparaît pas parmi les valeurs lues du lead");
    const r = await rapprocher(lu, catalogue([{ id: 61000001, reference: ref, prix: 180000, surface, type: "maison" }]), sansPause);
    assert.equal(r.bien && r.bien.id, 61000001);
    assert.ok(r.alertes.some((a) => /surface/.test(a)), "l'écart reste signalé");
  });
test("une surface écrite à sa place dans le mail contredit toujours une référence", async () => {
  const r = await rapprocher({ bien: { reference: "90591", surface: 25 } }, catalogue([{ id: 1, reference: "90591", prix: 180000, surface: 92 }]), sansPause);
  assert.equal(r.bien, null);
});
test("une surface lue dans un titre ne suffit jamais à accepter une référence raccourcie ou un autre prix", async () => {
  const biens = [{ id: 1, reference: "9059", prix: 180000, surface: 92 }];
  assert.equal((await rapprocher({ bien: { reference: "90591", surface: 25, surface_titre: true } }, catalogue(biens), sansPause)).bien, null);
  const autre = [{ id: 1, reference: "90591", prix: 180000, surface: 92 }];
  assert.equal((await rapprocher({ bien: { reference: "90591", prix: 500000, surface: 25, surface_titre: true } }, catalogue(autre), sansPause)).bien, null, "prix contraire : refusé");
});

/* 2 */
const lecture = (texte, prix, prixBien = prix) => T.controleLecture({ extraction: { contact: { nom: "Durand", email: "c@example.org" }, bien: { prix } }, bien: { id: 1, prix: prixBien }, rapprochement: { confiance: "haute" }, negociateur: "9", contact: { action: "creer" }, interne: { texte_mail: "Durand c@example.org " + texte } });
test("un prix écrit à l'anglaise est reconnu dans le mail", () => {
  for (const [t, p] of [["House… 296,000 € (Tarn)", 296000], ["Chalet €320,000 Loc", 320000], ["Castle 1,250,000 €", 1250000]]) assert.equal(lecture(t, p), null, t);
});
test("un prix absent du mail, ou différent du bien, reste à vérifier", () => {
  assert.match(lecture("House 296,000 €", 295000), /absente du mail : prix/);
  assert.match(lecture("surface 296,5 m² et 000 autre", 296000), /absente du mail : prix/);
  assert.match(lecture("House 296,000 €", 296000, 350000), /≠ prix du bien/);
});

/* 3 */
const bien3 = { id: 61000003, reference: "92699", prix: 132500 };
test("recherche vide une première fois : la référence est cherchée une seconde fois", async () => {
  let n = 0, pauses = 0;
  const crm = { ...catalogue([]), biensParReference: async (ref) => (ref === "92699" && ++n > 1 ? [bien3] : []) };
  const r = await rapprocher({ bien: { reference: "92699" } }, crm, { attendre: async () => { pauses++; } });
  assert.equal(r.bien && r.bien.id, 61000003); assert.equal(r.methode, "reference_complete"); assert.equal(r.confiance, "haute"); assert.equal(pauses, 1);
});
test("CRM en panne : le motif le dit, sans annoncer une référence introuvable", async () => {
  const crm = { ...catalogue([]), biensParReference: async () => { throw new Error("HTTP 502"); } };
  const r = await rapprocher({ bien: { reference: "92699" } }, crm, sansPause);
  assert.equal(r.bien, null); assert.match(r.motif, /n'a pas répondu/); assert.doesNotMatch(r.motif, /introuvable/);
});
test("référence vraiment inconnue : une seule nouvelle recherche, motif inchangé ; référence trouvée du premier coup : aucune", async () => {
  const vus = [];
  let r = await rapprocher({ bien: { reference: "92699" } }, { ...catalogue([]), biensParReference: async (x) => { vus.push(x); return []; } }, sansPause);
  assert.equal(r.motif, "référence introuvable"); assert.equal(vus.filter((x) => x === "92699").length, 2);
  let pauses = 0; r = await rapprocher({ bien: { reference: "92699" } }, catalogue([bien3]), { attendre: async () => { pauses++; } });
  assert.equal(r.bien.id, 61000003); assert.equal(pauses, 0);
});

/* 4 */
const { reprendre, definitive } = require("../src/lib/envois");
test("un envoi coupé en route repart une fois ; un envoi en cours ou trop ancien ne bouge pas", async () => {
  LIGNES = [{ id: 1, cle: "a", a: "coupe@exemple.fr", statut: "a_envoyer", tentatives: 0, cree_le: ilya(40 * MIN) }, { id: 2, cle: "b", a: "encours@exemple.fr", statut: "a_envoyer", tentatives: 0, cree_le: ilya(2 * MIN) },
    { id: 3, cle: "c", a: "ancien@exemple.fr", statut: "a_envoyer", tentatives: 0, cree_le: ilya(20 * JOUR) }, { id: 4, cle: "d", a: "echec@exemple.fr", statut: "echec", tentatives: 1, cree_le: ilya(5 * 60 * MIN) }, { id: 6, cle: "f", a: "vieil-echec@exemple.fr", statut: "echec", tentatives: 1, cree_le: ilya(4 * JOUR) }, { id: 5, cle: "e", a: "deja@exemple.fr", statut: "envoye", cree_le: ilya(60 * MIN) }];
  partis.length = 0;
  const b = await reprendre(50);
  assert.deepEqual([...partis].sort(), ["coupe@exemple.fr", "echec@exemple.fr"]); assert.equal(b.envoyes, 2);
  await reprendre(50); assert.equal(partis.length, 2, "rien ne repart une seconde fois");
});
test("connexion refusée par le serveur de mail : réessayé ; adresse refusée : abandonné", async () => {
  assert.equal(definitive({ responseCode: 535, message: "Invalid login: 535 5.7.8 Error: authentication failed" }), false);
  assert.equal(definitive({ responseCode: 550, message: "550 5.1.1 Recipient address rejected" }), true);
  LIGNES = [{ id: 1, cle: "a", a: "x@exemple.fr", statut: "echec", tentatives: 0, cree_le: ilya(MIN) }];
  echouer = Object.assign(new Error("Invalid login: 535 5.7.8 Error: authentication failed"), { responseCode: 535 });
  await reprendre(50); assert.equal(LIGNES[0].statut, "echec");
  for (let i = 0; i < 4; i++) await reprendre(50);
  assert.equal(LIGNES[0].statut, "abandonne", "toujours abandonné après 5 essais"); echouer = null;
});

test("envoi coupé après le premier destinataire : les suivants gardent une trace et repartent, une seule fois chacun", async () => {
  LIGNES = []; partis.length = 0;
  const { envoyer } = require("../src/lib/envois");
  const liste = ["n@exemple.fr", "a@exemple.fr", "s@exemple.fr"].map((a) => ({ cle: "ld_lead-1:" + a, a, sujet: "s", html: "h" }));
  const maj = table.updateRow; table.updateRow = async (r, id) => { if (id === 2) throw new Error("arrêt du serveur"); return maj(r, id); };
  await assert.rejects(envoyer(liste)); table.updateRow = maj;
  assert.deepEqual(LIGNES.map((l) => l.statut), ["envoye", "a_envoyer", "a_envoyer"]);
  LIGNES.forEach((l) => { l.cree_le = ilya(40 * MIN); }); partis.length = 0;
  await reprendre(50); assert.ok(partis.includes("s@exemple.fr")); assert.ok(!partis.includes("n@exemple.fr"));
  partis.length = 0; const b = await envoyer([...liste, liste[0]]); assert.equal(partis.length, 0); assert.equal(b.deja, 4);
  LIGNES = []; await envoyer([liste[0], liste[0]]); assert.equal(partis.length, 1, "même clé deux fois dans la liste : un seul envoi");
});

/* 5 */
test("attendre un verrou 60 s n'est pas coupé par le délai de 30 s du bloc", () => {
  const { BLOCKS } = require("../src/blocks"), v = BLOCKS.find((b) => b.name === "dzf_verrou");
  assert.equal(!!(v.sansDelai && v.sansDelai({ action: "prendre", attente: 60 })), true);
  assert.equal(!!v.sansDelai({ action: "prendre", attente: 0 }), false); assert.equal(!!v.sansDelai({ action: "libérer", attente: 60 }), false);
});

/* 6 */
const taches = require("../src/lib/leads/tables/taches");
test("un mail repris est envoyé dans la même passe, sans attendre l'heure suivante", async () => {
  requetes = []; reponse = (sql) => (/ from "public"."ld_leads" l/.test(sql) ? [{ id: 8, mail_id: 108, dossier: "{}" }] : []);
  LIGNES = []; partis.length = 0;
  const r = await taches.envoyerDevenusPrets({ jours: 3, mails: [108] });
  const q = requetes.find((x) => /ld_leads/.test(x.sql));
  assert.match(q.sql.replace(/\s+/g, " "), /traite_le < now\(\) - interval '10 minutes' or l\.mail_id = any\(\$3/);
  assert.deepEqual(q.p[2], [108]); assert.deepEqual(r.leads_envoyes.map((x) => x.lead_id), [8]); assert.deepEqual(partis, ["x@exemple.fr"]);
});
test("dossier à vérifier ou à trier jamais transféré : repris, sauf s'il a déjà un envoi ou si ce n'est pas un lead", async () => {
  requetes = []; reponse = () => [];
  await taches.envoyerDevenusPrets({ jours: 3 });
  const q = requetes.find((x) => /ld_leads/.test(x.sql)).sql.replace(/\s+/g, " ");
  assert.match(q, /l\.statut in \('a_verifier', ?'a_trier'\)/); assert.match(q, /not in \('inconnu', ?'reponse_campagne'\)/); assert.match(q, /l\.statut = 'pret'/);
});
test("les mails repris par la passe sont signalés à l'envoi", async () => {
  requetes = []; reponse = (sql) => (/"ld_mails" m/.test(sql) ? [{ id: 5 }, { id: 6 }] : []);
  const dossier = require("../src/lib/leads/tables/dossier"), vrai = dossier.traiterMail;
  dossier.traiterMail = async (id) => { if (id === 6) throw new Error("CRM"); return {}; };
  const r = await taches.reprendreMails(40); dossier.traiterMail = vrai;
  assert.deepEqual(r.mails, [5]); assert.equal(r.repris, 1); assert.equal(r.erreurs.length, 1);
});

/* 7 */
test("écriture sans réponse du CRM : reprise à l'heure suivante quand rien ne peut être fait deux fois ; l'alerte RGPD « non exposée » n'empêche plus la reprise des autres échecs", async () => {
  const conf = require("../src/lib/leads/tables/conf"), schema = require("../src/lib/leads/tables/schema"), dossier = require("../src/lib/leads/tables/dossier");
  const vrais = [conf.reglages, schema.tables, dossier.traiterMail], inconnu = "Immofacile POST /x : résultat d'écriture inconnu, vérifier avant reprise";
  const lead = (id, op, erreur, contact = null) => ({ id, mail_id: 100 + id, mode: "reel", nature: "lead", bien_crm: "1", contact_crm: contact, recu_le: ilya(120 * MIN), statut: "pret", dossier: JSON.stringify({ execution: { resultats: [{ op, fait: false, erreur }] } }) });
  const L = [lead(1, "creerContact", inconnu), lead(2, "lierBien", inconnu, "9"), lead(3, "creerRecherche", inconnu, "9"), lead(4, "majContact", "HTTP 503", "9"), lead(5, "confirmerRgpd", "contact déclaré non conforme dans Immofacile", "9"),
    { ...lead(6, "creerContact", inconnu), recu_le: ilya(15 * JOUR) }];
  L.push({ ...lead(7, "creerContact", inconnu), dossier: JSON.stringify({ execution: { resultats: [{ op: "creerContact", fait: false, erreur: inconnu }, { op: "lierBien", fait: false, erreur: inconnu }] } }) });
  /* Apimo : chaque écriture est vérifiée avant d'être refaite (rien en double) ; un message d'historique ou une recherche modifiée restent à vérifier */
  const perdu = "Apimo PUT /agencies/{id}/contacts/{id} : résultat d'écriture inconnu, vérifier avant reprise";
  ["lierBien", "creerRecherche", "ajouterConsentement", "majContact", "ajouterAction", "majRecherche"].forEach((op, i) => L.push(lead(10 + i, op, perdu, "1500000009")));
  /* l'alerte « non exposée » est sur presque tous les leads : seule, rien à reprendre ; avec un vrai échec, il est repris */
  const alerte = { op: "confirmerRgpd", fait: false, erreur: "consentement RGPD relu et confirmé ; confirmation conformity non exposée par Immofacile : à vérifier sur la fiche" };
  const avec = (id, ...r) => ({ ...lead(id, "x", "x", "9"), dossier: JSON.stringify({ execution: { resultats: [alerte, ...r.map(([op, erreur]) => ({ op, fait: false, erreur }))] } }) });
  L.push(avec(20), avec(21, ["lierBien", "liaison du contact au bien non confirmée par relecture Immofacile"]), avec(22, ["lierBien", inconnu]), avec(23, ["majContact", inconnu], ["ajouterConsentement", inconnu]), avec(24, ["ajouterAction", inconnu]), avec(26, ["majRecherche", inconnu]), avec(25, ["lierBien", "HTTP 502"], ["confirmerRgpd", "contact déclaré non conforme dans Immofacile"]));
  const repris = [];
  conf.reglages = async () => ({ mode: "reel" }); schema.tables = async () => ({ leads: { getRow: async () => ({ contact_crm: "9", dossier: "{}" }) } }); dossier.traiterMail = async (id) => { repris.push(id); };
  reponse = (sql, p) => (/recu_le >= \$1/.test(sql) ? L.filter((l) => l.recu_le >= p[0] && l.recu_le < p[1]) : []);
  try { const r = await taches.reprendreCrm(); assert.deepEqual(repris.sort(), [101, 102, 103, 104, 107, 110, 111, 112, 113, 121, 122, 123, 126]); assert.equal(r.encore_en_echec.length, 0); assert.equal(r.emails_envoyes, 0); }
  finally { [conf.reglages, schema.tables, dossier.traiterMail] = vrais; }
});
