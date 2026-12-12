/* Panne du 11/12 : OpenAI a retiré gpt-5-mini, et les modèles qui le remplacent refusent le réglage « temperature ».
   Le plugin large-language-model ne le retire que pour les modèles qu'il connaît. Un modèle qui refuse ce réglage
   doit être rappelé sans lui, puis appelé directement sans lui ; les autres erreurs et les autres modèles ne changent pas. */
"use strict";
const assert = require("node:assert/strict"), Module = require("node:module");
const orig = Module._load;
let appels = [];
let reponse = () => ({ tool_calls: [{ input: { nature: "notification", confiance_nature: 0.9 } }] });
Module._load = function (n, ...rest) {
  if (n === "@saltcorn/data/db/state") return { getState: () => ({ functions: { llm_generate: { run: async (p, o) => { appels.push(o); return reponse(o); } } } }) };
  if (n.startsWith("@saltcorn/")) return {};
  return orig.call(this, n, ...rest);
};
const IA = require("../src/lib/leads/ia");
const REFUS = "Unsupported parameter: 'temperature' is not supported with this model.";
const refuseLaTemperature = (o) => { if (o.temperature !== null) throw new Error(REFUS); return { tool_calls: [{ input: { nature: "lead", confiance_nature: 0.9 } }] }; };

(async () => {
  const appeler = IA.FOURNISSEURS.saltcorn();

  /* un modèle qui accepte le réglage : un seul appel, température 0 comme avant */
  appels = [];
  await appeler("mail", IA.SCHEMA, "extraction", "modele-classique");
  assert.equal(appels.length, 1); assert.equal(appels[0].temperature, 0); assert.equal(appels[0].model, "modele-classique");

  /* un modèle qui le refuse : rappelé tout de suite sans le réglage (null = « ne pas envoyer » pour le plugin), la réponse est rendue */
  appels = []; reponse = refuseLaTemperature;
  const r = await appeler("mail", IA.SCHEMA, "extraction", "modele-nouveau");
  assert.deepEqual(appels.map((a) => a.temperature), [0, null], "refus puis rappel sans le réglage");
  assert.equal(appels[1].model, "modele-nouveau"); assert.equal(appels[1].tools.length, 1, "même outil au rappel");
  assert.equal(r.nature, "lead");

  /* les appels suivants de ce modèle partent directement sans le réglage : plus d'appel perdu */
  appels = [];
  await appeler("mail 2", IA.SCHEMA, "extraction", "modele-nouveau");
  assert.deepEqual(appels.map((a) => a.temperature), [null]);

  /* le refus est retenu par modèle : un autre modèle garde la température 0 */
  appels = []; reponse = () => ({ tool_calls: [{ input: { nature: "notification", confiance_nature: 0.9 } }] });
  await appeler("mail", IA.SCHEMA, "extraction", "modele-classique");
  assert.deepEqual(appels.map((a) => a.temperature), [0]);

  /* une autre erreur (modèle retiré, crédit épuisé) remonte telle quelle, sans second appel */
  appels = []; reponse = () => { throw new Error("The model `gpt-5-mini` has been deprecated"); };
  await assert.rejects(() => appeler("mail", IA.SCHEMA, "extraction", "gpt-5-mini"), /deprecated/);
  assert.equal(appels.length, 1);

  /* sans modèle réglé (celui du plugin) : même règle */
  appels = []; reponse = refuseLaTemperature;
  await appeler("mail", IA.SCHEMA, "extraction", null);
  assert.deepEqual(appels.map((a) => [a.temperature, a.model]), [[0, undefined], [null, undefined]]);

  console.log("IA et réglage « temperature » OK : rappel sans le réglage quand le modèle le refuse, retenu par modèle, autres erreurs inchangées");
})().catch((e) => { console.error(e); process.exitCode = 1; });
