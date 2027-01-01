/* Structure des tables : créer une table ou la compléter, sans jamais rien supprimer ni modifier.
   Sert au bloc « Table : créer ou compléter » et aux solutions de dysizz-flow (Leads…).

   definition = {
     nom, description, lecture: 40, ecriture: 40,          // rôles Saltcorn (1 admin … 100 public)
     champs: [{ nom, type: "String" | "Integer" | "Float" | "Bool" | "Date" | "JSON",
                libelle, obligatoire, unique, lien: "autre_table", options: "a,b,c" }],
     index: ["champ", …]                                     // Postgres seulement
   } */
"use strict";
const TYPES = ["String", "Integer", "Float", "Bool", "Date", "JSON"];
const NOM = /^[a-z][a-z0-9_]{0,62}$/;
const perm = (m) => Object.assign(new Error(m), { permanent: true });

/* forme courte acceptée par les solutions : ["nom", "Type", { required, is_unique… }] */
const versChamp = (c) => (Array.isArray(c) ? { nom: c[0], type: c[1], ...(c[2] || {}) } : c);

const assurer = async (def) => {
  const Table = require("@saltcorn/data/models/table"), Field = require("@saltcorn/data/models/field");
  const db = require("@saltcorn/data/db");
  const nom = String(def.nom || "").trim();
  if (!NOM.test(nom)) throw perm(`nom de table invalide « ${nom} » (minuscules, chiffres, _)`);
  const champs = (def.champs || []).map(versChamp);
  for (const c of champs) {
    if (!NOM.test(String(c.nom || ""))) throw perm(`nom de champ invalide « ${c.nom} »`);
    if (!c.lien && !TYPES.includes(c.type)) throw perm(`type inconnu pour « ${c.nom} » : ${c.type} (${TYPES.join(", ")}, ou un lien)`);
  }
  const R = require("./rafraichir"), schema = db.getTenantSchema(), voulus = db.isSQLite ? [] : (def.index || []).filter((f) => NOM.test(f));
  const absents = (t) => { const la = new Set(t ? t.getFields().map((f) => f.name) : []); return champs.filter((c) => !la.has(c.nom)); };
  const sansIndex = async () => {
    if (!voulus.length) return [];
    const r = await db.query("select indexname from pg_indexes where schemaname = $1 and tablename = $2", [schema, nom]), la = new Set(((r && r.rows) || []).map((x) => x.indexname));
    return voulus.filter((f) => !la.has(`${nom}_${f}_idx`.slice(0, 63)));
  };
  let t = await R.trouverTable(nom);
  const out = { table: nom, creee: false, champs_ajoutes: [] };
  if (t && !absents(t).length && !(await sansIndex()).length) return { ...out, t };
  /* Il manque quelque chose : un seul processus à la fois s'en occupe, et il relit d'abord la base. Sa liste des tables peut dater du
     moment où un autre processus créait cette table, colonne par colonne : il ajouterait des colonnes déjà là, et échouerait à chaque fois. */
  return require("./verrou").sous("table:" + nom, async () => {
    try { await require("@saltcorn/data/db/state").getState().refresh_tables(true); } catch (e) { /* rien */ }
    t = await R.trouverTable(nom);
    if (!t) {
      const note = await R.libererNom(nom);
      if (note) out.note = note;
      t = await Table.create(nom, { min_role_read: +def.lecture || 1, min_role_write: +def.ecriture || 1, description: def.description || "" });
      out.creee = true;
    }
    for (const c of absents(t)) {
      const base = { table: t, name: c.nom, label: c.libelle || c.label || c.nom, required: out.creee ? !!(c.obligatoire || c.required) : false, is_unique: !!(c.unique || c.is_unique) };
      if (c.lien) await Field.create({ ...base, type: `Key to ${c.lien}`, reftable_name: c.lien, attributes: c.attributes || {} });
      else await Field.create({ ...base, type: c.type, attributes: { ...(c.options ? { options: c.options } : {}), ...(c.attributes || {}) } });
      out.champs_ajoutes.push(c.nom);
    }
    if (out.creee || out.champs_ajoutes.length) await R.rafraichir();
    /* « if not exists » : une requête en erreur annulerait la transaction en cours */
    for (const f of await sansIndex()) await db.query(`create index if not exists "${nom}_${f}_idx" on "${schema}"."${nom}" ("${f}")`);
    return { ...out, t: Table.findOne({ name: nom }) };
  });
};

module.exports = { assurer, TYPES };
