"use strict";
const assert = require("node:assert/strict");
const { creer } = require("../src/lib/leads/crm/immofacile");
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const token = () => json({ access_token: "fictif", expires_in: 3600 });
const attente = (signal) => new Promise((resolve, reject) => {
  if (signal.aborted) return reject(new Error("aborted"));
  signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
});
const config = (fetch) => ({ fetch, secret: async () => "fictif", site_id: "demo", delai_ms: 8, attendre: async () => {} });
(async () => {
  let n = 0;
  const authBloquee = creer(config(async (url, options) => { n++; return attente(options.signal); }));
  await assert.rejects(authBloquee.origines(), /aborted/);
  assert.equal(n, 4, "l'authentification expire et reprend un nombre borné de fois");

  n = 0;
  const corpsBloque = creer(config(async (url, options) => {
    if (url.endsWith("/client/token/site")) return token();
    n++;
    return { ok: true, status: 200, headers: new Headers(), text: () => attente(options.signal) };
  }));
  await assert.rejects(corpsBloque.origines(), /aborted/);
  assert.equal(n, 4, "le délai inclut la lecture du corps");

  n = 0;
  const lectureReprise = creer(config(async (url) => {
    if (url.endsWith("/client/token/site")) return token();
    return ++n < 3 ? json({}, 503) : json({ data: [{ id: 1 }] });
  }));
  assert.deepEqual(await lectureReprise.origines(), [{ id: 1 }]);
  assert.equal(n, 3);

  for (const cas of ["reseau", "corps", "serveur"]) {
    n = 0;
    const ecriture = creer(config(async (url, options) => {
      if (url.endsWith("/client/token/site")) return token();
      n++;
      if (cas === "reseau") throw new Error("connexion perdue après écriture");
      if (cas === "corps") return { ok: true, status: 200, text: () => attente(options.signal) };
      return json({ detail: "donnée personnelle à ne pas journaliser" }, 503);
    }));
    await assert.rejects(ecriture.ajouterConsentement(1, { motif: "Demande de contact", date: "2026-09-27", preuves: [] }), e => e.ambiguous === true && e.permanent === true && !e.message.includes("personnelle"));
    assert.equal(n, 1, "une écriture ambiguë n'est pas doublée : " + cas);
  }

  n = 0;
  const ombre = creer({ ...config(async () => { n++; throw new Error("ne doit pas être appelé"); }), lectureSeule: true });
  await assert.rejects(ombre.ajouterConsentement(1, { motif: "Test", date: "2026-09-27" }), e => e.ombre);
  assert.equal(n, 0, "mode ombre : aucun appel pour une écriture");
  /* un workflow en étapes crée un adaptateur par étape : le jeton est gardé de l'un à l'autre */
  let jetons = 0;
  const f = async (url) => { if (url.endsWith("/client/token/site")) { jetons++; return token(); } return json({ data: [] }); };
  const cfgPartage = (secret) => ({ fetch: f, secret: async () => secret, site_id: "partage", delai_ms: 50, attendre: async () => {} });
  await creer(cfgPartage("A")).origines(); await creer(cfgPartage("A")).origines(); await creer(cfgPartage("A")).origines();
  assert.equal(jetons, 1, "un seul jeton pour trois adaptateurs aux mêmes identifiants");
  await creer(cfgPartage("B")).origines();
  assert.equal(jetons, 2, "d'autres identifiants : un autre jeton");
  /* recherche par e-mail : le « _ » part échappé (sinon Immofacile ne répond jamais pour certaines adresses) */
  const recus = [];
  const recherche = creer(config(async (url, options) => {
    if (url.endsWith("/client/token/site")) return token();
    recus.push(JSON.parse(options.body));
    return json({ data: [{ id: 7, email: "jean_test@exemple.org" }, { id: 8, email: "jeanXtest@exemple.org" }] });
  }));
  const trouves = await recherche.contactsParEmail("jean_test@exemple.org");
  assert.equal(recus[0].email, "jean\\_test@exemple.org", "tiret bas échappé dans la demande");
  assert.deepEqual(trouves.map((c) => c.id), [7], "seule l'adresse exacte est gardée");
  await recherche.contactsParEmail("jean.test@exemple.org");
  assert.equal(recus[1].email, "jean.test@exemple.org", "adresse sans tiret bas : inchangée");
  /* l'agence d'une fiche : « manufacturers_id » dans les vraies réponses. Rangée à part (agence_fiche) ; agence_id garde son sens d'avant, le routage ne change pas */
  const une = (champs) => creer(config(async (url) => (url.endsWith("/client/token/site") ? token() : json({ data: { id: 1, model: "A_A", criteres_text: [], ...champs } })))).bienParId(1);
  let b = await une({ manufacturers_id: 5001 }); assert.deepEqual([b.agence_fiche, b.agence_id], [5001, null]);
  b = await une({ agency_id: 5001 }); assert.deepEqual([b.agence_fiche, b.agence_id], [5001, 5001]); assert.equal((await une({})).agence_fiche, null);
  /* date de mandat : critère 163, écrit de deux façons, ou absent */
  const mandat = (criteres) => creer(config(async (url) => (url.endsWith("/client/token/site") ? token() : json({ data: { id: 1, ...criteres } })))).dateMandat(1);
  assert.equal(await mandat({ criteres_text: [{ critere_id: 163, critere_value: "01/09/2026" }] }), "2026-09-01");
  assert.equal(await mandat({ criteres_text: [], criteres_number: [{ critere_id: 163, critere_value: "2026-09-01 00:00:00" }] }), "2026-09-01");
  assert.equal(await mandat({ criteres_text: [{ critere_id: 164, critere_value: "01/09/2026" }] }), null);
  console.log("Immofacile : délais auth/corps, reprises de lectures, absence de doublons d'écriture, mode ombre, jeton partagé et recherche par e-mail échappée OK");
})().catch(e => { console.error(e); process.exitCode = 1; });
