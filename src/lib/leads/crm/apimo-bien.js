/* Un bien d'Apimo dans les mots de l'application (ceux d'Immofacile) : faits, photos, annonce. Pur : aucun appel, aucune table.
   - Numéros : ceux d'Apimo sont rangés à part (DECALAGE + numéro), jamais confondus avec une fiche d'Immofacile. Le tableau de pilotage fait pareil.
     Le total tient dans un « integer » de PostgreSQL (2 147 483 647) : les tables d'une application peuvent les ranger telles quelles.
   - Un champ absent ou à zéro chez Apimo n'est pas renseigné : il reste vide, rien n'est deviné. */
"use strict";
const { typeBien } = require("../valeurs");
const { cle } = require("../texte");
const LISTES = require("./apimo-listes.json");

const DECALAGE = 15e8, PLAFOND = 2147483647;
const estApimo = (id) => /^\d{10}$/.test(String(id ?? "")) && +id >= DECALAGE && +id <= PLAFOND;
const numero = (id) => DECALAGE + Number(id);
const brut = (id) => Number(id) - DECALAGE;

const n = (x) => { const v = x === null || x === undefined || x === "" ? NaN : Number(x); return Number.isFinite(v) && v > 0 ? v : null; };
const liste = (x) => (Array.isArray(x) ? x : []);
const jour = (x) => (/^\d{4}-\d{2}-\d{2}/.test(String(x || "")) && String(x) >= "1971" ? String(x).slice(0, 10) : null);
/* « 2026-08-26 15:49:24 » est l'heure de Paris */
const heureParis = (d) => new Date(d).toLocaleString("sv-SE", { timeZone: "Europe/Paris" });
const instant = (x) => {
  const t = String(x || "").replace(" ", "T");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(t)) return null;
  const ete = new Date(t + "+02:00");
  if (isNaN(ete)) return null;
  return (heureParis(ete) === t.replace("T", " ") ? ete : new Date(t + "+01:00")).toISOString();
};

/* « status » d'Apimo → statut d'Immofacile (mêmes correspondances que le tableau de pilotage) ; « En cours » seulement si le bien l'est aussi par son étape */
const STATUTS = { 1: "EnCours", 20: "Prospection", 21: "Suspendu", 22: "SousOffre", 24: "Compromis", 25: "Compromis", 30: "Vendu" };
const TYPES = { 1: "appartement", 2: "maison", 3: "terrain", 4: "local", 6: "immeuble", 7: "local", 9: "local" };
const PAYS = { FR: "France", MU: "Maurice" };

/* connexions : les numéros de fournisseur de l'application elle-même ; un bien n'y est pas « publié » */
const versBien = (p, { agences = {}, connexions = [] } = {}) => {
  const ref = String(p.reference ?? "").trim() || String(p.id), id = String(p.id), u = p.user || {}, ville = (p.city && p.city.name) || null, france = !p.country || p.country === "FR";
  const cp = france ? (String((p.city && p.city.zipcode) || "").match(/^\d{5}$/) || [])[0] || null : null;   // un code postal étranger à cinq chiffres serait lu comme un département
  const sous = p.subtype && LISTES.soustype[p.subtype] ? LISTES.soustype[p.subtype][0] : "";
  const agence = agences[String(p.agency)];
  return {
    id: numero(p.id), apimo: Number(p.id), agence_apimo: Number(p.agency), reference: ref, references: [...new Set([ref, `${ref}_${ref}`, id, `${id}_${id}`])],
    prix: p.price && !p.price.hide ? n(p.price.value) : null, surface: p.area && (p.area.unit == null || +p.area.unit === 1) ? n(p.area.value) : null, pieces: n(p.rooms), chambres: n(p.bedrooms),
    type: typeBien(sous) || TYPES[p.type] || "", ville, code_postal: cp, ville_id: (p.city && p.city.id) || null, pays: p.country || "FR",
    statut: +p.step === 4 ? "Archive" : +p.status === 1 && +p.step !== 1 ? "Suspendu" : STATUTS[p.status] || "Archive",
    supprime: +p.step === 4,
    /* publié sur un portail : oui ; aucun portail connu : inconnu (Apimo n'a pas de case « site »), jamais « non » */
    diffuse: liste(p.exchanges).some((x) => x && !connexions.map(String).includes(String(x.provider))) ? true : null,
    ville_reelle: (p.original_city && p.original_city.name) || ville, code_postal_reel: cp,
    utilisateur: u.id ? { id: Number(u.id), nom: [u.firstname, u.lastname].filter(Boolean).join(" ") || null, email: u.email || null } : null,
    negociateur_id: null, proprietaire_id: null, agence_id: agence != null && agence !== "" ? (isFinite(+agence) ? +agence : agence) : null,
    transaction: [2, 3].includes(+p.category) ? "location" : "vente", date_mandat: jour(p.agreement && p.agreement.start_at), maj_le: instant(p.updated_at),
  };
};

const photosDe = (p) => liste(p.pictures).filter((x) => x && x.internet !== 0 && x.internet !== false && /^https:\/\//.test(x.url || "")).sort((a, b) => (a.rank || 0) - (b.rank || 0)).map((x) => x.url);

/* pièces d'Apimo comptées ou mesurées par famille */
const P = { sejour: [20, 103, 2, 90], terrain: [51], bains: [8, 41], eau: [13, 42], wc: [16, 107, 41, 42], balcon: [43], terrasse: [18], garage: [4, 85], parking: [5, 74, 75], cave: [6, 109], jardin: [49], veranda: [17], soussol: [40] };
/* équipement d'Apimo → critère d'Immofacile du même sens : [numéro, nom, nature] */
const SERVICES = { 3: [102, "Accès PMR"], 4: [112, "Climatisation"], 5: [227, "Alarme"], 6: [41, "Ascenseur"], 7: [145, "Gardien"], 9: [156, "Interphone"], 11: [110, "Piscine"], 13: [111, "Tennis"], 16: [214, "Portail électrique"],
  29: [240, "Puits"], 36: [213, "Visiophone"], 47: [94, "Meublé"], 75: [2138, "Fibre Optique"], 116: [2760, "Panneau Solaire"], 130: [2760, "Panneau Solaire"], 2: [119, "Cheminée", "texte"], 136: [187, "Cloture", "texte"] };
/* équipements sans équivalent dans Immofacile, dits avec le nom d'Apimo ; numéros à part (9 000 000 + numéro d'Apimo) */
const AUTRES = { 8: "Double vitrage", 12: "Porte blindée", 14: "Arrosage", 15: "Barbecue", 18: "Abri de voiture", 19: "Maison de gardien", 21: "Aspiration centralisée", 22: "Volets roulants électriques", 26: "Jacuzzi", 27: "Sauna", 37: "Vidéo surveillance",
  45: "Spa", 46: "Domotique", 72: "Adoucisseur d'eau", 73: "Triple vitrage", 74: "Forage", 78: "Poêle à bois", 79: "Poêle à granulés", 114: "Salle de sport", 115: "Borne voiture électrique", 125: "Piscine en copropriété" };

const annonceDe = (p) => {
  const criteres = [], add = (id, nom, valeur, nature, en) => { if (valeur != null && valeur !== "" && !criteres.some((c) => c.id === id)) criteres.push({ id, nom, valeur, nature, ...(en ? { valeur_en: en } : {}) }); };
  const nombre = (id, nom, v) => add(id, nom, n(v), "nombre"), coche = (id, nom, oui) => { if (oui) add(id, nom, true, "case"); };
  /* valeurs d'une liste d'Apimo, dans les deux langues */
  const choix = (id, nom, l, codes, sep = ", ") => { const v = [].concat(codes ?? []).map((c) => l[String(c)]).filter(Boolean); if (v.length) add(id, nom, v.map((x) => x[0]).join(sep), "texte", v.every((x) => x[1]) ? v.map((x) => x[1]).join(sep) : null); };
  const A = liste(p.areas), F = p.floor || {}, H = p.heating || {}, W = p.water || {}, V = p.view || {}, C = p.construction || {}, S = liste(p.services).map(Number);
  const de = (k) => A.filter((a) => a && P[k].includes(+a.type)), compte = (k) => de(k).reduce((t, a) => t + (n(a.number) || 1), 0) || null;
  /* surface : seulement quand chaque ligne est une seule pièce mesurée (pour « 2 chambres, 10 m² », Apimo ne dit pas si c'est chacune ou le total) */
  const mesure = (k) => { const l = de(k); return l.length && l.every((a) => (n(a.number) || 1) === 1 && n(a.area)) ? +l.reduce((t, a) => t + +a.area, 0).toFixed(2) : null; };
  const bien = versBien(p);

  choix(27, "Type de bien", LISTES.soustype, p.subtype);
  add(28, "Type de transaction", bien.transaction === "location" ? "A louer" : "A vendre", "texte");
  nombre(30, "Prix", bien.prix); nombre(33, "Nombre pièces", bien.pieces); nombre(34, "Surface", bien.surface); nombre(38, "Chambres", bien.chambres);
  const sejour = P.sejour.map((t) => A.find((a) => a && +a.type === t && n(a.area) && (n(a.number) || 1) === 1)).find(Boolean); if (sejour) nombre(35, "Surface séjour", sejour.area);
  nombre(36, "Surface terrain", mesure("terrain") || (+p.type === 3 ? bien.surface : null));
  nombre(1996, "Surface Jardin", mesure("jardin")); coche(2166, "Jardin", compte("jardin")); nombre(1937, "Surface terrasse", mesure("terrasse"));
  nombre(43, "Salle(s) de bains", compte("bains")); nombre(44, "Salle(s) d'eau", compte("eau")); nombre(171, "WC", compte("wc"));
  nombre(46, "Nombre balcons", compte("balcon")); nombre(47, "Nombre de terrasses", compte("terrasse")); nombre(48, "Nombre garages/Box", compte("garage"));
  nombre(49, "Nombre places parking", compte("parking")); nombre(50, "Cave(s)", compte("cave")); coche(118, "Véranda", compte("veranda")); coche(109, "Sous-sol", compte("soussol"));
  /* cuisine : son genre seulement quand Apimo le dit */
  const K = A.map((a) => a && +a.type); const cuisine = [[100, "Américaine", "open-plan"], [96, "Equipée", "equipped"], [99, "Kitchenette", "kitchenette"]].filter(([t]) => K.includes(t)); if (cuisine.length) add(42, "Cuisine", cuisine.map((x) => x[1]).join(" "), "texte", cuisine.map((x) => x[2]).join(", "));
  /* étage : un numéro, ou le nom d'Apimo (rez-de-chaussée, dernier étage, plain-pied) */
  if (n(F.value) && F.value !== "last") nombre(39, "Etage", F.value);
  coche(1760, "Rez de chaussée", +F.type === 1); coche(1754, "Dernier Etage", +F.type === 2 || F.value === "last"); coche(217, "Plain-pied", +F.type === 30);
  nombre(40, "Nombre niveaux", F.levels); nombre(100, "Nombre étages", F.floors);
  choix(45, "Type Chauffage", LISTES.chauffage_acces, H.access); choix(98, "Méca. Chauffage", LISTES.chauffage, liste(H.devices).length ? H.devices : H.device); choix(99, "Mode Chauffage", LISTES.energie, liste(H.types).length ? H.types : H.type, " + ");
  choix(101, "Eau chaude", LISTES.eau_chaude, W.hot_device); choix(120, "Assainissement", LISTES.eaux_usees, W.waste);
  if (n(C.construction_year) && +C.construction_year > 1000) nombre(51, "Année construction", C.construction_year);
  choix(113, "Construction", LISTES.construction, C.method, " + "); choix(92, "Etat général", LISTES.etat, p.condition); if (+p.standing !== 4) choix(93, "Standing", LISTES.standing, p.standing);
  choix(97, "Exposition", LISTES.exposition, p.orientations);
  const vue = [LISTES.vue[V.type], ...liste(V.landscape).map((x) => LISTES.paysage[x])].filter(Boolean); if (vue.length) add(154, "Vue", vue.map((x) => x[0]).join(", "), "texte", vue.map((x) => x[1]).join(", "));
  for (const s of S) {
    if (SERVICES[s]) { const [id, nom, nature] = SERVICES[s]; add(id, nom, nature ? "Oui" : true, nature || "case"); }
    else if (AUTRES[s]) coche(9e6 + s, AUTRES[s], true);
  }
  /* diagnostics : une lettre n'est dite que si Apimo en donne une vraie (« en cours », « vierge » et « non concerné » ne disent rien) */
  const R = new Map(liste(p.regulations).map((x) => [+x.type, x])), lettre = (t) => { const x = R.get(t), l = String((x && x.label) || "").trim(); return /^[A-G]$/.test(l) ? l : null; }, val = (t) => (R.get(t) || {}).value;
  if (lettre(1) || lettre(166)) {
    add(1831, "Consommation énergie primaire", lettre(1) || lettre(166), "texte"); nombre(1944, "Valeur consommation énergie primaire", val(1));
    const d = jour((R.get(1) || {}).date); if (d) add(1850, "Date établissement Diagnostic Energétique", d.split("-").reverse().join("/"), "texte");
    nombre(2736, "Montant minimum estimé des dépenses annuelles d'énergie pour un usage standard", val(120)); nombre(2737, "Montant maximum estimé des dépenses annuelles d'énergie pour un usage standard", val(121));
    nombre(2795, "Valeur consommation énergie finale", val(145));
  }
  if (lettre(2) || lettre(167)) { add(1832, "Gaz Effet de Serre", lettre(2) || lettre(167), "texte"); nombre(1950, "Valeur Gaz Effet de serre", val(2)); }
  nombre(89, "Taxe Foncière", val(22)); nombre(2174, "Surface loi Carrez", val(3));
  if (PAYS[bien.pays]) add(1725, "Pays", PAYS[bien.pays], "texte");

  const descriptions = liste(p.comments).filter((d) => d && (d.title || d.comment || d.comment_full)).map((d) => ({ langue: String(d.language || ""), titre: d.title || "", texte: d.comment_full || d.comment || "" }));
  /* un niveau vaut pour les lignes suivantes dans la fiche PDF : les pièces sans niveau passent donc en premier */
  const pieces = A.filter((a) => a && LISTES.piece[a.type]).map((a) => ({ piece: LISTES.piece[a.type] + ((n(a.number) || 1) > 1 ? ` (${a.number})` : ""), surface: n(a.area), niveau: (a.floor && LISTES.niveau[a.floor.type]) || "",
    commentaire: (liste(a.comments).find((c) => c && c.language === "fr") || {}).comment || "" }));
  return { criteres, descriptions, pieces: [...pieces.filter((x) => !x.niveau), ...pieces.filter((x) => x.niveau)] };
};

/* « bien » complet, tel qu'il est gardé dans la copie locale */
const convertir = (p, o) => ({ ...versBien(p, o), photos: photosDe(p), annonce: annonceDe(p) });

/* deux annonces du même bien : Apimo d'abord, Immofacile pour ce qu'Apimo ne dit pas */
const fusionAnnonce = (a, i) => {
  if (!a || !i) return a || i || null;
  const noms = new Set(a.criteres.map((c) => cle(c.nom))), ids = new Set(a.criteres.map((c) => +c.id));
  const langues = new Set(a.descriptions.filter((d) => d.texte).map((d) => d.langue));
  return { criteres: [...a.criteres, ...liste(i.criteres).filter((c) => !ids.has(+c.id) && !noms.has(cle(c.nom)))],
    descriptions: [...a.descriptions.filter((d) => d.texte), ...liste(i.descriptions).filter((d) => !langues.has(d.langue))], pieces: a.pieces.length ? a.pieces : liste(i.pieces) };
};

module.exports = { DECALAGE, estApimo, numero, brut, versBien, annonceDe, photosDe, convertir, fusionAnnonce, instant, heureParis, jour, STATUTS };
