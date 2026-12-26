"use strict";
/* Photos décrites du bien (Dominique, 20/12 ; Sidy, 26/12 : « pas d'interprétation de l'IA […] prendre les photos qui auront tout le temps
   un descriptif », puis « prévoir tous ces cas de figure dans l'ordre décroissant » : 4 photos, sinon 3, 2, 1).
   L'IA ne fait que TRIER les photos : elle dit quel sujet chacune montre (cuisine, chambre, jardin…). Elle n'écrit rien. Le texte sous une
   photo est une phrase de la description Immofacile, mot pour mot, qui parle de ce sujet. Une photo dont le sujet n'est pas sûr, ou n'est
   pas décrit, n'est pas montrée. La photo principale (la première) porte les données du bien : elle est ajoutée par le bot.
   Avant (16/10 au 26/12) : textes rédigés par l'IA, puis phrases posées sous les photos dans l'ordre, sans lien avec ce qu'elles montrent. */
const crypto = require("crypto");
const B = require("./bot");

/* sujet montré par une photo → mots de la description qui en parlent, en français et en anglais */
const SUJETS = {
  jardin: { quoi: "jardin, parc, terrain ou prairie", fr: "(?<!(?:salon|abri|cabanon|rez)[ -]de[ -])jardin|terrain|parc\\b|parcelle|hectare|prairie|verger|bois[ée]e?s?\\b(?<!bois)|arbor", en: "garden|grounds|\\bland\\b|\\bpark\\b|meadow|orchard|hectare|wooded" },
  vue: { quoi: "paysage ou panorama vu depuis le bien", fr: "\\bvues?\\b|panorama", en: "\\bviews?\\b|panoram|overlook" },
  terrasse: { quoi: "terrasse, balcon, cour ou patio", fr: "terrasse|balcon|\\bcour\\b|patio|loggia", en: "terrace|balcon|courtyard|patio|\\bdeck\\b" },
  piscine: { quoi: "piscine", fr: "(?<!(?:local|technique|machinerie|abri)[^,;.()]{0,25})piscine", en: "\\bpool\\b(?! ?(?:equipment|house|room|shed|pump|plant))" },
  sejour: { quoi: "séjour, salon ou salle à manger", fr: "s[ée]jour|salons?\\b(?! (?:de jardin|d['’][ée]t[ée]))|pi[èe]ces? (?:de vie|[àa] vivre|principale)|salle [àa] manger", en: "living (?:room|area|space)|lounge|sitting room|dining room|reception room" },
  cuisine: { quoi: "cuisine", fr: "cuisine|kitchenette", en: "kitchen" },
  chambre: { quoi: "chambre", fr: "chambre|suite parentale|dortoir", en: "bedroom|master suite" },
  bain: { quoi: "salle de bains ou salle d'eau", fr: "salles? (?:d['’]\\s?eau|de bains?|de douche)|douche|baignoire", en: "bathroom|shower|bathtub" },
  dependance: { quoi: "grange, garage, cave, atelier ou autre dépendance", fr: "grange|garage|d[ée]pendance|\\bcaves?\\b|atelier|hangar|cellier|[ée]table|pigeonnier|\\bchais?\\b", en: "\\bbarns?\\b|garage|outbuilding|\\bcellars?\\b|workshop|\\bsheds?\\b|stables?\\b|dovecote" },
  local: { quoi: "local commercial, boutique ou bureau", fr: "\\blocal\\b|\\blocaux\\b|commercial|bureau|magasin|boutique|vitrine|entrep[ôo]t", en: "commercial|office|\\bshop\\b|warehouse|premises" },
};
const NIE = { fr: "(?:\\bhors|pas d['’e]|sans|aucune?|cr[ée]ation d|possibilit[ée]s? d['’e]|possible|pr[ée]voir|cr[ée]er)[^,;.]{0,25}", en: "(?:\\bno|without|possib\\w+|potential)[^,;.]{0,25}" };
const RE = Object.fromEntries(Object.entries(SUJETS).map(([k, s]) => [k, Object.fromEntries(["fr", "en"].map((l) => [l, { oui: new RegExp(s[l], "i"), non: new RegExp(NIE[l] + "(?:" + s[l] + ")", "i") }]))]));
const parleDe = (phrase, sujet, langue) => RE[sujet][langue].oui.test(phrase) && !RE[sujet][langue].non.test(phrase);

const AUTRES_MAX = 3;      // avec la photo principale : 4 photos au plus
const PHOTOS_MAX = 20;     // photos regardées par bien
const VERSION = 4;         // à augmenter quand le tri change : les biens déjà triés le sont de nouveau
const photosATrier = (bien) => ((bien && bien.photos) || []).filter((u) => /^https:\/\//.test(String(u))).slice(1, 1 + PHOTOS_MAX);
/* le tri ne dépend que des photos ; les phrases, elles, sont toujours reprises dans la description du moment */
const empreinte = (bien) => crypto.createHash("sha1").update(JSON.stringify([VERSION, photosATrier(bien)])).digest("hex");

const sansAccent = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const MAX = 160;           // limite de WhatsApp sous une photo
/* une phrase trop longue est coupée à une virgule, un point-virgule ou un deux-points : l'extrait garde les mots exacts, « … » marque la coupure */
const extraits = (s) => {
  if (s.length <= MAX) return [s];
  const out = []; let cours = "";
  for (const m of s.split(/(?<=[,;:])\s+/)) { if (cours && (cours + " " + m).length > MAX - 4) { out.push(cours); cours = m; } else cours = cours ? cours + " " + m : m; }
  out.push(cours);
  return out.map((x, i) => (i ? "… " : "") + x.replace(/[,;:]$/, "") + (i < out.length - 1 ? " …" : "")).filter((x) => x.length <= MAX && x.length >= 20 && x.split("(").length === x.split(")").length);
};
/* phrases de la description, telles quelles ; jamais une phrase qui parle de prix, d'honoraires, de l'agence ou d'un contact (slide 07),
   ni le titre redit */
const phrases = (bien, langue) => {
  const an = B.annonce(bien && bien.annonce) || {}, titre = sansAccent((an.titre_annonce || {})[langue]).trim();
  return String((an.description_annonce || {})[langue] || "").replace(/<[^>]+>/g, " ").split(/\n+|(?<=[.!?])\s+(?=[A-ZÀ-Ý0-9«"-])/).map((s) => s.replace(/\s+/g, " ").replace(/^[-–•*\s]+/, "").replace(/[,;:\s]+$/, ""))
    .filter((s) => s.length >= 15 && !/€|%|@|www\.|https?:|\d[\d .]{8,}\d/i.test(s) && sansAccent(s) !== titre
      && !/\b(honoraires?|frais|fees?|mandats?|agences?|agency|hamilton|selection|arieg ?'?immo|van den berg|toit 2 reve|groupe|contact\w*|telephone|phone|prix|price|notaires?|taxe|tax)\b/.test(sansAccent(s)))
    .flatMap(extraits);
};

/* une phrase qui prolonge la précédente (« On y accède… », « Du séjour, un escalier… ») se comprend mal seule sous une photo */
const SUITE = /^(?:…|on (?:entre|arrive|acc[èe]de|d[ée]bouche|trouve) (?:alors|ensuite)|on y|celui|celle|ceux|cet|cette|ce|cela|son|sa|ses|du|de la|depuis|en face|en prolongement|au-dessus|au-dessous|[àa] (?:droite|gauche|c[ôo]t[ée])|contigu|attenant|puis|ensuite|this|these|from|to the (?:left|right)|opposite|adjoining|adjacent|next to|then|access is)(?![\wÀ-ÿ])/i;
const PRONOM = /^(?:ils?|elles?|it|they)(?![\wÀ-ÿ])/i, ETE = /cuisine d['’][ée]t[ée]|summer kitchen/i;
const PROJET = /chauffage|climatis|heating|libre cours|imagin|\bcr[ée]er\b|am[ée]nageables?|possibilit|pourrai|could be|potential/i;   // équipement technique ou projet, pas ce que montre la photo
const TITRE = (p) => p === p.toUpperCase();   // ligne en majuscules : un titre, pas une description
/* plus c'est petit, mieux la phrase convient : le sujet cité tôt, peu d'autres sujets, pas une suite de la phrase d'avant */
const rang = (p, sujet, langue, nb) => Math.min(p.slice(0, p.search(RE[sujet][langue].oui)).split(/\s+/).length, 15) + 3 * (nb - 1) + (SUITE.test(p) ? 12 : PRONOM.test(p) ? 3 : 0) + (TITRE(p) ? 12 : 0) + (PROJET.test(p) ? 12 : 0) + (sujet === "cuisine" && ETE.test(p) ? 12 : 0);

/* tri = { sujets: [{ image, sujet }] } dans l'ordre des photos → [{ image, texte }], 3 au plus : un sujet et une phrase différents par photo.
   La phrase qui parle surtout du sujet passe d'abord (rang) ; une phrase déjà prise est cédée si l'autre photo en a une autre (couplage simple). */
const photosDecrites = (bien, tri, langue) => {
  const actuelles = new Set(photosATrier(bien)), parSujet = new Map();
  for (const x of (tri && tri.sujets) || []) if (x && SUJETS[x.sujet] && actuelles.has(x.image) && !parSujet.has(x.sujet)) parSujet.set(x.sujet, x.image);
  const ph = phrases(bien, langue), noms = Object.keys(SUJETS), nb = ph.map((p) => noms.filter((n) => parleDe(p, n, langue)).length);
  const choix = new Map([...parSujet.keys()].map((s) => [s, ph.map((p, i) => i).filter((i) => parleDe(ph[i], s, langue)).map((i) => [i, rang(ph[i], s, langue, nb[i])]).sort((a, b) => a[1] - b[1] || a[0] - b[0]).map(([i]) => i)]));
  const prise = new Map();   // phrase → sujet
  const placer = (s, vues) => choix.get(s).some((i) => { if (vues.has(i)) return false; vues.add(i); if (prise.has(i) && !placer(prise.get(i), vues)) return false; prise.set(i, s); return true; });
  let n = 0;
  for (const s of parSujet.keys()) { if (n >= AUTRES_MAX) break; if (placer(s, new Set())) n++; }
  const texteDe = new Map([...prise].map(([i, s]) => [s, ph[i]]));
  return [...parSujet].filter(([s]) => texteDe.has(s)).map(([s, image]) => ({ image, texte: texteDe.get(s) }));
};
/* ce que le bot reçoit ; null : photos pas encore triées pour ce bien (le bot montre la photo principale seule) */
const pourBot = (bien) => (bien && bien.cartes && Array.isArray(bien.cartes.sujets) && bien.cartes.empreinte === empreinte(bien)
  ? { fr: photosDecrites(bien, bien.cartes, "fr"), en: photosDecrites(bien, bien.cartes, "en") } : null);

/* ---------- le tri par l'IA : un sujet de la liste par photo, « autre » dans le doute ; aucun texte ---------- */
const SCHEMA = { type: "object", additionalProperties: false, required: ["photos"], properties: { photos: { type: "array", items: { type: "object", additionalProperties: false, required: ["photo", "sujet", "certain"],
  properties: { photo: { type: "integer" }, sujet: { type: "string", enum: [...Object.keys(SUJETS), "autre"] }, certain: { type: "boolean" } } } } } };
const demandeTri = (photos) => [{ type: "text", text: `Tu ranges les photos d'une annonce immobilière. Pour chaque photo, de Photo 1 à Photo ${photos.length}, donne le sujet principal qu'elle montre, choisi dans cette liste :
${Object.entries(SUJETS).map(([k, s]) => `- ${k} : ${s.quoi}`).join("\n")}
- autre : façade, plan, couloir, escalier, détail, pièce vide non reconnaissable, ou tout ce qui n'est pas dans la liste.
« certain » vaut true seulement si le sujet se reconnaît sans hésiter ; au moindre doute, false. Tu ne décris rien et tu n'écris aucun texte.` },
  ...photos.flatMap((u, i) => [{ type: "text", text: `Photo ${i + 1}` }, { type: "image", image: u }])];
/* la réponse de l'IA contrôlée : seulement des photos demandées, un sujet connu, certain */
const lireTri = (bien, sortie) => {
  const photos = photosATrier(bien), vus = new Map();
  for (const x of (sortie && Array.isArray(sortie.photos) && sortie.photos) || []) {
    const n = +(x && x.photo);
    if (Number.isInteger(n) && n >= 1 && n <= photos.length && !vus.has(n)) vus.set(n, x.certain === true && SUJETS[x.sujet] ? x.sujet : "autre");
  }
  if (!vus.size) return null;
  return { empreinte: empreinte(bien), le: new Date().toISOString(), sujets: [...vus].sort((a, b) => a[0] - b[0]).filter(([, s]) => s !== "autre").map(([n, sujet]) => ({ image: photos[n - 1], sujet })) };
};

module.exports = { SUJETS, SCHEMA, VERSION, empreinte, photosATrier, phrases, parleDe, photosDecrites, pourBot, demandeTri, lireTri };
