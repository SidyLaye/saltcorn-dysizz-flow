"use strict";
/* Copie d'Apimo : même contrat en mémoire et en base. La partie PostgreSQL ne tourne qu'avec DYSIZZ_PG=postgres://… (une base d'essai vide). */
const assert = require("node:assert/strict"), Module = require("module"), orig = Module._load;
const { magasinMemoire, cleEmail, creer } = require("../src/lib/leads/crm/apimo"), { convertir } = require("../src/lib/leads/crm/apimo-bien"), { faux, bien } = require("./faux-apimo.cjs");
const url = process.env.DYSIZZ_PG; let pool = null;
if (url) {
  const { Pool } = require("pg"); pool = new Pool({ connectionString: url, max: 6 });
  Module._load = function (req, parent, ...r) {
    if (req === "@saltcorn/data/db") return { isSQLite: false, getTenantSchema: () => "public", query: (s, v) => pool.query(s, v), getClient: () => pool.connect() };
    if (/structure$/.test(req)) return { assurer: async () => ({}) };
    return orig.call(this, req, parent, ...r);
  };
}
const contrat = async (M, nom) => {
  const e = (await M.lireEtat()); assert.deepEqual(e, {}, nom); await Promise.all([M.ecrireEtat({ a: 1, contacts: { 11: { ts: 5 } } }), M.ecrireEtat({ b: "l'été \"x\"" })]); await M.ecrireEtat({ a: null }); assert.deepEqual(await M.lireEtat(), { a: null, b: "l'été \"x\"", contacts: { 11: { ts: 5 } } });
  /* plafond du jour exact, même avec vingt demandes en même temps ; il repart le lendemain */
  const r = await Promise.all(Array.from({ length: 20 }, () => M.compter("2026-12-31", 12))); assert.ok(r.filter(Boolean).length === 12, `${nom} : ${r.filter(Boolean).length} appels comptés`); assert.equal(await M.compter("2026-12-31", 12), false); assert.equal(await M.compter("2027-01-01", 12), true);
  const b = (o) => convertir(bien(o), { agences: { 11: "5001" } }), refs = async () => (await M.biens()).map((x) => `${x.apimo}:${x.reference}:${x.prix}`).sort();
  await M.poserBiens([b(), b({ id: 700002, reference: "É'2" })], { complet: true }); assert.deepEqual(await refs(), ["700001:V12:850000", "700002:É'2:850000"]); await M.poserBiens([b({ price: { value: 1, currency: "EUR" } })]); assert.deepEqual(await refs(), ["700001:V12:1", "700002:É'2:850000"]); await M.poserBiens([]); assert.equal((await M.biens()).length, 2);
  assert.deepEqual((await M.biens()).find((x) => x.apimo === 700002), b({ id: 700002, reference: "É'2" }), "fiche rendue à l'identique"); await M.poserBiens([b({ id: 700003, reference: "C" })], { complet: true }); assert.deepEqual(await refs(), ["700003:C:850000"], "copie complète : l'ancienne part");
  const c = (numero, cles, cree_le = "2026-01-01T00:00:00.000Z") => ({ numero, agence: 11, cree_le, cles }), nums = async (k) => (await M.contacts(k)).map((x) => x.numero).sort();
  await M.poserContacts([c(1, ["k1", "k2"]), c(2, ["k1"]), c(3, [])]); assert.deepEqual(await nums("k1"), [1, 2]); assert.deepEqual((await M.contacts("k2"))[0], { numero: 1, agence: 11, cree_le: "2026-01-01T00:00:00.000Z" }); await M.poserContacts([c(1, ["k3"])]); assert.deepEqual([await nums("k1"), await nums("k2"), await nums("k3")], [[2], [], [1]]); assert.equal((await M.contactParNumero(3)).agence, 11); assert.equal(await M.contactParNumero(9), null);
  const gros = Array.from({ length: 5001 }, (_, i) => c(1000 + i, [`x${i}`, `y${i % 7}`])); await M.poserContacts(gros); await M.poserContacts(gros); assert.equal((await M.contacts("y0")).length, 715); assert.deepEqual(await nums("x5000"), [6000]);
  /* verrou : un seul à la fois, et il se rend après une erreur */
  let dedans = 0, max = 0; const seul = () => M.sous("z", async () => { max = Math.max(max, ++dedans); await new Promise((o) => setTimeout(o, 5)); dedans--; }); await Promise.all([seul(), seul(), M.sous("z", async () => { throw new Error("raté"); }).catch(() => {}), seul()]); assert.equal(max, 1);
};
(async () => {
  await contrat(magasinMemoire(), "mémoire");
  if (!url) { console.log("copie d'Apimo : ok en mémoire ; en base : non essayé (DYSIZZ_PG absent)"); return; }
  await pool.query(`drop table if exists ld_apimo; create table ld_apimo (id serial primary key, genre text not null, numero text, cle text, valeur text, maj_le timestamptz); create index on ld_apimo (cle); create index on ld_apimo (numero)`);
  const { magasin } = require("../src/lib/leads/tables/apimo"); await contrat(magasin(), "base"); await pool.query("truncate ld_apimo");
  /* le client Apimo complet sur la base : deux processus simulés, une seule création, aucune donnée personnelle rangée */
  const S = faux({ contacts: [{ id: 41, email: "jean@prospect.example", lastname: "Jean", mobile: "+33611223344" }] }), cl = () => creer({ secret: async () => "5999:jeton", fetch: S.fetch, attendre: async () => {}, maintenant: () => S.heure, magasin: magasin(), apimo: { agences: { 11: "5001" }, personnes: [{ id: "501", nom: "Ana ESSAI", email: "ana@agence.example" }] } });
  assert.equal((await cl().contactsParEmail("jean@prospect.example"))[0].apimo, 41); const d = { email: "neuf@prospect.example", nom: "Neuf", telephone: "+33655443322", negociateur: "501" }, r = await Promise.all([1, 2, 3, 4].map(() => cl().creerContact(d))); assert.equal(S.contacts.length, 2); assert.equal(new Set(r.map((x) => x.id)).size, 1);
  assert.equal((await cl().biensParReference("V12")).length, 1); const tout = JSON.stringify((await pool.query("select * from ld_apimo")).rows); assert.ok(!/prospect\.example|611223344|655443322|jeton/.test(tout), "aucun e-mail, téléphone ni jeton en base"); assert.equal((await magasin().contacts(cleEmail("neuf@prospect.example"))).length, 1);
  /* première copie : selon ses statistiques, la base peut comparer chaque ligne à chaque contact (45 s vues pour 12 700 contacts) ; ce cas est forcé ici */
  const force = new (require("pg").Pool)({ connectionString: url, max: 1, options: "-c enable_hashjoin=off -c enable_mergejoin=off" }), avant = pool.query; pool.query = (...x) => force.query(...x);
  await magasin().poserContacts(Array.from({ length: 12700 }, (_, i) => ({ numero: 5000 + i, agence: 11, cles: [`e${i}`, `t${i}`] }))); const t0 = Date.now(); await magasin().poserContacts(Array.from({ length: 12700 }, (_, i) => ({ numero: 5000 + i, agence: 11, cles: [`e${i}`, `t${i}`] })));
  const ms = Date.now() - t0; pool.query = avant; await force.end(); assert.ok(ms < 4000, `12 700 contacts recopiés en ${ms} ms`);
  const libre = pool.idleCount === pool.totalCount; assert.ok(libre, "toutes les connexions rendues"); await pool.end();
  console.log("copie d'Apimo : ok en mémoire et en base");
})().catch((e) => { console.error(e); process.exit(1); });
