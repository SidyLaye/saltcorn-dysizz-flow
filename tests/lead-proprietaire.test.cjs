/* Cas réel du 12/12 (lead 30654 ; données fictives ici) : la propriétaire d'un bien sous mandat écrit à l'agence pour
   faire confirmer la révocation de son mandat. L'IA lisait ce mail comme une « réclamation », suivie comme un lead : le
   bien et le négociateur étaient trouvés, la fiche retrouvée dans le CRM n'était pas celle du propriétaire du bien, donc
   rien n'arrêtait le mail : projet de recherche créé à son nom, mail envoyé au négociateur comme une demande d'achat.
   Deux règles fixes (même résultat à chaque fois), qui mettent le lead « à vérifier » : il part au non automatisé et
   rien n'est écrit dans le CRM :
   - une réclamation lue par l'IA est toujours traitée par une personne ;
   - un mail qui parle de révoquer, résilier ou dénoncer un mandat n'est jamais une demande d'achat, quelle que soit la lecture.
   Et une catégorie de plus pour l'IA, « proprietaire » : le courrier d'un propriétaire au sujet de son bien ou de son mandat
   était parfois rangé dans « autre », donc ignoré (lettre de résiliation du 12/11, transmise à personne). Il part
   désormais au non automatisé, sans écriture dans le CRM et sans apprendre de gabarit. */
"use strict";
const assert = require("node:assert/strict");
const L = require("../src/lib/leads");
const IA = L.ia, A = L.apprentissage, T = require("../src/lib/leads/traiter");

const MAIL = { expediteur: '"Camille Vendeuse" <camille.vendeuse@example.org>', destinataire: "contact@agence-exemple.fr", objet: "Révocation de mon mandat exclusif",
  texte: "Bonjour,\nJe vous ai adressé par lettre recommandée la révocation de mon mandat exclusif de vente (bien réf. 40369).\nPouvez-vous me confirmer sa bonne réception et la date de fin du mandat ?\nCordialement,\nCamille Vendeuse\n06 11 22 33 44" };
/* plainte d'un acheteur, sans rapport avec un mandat */
const PLAINTE = { ...MAIL, objet: "Sans nouvelles depuis ma visite", texte: "Bonjour,\nJ'ai visité la maison de Cahors (bien réf. 40369) il y a trois semaines et personne ne me rappelle malgré mes messages. Je suis très mécontente.\nCordialement,\nCamille Vendeuse\n06 11 22 33 44" };
/* courrier de propriétaire sans les mots de la fin de mandat : seule l'IA peut le reconnaître */
const SUIVI = { ...MAIL, objet: "Ma maison en vente chez vous", texte: "Bonjour,\nMa maison est en vente chez vous depuis mars (bien réf. 40369).\nPouvez-vous m'envoyer le compte rendu des visites et me dire si une baisse du prix est utile ?\nCordialement,\nCamille Vendeuse\n06 11 22 33 44" };
/* le même sans référence : aucun bien retrouvé */
const SANS_REF = { ...SUIVI, texte: SUIVI.texte.replace(" (bien réf. 40369)", "") };
const ACHETEUR = { ...MAIL, objet: "Demande de visite", texte: "Bonjour,\nJe souhaite visiter la maison de Cahors (bien réf. 40369). Est-elle toujours disponible ?\nCordialement,\nCamille Vendeuse\n06 11 22 33 44" };
const conf = { domaines_agence: ["agence-exemple.fr"], portails: [], routage: { personnes: [] }, etapes: { notification: false } };
const lecture = (nature, confiance = 0.92) => ({ nature, confiance_nature: confiance, prenom: "Camille", nom: "Vendeuse", email: "camille.vendeuse@example.org",
  telephone: "06 11 22 33 44", reference: "40369", justification: "une phrase" });
const ia = (nature, confiance) => IA.creer({ appeler: async () => JSON.stringify(lecture(nature, confiance)), essais: 1 });
/* le bien appartient à la fiche 555 ; la personne qui écrit est retrouvée sous une autre fiche (777) : le contrôle
   « le contact est le propriétaire du bien » ne peut donc pas la reconnaître */
const crm = () => L.ADAPTATEURS.memoire.creer({ biens: [{ id: 60000369, reference: "40369", prix: 320000, ville: "Cahors", code_postal: "46000", negociateur_id: "900001", proprietaire_id: 555 }],
  contacts: [{ id: 777, email: "camille.vendeuse@example.org", prenom: "Camille", nom: "Vendeuse" }] });
const PROPRIETAIRE = /^à vérifier : le mail vient d'un propriétaire au sujet de son bien ou de son mandat \(lu par l'IA\), pas d'un acquéreur$/;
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

  /* 6. témoin : une vraie demande d'achat sur le même bien passe « prêt » comme avant */
  const c6 = crm();
  const d6 = await T.traiter(ACHETEUR, c6, conf, { ia: ia("lead"), gabarits: A.memoire() });
  assert.equal(d6.statut, "pret", JSON.stringify(d6.motifs));
  assert.ok(!d6.motifs.some((m) => RECLAMATION.test(m) || MANDAT.test(m) || PROPRIETAIRE.test(m)));

  /* 7. l'IA a le droit de dire « proprietaire » : la nature n'est plus rabattue sur « autre », la consigne décrit le cas,
     et la demande d'estimation ou de mise en vente reste une estimation */
  assert.deepEqual(IA.NATURES, ["lead", "recherche", "estimation", "reclamation", "proprietaire", "notification", "test", "autre"]);
  assert.ok(IA.SCHEMA.properties.nature.enum.includes("proprietaire"));
  assert.equal(IA.verifier(lecture("proprietaire"), SUIVI.texte, SUIVI).sortie.nature, "proprietaire");
  assert.match(IA.construirePrompt(SUIVI, SUIVI.texte), /\nproprietaire — [^\n]*mandat/);
  assert.match(IA.PROMPT, /\nestimation — une personne veut faire estimer ou vendre son bien\n/);

  /* 8. lecture : le mail est suivi (il n'est plus ignoré), avec la marque « écrit par un propriétaire » ;
     IA peu sûre : à trier, sans marque, comme toute lecture peu sûre ; un acquéreur n'est pas marqué */
  const r8 = await L.lire(SUIVI, conf, { ia: ia("proprietaire", 0.95) });
  assert.equal(r8.nature, "lead"); assert.equal(r8.proprietaire_ecrit, true); assert.equal(r8.lecture.ia.nature, "proprietaire");
  const doute = await L.lire(SUIVI, conf, { ia: ia("proprietaire", 0.5) });
  assert.equal(doute.nature, "inconnu"); assert.ok(!doute.proprietaire_ecrit);
  assert.ok(!(await L.lire(SUIVI, conf, { ia: ia("lead") })).proprietaire_ecrit);
  /* témoin de l'ancien défaut : lu « autre », le mail est ignoré */
  assert.equal((await T.traiter(SUIVI, crm(), conf, { ia: ia("autre", 0.95) })).statut, "ignore");

  /* 9. de bout en bout : à vérifier → non automatisé, rien dans le CRM, aucun gabarit appris ; avec ou sans bien retrouvé */
  const store = A.memoire(), c9 = crm();
  const d9 = await T.traiter(SUIVI, c9, conf, { ia: ia("proprietaire", 0.95), gabarits: store });
  assert.equal(d9.bien && d9.bien.id, 60000369); assert.equal(d9.statut, "a_verifier", JSON.stringify(d9.motifs));
  assert.ok(d9.motifs.some((m) => PROPRIETAIRE.test(m)), JSON.stringify(d9.motifs));
  await nonAutomatise(d9, c9);
  assert.equal((await store.lister()).length, 0, "aucun gabarit appris d'un courrier de propriétaire");
  const c9b = crm();
  const d9b = await T.traiter(SANS_REF, c9b, conf, { ia: ia("proprietaire", 0.95), gabarits: A.memoire() });
  assert.ok(!d9b.bien); assert.equal(d9b.statut, "a_verifier", JSON.stringify(d9b.motifs));
  assert.ok(d9b.motifs.some((m) => PROPRIETAIRE.test(m)), JSON.stringify(d9b.motifs));
  await nonAutomatise(d9b, c9b);
  /* le transfert au non automatisé ne part que pour une nature suivie : « lead », pas « inconnu » */
  assert.equal(d9b.extraction.nature, "lead");

  /* 10. fin de mandat lue « proprietaire » : une seule raison, celle des mots du mail */
  const d10 = await T.traiter(MAIL, crm(), conf, { ia: ia("proprietaire", 0.95), gabarits: A.memoire() });
  assert.equal(d10.statut, "a_verifier"); assert.ok(d10.motifs.some((m) => MANDAT.test(m)) && !d10.motifs.some((m) => PROPRIETAIRE.test(m)), JSON.stringify(d10.motifs));

  console.log("lead-proprietaire : OK");
})().catch((e) => { console.error("ÉCHEC lead-proprietaire :", e.message); process.exit(1); });
