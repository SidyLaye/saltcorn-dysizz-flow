/* Lecture « à vérifier » validée automatiquement quand tout est prouvé ; référence + suffixe (-EXCL). */
const assert = require("assert");
const T = require("../src/lib/leads/traiter");
const { variantes, rapprocher } = require("../src/lib/leads/rapprochement");

const MAIL = "Demande d'information concernant un bien - AGENCE HAMILTON\n\"Maisons & Appartements\" <demandeinfo@maisonsetappartements.fr>\n" +
  "Nom : Durand Prénom : Claire Téléphone : +44 7700 900123 E-mail : claire.durand@example.org " +
  "Cette demande concerne le bien suivant : Maison à vendre - Bidache Référence : 64000000001 Prix : 1 895 000 € 64520";
const MOTIF = "nouvel expéditeur « maisonsetappartements.fr » : lu par les règles générales";
const dossier = (o = {}) => ({
  extraction: { nature: "lead", contact: { nom: "Durand", prenom: "Claire", email: "claire.durand@example.org", telephone: "+447700900123" },
    bien: { reference: "64000000001", prix: 1895000, code_postal: "64520" }, ...(o.extraction || {}) },
  motifs: [MOTIF, ...(o.motifs || [])], alertes: [], actions: [],
  bien: { id: 60000001, prix: 1895000, code_postal: "64520", ...(o.bien || {}) }, rapprochement: { confiance: "haute" },
  negociateur: "negociateur" in o ? o.negociateur : "900001", contact: { action: "creer" },
  interne: { texte_mail: o.texte ?? MAIL, motif_lecture: MOTIF },
});
const fin = (d) => T.etapeDestinataires(d, { etapes: { notification: false } });

(async () => {
  /* 1. tout est prouvé : le lead passe, la raison est gardée en alerte */
  let d = fin(dossier());
  assert.strictEqual(d.statut, "pret", "lecture prouvée → prêt");
  assert.ok(d.alertes.some((a) => /validé automatiquement/.test(a)) && !d.motifs.length, "motif devenu alerte");
  /* 2. une valeur lue n'est pas dans le mail */
  d = fin(dossier({ texte: MAIL.replace("claire.durand@example.org", "") }));
  assert.strictEqual(d.statut, "a_verifier"); assert.ok(/valeur lue absente du mail : e-mail/.test(d.motifs[0]), d.motifs[0]);
  /* 3. le prix du mail contredit le bien choisi (cas réel du lead 12339) */
  d = fin(dossier({ bien: { prix: 299900 } }));
  assert.strictEqual(d.statut, "a_verifier"); assert.ok(/prix du mail 1 895 000 € ≠ prix du bien 299 900 €/.test(d.motifs[0].replace(/ /g, " ")), d.motifs[0]);
  /* 4. code postal différent, pas de négociateur, bien trouvé sur deux critères */
  assert.ok(/code postal du mail 64520 ≠/.test(fin(dossier({ bien: { code_postal: "64200" } })).motifs[0]));
  assert.ok(/aucun négociateur/.test(fin(dossier({ negociateur: null })).motifs.join(" ")));
  const basse = dossier(); basse.rapprochement.confiance = "basse";
  assert.strictEqual(fin(basse).statut, "a_verifier", "bien sur deux critères : pas de validation automatique");
  /* 5. un autre doute garde la main humaine, même si la lecture est prouvée */
  d = fin(dossier({ motifs: ["à vérifier : le mail vient du propriétaire du bien (vendeur), pas d'un acquéreur"] }));
  assert.strictEqual(d.statut, "a_verifier"); assert.strictEqual(d.motifs.length, 2);
  /* 6. sans motif de lecture : rien ne change */
  const neutre = dossier(); neutre.motifs = []; neutre.interne.motif_lecture = null;
  assert.strictEqual(fin(neutre).statut, "pret");

  /* 7. référence + suffixe : « 33074 » du mail = « 33074-EXCL » du CRM */
  assert.ok(variantes("33074").some((v) => v.valeur === "33074-EXCL" && v.etape === "reference_suffixe"));
  assert.ok(!variantes("33074-EXCL").some((v) => /EXCL-EXCL/i.test(v.valeur)), "pas de double suffixe");
  const CATALOGUE = [{ id: 61000001, reference: "33074-EXCL", prix: 179000, ville: "SAINTE CROIX", code_postal: "81150", type: "maison" }];
  const crm = { bienParId: async () => null, biensParCriteres: async () => [],
    nom: "memoire", biensParReference: async (ref) => CATALOGUE.filter((b) => b.reference.toLowerCase() === String(ref).toLowerCase()) }; // recherche exacte, comme Immofacile
  let r = await rapprocher({ bien: { reference: "33074", ville: "STE-CROIX", code_postal: "81150" } }, crm);
  assert.strictEqual(r.bien && r.bien.id, 61000001, "trouvé par la référence + suffixe"); assert.strictEqual(r.methode, "reference_suffixe");
  r = await rapprocher({ bien: { reference: "33074", code_postal: "75001" } }, crm);
  assert.ok(!r.bien, "suffixe mais code postal contraire : refusé");
  r = await rapprocher({ bien: { reference: "33074" } }, crm);
  assert.ok(!r.bien, "suffixe sans aucun fait pour confirmer : refusé");
  r = await rapprocher({ bien: { reference: "33074" } }, crm, { texte: "Je suis intéressée par la maison (réf. 33074-excl, 179 000 €)" });
  assert.strictEqual(r.bien && r.bien.id, 61000001, "référence + suffixe écrite telle quelle dans le mail : preuve suffisante");
  /* 7 bis. Leboncoin colle la référence double : « 11811181 » pour « 1181_1181 » (Sidy, 01/01/2027) */
  const val = (ref) => variantes(ref).filter((v) => v.etape === "reference_complete").map((v) => v.valeur);
  assert.deepStrictEqual(val("11811181"), ["11811181", "1181_1181"]); assert.deepStrictEqual(val("010010"), ["010010", "010_010"]); assert.deepStrictEqual(val("7000000170000001"), ["7000000170000001", "70000001_70000001"]);
  for (const r of ["1111", "1515", "33074", "118111811", "11811182", "1181_1181"]) assert.ok(!val(r).some((v) => v !== r && /_/.test(v)), r + " : rien à recoller");
  const DOUBLES = [{ id: 61000011, reference: "1181_1181", prix: 1190000, surface: 200, pieces: 6, type: "maison", ville: "Villedessai", code_postal: "06990" },
    { id: 61000012, reference: "AC-1", prix: 1245000, surface: 180, pieces: 6, type: "maison", ville: "Autreville", code_postal: "64000" }, { id: 61000013, reference: "1515", prix: 300000, code_postal: "16000" }, { id: 61000014, reference: "15_15", prix: 300000, code_postal: "16000" }];
  const crmD = (L) => ({ nom: "memoire", bienParId: async () => null, tousLesBiens: async () => L, biensParReference: async (ref) => L.filter((b) => b.reference.toLowerCase() === String(ref).toLowerCase()) });
  const colle = { reference: "11811181", prix: 1245000, surface: 180, pieces: 6, type: "maison", ville: "Villedessai", code_postal: "06990" };
  r = await rapprocher({ bien: colle }, crmD(DOUBLES)); assert.deepStrictEqual([r.bien && r.bien.id, r.methode, r.confiance], [61000011, "reference_complete", "haute"], "la référence passe avant un bien d'une autre agence au même prix");
  r = await rapprocher({ bien: { reference: "11811181" } }, crmD(DOUBLES)); assert.strictEqual(r.bien && r.bien.id, 61000011, "référence seule");
  r = await rapprocher({ bien: { reference: "11811181", prix: 90000, surface: 30 } }, crmD(DOUBLES)); assert.ok(!r.bien, "deux faits contraires : refusé");
  r = await rapprocher({ bien: { reference: "11811181" } }, crmD([...DOUBLES, { id: 61000015, reference: "11811181", prix: 1 }])); assert.strictEqual(r.bien && r.bien.id, 61000015, "une vraie référence écrite ainsi passe d'abord");
  r = await rapprocher({ bien: { reference: "1515", prix: 300000 } }, crmD(DOUBLES)); assert.strictEqual(r.bien && r.bien.id, 61000013, "une vraie référence courte ne change pas");
  /* 8. référence changée dans le CRM depuis le premier traitement : le bien du dossier ouvert est repris si un fait le confirme */
  const crm2 = { nom: "memoire", biensParReference: async () => [], biensParCriteres: async () => [],
    bienParId: async (id) => (String(id) === "60000001" ? { id: 60000001, reference: "40001", prix: 480000, code_postal: "75001" } : null) };
  r = await rapprocher({ bien: { reference: "64000000001", prix: 480000 } }, crm2, { sansCriteres: true, bienConnu: "60000001" });
  assert.strictEqual(r.bien && r.bien.id, 60000001); assert.strictEqual(r.methode, "bien_deja_retenu"); assert.ok(/dossier déjà ouvert/.test(r.alertes.join(" ")));
  r = await rapprocher({ bien: { reference: "64000000001", prix: 250000 } }, crm2, { sansCriteres: true, bienConnu: "60000001" });
  assert.ok(!r.bien, "bien déjà retenu mais prix du mail différent : refusé");
  r = await rapprocher({ bien: { reference: "64000000001" } }, crm2, { sansCriteres: true, bienConnu: "60000001" });
  assert.ok(!r.bien, "bien déjà retenu sans aucun fait pour confirmer : refusé");
  /* 9. annonce affichée dans la commune voisine : le code postal réel du bien, cité par le mail, confirme aussi */
  const crm3 = { bienParId: async () => null, biensParCriteres: async () => [],
    nom: "memoire", biensParReference: async (ref) => (ref === "40002-EXCL" ? [{ id: 60000002, reference: "40002-EXCL", ville: "VILLE AFFICHEE", code_postal: "92100", ville_reelle: "VILLE REELLE", code_postal_reel: "75001" }] : []) };
  r = await rapprocher({ bien: { reference: "40002", code_postal: "75001", ville: "Ville Reelle" } }, crm3, { sansCriteres: true });
  assert.strictEqual(r.bien && r.bien.id, 60000002, "code postal réel accepté");
  r = await rapprocher({ bien: { reference: "40002", code_postal: "92100" } }, crm3, { sansCriteres: true });
  assert.strictEqual(r.bien && r.bien.id, 60000002, "code postal affiché toujours accepté");
  r = await rapprocher({ bien: { reference: "40002", code_postal: "33000" } }, crm3, { sansCriteres: true });
  assert.ok(!r.bien, "autre département que les deux codes postaux : refusé");
  console.log("validation automatique de la lecture OK : valeurs ancrées dans le mail, prix et code postal du bien, négociateur, autre doute ; référence + suffixe -EXCL confirmée par un fait");
})().catch((e) => { console.error(e); process.exit(1); });
