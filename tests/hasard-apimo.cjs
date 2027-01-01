"use strict";
/* Leads au hasard avec Immofacile et Apimo ensemble : pannes à chaque appel, réponses perdues, leads simultanés, redémarrages, rejeux.
   node tests/hasard-apimo.cjs <graine> <secondes>   Données inventées, aucun réseau. */
const T = require("../src/lib/leads/traiter"), Passage = require("../src/lib/leads/passage"), Apimo = require("../src/lib/leads/crm/apimo"), Deux = require("../src/lib/leads/crm/deux"), { memoire } = require("../src/lib/leads/dossiers");
const { MAILS } = require("./fixtures-leads.cjs"), { faux, bien } = require("./faux-apimo.cjs"), { fauxImmo, fiche } = require("./faux-immo.cjs");
/* attente de 3 s entre deux lectures : sautée ici */
const vrai = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => vrai(f, ms === 3000 ? 0 : ms, ...a);
const graine = Number(process.argv[2] || 1), secondes = Number(process.argv[3] || 5);
let g = graine * 7919 + 17; const h = () => ((g = (g * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff), pris = (l) => l[Math.floor(h() * l.length)], json = (x) => JSON.parse(JSON.stringify(x));
const PERSONNES = [{ id: "501", nom: "ESSAI Ana", email: "ana@agence.example", role: "negociateur", actif: true, agence_id: "5001" }, { id: "502", nom: "Bob TEST", email: "bob@agence.example", role: "negociateur", actif: true, agence_id: "5002" }];
const CONF = { domaines_agence: ["agence.example"], consentement: { actif: true }, agences: [{ id: "5001", nom: "Agence d'essai", boites: [] }, { id: "5002", nom: "Autre agence", boites: [] }], routage: { personnes: PERSONNES }, origines: [{ id: 3, code: "leboncoin", libelle: "Leboncoin" }] };
const mail = (b, qui, tel, jour) => { const m = json(MAILS.leboncoin); for (const k of ["texte", "html"]) if (m[k]) m[k] = m[k].replace(/30123/g, b.ref).replace(/245000/g, String(b.prix)).replace(/paul\.test@example\.org/g, qui).replace(/Cahors/g, b.ville).replace(/46000/g, b.cp).replace(/120 m²/g, "142 m²"); m.objet = m.objet.replace(/120 m²/, "142 m²"); /* relais propre à chaque personne et à chaque bien, comme chez les portails */ const r = (qui.match(/\d/) || [0])[0] + b.ref.toLowerCase().replace(/\W/g, ''); for (const k of Object.keys(m)) if (typeof m[k] === 'string') m[k] = m[k].replace(/[\w.+-]+@(messagerie|reply|relais|mail|contact)[\w.-]*/gi, (x) => 'r' + r + '.' + x); m.date = jour; if (tel && m.texte) m.texte = m.texte.replace("Paul Lefèvre", "Paul Lefèvre\nTéléphone : " + tel); return m; };
const defauts = new Map(), note = (t, d) => { const k = t; if (!defauts.has(k)) defauts.set(k, { t, n: 0, d }); defauts.get(k).n++; };
const silence = async (fn) => { const w = console.warn, e = console.error; console.warn = console.error = () => {}; try { return await fn(); } finally { console.warn = w; console.error = e; } };
const monde = () => {
  const B = [], A = [], I = [];
  for (let i = 0; i < 6; i++) {
    const genre = pris(["deux", "deux", "apimo", "immo", "autre", "repris"]), n = 700001 + i, prix = 300000 + 50000 * i, ref = "V" + (10 + i), ville = "Villedessai", cp = "06990";
    const a = bien({ id: n, reference: ref, price: { value: prix, currency: "EUR" }, agreement: { type: 1, reference: String(70 + i), start_at: "2026-10-0" + (1 + i), end_at: null } });
    if (genre === "deux") { A.push(a); I.push(fiche({ id: 61000001 + i, reference: `${ref}_${ref}`, prix })); B.push({ genre, ref: pris([ref, `${ref}_${ref}`]), prix, ville, cp, id: 61000001 + i, dans: "apimo" }); }
    if (genre === "apimo") { A.push(a); B.push({ genre, ref, prix, ville, cp, id: 15e8 + n, dans: "apimo" }); }
    if (genre === "immo") { I.push(fiche({ id: 61000001 + i, reference: `${ref}_${ref}`, prix })); B.push({ genre, ref: `${ref}_${ref}`, prix, ville, cp, id: 61000001 + i, dans: "immo" }); }
    if (genre === "autre") { I.push(fiche({ id: 62000001 + i, reference: "4567" + i, agence_fiche: 5002, negociateur_id: 502, prix })); B.push({ genre, ref: "4567" + i, prix, ville, cp, id: 62000001 + i, dans: "immo" }); }
    if (genre === "repris") { A.push(a); I.push(fiche({ id: 62000001 + i, reference: ref, agence_fiche: 5002, negociateur_id: 502, prix })); B.push({ genre, ref, prix, ville, cp, id: 62000001 + i, dans: "immo", mandat: "2026-10-0" + (1 + i) }); }
  }
  if (!A.length) { A.push(bien({ id: 700099, reference: "AILLEURS9" })); }   // Apimo n'est jamais vide en vrai
  const S = faux({ biens: A }), W = fauxImmo({ biens: I, mandats: Object.fromEntries(B.filter((b) => b.mandat).map((b) => [b.id, b.mandat])) });
  /* des personnes déjà connues */
  const P = Array.from({ length: 4 }, (_, i) => ({ email: `client${i}@example.org`, tel: h() < 0.5 ? `06 12 34 5${i} 7${i}` : null }));
  if (h() < 0.5) S.contacts.push({ id: 41, agency: 11, user: 8, firstname: "Paul", lastname: "Lefèvre", email: P[0].email, subscriptions: [], created_at: "2026-01-05 10:00:00", updated_at: "2026-01-05 10:00:00" });
  if (h() < 0.5) W.contacts.push({ id: 88, email: P[1].email, prenom: "Paul", nom: "Lefèvre", negociateur: 501, agence: 5001, origine: 3, telephones: [] });
  return { B, S, W, P };
};
const verifie = (w, faits, strict) => {
  const { S, W } = w, cle = (c) => String(c.email || "").toLowerCase();
  const par = new Map(); for (const c of S.contacts) par.set(cle(c), (par.get(cle(c)) || 0) + 1); for (const [k, n] of par) if (k && n > 1) note("2 fiches Apimo pour la même personne", { k, n });
  const pi = new Map(); for (const c of W.contacts) pi.set(cle(c), (pi.get(cle(c)) || 0) + 1); for (const [k, n] of pi) if (k && n > 1) note("2 fiches Immofacile pour la même personne", { k, n });
  const act = new Map(); for (const a of S.actions) for (const p of a.properties || []) { const k = a.contact + "|" + (p.id || p); act.set(k, (act.get(k) || 0) + 1); } for (const [k, n] of act) if (n > 1) note("2 suivis Apimo pour la même personne et le même bien", { k, n });
  const dm = new Map(); for (const x of S.demandes) dm.set(x.contact, (dm.get(x.contact) || 0) + 1);
  for (const c of S.contacts) { const voulu = new Set(faits.filter((f) => f.b.dans === "apimo" && f.qui.email === cle(c)).map((f) => f.b.id)).size; const n = dm.get(c.id) || 0; if (n > voulu) note("recherche Apimo en double" + (strict ? "" : " (après une réponse perdue)"), { c: c.email, n, voulu }); }
  const lie = new Map(); for (const l of W.liens) { const k = l.contact + "|" + l.bien; lie.set(k, (lie.get(k) || 0) + 1); }
  for (const f of faits) {
    const ca = S.contacts.filter((c) => cle(c) === f.qui.email), ci = W.contacts.filter((c) => cle(c) === f.qui.email), n = f.b.id >= 15e8 ? f.b.id - 15e8 : 700001 + (f.b.id % 1000000) - 1;
    const enA = ca.some((c) => S.actions.some((a) => a.contact === c.id && (a.properties || []).some((p) => Number(p.id || p) === n))), enI = ci.some((c) => W.liens.some((l) => String(l.contact) === String(c.id) && String(l.bien) === String(f.b.id)));
    if (f.fini && f.b.dans === "apimo" && !enA) note("lead fini mais absent d'Apimo", { b: f.b, d: f.etat }); if (f.fini && f.b.dans === "immo" && !enI) note("lead fini mais absent d'Immofacile", { b: f.b, d: f.etat });
    if (f.b.dans === "apimo" && enI) note("lead d'un bien Apimo écrit aussi dans Immofacile", { b: f.b }); if (f.b.dans === "immo" && enA) note("lead d'un bien Immofacile écrit aussi dans Apimo", { b: f.b });
  }
};
(async () => {
  const fin = Date.now() + secondes * 1000, bilan = { mondes: 0, leads: 0, passages: 0, pannes: 0, finis: 0 };
  while (Date.now() < fin) {
    bilan.mondes++; const w = monde(); if (!w.B.length) continue; const { S, W } = w, magasin = Apimo.magasinMemoire(), dossiers = memoire(), taux = pris([0, 0, 0.05, 0.15, 0.35]), perdues = h() < 0.4;
    const reglages = { agences: { 11: "5001" }, personnes: PERSONNES, sous_origines: { leboncoin: 77 } }; let calme = false, n = 0;
    S.panne = (m, c) => { if (calme || h() >= taux) return null; bilan.pannes++; if (m !== "GET") return pris(perdues ? [500, "reseau", "apres", 400, 429] : [400, 429]); return pris(["reseau", 500, 503, 429, "apres"]); };
    W.panne = (nom) => { if (calme || h() >= taux) return null; if (/^(creer|lier|ajouter|maj|couleur|confirmer)/.test(nom)) return pris([400]); bilan.pannes++; return pris([500]); };
    const neuf = () => Deux.creer({ immo: W.crm, reglages, magasin, maintenant: () => S.heure, apimo: Apimo.creer({ secret: async () => "5999:jeton", fetch: S.fetch, attendre: async () => {}, maintenant: () => S.heure, magasin, apimo: reglages }) });
    let crm = neuf(); const faits = [];
    const passer = async (f) => {
      bilan.passages++; try {
        const passe = Passage.avant(f.execution); let d = json(await T.etapeLire(f.m, CONF, { dossiers, passe })); d = json(await T.etapeBien(d, crm, CONF)); d = json(await T.etapeContact(d, crm, CONF)); d = json(T.etapeConsentement(d, f.m, CONF)); d = json(T.etapeDestinataires(d, CONF));
        const ex = { ...(await T.executer(d, crm, { mode: "reel" })), passage: passe }; f.execution = json(ex); await dossiers.enregistrer(d, ex, new Date(f.m.date));
        f.etat = { statut: d.statut, motifs: d.motifs, res: ex.resultats.filter((r) => !r.fait && !r.ignore).map((r) => r.op + " " + r.erreur) };
        if (process.env.TRACE) (w.trace = w.trace || []).push([f.qui.email, f.b.ref, f.b.genre, d.statut, 'bien ' + ((d.bien || {}).id || '-'), 'contact ' + (ex.contactId || '-'), 'rech ' + (ex.rechercheId || '-'), 'dossier ' + ((d.dossier || {}).id || 'neuf') + '/' + ((d.dossier || {}).recherche_id || '-'), (d.actions || []).map((a) => a.op).join('+'), ex.resultats.filter((r) => !r.fait && !r.ignore).map((r) => r.op + ':' + r.erreur).join(';').slice(0, 120), 'demandes ' + S.demandes.length].join(' | '));
        f.fini = d.statut === "pret" && ex.resultats.every((r) => r.fait || r.ignore); if (f.fini && String((d.bien || {}).id) !== String(f.b.id)) note("mauvais bien", { voulu: f.b, eu: d.bien && d.bien.id });
      } catch (e) { f.fini = false; f.etat = { exception: e.message }; if (!/Immofacile : \d|Apimo|HTTP|réponse|introuvable/.test(e.message)) note("exception inattendue : " + e.message.slice(0, 90), e.stack.slice(0, 300)); }
    };
    await silence(async () => {
      for (let i = 0; i < 8; i++) {
        const lot = Array.from({ length: pris([1, 1, 2]) }, () => { const b = pris(w.B), qui = pris(w.P); return { b, qui, m: mail(b, qui.email, qui.tel, new Date(S.heure).toISOString()) }; });
        for (const f of lot) { faits.push(f); bilan.leads++; n++; }
        /* en vrai, un même lead n'est jamais traité deux fois en même temps, mais deux leads différents le peuvent */
        /* verrou par personne, comme tables/dossier.js : deux mails de la même personne passent l'un après l'autre */
        if (lot[1] && lot[1].qui === lot[0].qui) for (const f of lot) await passer(f); else await Promise.all(lot.map(passer)); S.heure += pris([30e3, 5 * 60e3, 3 * 3600e3, 26 * 3600e3]); if (h() < 0.25) crm = neuf();
      }
      calme = true; for (let k = 0; k < 4 && faits.some((f) => !f.fini); k++) { S.heure += 4 * 60e3; for (const f of faits) if (!f.fini) await passer(f); }
      for (const f of faits) await passer(f);   // tout rejoué une fois de plus : rien ne doit bouger
    });
    const quoi = () => JSON.stringify([...defauts.values()].filter((x) => new RegExp(process.env.CHERCHE || '.').test(x.t)).map((x) => [x.t, x.n])); const avant = quoi();
    for (const f of faits) if (f.fini) bilan.finis++; else note("lead jamais fini après la panne : " + String((f.etat.motifs || [])[0] || f.etat.res?.[0] || f.etat.exception).replace(/\d{5,}/g, "N").slice(0, 120), { b: f.b.genre, e: f.etat });
    verifie(w, faits, !perdues);
    if (process.env.TRACE && avant !== quoi() && (!process.env.STRICT || !perdues)) { console.log(w.trace.join('\n')); console.log(JSON.stringify([...defauts.values()].slice(-2))); console.log('contacts Apimo', JSON.stringify(S.contacts.map((c) => [c.id, c.email, c.mobile || c.phone || null])), 'contacts Immo', JSON.stringify(W.contacts.map((c) => [c.id, c.email, c.telephones])), 'liens', JSON.stringify(W.liens), 'actions', JSON.stringify(S.actions.map((a) => [a.contact, (a.properties || []).map((p) => p.id || p)])), 'dossiers', JSON.stringify(dossiers.liste.map((d) => [d.id, d.email, d.relais, d.telephone, d.bien_id, d.contact_id]))); console.log(JSON.stringify(S.demandes.map((d) => [d.id, d.contact, d.comment.split('\n')[0]]))); process.exit(0); }
  }
  console.log(JSON.stringify({ graine, bilan, defauts: [...defauts.values()] }));
})().catch((e) => { console.error(e); process.exit(1); });
