/* Liaison : une seule porte en lecture seule pour les autres outils (données fictives, base simulée). */
"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const Module = require("module");
const orig = Module._load;
let requetes = [], leads = [], details = [], panne = null, jeton = "j".repeat(43);
Module._load = function (req, parent, ...rest) {
  if (req === "@saltcorn/data/db") return { getTenantSchema: () => "public", query: async (sql, p) => { if (panne) throw panne; requetes.push({ sql, p }); return { rows: /left join/.test(sql) ? details.filter((x) => x.lead === p[0]) : /v\.lead = \$1/.test(sql) ? leads.filter((x) => x.lead === p[0]) : leads }; } };
  if (req === "./garde" && parent && /api\.js$/.test(parent.filename)) return { lireSecret: async (n) => (n === "LIAISON_JETON" ? jeton : undefined) };
  if (req.startsWith("@saltcorn/")) return class {};
  return orig.call(this, req, parent, ...rest);
};
const L = require("../src/liaison");
let ip = 0;
const appel = async (sujet, query = {}, { auth = `Bearer ${"j".repeat(43)}`, de = `10.0.0.${++ip}` } = {}) => {
  const r = { entetes: {}, status(c) { r.code = c; return r; }, setHeader(k, v) { r.entetes[k] = v; }, json(x) { r.corps = JSON.parse(JSON.stringify(x)); } };
  await L.traiter({ params: { sujet }, query, headers: auth ? { authorization: auth } : {}, ip: de }, r);
  return r;
};
const lead = (o = {}) => ({ lead: 101, recu: "2026-12-28T09:12:00Z", agence_id: 4001, nego: 7001, origine: "Portail Exemple", canal: "Portails", bien: "60000001", bien_ref: "9001", type_bien: "Maison", ville: " CAHORS ", customer_id: 900001, ...o });
test.beforeEach(() => { requetes = []; panne = null; leads = [lead(), lead({ lead: 102, agence_id: 4002, nego: 7002, origine: "boite@agence-exemple.fr", canal: "E-mails directs", bien: null, customer_id: null })];
  details = [{ lead: 101, nom: "Célia Durand", mel: "celia.d@example.org", tel: "+33600000000", msg: "Bonjour,\n\n\n\n  est-ce libre ?", bien_ref: "9001", type_bien: "Maison", ville: "CAHORS", cp: "46000", prix: 229000, surface: "128.5", pieces: 6, photo: "http://sans-https/x.jpg", agence_nom: "AGENCE EXEMPLE", nego_nom: "Paul Exemple",
    objet: "Demande", corps_texte: "Bonjour,\r\n   \u00a0 \r\n\r\n\r\n   Prénom :   Célia\u200b", corps_html: '<a href="https://suivi.exemple.fr/clic?u=1">x</a><a href="https://www.leboncoin.fr/ad/ventes_immobilieres/123?utm=a&amp;b=2">annonce</a>' }]; });

test("sans jeton, jeton faux ou jeton absent du coffre : refusé, rien n'est lu", async () => {
  for (const auth of [null, "Bearer faux", `Bearer ${"k".repeat(43)}`]) assert.equal((await appel("leads", {}, { auth })).code, 401);
  jeton = undefined;
  assert.equal((await appel("leads")).code, 401); assert.equal((await appel("leads", {}, { auth: "Bearer undefined" })).code, 401);
  jeton = "j".repeat(43);
  assert.equal(requetes.length, 0);
});
test("leads : de quoi compter, aucun nom ni coordonnée, jamais une adresse comme source", async () => {
  const r = await appel("leads", { depuis: "2026-12-26" });
  assert.equal(r.code, 200); assert.equal(r.corps.contrat, 1); assert.equal(r.entetes["Cache-Control"], "no-store");
  assert.deepEqual(r.corps.donnees[0], { id: 101, recu: "2026-12-28T09:12:00.000Z", agence_id: 4001, nego_id: 7001, source: "Portail Exemple", bien: 60000001, reference: "9001", type: "Maison", ville: "CAHORS", contact: 900001 });
  assert.deepEqual([r.corps.donnees[1].source, r.corps.donnees[1].bien, r.corps.donnees[1].contact], ["E-mails directs", null, null]);
  assert.equal(new Date(requetes[0].p[0]).toISOString(), "2026-12-26T00:00:00.000Z");
  assert.match(requetes[0].sql, /v\.stat and v\.statut = 'pret'/);
  assert.doesNotMatch(JSON.stringify(r.corps), /@/);
});
test("leads : date illisible refusée, trois jours par défaut", async () => {
  assert.equal((await appel("leads", { depuis: "hier" })).code, 400);
  await appel("leads");
  assert.ok(Math.abs(Date.now() - 3 * 864e5 - requetes.at(-1).p[0]) < 5000);
});
test("un lead : seulement dans le périmètre donné", async () => {
  for (const q of [{ tout: "1" }, { agences: "4009,4001" }, { negos: "7001" }, { agences: "4001", negos: "7001" }]) assert.equal((await appel("lead", { id: "101", ...q })).code, 200, JSON.stringify(q));
  for (const q of [{ agences: "4002" }, { negos: "7002" }, { agences: "4001", negos: "7002" }]) { const r = await appel("lead", { id: "101", ...q }); assert.equal(r.code, 404, JSON.stringify(q)); assert.deepEqual(r.corps, { erreur: "introuvable" }); }
  for (const q of [{}, { tout: "0" }, { agences: "" }, { agences: "1 or 1=1" }, { negos: "-1" }]) assert.equal((await appel("lead", { id: "101", ...q })).code, 400, JSON.stringify(q));
  assert.equal((await appel("lead", { id: "999", tout: "1" })).code, 404); assert.equal((await appel("lead", { id: "x", tout: "1" })).code, 400);
  assert.ok(!requetes.some((x) => /left join/.test(x.sql) && x.p[0] !== 101), "les détails d'un lead refusé ne sont pas lus");
});
test("un lead : texte lisible, lien de l'annonce sans suivi, destinataires absents", async () => {
  const d = (await appel("lead", { id: "101", tout: "1" })).corps.donnees;
  assert.deepEqual(d.personne, { nom: "Célia Durand", email: "celia.d@example.org", telephone: "+33600000000" });
  assert.equal(d.message, "Bonjour,\n\nest-ce libre ?"); assert.equal(d.mail.texte, "Bonjour,\n\nPrénom : Célia");
  assert.equal(d.annonce.lien, "https://www.leboncoin.fr/ad/ventes_immobilieres/123"); assert.equal(d.annonce.photo, null); assert.equal(d.annonce.surface, 128.5);
  assert.ok(!/destinataire|secretaire/i.test(JSON.stringify(d)));
  for (const x of ["javascript:alert(1)", "https://www.leboncoin.fr.exemple.fr/ad/1", "https://www.leboncoin.fr/compte/pro"]) assert.equal(L.annonceDe(`<a href="${x}">x</a>`), null, x);
});
test("sujet inconnu, panne de la base et débit", async () => {
  const r = await appel("mots-de-passe"); assert.equal(r.code, 404); assert.deepEqual(r.corps.sujets, ["leads", "lead"]);
  assert.equal((await appel("constructor")).code, 404);
  panne = new Error("relation secrete absente"); const p = await appel("leads"); assert.equal(p.code, 500); assert.deepEqual(p.corps, { erreur: "erreur interne" }); panne = null;
  let dernier; for (let i = 0; i < 241; i++) dernier = (await appel("leads", {}, { auth: null, de: "192.0.2.9" })).code;
  assert.equal(dernier, 429); assert.equal((await appel("leads")).code, 200, "une autre adresse passe");
});
