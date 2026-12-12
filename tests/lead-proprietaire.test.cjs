/* Cas réel du 12/12 (lead 30654 ; données fictives ici) : la propriétaire d'un bien sous mandat écrit à l'agence pour
   faire confirmer la révocation de son mandat. L'IA lisait ce mail comme une « réclamation », suivie comme un lead : le
   bien et le négociateur étaient trouvés, la fiche retrouvée dans le CRM n'était pas celle du propriétaire du bien, donc
   rien n'arrêtait le mail : projet de recherche créé à son nom, mail envoyé au négociateur comme une demande d'achat.
   Deux règles fixes (même résultat à chaque fois), qui mettent le lead « à vérifier » : il part au non automatisé et
   rien n'est écrit dans le CRM :
   - une réclamation lue par l'IA est toujours traitée par une personne ;
   - un mail qui parle de révoquer, résilier ou dénoncer un mandat n'est jamais une demande d'achat, quelle que soit la lecture. */
"use strict";
const assert = require("node:assert/strict");
const L = require("../src/lib/leads");
const IA = L.ia, A = L.apprentissage, T = require("../src/lib/leads/traiter");

const MAIL = { expediteur: '"Camille Vendeuse" <camille.vendeuse@example.org>', destinataire: "contact@agence-exemple.fr", objet: "Révocation de mon mandat exclusif",
  texte: "Bonjour,\nJe vous ai adressé par lettre recommandée la révocation de mon mandat exclusif de vente (bien réf. 40369).\nPouvez-vous me confirmer sa bonne réception et la date de fin du mandat ?\nCordialement,\nCamille Vendeuse\n06 11 22 33 44" };
/* plainte d'un acheteur, sans rapport avec un mandat */
const PLAINTE = { ...MAIL, objet: "Sans nouvelles depuis ma visite", texte: "Bonjour,\nJ'ai visité la maison de Cahors (bien réf. 40369) il y a trois semaines et personne ne me rappelle malgré mes messages. Je suis très mécontente.\nCordialement,\nCamille Vendeuse\n06 11 22 33 44" };
const ACHETEUR = { ...MAIL, objet: "Demande de visite", texte: "Bonjour,\nJe souhaite visiter la maison de Cahors (bien réf. 40369). Est-elle toujours disponible ?\nCordialement,\nCamille Vendeuse\n06 11 22 33 44" };
const conf = { domaines_agence: ["agence-exemple.fr"], portails: [], routage: { personnes: [] }, etapes: { notification: false } };
const lecture = (nature, confiance = 0.92) => ({ nature, confiance_nature: confiance, prenom: "Camille", nom: "Vendeuse", email: "camille.vendeuse@example.org",
  telephone: "06 11 22 33 44", reference: "40369", justification: "une phrase" });
const ia = (nature, confiance) => IA.creer({ appeler: async () => JSON.stringify(lecture(nature, confiance)), essais: 1 });
/* le bien appartient à la fiche 555 ; la personne qui écrit est retrouvée sous une autre fiche (777) : le contrôle
   « le contact est le propriétaire du bien » ne peut donc pas la reconnaître */
const crm = () => L.ADAPTATEURS.memoire.creer({ biens: [{ id: 60000369, reference: "40369", prix: 320000, ville: "Cahors", code_postal: "46000", negociateur_id: "900001", proprietaire_id: 555 }],
  contacts: [{ id: 777, email: "camille.vendeuse@example.org", prenom: "Camille", nom: "Vendeuse" }] });
const RECLAMATION = /^à vérifier : réclamation \(lue par l'IA\)/, MANDAT = /propriétaire.*révocation ou résiliation de mandat.*pas d'un acquéreur/;
const nonAutomatise = async (d, c) => { assert.equal((await T.executer(d, c, { mode: "reel" })).non_automatise, true); assert.equal(c.ecritures.length, 0, "aucune écriture CRM"); };

(async () => {
  /* 1. le cas du 12/12 tel qu'il s'est produit : lu « réclamation », bien et négociateur trouvés → à vérifier, les deux raisons sont dites */
  const c1 = crm();
  const d1 = await T.traiter(MAIL, c1, conf, { ia: ia("reclamation"), gabarits: A.memoire() });
  assert.equal(d1.bien && d1.bien.id, 60000369, "le bien du mandat est retrouvé : " + JSON.stringify(d1.motifs));
  assert.equal(d1.contact.id, 777, "fiche retrouvée, différente de celle du propriétaire du bien");
  assert.equal(d1.statut, "a_verifier", JSON.stringify(d1.motifs));
  assert.ok(d1.motifs.some((m) => RECLAMATION.test(m)) && d1.motifs.some((m) => MANDAT.test(m)), JSON.stringify(d1.motifs));
  await nonAutomatise(d1, c1);

  /* 2. toute réclamation lue par l'IA part au non automatisé, même sans rapport avec un mandat */
  const c2 = crm();
  const d2 = await T.traiter(PLAINTE, c2, conf, { ia: ia("reclamation"), gabarits: A.memoire() });
  assert.equal(d2.extraction.nature, "lead", "une réclamation reste suivie comme une demande, elle n'est pas jetée");
  assert.equal(d2.statut, "a_verifier", JSON.stringify(d2.motifs));
  assert.ok(d2.motifs.some((m) => RECLAMATION.test(m)) && !d2.motifs.some((m) => MANDAT.test(m)), JSON.stringify(d2.motifs));
  await nonAutomatise(d2, c2);

  /* 3. fin de mandat lue « lead » par l'IA : les mots du mail suffisent */
  const c3 = crm();
  const d3 = await T.traiter(MAIL, c3, conf, { ia: ia("lead"), gabarits: A.memoire() });
  assert.equal(d3.statut, "a_verifier", JSON.stringify(d3.motifs));
  assert.ok(d3.motifs.some((m) => MANDAT.test(m)) && !d3.motifs.some((m) => RECLAMATION.test(m)), JSON.stringify(d3.motifs));
  await nonAutomatise(d3, c3);

  /* 4. référence écrite dans l'objet : les règles lisent seules un mail « direct » complet, l'IA n'est pas appelée ;
     la règle fixe l'envoie quand même au non automatisé */
  let appels = 0;
  const muette = IA.creer({ appeler: async () => { appels++; return JSON.stringify(lecture("lead")); }, essais: 1 });
  const c4 = crm();
  const d4 = await T.traiter({ ...MAIL, objet: "Révocation de mon mandat exclusif réf. 40369" }, c4, conf, { ia: muette, gabarits: A.memoire() });
  assert.equal(d4.extraction.nature, "direct"); assert.equal(appels, 0, "mail direct complet : pas d'appel à l'IA");
  assert.equal(d4.statut, "a_verifier", JSON.stringify(d4.motifs));
  assert.ok(d4.motifs.some((m) => MANDAT.test(m)), JSON.stringify(d4.motifs));
  await nonAutomatise(d4, c4);

  /* 5. autres formulations (résiliation, dénonciation, anglais) ; et ce qui ne doit PAS déclencher la règle */
  for (const t of ["Nous résilions le mandat de vente n° 4512 à compter de ce jour.", "Dénonciation des mandats exclusifs de vente n° 100 et n° 101",
    "Je souhaite mettre fin à mon mandat.", "Notre mandat a été résilié par courrier recommandé.", "I hereby terminate the sale mandate for my house."])
    assert.ok(T.FIN_MANDAT.test(t), "doit être reconnu : " + t);
  for (const t of ["Je souhaite visiter la maison, est-elle sous mandat exclusif ?", "Quelle est la date de fin du mandat ?", "J'ai résilié mon bail et je cherche une maison.",
    "Bonjour, je vous donne mandat pour vendre mon appartement."])
    assert.ok(!T.FIN_MANDAT.test(t), "ne doit pas être reconnu : " + t);

  /* 6. témoin : une vraie demande d'achat sur le même bien passe « prêt » comme avant, et la consigne donnée à l'IA n'a pas changé */
  const c6 = crm();
  const d6 = await T.traiter(ACHETEUR, c6, conf, { ia: ia("lead"), gabarits: A.memoire() });
  assert.equal(d6.statut, "pret", JSON.stringify(d6.motifs));
  assert.ok(!d6.motifs.some((m) => RECLAMATION.test(m) || MANDAT.test(m)));
  assert.deepEqual(IA.NATURES, ["lead", "recherche", "estimation", "reclamation", "notification", "test", "autre"]);

  console.log("lead-proprietaire : OK");
})().catch((e) => { console.error("ÉCHEC lead-proprietaire :", e.message); process.exit(1); });
