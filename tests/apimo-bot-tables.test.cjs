"use strict";
/* Le bot WhatsApp avec Immofacile et Apimo : le bien montré, les biens proposés, la fiche, et ce qui est écrit après la conversation. Données inventées. */
const assert = require("node:assert/strict"), Module = require("module"), fs = require("fs"), path = require("path"), os = require("os");
process.env.TMPDIR = fs.mkdtempSync(path.join(os.tmpdir(), "fiches-apimo-")); process.on("exit", () => fs.rmSync(process.env.TMPDIR, { recursive: true, force: true }));
const C = require("../src/lib/leads/tables/conf"), Apimo = require("../src/lib/leads/crm/apimo"), Deux = require("../src/lib/leads/crm/deux");
const { faux, bien } = require("./faux-apimo.cjs"), { fauxImmo, fiche } = require("./faux-immo.cjs");
const N = (n) => 15e8 + n, vrai = (l, w) => Object.entries(w).every(([k, v]) => (v && typeof v === "object" && v.in ? v.in.includes(l[k]) : l[k] === v));
const table = (L = []) => ({ L, getRow: async (w) => L.find((l) => vrai(l, w)) || null, getRows: async (w, o = {}) => { const r = L.filter((l) => vrai(l, w)).sort((a, b) => (a[o.orderBy] > b[o.orderBy] ? 1 : -1) * (o.orderDesc ? -1 : 1)); return o.limit ? r.slice(0, o.limit) : r; },
  insertRow: async (r) => { const id = L.length ? Math.max(...L.map((l) => l.id)) + 1 : 1; L.push({ ...r, id }); return id; }, updateRow: async (r, id) => { Object.assign(L.find((x) => x.id === id) || {}, r); }, deleteRows: async (w) => { for (let i = L.length - 1; i >= 0; i--) if (vrai(L[i], w)) L.splice(i, 1); } });
const T = { bot: table(), leads: table(), biens: table(), reglages: table([{ id: 1 }]), dossiers: table([
  { id: 7, tel9: "611111111", telephone: "+33611111111", bien_crm: String(N(700002)), contact_crm: String(N(41)), negociateur: "501", portail: "leboncoin", nom: "Marie Test", maj_le: 2 },
  { id: 8, tel9: "622222222", telephone: "+33622222222", bien_crm: "61000001", contact_crm: "88", negociateur: "501", nom: "Paul Test", maj_le: 1 }]) };
const PERSONNES = [{ id: "501", nom: "ESSAI Ana", email: "ana@agence.example", role: "negociateur" }, { id: "502", nom: "Bob TEST", email: "bob@agence.example", role: "negociateur" }];
const A = faux({ contacts: [{ id: 41, firstname: "Marie", lastname: "Test", mobile: "+33611111111" }], biens: [bien(), bien({ id: 700002, reference: "SEUL", price: { value: 790000, currency: "EUR" }, address: "12 rue du Secret", comments: [{ language: "fr", title: "Seule", comment: "Une maison au calme." }, { language: "en", title: "Alone", comment: "A quiet house." }], pictures: [{ rank: 2, url: "https://images.example/b.jpg", internet: 1 }, { rank: 1, url: "https://images.example/a.jpg", internet: 1 }] }),
  bien({ id: 700003, reference: "VENDU", step: 4, status: 30 }), bien({ id: 700004, reference: "OFFRE", step: 2, status: 22 })] });
const I = fauxImmo({ contacts: [{ id: 88, nom: "Paul Test", telephones: ["+33622222222"] }], biens: [fiche(), fiche({ id: 62000001, reference: "AUTRE", agence_fiche: 5002, negociateur_id: 502, prix: 800000 })] });
const reglages = { agences: { 11: "5001" }, personnes: PERSONNES }, magasin = Apimo.magasinMemoire();
const crm = Deux.creer({ immo: I.crm, reglages, magasin, maintenant: () => A.heure, apimo: Apimo.creer({ secret: async () => "5999:jeton", fetch: A.fetch, attendre: async () => {}, maintenant: () => A.heure, magasin, apimo: reglages }) });
const CONF = { routage: { siege: ["siege@agence.example"], personnes: PERSONNES } }, mails = [], html = [], fichiers = [];
const BOT = { photos: "pr_x", couleurs: { HOT: 5, WARM: 8 }, actions: { defaut: 222, VENDEUR: 333 }, ecritures_crm: true, recherches: true, notifications: "reel" };
const orig = Module._load;
Module._load = function (req, parent, ...rest) {
  const de = (parent && parent.filename) || "";
  if (/tables[\\/](bot|catalogue)\.js$/.test(de)) {
    if (req === "./schema") return { tables: async () => T, prefixe: () => "ld_", definitions: () => [] };
    if (req === "./conf") return { ...C, charger: async () => ({ conf: CONF, crm: { type: "immofacile", mode: "reel" }, reglages: { envoi_mails: true } }), reglages: async () => ({ bot: JSON.stringify(BOT) }) };
    if (req === "./core") return { flowApi: () => ({ crmDepuisCoffre: () => crm, leads: { ADAPTATEURS: { memoire: require("../src/lib/leads/crm/memoire") } } }) };
    if (req === "./gabarits") return { appelsDuJour: async () => 0, noter: async () => {} };
    if (req === "../../envois") return { envoyer: async (m) => { mails.push(...m); return { resume: "" }; } };
  }
  if (/leads_solution\.js$/.test(de) && req === "../lib/arriere_plan") return { enFond: (p, ctx, bloc, fichier, travail) => travail({}) };
  if (/leads_solution\.js$/.test(de) && req === "../lib/leads/tables/taches") return { reprendreCrm: async () => ({ candidats: 0 }), reprendreMails: async () => ({ a_reprendre: 0, mails: [] }), envoyerDevenusPrets: async () => ({ a_envoyer: 0, leads_envoyes: [] }) };
  if (/leads_solution\.js$/.test(de) && req === "../lib/envois") return { reprendre: async () => ({ repris: 0 }) };
  if (req === "@saltcorn/data/models/file") return { from_contents: async (n, t, c) => fichiers.push([n, JSON.parse(c)]) };
  if (req.startsWith("@saltcorn/")) return class {};
  return orig.call(this, req, parent, ...rest);
};
global.fetch = async (url, o) => { if (/gotenberg/.test(url)) { html.push(o.body); return { ok: true, arrayBuffer: async () => Buffer.from("%PDF-1.7 essai") }; } if (/images\.example/.test(url)) return { ok: false, status: 404 }; return { ok: true, json: async () => ({ messages: [{ id: "w1" }] }) }; };
const { repondre, enFondFini } = require("../src/lib/leads/tables/bot");
const sortie = (plus = {}) => ({ type: "sortie", noeud: "TB3", quand: "2026-12-31T10:00:00Z", donnees: { code: "OUT-1", statut: "demande transmise", temperature: "HOT", dernier_message: "Je veux visiter", ...plus } });

(async () => {
  /* 1. le bien d'Apimo montré par le bot : faits, photos dans l'ordre, négociateur ; ni adresse ni numéro interne d'Apimo dans ce que voit le prospect */
  let c = await repondre("contexte", { telephone: "33611111111" }); assert.equal(c.dossier_id, 7);
  assert.deepEqual([c.bien_public.ville, c.bien_public.prix, c.negociateur.nom], ["Villedessai", 790000, "ESSAI Ana"]); assert.deepEqual(c.bien_public.photos_publiques.slice(0, 2), ["https://images.example/a.jpg", "https://images.example/b.jpg"]);
  assert.ok(!/rue du Secret/.test(JSON.stringify(c)), "l'adresse d'Apimo ne sort jamais"); await enFondFini();
  /* le bien présent dans les deux : les valeurs d'Apimo, sous le numéro du dossier */
  c = await repondre("contexte", { telephone: "33622222222" }); assert.equal(c.bien_public.prix, 850000); assert.equal(T.biens.L.filter((b) => b.crm_id === "61000001").length, 1);

  /* 2. biens proposés : ceux des deux logiciels, chacun une fois, sans le bien de la conversation, ni vendu, ni sous offre */
  let b = await repondre("biens", { telephone: "33611111111", dossier_id: 7, criteres: { budget: "900000", zone: "06" } }); assert.ok(b.biens.length, JSON.stringify(b)); const ids = b.biens.map((x) => String(x.id ?? x.bien_id));
  assert.deepEqual([...ids].sort(), ["61000001", "62000001"].sort(), JSON.stringify(ids)); assert.equal(new Set(ids).size, ids.length);

  /* 3. après la conversation : action, recherche, puis température sur cette recherche ; tout dans Apimo, une seule fois */
  const tour = (id, plus) => repondre("evenement", { telephone: "33611111111", dossier_id: 7, event_id: id, evenements: [sortie({ autre_bien_id: 61000001, qualification: { budget: "800000", zone: "Villedessai" }, ...plus })] });
  let r = await tour("e1"); assert.ok(r.crm.every((x) => x.fait), JSON.stringify(r.crm)); assert.deepEqual(r.crm.map((x) => x.op).filter((o) => o === "couleurContact").length, 1);
  assert.equal(A.demandes.length, 1); assert.deepEqual([A.demandes[0].contact, A.demandes[0].ranking, A.demandes[0].auto, A.demandes[0].price.max, A.demandes[0].country], [41, 1, false, 800000, "FR"]);
  assert.ok(A.actions.some((a) => (a.properties || []).some((p) => p.id === "700001")), "l'autre bien visité est relié, sous son numéro d'Apimo"); assert.ok(A.actions.some((a) => /Je veux visiter/.test(a.content || ""))); assert.equal(I.ecritures().length, 0, "rien dans Immofacile");
  assert.equal(T.dossiers.L[0].recherche_crm, String(N(A.demandes[0].id))); assert.deepEqual(mails.map((m) => m.a).filter((a) => a === "ana@agence.example").length > 0, true);
  const avant = A.actions.length; await tour("e1"); assert.equal(A.actions.length, avant, "même tour reçu deux fois"); await tour("e2"); assert.equal(A.demandes.length, 1, "une seule recherche"); assert.equal(A.actions.filter((a) => (a.properties || []).length).length, 1, "un seul lien");
  await tour("e3", { temperature: "WARM" }); assert.equal(A.demandes[0].ranking, 3, "température changée : classement changé"); assert.equal(A.demandes[0].country, "FR", "le pays n'est pas remis à zéro");

  /* 4. dossier ouvert dans Immofacile : tout continue dans Immofacile */
  const nb = A.ecritures().length; r = await repondre("evenement", { telephone: "33622222222", dossier_id: 8, event_id: "f1", evenements: [sortie({ qualification: { budget: "850000", zone: "Villedessai" } })] });
  assert.ok(r.crm.every((x) => x.fait), JSON.stringify(r.crm)); assert.deepEqual([I.actions.length > 0, I.recherches.length, I.recherches[0].contact], [true, 1, "88"]); assert.equal(A.ecritures().length, nb, "rien dans Apimo");

  /* 5. la fiche PDF est imprimée pour un bien d'Apimo, en deux langues, sans l'adresse */
  await enFondFini(); await repondre("fiche", { telephone: "33611111111", dossier_id: 7, langue: "fr" }).catch((e) => e); await enFondFini();
  const pages = []; for (const f of html) if (f && f.getAll) for (const x of f.getAll("files")) pages.push(await x.text()); const tout = pages.join("\n"); assert.ok(/Une maison au calme/.test(tout), "description d'Apimo dans la fiche"); assert.ok(/A quiet house/.test(tout), "et en anglais"); assert.ok(!/rue du Secret/.test(tout));

  /* 6. Apimo muet : le bot garde le bien déjà lu, et l'écriture ratée est notée, jamais perdue en silence */
  A.panne = () => "reseau"; for (const l of T.biens.L) l.synchro_le = new Date(0); A.heure += 3 * 3600e3; c = await repondre("contexte", { telephone: "33611111111", dossier_id: 7 }); assert.equal(c.bien_public.prix, 790000);
  r = await tour("e4", { temperature: "HOT" }); assert.ok(r.crm.some((x) => !x.fait && x.erreur), "échec noté"); await enFondFini();

  /* 7. la tâche de chaque heure relie les biens des deux logiciels ; une panne d'Apimo n'arrête pas le reste ; sans Apimo, rien ne change */
  const horaire = require("../src/blocks/leads_solution").find((b) => b.name === "dzf_leads_reprendre_crm"); A.panne = () => null; A.heure += 3 * 3600e3;
  r = await horaire.run({}, {}); assert.equal(r.apimo.biens, r.apimo.relies + r.apimo.absents); assert.ok(r.apimo.relies >= 1); assert.equal(r.apimo.restent, 0);
  assert.equal(fichiers.length, 1, "le rapport dit ce qui a été relié"); r = await horaire.run({}, {}); assert.equal(r.apimo.cherches, 0); assert.equal(fichiers.length, 1, "rien de neuf : pas de rapport");
  const relier = crm.relierBiens; crm.relierBiens = async () => { throw new Error("Apimo muet"); }; r = await horaire.run({}, {}); assert.match(r.apimo.erreur, /Apimo muet/); assert.ok(r.envois_en_echec, "le reste de la tâche continue");
  delete crm.relierBiens; r = await horaire.run({}, {}); assert.equal(r.apimo, undefined); crm.relierBiens = relier;
  console.log("bot avec Immofacile + Apimo : ok"); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
