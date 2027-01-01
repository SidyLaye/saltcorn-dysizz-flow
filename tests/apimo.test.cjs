"use strict";
/* Accès à Apimo : copie locale, doublons, consentement, pannes, quota. Faux serveur, données inventées. */
const assert = require("node:assert/strict");
const { creer, magasinMemoire, personneDe, cleTel, cleEmail } = require("../src/lib/leads/crm/apimo");
const { faux, bien } = require("./faux-apimo.cjs");
const PERSONNES = [{ id: "501", nom: "ESSAI Ana", email: "ana@agence.example", role: "negociateur", actif: true }, { id: "e3", nom: "ESSAI Ana", email: "ana@agence.example", role: "assistante", actif: true }, { id: "502", nom: "Bob TEST", email: "autre@agence.example", role: "negociateur", actif: true }, { id: "503", nom: "Seul Icizz", email: "seul@agence.example", role: "negociateur", actif: true }];
const client = (S, o = {}) => creer({ secret: async (k) => (k === "apimo" ? "5999:jetonsecret" : undefined), fetch: S.fetch, attendre: async () => {}, maintenant: () => S.heure, magasin: o.magasin || (S.magasin ||= magasinMemoire()), lectureSeule: !!o.ombre, apimo: { agences: { 11: "5001", 12: "5001" }, personnes: PERSONNES, ...(o.apimo || {}) } });
const refuse = (p, re, plus = {}) => p.then(() => assert.fail("aurait dû échouer"), (e) => { assert.match(e.message, re); assert.ok(!/jetonsecret|NTk5OTp/.test(e.message + e.stack), "jamais le jeton"); for (const [k, v] of Object.entries(plus)) assert.equal(e[k], v, k); return e; });
const N = (n) => 15e8 + n;

(async () => {
  /* équipe */
  assert.equal(personneDe({ id: 9, nom: "Ana Essai", email: "ANA@agence.example" }, PERSONNES).id, "501", "la ligne négociateur, pas la ligne assistante");
  assert.equal(personneDe({ id: 8, nom: "Test Bob", email: "bob@agence.example" }, PERSONNES).id, "502", "adresse différente : le nom"); assert.equal(personneDe({ id: 7, nom: "Inconnu" }, PERSONNES), null);
  assert.equal(personneDe({ id: 7, nom: "Inconnu" }, PERSONNES, { 7: "502" }).id, "502", "relié à la main dans les réglages");

  /* « publié » : sur un vrai portail ; ni la connexion de l'application, ni celles des réglages ne comptent */
  { const P = faux({ biens: [bien({ exchanges: [{ provider: 5999 }] }), bien({ id: 700002, reference: "W", exchanges: [{ provider: 5998 }] }), bien({ id: 700003, reference: "Y", exchanges: [{ provider: 5999 }, { provider: 40 }] })] });
    const x = creer({ secret: async () => " 5999:jetonsecret ", fetch: P.fetch, attendre: async () => {}, maintenant: () => P.heure, magasin: magasinMemoire(), apimo: { agences: { 11: "5001" }, connexions: [5998] } });
    assert.deepEqual(await Promise.all([700001, 700002, 700003].map(async (n) => (await x.bienParId(N(n))).diffuse)), [null, null, true]); }

  /* biens : une lecture, puis seulement ce qui change ; aucun appel pour une rafale */
  let S = faux({ biens: [bien(), bien({ id: 700002, reference: 700002, status: 22, step: 2 }), bien({ id: 700003, reference: "Z", agency: 13 })] }), c = client(S);
  assert.equal((await c.biensParReference("v12"))[0].id, N(700001)); assert.equal((await c.biensParReference("V12_V12")).length, 1); assert.equal((await c.biensParReference("700002"))[0].statut, "SousOffre");
  assert.equal((await c.biensParReference("Z")).length, 0, "une agence qui n'est pas réglée n'est jamais prise");
  assert.equal(S.appels.length, 1); assert.match(S.appels[0].c, /11_12/); assert.equal((await c.bienParId(N(700001))).negociateur_id, "501");
  S.heure += 16 * 60e3; S.biens[0].price = { value: 800000, currency: "EUR" }; S.biens[0].updated_at = "2026-12-31 10:14:00";
  await Promise.all([1, 2, 3].map(() => client(S).biensParReference("V12"))); assert.equal(S.appels.length, 2, "trois demandes en même temps : une seule relecture"); assert.match(S.appels[1].q, /timestamp=/);
  assert.equal((await c.bienParId(N(700001))).prix, 800000); assert.equal((await c.bienParId(N(700002))).prix, 850000, "un bien non modifié reste dans la copie");
  S.biens[1].step = 4; S.biens[1].updated_at = "2026-12-31 10:20:00"; S.heure += 16 * 60e3; assert.equal(await c.bienParId(N(700002)), null, "bien supprimé");
  await refuse(c.bienEtPhotos(N(700002)), /introuvable/, { http: 404 });
  assert.equal(await c.bienParId(61000000), null, "un numéro d'Immofacile n'est jamais un bien d'Apimo");

  /* Apimo en panne : la copie sert un jour, et on ne réessaie pas à chaque lead */
  S.heure += HEURE(1); S.panne = () => "reseau"; S.vider(); assert.equal((await c.biensParReference("V12")).length, 1); const n1 = S.appels.length; assert.equal(n1, 2); await c.biensParReference("V12"); assert.equal(S.appels.length, n1, "pas de nouvel essai avant deux minutes");
  S.heure += HEURE(25); await refuse(c.biensParReference("V12"), /pas de réponse/); S.panne = null; S.heure += 3 * 60e3; assert.equal((await c.biensParReference("V12")).length, 1);
  S.biens = []; S.heure += HEURE(26); await refuse(c.biensParReference("V12"), /aucun bien/); assert.equal((await S.magasin.biens()).length, 2, "une réponse vide n'efface pas la copie");

  /* refus rendu en HTTP 200 ; jeton refusé ; page illisible */
  S = faux(); S.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ status: 403, title: "Forbidden", detail: "email jean@prospect.example not allowed" }) });
  const e1 = await refuse(client(S).biensParReference("V12"), /refusé/); assert.ok(!e1.message.includes("jean@"), "le détail peut contenir une donnée personnelle : jamais recopié");
  S = faux(); await refuse(creer({ secret: async () => undefined, fetch: S.fetch, apimo: { agences: { 11: 1 } } }).biensParReference("V12"), /identifiants Apimo absents/, { permanent: true }); assert.equal(S.appels.length, 0);
  /* liste incomplète : refusée entière */
  S = faux(); const vrai = S.fetch; S.fetch = async (u, o) => { const r = await vrai(u, o), t = JSON.parse(await r.text()); if (t && t.total_items) t.total_items += 3; if (/offset=[1-9]/.test(u)) t.properties = []; return { ...r, text: async () => JSON.stringify(t) }; };
  await refuse(client(S).biensParReference("V12"), /incomplète/);

  /* un bien rendu deux fois pendant que la liste bouge, un autre jamais vu : refusée aussi */
  S = faux({ biens: [bien(), bien({ id: 700002, reference: "W" })] }); const vrai2 = S.fetch; S.fetch = async (u, o) => { const r = await vrai2(u, o), t = JSON.parse(await r.text()); if (t && t.properties) t.properties[1] = t.properties[0]; return { ...r, text: async () => JSON.stringify(t) }; };
  await refuse(client(S).biensParReference("V12"), /incomplète \(1 sur 2\)/);

  /* 11 423 contacts le 01/01 : plus d'une page. Ceux de même date sortent dans un autre ordre à chaque page, et un contact modifié pendant la lecture passe à la fin : aucun n'est perdu */
  { const H = (i) => (i < 9000 ? 1e9 + i : i < 10500 ? 15e8 : 16e8 + i), tous = Array.from({ length: 11423 }, (_, i) => ({ id: i + 1, agency: 11, lastname: "N" + i, email: `p${i}@prospect.example`, created_at: "2026-01-05 10:00:00", ts: H(i) })); let pages = 0;
    S = faux(); S.fetch = async (u) => { const x = new URL(u), q = x.searchParams; if (!/contacts$/.test(x.pathname)) return { ok: true, status: 200, text: async () => JSON.stringify(tous.find((k) => x.pathname.endsWith("/" + k.id)) || null) };
      if (/\/12\/contacts$/.test(x.pathname)) return { ok: true, status: 200, text: async () => '{"total_items":0,"timestamp":null,"contacts":[]}' };
      if (++pages === 2) tous[3].ts = 19e8;
      const d = +q.get("offset") || 0, de = +q.get("timestamp") || 0, m = (k) => (k.id * 7919 + d * 31 + de * 17) % 10007, l = tous.filter((k) => k.ts >= de).sort((a, b) => a.ts - b.ts || m(a) - m(b)), p = l.slice(d, d + +q.get("limit"));
      return { ok: true, status: 200, text: async () => JSON.stringify({ total_items: l.length, timestamp: p.length ? p.at(-1).ts : null, contacts: p }) }; };
    const g = client(S); for (const i of [3, 8999, 9000, 9999, 10499, 11422]) assert.equal((await g.contactsParEmail(`p${i}@prospect.example`)).length, 1, `contact ${i}`);
    for (let i = 9000; i < 10500; i++) assert.equal((await S.magasin.contacts(cleEmail(`p${i}@prospect.example`))).length, 1, `contact ${i} de même date`); assert.equal(pages, 2); }

  /* quota : les relectures de fond s'arrêtent à 70 %, un lead passe encore, puis plus rien */
  S = faux({ contacts: [{ id: 41, email: "jean@prospect.example", lastname: "Jean" }] }); c = client(S, { apimo: { part_jour: 10 } }); await c.contactsParEmail("jean@prospect.example"); await S.magasin.ecrireEtat({ appels: 7 });
  S.heure += 16 * 60e3; assert.equal((await c.biensParReference("V12")).length, 1, "première lecture des biens"); await S.magasin.ecrireEtat({ appels: 7 }); S.vider(); S.heure += 16 * 60e3; assert.equal((await c.biensParReference("V12")).length, 1); assert.equal(S.appels.length, 0, "relecture de fond arrêtée, la copie sert");
  assert.equal((await c.contactsParEmail("jean@prospect.example")).length, 1); await S.magasin.ecrireEtat({ appels: 10 }); await refuse(c.contactsParEmail("jean@prospect.example"), /nombre d'appels/, { quota: true });
  S.heure += HEURE(15); assert.equal((await c.contactsParEmail("jean@prospect.example")).length, 1, "le lendemain, le compte repart");

  /* contacts : recherche par e-mail, conjoint, téléphone ; aucun e-mail ni téléphone gardé en clair */
  S = faux({ contacts: [{ id: 41, email: "Jean@Prospect.example", lastname: "Ancien", created_at: "2025-01-01 10:00:00" }, { id: 42, email: "jean@prospect.example", lastname: "Récent", mobile: "+33611223344", created_at: "2026-02-01 10:00:00" }, { id: 43, lastname: "Couple", spouse_email: "elle@prospect.example", phone: "04 93 00 11 22" }, { id: 44, agency: 12, email: "vieux@prospect.example", lastname: "Vieux" }, { id: 45, lastname: "Zéros", phone: "0000000000" }] });
  c = client(S); let l = await c.contactsParEmail(" JEAN@prospect.example"); assert.deepEqual(l.map((x) => x.id), [N(42), N(41)]); assert.equal(l[0].nom, "Récent"); assert.equal(l[0].negociateur, "501"); assert.equal(l[0].agence, "5001");
  assert.equal((await c.contactsParEmail("elle@prospect.example"))[0].id, N(43)); assert.equal((await c.contactsParTelephone("+33493001122"))[0].id, N(43)); assert.equal((await c.contactsParEmail("vieux@prospect.example"))[0].agence_apimo, 12);
  assert.equal(cleTel("0000000000"), null); assert.deepEqual(await c.contactsParTelephone("0000000000"), []); assert.equal(cleTel("06 11 22 33 44"), cleTel("+33611223344"));
  assert.ok(!/prospect\.example|611223344/.test(JSON.stringify([await S.magasin.contacts(cleEmail("jean@prospect.example")), await S.magasin.lireEtat()])), "copie sans donnée personnelle");
  /* fiche modifiée depuis dans Apimo : l'ancienne adresse ne la retrouve plus */
  S.contacts[1].email = "nouveau@prospect.example"; l = await c.contactsParEmail("jean@prospect.example"); assert.deepEqual(l.map((x) => x.id), [N(41)]);

  /* création : jamais de doublon, même pour deux mails en même temps, même saisi entre-temps à la main dans Apimo */
  S = faux(); const d = { email: "neuf@prospect.example", prenom: "Zoé", nom: "Neuve", telephone: "+33611223344", negociateur: "501" };
  let r = await Promise.all([client(S).creerContact(d), client(S).creerContact(d)]); assert.equal(S.contacts.length, 1); assert.equal(r[0].id, r[1].id); assert.equal(r.filter((x) => x.deja).length, 1);
  assert.deepEqual((({ user, category, firstname, lastname, email, mobile, language }) => ({ user, category, firstname, lastname, email, mobile, language }))(S.ecritures()[0].corps), { user: 9, category: 1, firstname: "Zoé", lastname: "Neuve", email: "neuf@prospect.example", mobile: "+33611223344", language: ["fr"] });
  S.contacts.push({ id: 90, agency: 11, user: 8, email: "saisi@prospect.example", lastname: "Saisi", subscriptions: [], created_at: "2026-12-31 09:59:00", updated_at: "2026-12-31 09:59:59" }); r = await client(S).creerContact({ email: "saisi@prospect.example", prenom: "Luc", telephone: "+33493001122", negociateur: "501" });
  assert.equal(r.id, N(90)); assert.ok(r.deja); assert.equal(S.contacts.length, 2); assert.deepEqual([S.contacts[1].firstname, S.contacts[1].lastname, S.contacts[1].phone, S.contacts[1].user], ["Luc", "Saisi", "+33493001122", 9], "complété, nom gardé");
  /* fiche sans e-mail connue par le téléphone : complétée, comme chez Immofacile */
  S.contacts.push({ id: 91, agency: 11, user: 9, lastname: "Tel", mobile: "0655443322", subscriptions: [], created_at: "2026-12-01 09:59:00", updated_at: "2026-12-31 10:00:00" }); r = await client(S).creerContact({ email: "tel@prospect.example", telephone: "+33655443322", negociateur: "501" }); assert.equal(r.id, N(91)); assert.equal(S.contacts[2].email, "tel@prospect.example");
  /* même téléphone mais autre e-mail : deux personnes */
  r = await client(S).creerContact({ email: "conjoint@prospect.example", nom: "Autre", telephone: "+33655443322", negociateur: "501" }); assert.ok(!r.deja); assert.equal(S.contacts.length, 4);
  /* recherche créée mais réponse perdue : retrouvée tout de suite ; si Apimo reste muet, la reprise la retrouve au lieu d'en créer une deuxième */
  {
    const R = faux(), m = magasinMemoire(), q = { libelle: "Leboncoin — réf. V12", comment: "Bonjour", budget_max: 1000, negociateur: "501" }, cl = () => client(R, { magasin: m });
    const id = (await cl().creerContact({ email: "doute@prospect.example", nom: "Doute", negociateur: "501" })).id;
    R.panne = (me, u) => (me === "POST" && /requests$/.test(u) ? "apres" : null); const un = await cl().creerRecherche(id, q); assert.equal(R.demandes.length, 1); assert.equal(un.id, 15e8 + R.demandes[0].id);
    R.panne = (me, u) => (/requests$/.test(u) ? (me === "POST" ? "apres" : 503) : null); await assert.rejects(cl().creerRecherche(id, { ...q, libelle: "SeLoger — réf. V13" }), /résultat d'écriture inconnu/); assert.equal(R.demandes.length, 2);
    await assert.rejects(cl().creerRecherche(id, { ...q, libelle: "SeLoger — réf. V13" })); assert.equal(R.demandes.length, 2, "tant que le doute n'est pas levé, rien n'est créé");
    R.panne = null; R.heure += 3 * 3600e3; const deux = await cl().creerRecherche(id, { ...q, libelle: "SeLoger — réf. V13" }); assert.equal(deux.id, 15e8 + R.demandes[1].id); assert.equal(R.demandes.length, 2);
    /* réponse perdue et rien d'écrit : la reprise crée, une seule fois */
    R.panne = (me, u) => (me === "POST" && /requests$/.test(u) ? "reseau" : null); await assert.rejects(cl().creerRecherche(id, { ...q, libelle: "Figaro — réf. V14" }), /résultat d'écriture inconnu/); R.panne = null; R.heure += 60e3; await cl().creerRecherche(id, { ...q, libelle: "Figaro — réf. V14" }); assert.equal(R.demandes.length, 3);
    R.vider(); await cl().creerRecherche(id, { ...q, libelle: "Autre — réf. V15" }); assert.ok(!R.appels.some((a) => a.m === "GET" && /requests$/.test(a.c)), "sans doute, aucune lecture de plus");
    /* action : même règle */
    R.panne = (me, u) => (me === "POST" && /actions$/.test(u) ? "apres" : null); const n = R.actions.length; await cl().ajouterAction(id, { texte: "Appel du bot\nsuite" }); assert.equal(R.actions.length, n + 1); R.panne = null;
  }
  /* réponse perdue : retrouvée par relecture, jamais recréée ; introuvable : dit, et pas rejouée */
  S.panne = (m, u) => (m === "POST" && /contacts$/.test(u) ? "apres" : null); S.heure += 60e3; r = await client(S).creerContact({ email: "perdu@prospect.example", nom: "Perdu", negociateur: "501" }); assert.equal(S.contacts.filter((x) => x.email === "perdu@prospect.example").length, 1); assert.ok(r.id > 15e8);
  S.panne = (m, u) => (m === "POST" && /contacts$/.test(u) ? 502 : null); S.vider(); await refuse(client(S).creerContact({ email: "jamais@prospect.example", nom: "Jamais", negociateur: "501" }), /résultat d'écriture inconnu/, { ambiguous: true, permanent: true }); assert.equal(S.ecritures().length, 1); S.panne = null;
  /* recherche impossible : rien n'est créé */
  S.panne = (m, u) => (m === "GET" && /contacts$/.test(u) ? "reseau" : null); S.vider(); S.heure += 60e3; await refuse(client(S).creerContact({ email: "bloque@prospect.example", negociateur: "501" }), /pas de réponse|indisponible/); assert.equal(S.ecritures().length, 0); S.panne = null; S.heure += 3 * 60e3;
  /* négociateur sans compte Apimo : l'utilisateur du bien ; sinon rien n'est écrit */
  r = await client(S).creerContact({ email: "sans@prospect.example", nom: "Sans", negociateur: "503", utilisateur: 8 }); assert.equal(S.contacts.find((x) => x.email === "sans@prospect.example").user, 8);
  await refuse(client(S).creerContact({ email: "sans2@prospect.example", nom: "Sans", negociateur: "503" }), /aucun utilisateur actif/, { permanent: true }); assert.match((await client(S).majContact(r.id, { negociateur: "503" })).non_pris.join(), /sans compte Apimo/, "dit, sans erreur : une reprise n'y changerait rien");

  /* mise à jour : seulement ce qui change */
  S.vider(); await client(S).majContact(N(90), { prenom: "luc", negociateur: "501" }); assert.equal(S.ecritures().length, 0, "déjà à jour : aucune écriture"); await client(S).majContact(N(90), { negociateur: "502" }); assert.deepEqual(S.ecritures()[0].corps, { user: 8 });

  /* lien avec le bien : une fois, relu */
  S.vider(); await client(S).lierBien(N(90), N(700001)); r = await client(S).lierBien(N(90), N(700001)); assert.ok(r.deja); assert.equal(S.actions.length, 1); assert.deepEqual([S.actions[0].type, S.actions[0].user, S.actions[0].contact, S.actions[0].calendar_is, S.actions[0].properties], [10, 9, 90, false, [{ id: "700001" }]]);
  assert.deepEqual((await client(S).suivis(N(90))).map((x) => x.bien), [String(N(700001))]); await refuse(client(S).lierBien(N(90), 61000000), /pas dans Apimo/);

  /* recherche : aucun envoi automatique au prospect ; pays toujours renvoyé ; commune inconnue dite dans le commentaire */
  r = await client(S).creerRecherche(N(90), { transaction: "vente", type: "maison", localisation: "06990 Villedessai", budget_max: 900000, pieces_min: 4, libelle: "Portail — réf. V12", comment: "Bonjour", negociateur: "501", ville_id: 5 });
  let x = S.demandes[0]; assert.deepEqual([x.auto, x.emailing, x.types, x.locations, x.price, x.rooms, x.rooms_operator, x.country, x.referral, x.user, x.comment], [false, { subscription: 1 }, [2], [5], { max: 900000, currency: "EUR" }, 4, 2, "FR", 6, 9, "Portail — réf. V12\nBonjour"]);
  await client(S).majRecherche(N(90), r.id, { comment: "Suite" }); assert.equal(x.comment, "Suite"); assert.equal(x.country, "FR"); assert.equal(x.auto, false);
  await client(S).couleurContact(N(90), 12, { recherche: r.id, niveau: "HOT" }); assert.equal(x.ranking, 1); assert.equal(x.comment, "Suite"); await refuse(client(S).couleurContact(N(90), 12, { niveau: "HOT" }), /aucune recherche/); await refuse(client(S).majRecherche(N(91), r.id, { comment: "?" }), /introuvable/, { http: 404 }); assert.equal(x.comment, "Suite", "la recherche d'un autre contact n'est jamais touchée");
  await client(S).creerRecherche(N(90), { localisation: "Inconnuville", comment: "Bonjour" }); assert.equal(S.demandes.length, 2); assert.match(S.demandes[1].comment, /Secteur demandé : Inconnuville/);
  await client(S).ajouterAction(N(90), { action_id: 77, texte: "WhatsApp. Visite demandée\nDélai : 1 mois", negociateur: "501" }); x = S.actions[S.actions.length - 1]; assert.deepEqual([x.type, x.method, x.subject, x.date, x.properties], [10, 5, "WhatsApp. Visite demandée", "2026-12-31", []]);

  /* consentement : posé, relu ; un refus n'est jamais remplacé */
  S.vider(); await client(S).ajouterConsentement(N(90), { motif: "Contact via Portail le 31/12/2026", date: "2026-12-31T08:00:00Z", preuves: [{ nom: "mail.eml", base64: "AA==" }] }); assert.deepEqual(S.ecritures()[0].corps, { consents: [{ type: 1, optout: 0, method: 1, source: "Contact via Portail le 31/12/2026", received_at: "2026-12-31 09:00:00" }] });
  l = await client(S).contact(N(90)); assert.equal(l.consentement, true); assert.equal(l.consentement_detail.raison, "Contact via Portail le 31/12/2026");
  S.contacts.find((k) => k.id === 91).subscriptions = [{ type: 1, optout: "1" }]; l = await client(S).contact(N(91)); assert.deepEqual([l.consentement, l.conformite], [false, 2]); S.vider(); await refuse(client(S).ajouterConsentement(N(91), { motif: "x", date: new Date() }), /a refusé/, { permanent: true }); assert.equal(S.ecritures().length, 0);
  assert.equal(await client(S).contact(N(9999)), null);

  /* mode ombre : aucune écriture ne part */
  S.vider(); for (const f of [(k) => k.majContact(N(90), { nom: "X", negociateur: "501" }), (k) => k.ajouterAction(N(90), { texte: "a" }), (k) => k.creerContact({ email: "o@prospect.example", nom: "O", negociateur: "501" })]) await refuse(f(client(S, { ombre: true })), /mode ombre/, { ombre: true }); assert.equal(S.ecritures().length, 0);

  /* biens semblables : en vente, publiés, avec photo, au moins un critère, jamais une location */
  S = faux({ biens: [bien(), bien({ id: 2, reference: "L", category: 2 }), bien({ id: 3, reference: "S", exchanges: [] }), bien({ id: 4, reference: "P", pictures: [] }), bien({ id: 5, reference: "O", status: 22, step: 2 }), bien({ id: 6, reference: "MU", country: "MU", city: { id: 7, name: "Baiedessai", zipcode: "06999" } }), bien({ id: 7, reference: "T", type: 3, subtype: null, price: { value: 90000 } })] }); c = client(S);
  const refs = async (q, o) => (await c.biensCorrespondants(q, o)).map((k) => k.reference).sort(); assert.deepEqual(await refs({}), []); assert.deepEqual(await refs({ lieu: "06" }), ["T", "V12"], "Maurice n'est pas dans le 06"); assert.deepEqual(await refs({ lieu: "île Maurice" }), ["MU"]); assert.deepEqual(await refs({ lieu: "Villedessai", type: "maison" }), ["V12"]); assert.deepEqual(await refs({ prix_max: 100000 }), ["T"]); assert.deepEqual(await refs({ lieu: "06", exclure: [] }, { exclure: [String(N(7))] }), ["V12"]);
  console.log("apimo : ok");
})().catch((e) => { console.error(e); process.exit(1); });
function HEURE(n) { return n * 3600e3; }
