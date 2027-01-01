"use strict";
/* Un mail de portail, de bout en bout, avec Immofacile et Apimo : le bon bien, une seule fiche par personne, le bon logiciel. Données inventées. */
const assert = require("node:assert/strict");
const T = require("../src/lib/leads/traiter"), Apimo = require("../src/lib/leads/crm/apimo"), Deux = require("../src/lib/leads/crm/deux"), Me = require("../src/lib/leads/crm/memoire"), { memoire } = require("../src/lib/leads/dossiers");
const { MAILS } = require("./fixtures-leads.cjs"), { faux, bien } = require("./faux-apimo.cjs"), { fauxImmo, fiche } = require("./faux-immo.cjs");
const PERSONNES = [{ id: "501", nom: "ESSAI Ana", email: "ana@agence.example", role: "negociateur", actif: true, agence_id: "5001" }, { id: "502", nom: "Bob TEST", email: "bob@agence.example", role: "negociateur", actif: true, agence_id: "5002" }];
const CONF = { domaines_agence: ["agence.example"], consentement: { actif: true }, agences: [{ id: "5001", nom: "Agence d'essai", boites: [] }, { id: "5002", nom: "Autre agence", boites: [] }], routage: { personnes: PERSONNES }, origines: [{ id: 3, code: "leboncoin", libelle: "Leboncoin" }] };
const N = (n) => 15e8 + n, json = (x) => JSON.parse(JSON.stringify(x));
const mail = (ref, prix = "850000", qui = "paul.test@example.org") => { const m = json(MAILS.leboncoin); for (const k of ["texte", "html"]) if (m[k]) m[k] = m[k].replace(/30123/g, ref).replace(/245000/g, prix).replace(/paul\.test@example\.org/g, qui).replace(/Cahors/g, "Villedessai").replace(/46000/g, "06990").replace(/120 m²/g, "142 m²"); m.objet = m.objet.replace("120 m²", "142 m²"); return { ...m, date: "2026-12-31T08:00:00Z" }; };
const monter = (o = {}) => { const A = faux(o.apimo), I = fauxImmo(o.immo), magasin = Apimo.magasinMemoire(), reglages = { agences: { 11: "5001" }, personnes: PERSONNES, sous_origines: { leboncoin: 77 }, ...(o.reglages || {}) };
  return { A, I, dossiers: memoire(), crm: Deux.creer({ immo: I.crm, reglages, magasin, maintenant: () => A.heure, apimo: Apimo.creer({ secret: async () => "5999:jeton", fetch: A.fetch, attendre: async () => {}, maintenant: () => A.heure, magasin, apimo: reglages }) }) }; };
/* comme le workflow : étape par étape, avec un aller-retour JSON, puis le plan exécuté et le dossier rangé */
const passer = async (t, m, conf = CONF) => {
  let d = json(await T.etapeLire(m, conf, { dossiers: t.dossiers })); d = json(await T.etapeBien(d, t.crm, conf)); d = json(await T.etapeContact(d, t.crm, conf)); d = json(T.etapeConsentement(d, m, conf)); d = json(T.etapeDestinataires(d, conf));
  const ex = await T.executer(d, t.crm, { mode: "reel" }); await t.dossiers.enregistrer(d, ex, new Date(m.date)); return { d, ex, ok: ex.resultats.every((r) => r.fait || r.ignore) };
};

(async () => {
  /* 1. bien présent dans les deux : tout s'écrit dans Apimo, une fois, sans rien écrire dans Immofacile */
  let t = monter(), r = await passer(t, mail("V12"));
  assert.equal(r.d.statut, "pret", JSON.stringify(r.d.motifs)); assert.deepEqual([r.d.bien.id, r.d.negociateur, r.d.agence.id, r.d.contact.action, r.d.contact.logiciel], [61000001, "501", "5001", "creer", "apimo"]); assert.ok(r.ok, JSON.stringify(r.ex.resultats));
  assert.deepEqual(r.d.actions.map((a) => a.op), ["creerContact", "lierBien", "creerRecherche", "ajouterConsentement"], "pas de case RGPD d'Immofacile"); assert.equal(t.I.ecritures().length, 0);
  assert.deepEqual([t.A.contacts.length, t.A.actions.length, t.A.demandes.length], [1, 1, 1]); let c = t.A.contacts[0]; assert.deepEqual([c.firstname, c.email, c.user, c.subscriptions[0].optout], ["Paul", "paul.test@example.org", 9, "0"]);
  let x = t.A.demandes[0]; assert.deepEqual([x.contact, x.auto, x.locations, x.price.max, x.country, x.subreferral, x.user], [c.id, false, [5], 850000, "FR", 77, 9]); assert.match(x.comment, /visiter samedi/); assert.ok(!JSON.stringify(r.d).includes("Une villa calme"), "le dossier ne garde ni l'annonce ni les photos");
  /* le même mail rejoué, puis une relance : rien en double */
  r = await passer(t, mail("V12")); assert.ok(r.ok, JSON.stringify(r.ex.resultats)); assert.equal(r.d.contact.action, "mettre_a_jour"); r = await passer(t, { ...mail("V12"), date: "2026-12-31T09:00:00Z" }); assert.ok(r.ok);
  assert.deepEqual([t.A.contacts.length, t.A.actions.length, t.A.demandes.length, t.dossiers.liste.length], [1, 1, 1, 1]); assert.equal(t.I.ecritures().length, 0);

  /* 2. la même personne sur un bien d'une autre agence : fiche dans Immofacile, dossier à part, chacun garde la sienne */
  t.I.biens.push(fiche({ id: 62000001, reference: "45678", agence_fiche: 5002, negociateur_id: 502, prix: 850000 })); r = await passer(t, mail("45678")); assert.ok(r.ok, JSON.stringify(r.ex.resultats)); assert.deepEqual([r.d.bien.id, r.d.contact.logiciel, r.d.agence.id], [62000001, "immofacile", "5002"]); assert.match(r.d.contact.trace.join(), /déjà connue dans Apimo/);
  assert.deepEqual([t.I.contacts.length, t.I.liens.length, t.I.recherches.length, t.I.consentements.length, t.I.rgpd.length], [1, 1, 1, 1, 1]); assert.equal(t.I.recherches[0].ville_id, undefined); assert.equal(t.A.contacts.length, 1);
  await passer(t, mail("45678")); r = await passer(t, mail("V12")); assert.ok(r.ok); assert.deepEqual([t.I.contacts.length, t.I.recherches.length, t.A.contacts.length, t.A.demandes.length, t.dossiers.liste.length], [1, 1, 1, 1, 2]); assert.equal(r.d.contact.id, N(t.A.contacts[0].id));

  /* 3. dossier déjà ouvert dans Immofacile avant Apimo : on continue dans Immofacile, sans fiche neuve */
  t = monter({ immo: { contacts: [{ id: 88, email: "paul.test@example.org", prenom: "Paul", nom: "Lefèvre", negociateur: 501, agence: 5001, origine: 3, telephones: [] }] } }); t.dossiers.liste.push({ id: "d1", email: "paul.test@example.org", bien_id: "61000001", contact_id: "88", recherche_id: "5", messages: [], maj_le: "2026-12-01" });
  r = await passer(t, mail("V12")); assert.ok(r.ok, JSON.stringify(r.ex.resultats)); assert.deepEqual([r.d.contact.id, r.d.contact.logiciel, t.A.contacts.length, t.I.contacts.length, t.dossiers.liste.length], [88, "immofacile", 0, 1, 1]);
  /* dossier ouvert sous le numéro d'Apimo, fiche Immofacile créée ensuite : même dossier */
  t = monter({ immo: { biens: [] } }); r = await passer(t, mail("V12")); assert.equal(r.d.bien.id, N(700001)); t.I.biens.push(fiche()); r = await passer(t, mail("V12")); assert.equal(r.d.bien.id, 61000001); assert.deepEqual([t.dossiers.liste.length, t.A.contacts.length, t.A.demandes.length], [1, 1, 1]);

  /* 4. le propriétaire du bien écrit : à vérifier, rien n'est écrit, même si sa fiche n'est que dans Immofacile */
  t = monter({ immo: { contacts: [{ id: 7777, email: "paul.test@example.org", telephones: [] }] } }); r = await passer(t, mail("V12")); assert.equal(r.d.statut, "a_verifier"); assert.match(r.d.motifs.join(), /propriétaire du bien/); assert.equal(t.A.ecritures().length + t.I.ecritures().length, 0);

  /* 5. Apimo muet au moment du lead : rien créé à l'aveugle, dit ; la reprise crée une seule fiche */
  t = monter(); t.A.panne = () => "reseau"; r = await passer(t, mail("V12_V12")); assert.equal(r.d.statut, "a_verifier"); assert.match(r.d.motifs.join(), /recherche du contact CRM indisponible/); assert.equal(t.I.ecritures().length, 0); t.A.panne = null; t.A.heure += 3 * 60e3; r = await passer(t, mail("V12_V12")); assert.ok(r.ok && r.d.statut === "pret", JSON.stringify(r.d.motifs)); assert.deepEqual([t.A.contacts.length, t.dossiers.liste.length], [1, 1]);
  /* le lien contact-bien échoue une fois : la reprise le refait, sans deuxième recherche */
  t = monter(); t.A.panne = (m, c) => (m === "POST" && /actions$/.test(c) ? 400 : null); r = await passer(t, mail("V12")); assert.equal(r.ok, false); assert.deepEqual([t.A.actions.length, t.A.demandes.length], [0, 1]);
  t.A.panne = null; t.A.heure += 3 * 60e3; r = await passer(t, mail("V12")); assert.ok(r.ok, JSON.stringify(r.ex.resultats)); assert.deepEqual([t.A.contacts.length, t.A.actions.length, t.A.demandes.length], [1, 1, 1], "lien refait"); await passer(t, mail("V12")); assert.equal(t.A.actions.length, 1);

  /* Apimo muet pendant la lecture du bien puis de retour : rien n'est créé tant qu'on ne sait pas où est le bien ; ensuite, Immofacile seul (bien absent d'Apimo) */
  t = monter({ apimo: { biens: [bien({ id: 700009, reference: "AUTRE1" })] } }); t.A.panne = (m, c) => (/properties$/.test(c) ? "reseau" : null); r = await passer(t, mail("V12_V12")); assert.equal(r.d.statut, "a_verifier", JSON.stringify(r.d.motifs)); assert.equal(t.A.ecritures().length + t.I.ecritures().length, 0);
  t.A.panne = null; t.A.heure += 3 * 60e3; r = await passer(t, mail("V12_V12")); assert.ok(r.ok && r.d.statut === "pret"); assert.deepEqual([t.A.contacts.length, t.A.demandes.length, t.I.contacts.length, t.I.recherches.length], [0, 0, 1, 1]);

  /* dossier ouvert dans Apimo, puis un passage où le bien n'est pas retrouvé, pour une personne connue aussi dans Immofacile : le dossier reste dans Apimo */
  t = monter({ immo: { contacts: [{ id: 88, email: "paul.test@example.org", prenom: "Paul", nom: "Lefèvre", negociateur: 501, agence: 5001, origine: 3, telephones: [] }] } }); r = await passer(t, mail("V12")); assert.ok(r.ok); const fiche1 = r.d.contact.id || t.dossiers.liste[0].contact_id; assert.ok(Number(fiche1) >= 15e8 || Number(t.dossiers.liste[0].contact_id) >= 15e8);
  t.I.panne = (n) => (/^bien/.test(n) ? 500 : null); t.A.panne = (m, c) => (/properties$/.test(c) ? "reseau" : null); t.A.heure += 26 * 3600e3; await passer(t, mail("V12")).catch(() => {}); t.I.panne = t.A.panne = null; t.A.heure += 3 * 60e3; r = await passer(t, mail("V12")); assert.ok(r.ok, JSON.stringify(r.ex.resultats));
  assert.ok(Number(t.dossiers.liste[0].contact_id) >= 15e8, "le dossier est resté dans Apimo"); assert.deepEqual([t.A.demandes.length, t.I.recherches.length], [1, 0]);

  /* négociateur du bien inconnu de l'équipe : dit */
  t = monter({ apimo: { biens: [bien({ id: 700002, reference: "SEUL9", user: { id: 6, firstname: "Hors", lastname: "Equipe", email: "hors@agence.example" } })] }, immo: { biens: [] } }); r = await passer(t, mail("SEUL9")); assert.match(r.d.alertes.join(), /Hors Equipe/); assert.equal(r.d.statut, "a_verifier"); assert.equal(t.A.ecritures().length, 0);
  /* négociateur de l'équipe sans compte Apimo, contact déjà dans Apimo chez un autre : il passe à l'utilisateur du bien ; rien à reprendre toutes les heures */
  { const equipe = [...PERSONNES, { id: "503", nom: "Accueil ESSAI", email: "accueil@agence.example", role: "negociateur", actif: true, agence_id: "5001" }], conf = { ...CONF, routage: { personnes: equipe } };
    const util = [{ id: 9, agency: 11, active: true, firstname: "Ana", lastname: "Essai", email: "ana@agence.example" }, { id: 6, agency: 11, active: true, firstname: "Accueil", lastname: "", email: "autre@agence.example" }];
    const b = bien({ user: { id: 6, active: true, firstname: "Accueil", lastname: "", email: "autre@agence.example" } });
    for (const actif of [true, false]) {
      t = monter({ reglages: { personnes: equipe }, apimo: { biens: [b], utilisateurs: util.map((u) => (u.id === 6 ? { ...u, active: actif } : u)), contacts: [{ id: 41, user: 9, firstname: "Paul", lastname: "Lefèvre", email: "paul.test@example.org" }] }, immo: { biens: [fiche({ negociateur_id: 503 })] } });
      r = await passer(t, mail("V12"), conf); assert.equal(String(r.d.negociateur), "503"); assert.ok(r.ok, "pas d'erreur à reprendre : " + JSON.stringify(r.ex.resultats.filter((x) => !x.fait)));
      assert.equal(t.A.contacts[0].user, actif ? 6 : 9); if (!actif) assert.match(JSON.stringify(r.ex.resultats), /négociateur sans compte Apimo/);
    } }
  /* île Maurice : même agence, pays gardé dans la recherche */
  t = monter({ apimo: { biens: [bien({ id: 700003, reference: "MU123", country: "MU", city: { id: 8, name: "Baiedessai", zipcode: "70101" } })] }, immo: { biens: [] } }); r = await passer(t, mail("MU123")); assert.ok(r.ok, JSON.stringify([r.d.motifs, r.ex.resultats])); assert.deepEqual([r.d.agence.id, t.A.demandes[0].country, t.A.demandes[0].locations], ["5001", "MU", [8]]);

  /* provenance dans Apimo : le code d'origine du CRM (un site d'agence en a un par site), sinon le portail ; inconnue : rien d'inventé */
  const provenance = async (sous_origines, plus = {}) => { t = monter({ reglages: { sous_origines } }); r = await passer(t, mail("V12"), { ...CONF, ...plus }); assert.ok(r.ok, JSON.stringify(r.ex.resultats)); return t.A.demandes[0].subreferral; };
  const lbc = { origines: [{ id: 3, code: "lbc_site", libelle: "Leboncoin" }], origines_portail: { leboncoin: "lbc_site" } };
  assert.deepEqual([await provenance({ lbc_site: 78, leboncoin: 77 }, lbc), await provenance({ leboncoin: 77 }, lbc), await provenance({ autre: 5 }, lbc)], [78, 77, undefined]);

  /* référence courte sans aucun fait, portée aussi par une autre agence : celle dont la boîte a reçu le mail */
  t = monter({ immo: { biens: [fiche(), fiche({ id: 62000008, reference: "V12", agence_fiche: 5002, prix: 100000, ville: "Ailleurs", code_postal: "33000" })] } });
  const boites = { ...CONF, agences: [{ ...CONF.agences[0], boites: ["essai@agence.example"] }, { ...CONF.agences[1], boites: ["autre@agence.example"] }] };
  const recu = async (destinataire, conf = boites) => (await T.etapeBien({ extraction: { nature: "lead", bien: { reference: "V12" }, destinataire }, fil: { cles: { references: ["V12"] }, messages: [] }, alertes: [], motifs: [] }, t.crm, conf)).bien.id;
  assert.deepEqual([await recu('"essai agence.example" <Essai@agence.example>'), await recu("autre@agence.example"), await recu("info@reseau.example"), await recu(null), await recu("essai@agence.example", CONF)], [61000001, 62000008, 62000008, 62000008, 62000008]);

  /* 6. sans Apimo, le plan est celui d'avant : mêmes étapes avec le CRM en mémoire, champ « logiciel » absent */
  const m = Me.creer({ biens: [fiche({ reference: "V12" })] }); let d = await T.traiter(mail("V12", "840000"), m, CONF, { dossiers: memoire() }); assert.equal("logiciel" in d.contact, false); assert.deepEqual(d.actions[0].donnees.origine, 3); assert.ok(d.actions.every((a) => !a.donnees || !("logiciel" in a.donnees || "ville_id" in a.donnees)));
  console.log("mail de portail avec Immofacile + Apimo : ok");
})().catch((e) => { console.error(e); process.exit(1); });
