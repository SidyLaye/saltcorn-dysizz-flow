/* Copie d'Apimo en base (ld_apimo), partagée par tous les processus. Même interface que la copie en mémoire (crm/apimo.js, magasinMemoire).
   Une ligne par bien (« bien »), une ligne par empreinte d'e-mail ou de téléphone (« contact » : jamais l'adresse ni le numéro), l'état des lectures
   (« etat ») et le nombre d'appels du jour (« compteur »). Chaque écriture est une seule requête : jamais de copie à moitié remplacée. */
"use strict";
const S = require("./schema"), verrou = require("../../verrou");

const G = globalThis[Symbol.for("dysizz-flow.leads.apimo")] || (globalThis[Symbol.for("dysizz-flow.leads.apimo")] = { tables: new Map(), biens: new Map(), memoire: new Map() });
const base = () => require("@saltcorn/data/db");
const cleDe = () => base().getTenantSchema() + ":" + S.prefixe();
/* créée au premier usage : une application déjà installée n'a rien à préparer */
const table = async () => {
  const k = cleDe();
  if (!G.tables.has(k)) G.tables.set(k, (async () => { const d = S.definitions().find((x) => x.k === "apimo"); await require("../../structure").assurer(d); return `"${base().getTenantSchema()}"."${d.nom}"`; })().catch((e) => { G.tables.delete(k); throw e; }));
  return G.tables.get(k);
};
const q = async (sql, v = []) => (await base().query(sql.replace(/\$T/g, await table()), v)).rows || [];
const paquets = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));

const enBase = {
  lireEtat: async () => { const r = (await q(`select valeur from $T where genre = 'etat' order by id limit 1`))[0]; return r ? JSON.parse(r.valeur) : {}; },
  /* fusion faite par la base : deux processus qui notent des choses différentes ne s'effacent pas */
  ecrireEtat: async (partiel) => {
    const v = [JSON.stringify(partiel), new Date()], maj = () => q(`update $T set valeur = (valeur::jsonb || $1::jsonb)::text, maj_le = $2 where id = (select id from $T where genre = 'etat' order by id limit 1) returning id`, v);
    if (!(await maj()).length) { await q(`insert into $T (genre, numero, valeur, maj_le) select 'etat', '0', '{}', $1 where not exists (select 1 from $T where genre = 'etat')`, [v[1]]); await maj(); }
  },
  /* compte un appel ; faux si le plafond du jour est atteint */
  compter: async (jour, plafond) => {
    if (!(await q(`select 1 from $T where genre = 'compteur' and numero = $1 limit 1`, [jour])).length) {
      await q(`insert into $T (genre, numero, valeur, maj_le) select 'compteur', $1, '0', $2 where not exists (select 1 from $T where genre = 'compteur' and numero = $1)`, [jour, new Date()]);
      await q(`delete from $T where genre = 'compteur' and maj_le < $1`, [new Date(Date.now() - 7 * 86400e3)]);
    }
    return (await q(`update $T set valeur = (valeur::int + 1)::text, maj_le = $3 where genre = 'compteur' and numero = $1 and case when genre = 'compteur' then valeur::int < $2 else false end returning id`, [jour, plafond, new Date()])).length > 0;
  },
  appelsDuJour: async (jour) => Number(((await q(`select valeur from $T where genre = 'compteur' and numero = $1 order by id limit 1`, [jour]))[0] || {}).valeur || 0),
  /* relus seulement quand la copie a changé */
  biens: async () => {
    const k = cleDe(), m = (await q(`select count(*)::int as n, max(maj_le) as le, max(id) as d from $T where genre = 'bien'`))[0], v = `${m.n}|${m.le ? new Date(m.le).getTime() : 0}|${m.d}`, c = G.biens.get(k);
    if (c && c.v === v) return c.l;
    const l = (await q(`select valeur from $T where genre = 'bien' order by numero`)).map((r) => JSON.parse(r.valeur));
    G.biens.set(k, { v, l }); return l;
  },
  poserBiens: async (liste, { complet = false } = {}) => {
    if (!liste.length && !complet) return;
    await q(`with x as (select * from jsonb_to_recordset($1::jsonb) as x(numero text, valeur text)), d as (delete from $T where genre = 'bien' and ($2 or numero = any($4::text[])))
      insert into $T (genre, numero, valeur, maj_le) select 'bien', numero, valeur, $3 from x`, [JSON.stringify(liste.map((b) => ({ numero: String(b.apimo), valeur: JSON.stringify(b) }))), !!complet, new Date(), liste.map((b) => String(b.apimo))]);
  },
  contacts: async (cle) => (cle ? (await q(`select distinct on (numero) numero, valeur from $T where genre = 'contact' and cle = $1 order by numero, id desc`, [cle])).map((r) => ({ numero: Number(r.numero), ...JSON.parse(r.valeur) })) : []),
  contactParNumero: async (n) => { const r = (await q(`select numero, valeur from $T where genre = 'contact' and numero = $1 order by id desc limit 1`, [String(Number(n))]))[0]; return r ? { numero: Number(r.numero), ...JSON.parse(r.valeur) } : null; },
  /* les empreintes d'un contact remplacent toutes les anciennes ; sans e-mail ni téléphone, une ligne garde son agence.
     Numéros passés en tableau : en jointure, la base pouvait comparer chaque ligne à chaque contact (45 s pour la première copie) */
  poserContacts: async (liste) => {
    for (const l of paquets(liste, 2000)) await q(`with x as (select * from jsonb_to_recordset($1::jsonb) as x(numero text, cle text, valeur text)), d as (delete from $T where genre = 'contact' and numero = any($3::text[]))
      insert into $T (genre, numero, cle, valeur, maj_le) select 'contact', numero, cle, valeur, $2 from x`,
      [JSON.stringify(l.flatMap((c) => (c.cles.length ? [...new Set(c.cles)] : [null]).map((cle) => ({ numero: String(c.numero), cle, valeur: JSON.stringify({ agence: c.agence, cree_le: c.cree_le || null }) })))), new Date(), l.map((c) => String(c.numero))]);
  },
  /* d'abord une file dans ce processus : au plus une connexion à la base occupée par verrou */
  sous: (cle, fn) => verrou.enMemoire(`${cleDe()}:${cle}`, () => verrou.sous(`${S.prefixe()}${cle}`, fn, { attente_ms: 120000 })),
};
/* hors PostgreSQL (SQLite) : copie en mémoire */
const magasin = () => {
  if (!base().isSQLite) return enBase;
  const k = cleDe(); if (!G.memoire.has(k)) G.memoire.set(k, require("../crm/apimo").magasinMemoire()); return G.memoire.get(k);
};
module.exports = { magasin };
