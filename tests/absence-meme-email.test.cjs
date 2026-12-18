/* Congés d'une personne qui a deux lignes dans l'équipe (même adresse : une ligne « assistante », une ligne « négociateur »).
   Cas réel SH, 07-11/12/2026 : le congé saisi sur la ligne négociatrice de Fanny ne remplaçait pas Fanny assistante. Saltcorn simulé. */
const assert = require("assert");
const Module = require("module");

const auj = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const plus = (j) => new Date(Date.parse(auj + "T12:00:00Z") + j * 864e5);
const DONNEES = {
  equipe: [
    /* Fanny : ligne assistante (7) et ligne négociatrice (74), même adresse, casse et accents différents dans le nom */
    { id: 7, nom: "fanny Caminade", email: "fanny@ex.org", role: "assistante", actif: true, temps: "plein" },
    { id: 74, nom: "Fanny CAMINADE", email: " Fanny@Ex.org ", role: "negociateur", actif: true, temps: "plein", crm: "866287" },
    { id: 73, nom: "Emile", email: "emile@ex.org", role: "negociateur", actif: true, temps: "plein", crm: "866285" },
    { id: 110, nom: "Aurélie", email: "aurelie@ex.org", role: "negociateur", actif: true, temps: "plein", assistante: 7, crm: "1110" },
    /* Marieke : congé déjà saisi sur ses deux lignes (cas d'octobre) */
    { id: 9, nom: "Marieke", email: "marieke@ex.org", role: "assistante", actif: true, temps: "plein" },
    { id: 54, nom: "Marieke Feral", email: "marieke@ex.org", role: "negociateur", actif: true, temps: "plein" },
    { id: 87, nom: "Anastasia", email: "anastasia@ex.org", role: "negociateur", actif: true, temps: "plein", assistante: 9, crm: "1087" },
    /* deux lignes sans adresse : un congé de l'une ne touche pas l'autre */
    { id: 20, nom: "Sans adresse A", email: null, role: "assistante", actif: true, temps: "plein" },
    { id: 21, nom: "Sans adresse B", email: "", role: "negociateur", actif: true, temps: "plein" },
    { id: 22, nom: "Basile", email: "basile@ex.org", role: "negociateur", actif: true, temps: "plein", assistante: 21 },
    { id: 23, nom: "Clara", email: "clara@ex.org", role: "negociateur", actif: true, temps: "plein", assistante: 20 },
    /* assistante sans double : rien ne change */
    { id: 3, nom: "Chloé", email: "chloe@ex.org", role: "assistante", actif: true, temps: "plein" },
    { id: 30, nom: "Denis", email: "denis@ex.org", role: "negociateur", actif: true, temps: "plein", assistante: 3 },
  ],
  absence: [
    { id: 3, personne: 74, debut: plus(-2), fin: plus(2), remplacant: 73, motif: "congés", actif: true },
    { id: 1, personne: 54, debut: plus(-1), fin: plus(1), remplacant: 73, motif: "congés", actif: true },
    { id: 2, personne: 9, debut: plus(-1), fin: plus(1), remplacant: 73, motif: "congés", actif: true },
    { id: 4, personne: 21, debut: plus(-1), fin: plus(1), remplacant: 73, motif: "congés", actif: true },
  ],
  regle_envoi: [],
  destinataire_custom: [{ id: 1, email: "siege@ex.org", portee: "tous", actif: true }],
};
const table = (name) => {
  const rows = DONNEES[name];
  if (!rows) return null;
  return { name, getFields: () => Object.keys(rows[0] || { id: 1 }).map((n) => ({ name: n })),
    getRows: async (w = {}) => rows.filter((r) => Object.entries(w).every(([k, v]) => r[k] === v)) };
};
const orig = Module._load;
Module._load = function (req, ...rest) {
  if (req === "@saltcorn/data/models/table") return { findOne: ({ name }) => table(name) };
  if (req.startsWith("@saltcorn/")) return class {};
  return orig.call(this, req, ...rest);
};
const { lireRoutage } = require("../src/lib/leads/routage-tables");
const R = require("../src/lib/leads/routage");

(async () => {
  const conf = await lireRoutage();
  const qui = (id, quand = new Date()) => R.destinataires(String(id), quand, conf);
  const mails = (d) => d.liste.map((x) => x.email);

  /* le congé saisi sur la ligne négociatrice remplace aussi Fanny assistante */
  const aurelie = qui(110);
  assert.ok(mails(aurelie).includes("emile@ex.org") && !mails(aurelie).includes("fanny@ex.org"),
    "congé sur la ligne négociatrice : Emile remplace Fanny comme assistante (" + mails(aurelie).join(", ") + ")");
  assert.ok(aurelie.trace.some((t) => /fanny Caminade est en congés/.test(t)), "la trace dit que Fanny est en congés");
  assert.ok(mails(aurelie).includes("aurelie@ex.org") && mails(aurelie).includes("siege@ex.org"), "négociatrice et siège inchangés");
  /* la ligne d'origine garde son congé */
  assert.ok(mails(qui(74)).includes("emile@ex.org"), "ligne négociatrice de Fanny : toujours remplacée");
  /* congé fini : retour à la normale sans rien toucher */
  const apres = qui(110, plus(5));
  assert.ok(mails(apres).includes("fanny@ex.org") && !mails(apres).includes("emile@ex.org"), "après le congé : Fanny de nouveau");
  /* congé déjà saisi sur les deux lignes : pas de doublon, même résultat */
  assert.strictEqual(conf.absences.filter((a) => String(a.personne_id) === "9").length, 1, "Marieke : une seule absence sur la ligne 9");
  assert.ok(mails(qui(87)).includes("emile@ex.org") && !mails(qui(87)).includes("marieke@ex.org"), "Marieke : remplacée");
  /* sans adresse : pas de rapprochement */
  assert.ok(mails(qui(23)).length && !mails(qui(23)).includes("emile@ex.org"), "ligne sans adresse : le congé d'une autre ligne sans adresse ne s'applique pas");
  /* personne sans double : inchangé */
  assert.ok(mails(qui(30)).includes("chloe@ex.org"), "assistante sans double ligne : inchangé");
  /* même chose avec les identifiants du CRM (mode de la production) */
  const c2 = await lireRoutage({}, "Europe/Paris", { id: "crm" });
  const prod = R.destinataires("1110", new Date(), c2).liste.map((x) => x.email);
  assert.ok(prod.includes("emile@ex.org") && !prod.includes("fanny@ex.org"), "ids du CRM : Emile remplace Fanny assistante (e7)");
  assert.ok(c2.absences.some((a) => a.personne_id === "e7") && c2.absences.some((a) => a.personne_id === "866287"), "absence posée sur e7 et gardée sur 866287");
  /* la vue de la semaine montre Fanny assistante absente */
  const sem = R.absentsSemaine ? R.absentsSemaine(conf, new Date()) : null;
  if (sem) assert.ok(sem.some((x) => x.personne === "fanny Caminade"), "semaine : Fanny assistante apparaît absente");
  console.log("congés d'une personne à deux lignes (même adresse) : appliqués aux deux, sans doublon, ids du CRM OK");
})().catch((e) => { console.error(e); process.exit(1); });
