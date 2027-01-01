/* Création d'une table par plusieurs processus à la fois (4 en production). Chaque processus garde sa propre liste des tables ;
   la base est commune. Une seule création, aucun échec, et un processus dont la liste est périmée la relit au lieu d'échouer sans fin. */
"use strict";
const assert = require("assert"), Module = require("module"), { AsyncLocalStorage } = require("async_hooks");
const ALS = new AsyncLocalStorage(), pg = new Map(), sql = [], index = new Map(); let lent = true;
const pause = () => new Promise((r) => setTimeout(r, lent ? 3 : 0)), moi = () => ALS.getStore();
const copier = (m) => { m.clear(); for (const [n, c] of pg) m.set(n, new Set(c)); };
const table = (n, c) => ({ name: n, getFields: () => [...c].map((name) => ({ name })) });
const faux = {
  "@saltcorn/data/db": { getTenantSchema: () => "public", runWithTenant: async (s, f) => f(), selectMaybeOne: async (t, w) => { await pause(); return pg.has(w.name) ? { name: w.name } : null; },
    query: async (q, v = []) => { await pause(); sql.push(q); if (/pg_indexes/.test(q)) return { rows: [...(index.get(v[1]) || [])].map((indexname) => ({ indexname })) };
      const m = q.match(/create index if not exists "(\w+)" on "public"\."(\w+)"/); if (m) { if (!index.has(m[2])) index.set(m[2], new Set()); index.get(m[2]).add(m[1]); } return { rows: [] }; } },
  "@saltcorn/data/db/state": { getState: () => ({ refresh_tables: async () => { await pause(); copier(moi()); } }) },
  "@saltcorn/data/models/table": { findOne: ({ name }) => (moi().has(name) ? table(name, moi().get(name)) : null),
    create: async (n) => { await pause(); if (pg.has(n)) throw new Error(`relation "${n}" already exists`); pg.set(n, new Set(["id"])); moi().set(n, new Set(["id"])); return table(n, moi().get(n)); } },
  "@saltcorn/data/models/field": { create: async ({ table: t, name }) => { await pause(); if (pg.get(t.name).has(name)) throw new Error(`column "${name}" of relation "${t.name}" already exists`); pg.get(t.name).add(name); } },
};
const orig = Module._load;
Module._load = function (req, ...r) { return faux[req] || orig.call(this, req, ...r); };
const { assurer } = require("../src/lib/structure");
const DEF = (nom) => ({ nom, champs: [["genre", "String"], ["numero", "String"], ["cle", "String"]], index: ["cle"] });
const processus = (memoire = new Map()) => ({ memoire, assurer: (d) => ALS.run(memoire, () => assurer(d)) });
(async () => {
  /* quatre processus, même table neuve, même instant */
  const P = [1, 2, 3, 4].map(() => processus());
  const r = await Promise.allSettled(P.map((p) => p.assurer(DEF("t_neuve"))));
  assert.deepStrictEqual(r.map((x) => x.status + (x.reason ? " " + x.reason.message : "")), Array(4).fill("fulfilled"), "aucun processus n'échoue");
  assert.strictEqual(r.filter((x) => x.value.creee).length, 1, "créée une seule fois");
  for (const x of r) assert.deepStrictEqual(x.value.t.getFields().map((f) => f.name), ["id", "genre", "numero", "cle"], "chacun repart avec la table entière");
  /* liste périmée : ce processus a vu la table pendant sa création */
  const vieux = processus(new Map([["t_neuve", new Set(["id", "genre"])]])), v = await vieux.assurer(DEF("t_neuve"));
  assert.deepStrictEqual([v.creee, v.champs_ajoutes], [false, []], "rien à ajouter : la table est complète en base"); assert.strictEqual(v.t.getFields().length, 4);
  /* nouvelle version avec un champ de plus : ajouté une seule fois, l'existant n'est pas touché */
  const D2 = { ...DEF("t_neuve"), champs: [...DEF("t_neuve").champs, ["valeur", "String"]] }, a = await Promise.all(P.map((p) => p.assurer(D2)));
  assert.deepStrictEqual(a.flatMap((x) => x.champs_ajoutes), ["valeur"]); for (const x of a) assert.ok(x.t.getFields().some((f) => f.name === "valeur"));
  /* table complète : ni écriture ni attente d'un verrou */
  sql.length = 0; await P[0].assurer(D2); assert.ok(!sql.some((q) => /create|alter|drop/i.test(q)), sql.join(" | "));
  /* l'index manquant d'une table ancienne est posé */
  index.get("t_neuve").clear(); await P[1].assurer(D2); assert.deepStrictEqual([...index.get("t_neuve")], ["t_neuve_cle_idx"]);
  console.log("structure des tables : ok (4 processus à la fois)");
})().catch((e) => { console.error(e); process.exit(1); });
