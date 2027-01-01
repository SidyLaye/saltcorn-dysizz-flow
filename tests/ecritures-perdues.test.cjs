/* Écritures Immofacile ratées, perdues ou mal relues (constat du 01/01/2027 sur les vrais leads, données fictives ici) :
   1. les biens suivis d'un contact sont paginés par curseur : avec « page= », Immofacile rend toujours la même page, et un
      contact de plus de 100 biens n'était jamais « confirmé » ; 2. une écriture peut n'apparaître qu'après quelques secondes ;
   3. un lien raté n'était plus redemandé au second passage ; 4. une recherche partie sans réponse est retrouvée, pas recréée ;
   5. l'alerte RGPD « non exposée », présente sur presque tous les leads, empêchait la reprise horaire des autres échecs. */
"use strict";
const assert = require("node:assert/strict"), test = require("node:test");
const { creer } = require("../src/lib/leads/crm/immofacile");
const json = (b, status = 200) => new Response(JSON.stringify(b), { status });

/* faux serveur : comme le vrai, « page » est ignoré et la suite vient de next_cursor */
const serveur = ({ liens = [], contact = {}, retard = 0, conflit = false, boucle = false } = {}) => {
  const S = { lectures: 0, fiches: 0, attentes: [], ecrits: [], liens: [...liens], contact: { id: 9, email: "a@example.org", agency_id: 1, user_id: 2, origin: 3, ...contact }, neuf: null };
  const fetch = async (url, o = {}) => {
    const u = new URL(url), m = o.method || "GET"; if (u.pathname.endsWith("/client/token/site")) return json({ access_token: "fictif", expires_in: 3600 });
    if (/follow-ups/.test(u.pathname)) {
      if (m === "POST") { const b = Number(u.pathname.split("/").pop()); S.ecrits.push("lien " + b); if (conflit) return json({}, 409); S.liens.push(b); return json({ data: { productId: b } }, 201); }
      S.lectures++; const n = Math.min(200, Number(u.searchParams.get("per_page")) || 25), d = Number(u.searchParams.get("cursor") || 0);
      const vus = S.lectures <= retard ? S.liens.slice(0, -1) : S.liens;
      return json({ data: vus.slice(d, d + n).map((x) => ({ customerId: 9, productId: x })), meta: { per_page: n, next_cursor: boucle ? "0" : d + n < vus.length ? String(d + n) : null, prev_cursor: null } });
    }
    if (m === "PATCH") { S.ecrits.push("fiche"); S.neuf = JSON.parse(o.body); return json({ data: {} }); }
    S.fiches++; const c = S.neuf && S.fiches > retard ? { ...S.contact, ...S.neuf } : S.contact;
    return json({ data: { id: 9, email: c.email, agencyId: c.agency_id, userId: c.user_id, agency_id: c.agency_id, user_id: c.user_id, origin: S.contact.origin } });
  };
  S.crm = creer({ fetch, secret: async () => "fictif", site_id: "demo", attendre: async (ms) => { S.attentes.push(ms); } });
  return S;
};
const biens = (n) => Array.from({ length: n }, (_, i) => 60000000 + i);

test("biens suivis : toute la liste par curseur, sans relire la même page", async () => {
  const S = serveur({ liens: biens(450) }), l = await S.crm.suivis(9);
  assert.equal(new Set(l.map((x) => x.bien)).size, 450); assert.equal(l.length, 450); assert.ok(S.lectures <= 3, S.lectures + " lectures");
  const B = serveur({ liens: biens(450), boucle: true }); await B.crm.suivis(9); assert.ok(B.lectures <= 2, "un curseur qui revient n'est pas suivi sans fin");
});
test("lien contact-bien : confirmé même au-delà des 100 premiers biens, et la lecture s'arrête au bien trouvé", async () => {
  const S = serveur({ liens: biens(950), conflit: true }); assert.equal((await S.crm.lierBien(9, 60000230)).confirme, true); assert.equal(S.lectures, 2); assert.deepEqual(S.attentes, []);
});
test("lien contact-bien : Immofacile le montre avec un peu de retard, puis jamais", async () => {
  const S = serveur({ liens: biens(3), retard: 1 }); assert.equal((await S.crm.lierBien(9, 61111111)).confirme, true); assert.equal(S.lectures, 2); assert.equal(S.attentes.length, 1); assert.deepEqual(S.ecrits, ["lien 61111111"], "écrit une seule fois");
  const J = serveur({ liens: biens(3), retard: 99 }); await assert.rejects(J.crm.lierBien(9, 61111111), /non confirmée par relecture/); assert.equal(J.lectures, 3); assert.ok(J.attentes.reduce((a, b) => a + b, 0) <= 6000, "jamais plus de 6 s d'attente");
});
test("réaffectation du contact : relue une seconde fois avant de dire « non confirmée » ; un champ jamais rendu n'attend pas", async () => {
  const S = serveur({ retard: 1 }), r = await S.crm.majContact(9, { negociateur: 77, agence: 5 }); assert.equal(r.non_pris, undefined); assert.equal(S.fiches, 2); assert.deepEqual(S.ecrits, ["fiche"]);
  const J = serveur({ retard: 99 }); await assert.rejects(J.crm.majContact(9, { negociateur: 77 }), /réaffectation du contact CRM non confirmée/); assert.equal(J.fiches, 3);
  const O = serveur(); assert.deepEqual((await O.crm.majContact(9, { origine: 8 })).non_pris, ["origin"]); assert.equal(O.fiches, 1); assert.deepEqual(O.attentes, []);
});

/* second passage d'un même mail */
const T = require("../src/lib/leads/traiter"), { memoire } = require("../src/lib/leads/dossiers"), { fauxImmo, fiche } = require("./faux-immo.cjs"), Passage = require("../src/lib/leads/passage");
const CONF = { actions: { contact: true, suivi: true, projet: true, commentaire: true }, agences: [{ id: 5001, nom: "Agence d'essai", boites: ["essai@agence.example"] }], routage: { personnes: [{ id: 501, nom: "Nego Essai", email: "nego@agence.example" }] } };
const mail = { id: 5, date: "2027-01-01T10:00:00Z", expediteur: "no-reply@seloger.example", destinataire: "essai@agence.example", objet: "Demande sur votre bien V12_V12", texte: "x", html: "" };
const monde = (premier = "pret") => {
  const W = fauxImmo({ biens: [fiche()] }), dossiers = memoire(); let execution = null, n = 0;
  const origine = T.etapeLire;
  const passer = async () => {
    const passe = Passage.avant(execution);
    let d = await origine(mail, CONF, { dossiers, passe });
    d.extraction = { ...d.extraction, portail: "seloger", message: "Bonjour, ce bien m'intéresse.", contact: { email: "paul@example.org", nom: "Essai", prenom: "Paul" }, bien: { reference: "V12_V12", prix: 840000 } }; d.fin = false; d.motifs = [];
    d.fil = { ...d.fil, messages: [{ type: "demande", role: "prospect", auteur: "Paul", date: mail.date, texte: "Bonjour, ce bien m'intéresse.", source: "mail", empreinte: "e1" }], cles: { email: "paul@example.org" } };
    d.interne = { ...d.interne, connus: await dossiers.trouver({ email: "paul@example.org" }) };
    d = await T.etapeBien(d, W.crm, CONF); d = await T.etapeContact(d, W.crm, CONF); d.statut = n++ ? "pret" : premier;
    execution = { ...(await T.executer(d, W.crm, { mode: "reel" })), mode: "reel", passage: passe };
    await dossiers.enregistrer(d, execution, new Date(mail.date)); return { d, ops: (d.actions || []).map((a) => a.op), execution };
  };
  return { W, passer, dossiers };
};
test("lien raté au premier passage : redemandé au second, puis plus jamais", async () => {
  const { W, passer } = monde(); W.panne = (nom) => (nom === "lierBien" ? 400 : null);
  let r = await passer(); assert.ok(r.ops.includes("lierBien")); assert.equal(W.liens.length, 0);
  r = await passer(); assert.ok(r.ops.includes("lierBien"), "encore raté : redemandé"); W.panne = null;
  r = await passer(); assert.equal(W.liens.length, 1); r = await passer(); assert.ok(!r.ops.includes("lierBien")); assert.equal(W.liens.length, 1); assert.equal(W.contacts.length, 1);
});
test("lead d'abord à vérifier (rien n'est écrit), puis prêt : lié au bien, même si le contact existait déjà", async () => {
  const { W, passer } = monde("a_verifier"); W.contacts.push({ id: 88, email: "paul@example.org", telephones: [] });
  await passer(); assert.equal(W.liens.length, 0); await passer(); assert.deepEqual(W.liens, [{ contact: 88, bien: 61000001 }]);
});
test("recherche partie sans réponse : retrouvée par son commentaire, jamais en double ; vraiment absente : créée", async () => {
  for (const arrivee of [true, false]) {
    const { W, passer, dossiers } = monde(), vrai = W.crm.creerRecherche, contact = W.crm.contact;
    W.crm.contact = async (id) => { const c = await contact(id); return c && { ...c, recherches: W.recherches.filter((x) => String(x.contact) === String(id)).map((x) => ({ id: x.id, comment: " " + String(x.comment).replace(/\n/g, "\r\n") })) }; };
    W.crm.creerRecherche = async (...a) => { if (arrivee) await vrai(...a); throw new Error("Immofacile POST /customers/9/search-requests : résultat d'écriture inconnu, vérifier avant reprise"); };
    await passer(); W.crm.creerRecherche = vrai; await passer(); assert.equal(W.recherches.length, 1, arrivee ? "pas de doublon" : "créée au second passage");
    assert.equal(String(dossiers.liste[0].recherche_id), String(W.recherches[0].id)); await passer(); assert.equal(W.recherches.length, 1);
  }
});
test("mémoire d'un passage : gardée tant que l'écriture n'a pas abouti, même si un passage entre-temps n'a rien pu écrire", () => {
  const rate = { resultats: [{ op: "lierBien", fait: false, erreur: "HTTP 502" }, { op: "ajouterAction", fait: true }] }, p1 = Passage.avant(rate); assert.deepEqual(p1, { relier: true, recherche_perdue: false, action_faite: true });
  const p2 = Passage.avant({ passage: p1, resultats: [] }); assert.deepEqual(p2, p1); assert.equal(Passage.avant({ passage: p2, resultats: [{ op: "lierBien", fait: true }] }).relier, false);
  assert.equal(Passage.avant({ resultats: [{ op: "lierBien", fait: false, note: "non automatisé : rien n'est écrit dans le CRM" }] }).relier, true, "lead à vérifier d'abord, prêt ensuite : le lien reste à faire"); assert.deepEqual(Passage.avant(null), { relier: false, recherche_perdue: false, action_faite: false });
});
/* le chemin de la production : traiterMail relit le lead en base et le dit au moteur */
test("retraiter un mail : l'échec noté en base est transmis au moteur, puis regardé de nouveau", async () => {
  const Module = require("module"), orig = Module._load, W = fauxImmo({ biens: [fiche()] }), lignes = []; let recu = null;
  const leads = { getRow: async (w) => lignes.find((l) => l.mail_id === w.mail_id) || null, insertRow: async (r) => { lignes.push({ ...r, id: 1 }); return 1; }, updateRow: async (r) => Object.assign(lignes[0], r) };
  const moteur = { traiter: async (m, crm, conf, o) => { recu = o.passe; return { statut: "pret", contact: { id: 88 }, bien: fiche(), actions: o.passe.relier || !lignes.length ? [{ op: "lierBien", bien: 61000001 }] : [], motifs: [], alertes: [], extraction: { contact: {}, bien: {} } }; }, executer: T.executer, extraire: () => ({}), texte: { texteMail: () => "" }, conversation: { cles: () => ({ email: "a@example.org" }) } };
  Module._load = function (req, parent, ...r) {
    if (parent && /tables[\\/]dossier\.js$/.test(parent.filename)) {
      if (req === "./schema") return { nom: (x) => x, tables: async () => ({ leads }) };
      if (req === "./conf") return { charger: async () => ({ conf: {}, crm: { type: "immofacile", mode: "reel" }, reglages: {} }) };
      if (req === "./core") return { flowApi: () => ({ leads: moteur, crmDepuisCoffre: () => W.crm, verrou: { sous: (c, f) => f() } }) };
      if (req === "./catalogue") return { avecCatalogue: async (c) => c }; if (req === "./gabarits") return { optionsLecture: async () => ({}) }; if (req === "./fil") return {};
    }
    if (req === "@saltcorn/data/models/table") return { findOne: () => ({ getRow: async () => ({ id: 5, objet: "x" }) }) };
    return orig.call(this, req, parent, ...r);
  };
  try {
    const { traiterMail } = require("../src/lib/leads/tables/dossier"), { echecsCrm } = require("../src/lib/leads/tables/reprise_crm");
    W.panne = (nom) => (nom === "lierBien" ? 400 : null); await traiterMail(5); assert.equal(recu.relier, false); assert.equal(lignes.length, 1);
    W.panne = null; await traiterMail(5); assert.equal(recu.relier, true); assert.equal(W.liens.length, 1); assert.equal(JSON.parse(lignes[0].dossier).execution.passage.relier, true); assert.equal(echecsCrm(lignes[0]).length, 0);
    await traiterMail(5); assert.equal(recu.relier, false); assert.equal(W.liens.length, 1);
  } finally { Module._load = orig; }
});
