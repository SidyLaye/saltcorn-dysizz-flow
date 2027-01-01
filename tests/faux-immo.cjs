"use strict";
/* Faux Immofacile pour les essais des deux logiciels ensemble : même interface que crm/immofacile.js, données inventées.
   Comme le vrai (mesuré le 01/01/2027) : pas de liste des biens d'une agence, et l'agence d'une fiche seulement dans « agence_fiche ». */
const fiche = (o = {}) => ({ id: 61000001, reference: "V12_V12", prix: 840000, surface: 140, pieces: 5, chambres: 3, type: "maison", ville: "Villedessai", code_postal: "06990", ville_reelle: "Villedessai-le-Haut", code_postal_reel: "06991", negociateur_id: 501, proprietaire_id: 7777, agence_id: null, agence_fiche: 5001, statut: "EnCours",
  photos: ["https://images.example/immo.jpg"], annonce: { criteres: [{ id: 41, nom: "Honoraires", valeur: "5 %", nature: "texte" }], descriptions: [{ langue: "fr", titre: "Ancien titre", texte: "Ancien texte." }], pieces: [] }, ...o });
const fauxImmo = ({ biens = [fiche()], contacts = [], mandats = {} } = {}) => {
  const S = { biens, contacts, mandats, liens: [], recherches: [], actions: [], consentements: [], rgpd: [], appels: [], panne: null, suite: 90000 };
  const f = (nom, fn) => async (...a) => { S.appels.push({ nom, a }); const p = S.panne && S.panne(nom); if (p) throw Object.assign(new Error("Immofacile : " + p), p === 404 ? { http: 404 } : { http: 500 }); return fn(...a); };
  const parId = (id) => { const b = S.biens.find((x) => String(x.id) === String(id)); if (!b) throw Object.assign(new Error("introuvable"), { http: 404 }); return structuredClone(b); };
  const crm = {
    nom: "immofacile", capacites: [], tester: f("tester", async () => ({ ok: true, agences: [{ id: 5001, nom: "Agence d'essai" }] })),
    dateMandat: f("dateMandat", (id) => S.mandats[id] || null),
    bienParId: f("bienParId", parId), bienEtPhotos: f("bienEtPhotos", parId), photosBien: f("photosBien", (id) => parId(id).photos),
    biensParReference: f("biensParReference", (r) => structuredClone(S.biens.filter((b) => b.reference.toLowerCase() === String(r).trim().toLowerCase()))),
    biensParCriteres: f("biensParCriteres", (q) => structuredClone(S.biens.filter((b) => b.prix >= (q.prix_min || 0) && b.prix <= (q.prix_max || 1e12)))),
    biensCorrespondants: f("biensCorrespondants", (q, { exclure = [], max = 10 } = {}) => structuredClone(S.biens.filter((b) => b.statut === "EnCours" && !exclure.includes(String(b.id))).slice(0, max))),
    contactsParEmail: f("contactsParEmail", (e) => S.contacts.filter((c) => c.email === e)), contactsParTelephone: f("contactsParTelephone", (t) => S.contacts.filter((c) => (c.telephones || []).includes(t))),
    contact: f("contact", (id) => S.contacts.find((c) => String(c.id) === String(id)) || null), suivis: f("suivis", (id) => S.liens.filter((l) => String(l.contact) === String(id)).map((l) => ({ bien: String(l.bien) }))),
    creerContact: f("creerContact", (d) => { const c = { id: ++S.suite, telephones: [d.telephone], ...d }; S.contacts.push(c); return { id: c.id }; }), majContact: f("majContact", (id, p) => { Object.assign(S.contacts.find((c) => String(c.id) === String(id)), p); return { id }; }),
    lierBien: f("lierBien", (contact, bien) => { S.liens.push({ contact, bien }); return { id: contact, confirme: true }; }), creerRecherche: f("creerRecherche", (contact, r) => { S.recherches.push({ id: ++S.suite, contact, ...r }); return { id: S.suite }; }), majRecherche: f("majRecherche", (c, id) => ({ id })),
    ajouterAction: f("ajouterAction", (contact, a) => { S.actions.push({ contact, ...a }); return { id: ++S.suite }; }), couleurContact: f("couleurContact", (id, couleur) => ({ id, couleur })), ajouterConsentement: f("ajouterConsentement", (id, a) => { S.consentements.push({ id, ...a }); return { id }; }), confirmerRgpd: f("confirmerRgpd", (id) => { S.rgpd.push(id); return { id, confirme: true }; }),
    catalogue: async function* () { yield structuredClone(S.biens); },
  };
  S.ecritures = () => S.appels.filter((a) => /^(creer|maj|lier|ajouter|couleur|confirmer)/.test(a.nom));
  S.crm = crm; return S;
};
module.exports = { fauxImmo, fiche };
