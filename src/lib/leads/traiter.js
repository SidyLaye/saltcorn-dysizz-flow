/* Traitement complet d'un mail, sans effet de bord.
   L'unité de travail est le DOSSIER (prospect × bien) : un mail crée un dossier, le complète
   (relance, réponse du prospect) ou y ajoute la réponse de l'équipe. Le résultat dit tout ce qui
   serait fait et pourquoi ; les écritures sont faites à part (executer), selon le mode.

   opts.dossiers (facultatif) : { trouver(cles) → [dossiers] } — dossiers déjà connus du client
   dossier connu = { id, bien_id, reference, contact_id, recherche_id, negociateur, agence_id, messages: [...], maj_le } */
"use strict";
const { lire } = require("./lecture");
/* confirmations par l'IA qu'il faut à un gabarit pour lire seul un mail qui part sans vérification */
const GABARIT_FIABLE = 3;
const { rapprocher } = require("./rapprochement");
const { resoudreContact, completer } = require("./contact");
const { destinataires } = require("./routage");
const C = require("./conversation");
const Passage = require("./passage");

const NATURES_LEAD = ["lead", "relance", "recherche", "estimation", "direct"];
/* Formulaire rempli par un robot (19/10 : un scanner de sécurité a envoyé 270 fois le formulaire du site, nom « pHqghUme »,
   adresse @example.com). Signature du scanner Acunetix, domaines et extensions réservés aux essais : jamais une vraie personne.
   ponytail: example.org n'est pas bloqué, les données d'essai des tests l'utilisent ; une limite de débit couvrirait les autres robots. */
const ROBOT_EMAIL = /@(?:[\w-]+\.)*(?:example\.(?:com|net)|[\w-]+\.(?:test|tst|invalid|localhost|example))$/i;
const robot = (r) => { const c = r.contact || {};
  return ROBOT_EMAIL.test(String(c.email || "").trim()) || /phqghume/i.test([c.nom, c.prenom, c.email, c.telephone, r.message].filter(Boolean).join(" ")); };
const ETAPES = ["bien", "contact", "suivi", "projet", "commentaire", "consentement", "action", "notification"];

const dateFr = (d) => { const x = new Date(d); return isNaN(x) ? "" : x.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric" }); };
const gabarit = (t, v) => String(t).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ""));
const jourIso = (d) => { const x = new Date(d || Date.now()); return isNaN(x) ? "" : x.toISOString().slice(0, 10); };

/* Fichier .eml de la demande : preuve jointe au consentement. La source reçue est prise telle quelle si on l'a. */
const preuveEml = (mail) => {
  if (mail.source_eml) return { nom: `demande-${jourIso(mail.date || mail.date_envoi)}.eml`, type: "message/rfc822", base64: Buffer.from(String(mail.source_eml), "utf8").toString("base64") };
  const b = "dz" + Date.now().toString(36);
  const h = (s) => String(s || "").replace(/[\r\n]+/g, " ");
  const txt = [
    `From: ${h(mail.expediteur)}`, `To: ${h(mail.destinataire)}`, `Subject: ${h(mail.objet)}`,
    `Date: ${new Date(mail.date || mail.date_envoi || Date.now()).toUTCString()}`, mail.message_id ? `Message-ID: ${h(mail.message_id)}` : null, "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${b}"`, "",
    `--${b}`, "Content-Type: text/plain; charset=utf-8", "", String(mail.texte ?? mail.corps_texte ?? ""),
    ...(mail.html ?? mail.corps_html ? [`--${b}`, "Content-Type: text/html; charset=utf-8", "", String(mail.html ?? mail.corps_html)] : []),
    `--${b}--`, "",
  ].filter((x) => x !== null).join("\r\n");
  return { nom: `demande-${jourIso(mail.date || mail.date_envoi)}.eml`, type: "message/rfc822", base64: Buffer.from(txt, "utf8").toString("base64") };
};

/* l'agence dont la boîte a reçu le mail */
const agenceDeBoite = (r, conf) => { const dest = String(r.destinataire || "").toLowerCase(); return dest ? (conf.agences || []).find((x) => (x.boites || []).some((b) => b && dest.includes(String(b).toLowerCase()))) : undefined; };
/* Agence : par le bien, son négociateur, le compte du portail, la boîte qui a reçu le mail, puis l'agence citée.
   Le CRM ne renvoie pas toujours l'agence du bien : sans le repli sur son négociateur, tout lead reçu sur la
   boîte centrale partait chez l'agence qui la déclare, quel que soit le bien. */
const trouverAgence = (r, bien, conf) => {
  const A = conf.agences || [];
  const parId = (id) => (id != null && id !== "" ? A.find((x) => String(x.id) === String(id)) : null);
  if (bien && bien.agence_id) { const a = parId(bien.agence_id); if (a) return { agence: a, par: "bien" }; }
  if (bien && bien.negociateur_id) {
    const p = ((conf.routage && conf.routage.personnes) || []).find((x) => String(x.id) === String(bien.negociateur_id));
    const a = p && parId(p.agence_id);
    if (a) return { agence: a, par: "négociateur du bien" };
  }
  if (r.agence_crm) { const a = A.find((x) => String(x.id) === String(r.agence_crm) || String(x.id_crm || "") === String(r.agence_crm)); if (a) return { agence: a, par: "compte de l'agence sur le portail" }; }
  const a = agenceDeBoite(r, conf);
  if (a) return { agence: a, par: "boîte de réception" };
  if (r.agence_nommee) { const k = r.agence_nommee.toLowerCase(); const n = A.find((x) => k.includes(String(x.nom).toLowerCase()) || String(x.nom).toLowerCase().includes(k)); if (n) return { agence: n, par: "agence citée dans le mail" }; }
  return { agence: null, par: null };
};

/* Parmi les dossiers du prospect, celui qui concerne ce mail. */
const choisirDossier = (liste, { bienId, autreId, references = [], relais }) => {
  if (!liste || !liste.length) return null;
  const recents = liste.slice().sort((a, b) => String(b.maj_le || "").localeCompare(String(a.maj_le || "")));
  /* autreId : le même bien sous son numéro d'Apimo (dossier ouvert avant que les deux fiches soient reliées) */
  if (bienId) return recents.find((d) => d.bien_id != null && [bienId, autreId].some((x) => x != null && String(x) === String(d.bien_id))) || null;
  const refs = references.map((x) => String(x).toLowerCase());
  const parRef = recents.find((d) => d.reference && refs.includes(String(d.reference).toLowerCase()));
  if (parRef) return parRef;
  /* le relais d'un portail (Leboncoin…) désigne une seule conversation, donc un seul bien */
  if (relais) { const r = recents.find((d) => String(d.relais || "").toLowerCase() === String(relais).toLowerCase()); if (r) return r; }
  return refs.length ? null : recents[0];
};

/* Critères du projet de recherche : ceux que le portail donne, sinon ceux du bien demandé, EXACTS
   (règle d'AMBS : « quand il y a le bien, c'est le bien, pas de marge »). Les marges ne servent que sans bien précis. */
const criteresProjet = (r, bien, marges = {}) => {
  const R = r.recherche || {};
  const m = { prix: 0.1, surface: 0.2, pieces: 1, ...marges };
  const explicite = Object.values({ t: R.type, l: R.localisation, b: R.budget_max, s: R.surface_min, p: R.pieces_min }).filter(Boolean).length >= 2;
  if (explicite) return { source: "portail", transaction: r.projet === "location" ? "location" : "vente", type: R.type, localisation: R.localisation, budget_max: R.budget_max, surface_min: R.surface_min, pieces_min: R.pieces_min };
  if (!bien) return null;
  const prix = +bien.prix || +(r.bien && (r.bien.prix || r.bien.loyer)) || 0;
  const exact = !!bien.id;
  return {
    source: "bien", transaction: r.projet === "location" ? "location" : "vente", type: bien.type || (r.bien && r.bien.type),
    localisation: [bien.code_postal, bien.ville].filter(Boolean).join(" ") || null,
    budget_max: prix ? (exact ? Math.round(prix) : Math.round(prix * (1 + m.prix))) : null,
    surface_min: +bien.surface ? (exact ? Math.floor(+bien.surface) : Math.floor(+bien.surface * (1 - m.surface))) : null,
    pieces_min: +bien.pieces ? (exact ? +bien.pieces : Math.max(1, +bien.pieces - m.pieces)) : null,
  };
};

/* Négociateur nommé dans un titre (projet Giraffe « AGENCE_DUPONT-Marie_maison ») : prénom ET nom présents. */
const negociateurCite = (texte, personnes = []) => {
  const t = " " + String(texte || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ") + " ";
  const ok = personnes.filter((p) => p.role !== "assistante" && p.actif !== false && p.nom).filter((p) => {
    const mots = String(p.nom).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3);
    const alias = (p.alias || []).map((x) => " " + String(x).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + " ").filter((x) => x.trim().length >= 2);
    return (mots.length >= 2 && mots.every((w) => t.includes(" " + w + " "))) || alias.some((x) => t.includes(x));
  });
  return ok.length === 1 ? ok[0] : null;
};

const numeroApimo = require("./crm/apimo-bien").numero;
const vide = () => ({ statut: "ignore", motifs: [], actions: [], alertes: [] });

/* Le traitement est découpé en étapes, chacune visible comme un bloc de workflow :
   lire → bien → contact → consentement → destinataires. Chaque étape reçoit le dossier « d »
   rendu par la précédente (objet JSON, rangé dans le contexte du workflow) et le complète.
   d.fin = true : la lecture a suffi à décider (réponse de l'équipe, non-lead…), les étapes
   suivantes ne font rien. d.interne : ce qui ne sert qu'entre étapes (dossiers connus, contact CRM). */
const actifs = (conf) => Object.fromEntries(ETAPES.map((k) => [k, !(conf.etapes && conf.etapes[k] === false)]));
const dateDuMail = (mail) => mail.date || mail.date_envoi || null;

/* Révoquer, résilier, dénoncer un mandat ou y mettre fin, dans la même phrase (français, anglais) : c'est le
   propriétaire qui écrit. « sous mandat exclusif », « date de fin du mandat », « je vous donne mandat » ne suffisent pas. */
const FIN = "(?:r[ée]vo(?:cation|qu\\p{L}*|k\\p{L}*)|r[ée]sili\\p{L}*|d[ée]non(?:ciation|c\\p{L}*)|me(?:ttre|ts|ttons|ttez) fin|terminat\\p{L}*|cancel\\p{L}*)";
const FIN_MANDAT = new RegExp(`(?<!\\p{L})${FIN}(?!\\p{L})[^.!?\\n]{0,80}(?<!\\p{L})mandate?s?(?!\\p{L})|(?<!\\p{L})mandate?s?(?!\\p{L})[^.!?\\n]{0,80}(?<!\\p{L})${FIN}(?!\\p{L})`, "iu");

/* 1. Lire : règles → gabarits appris → IA, puis fil de conversation et dossiers déjà connus. */
const etapeLire = async (mail, conf = {}, opts = {}) => {
  const t0 = Date.now();
  const r = await lire(mail, conf, { ia: opts.ia, gabarits: opts.gabarits, budget: opts.budget, noter: opts.noter });
  /* mail de portail transféré par l'agence : la conversation est celle du mail d'origine */
  const conv = C.messages(r.mail_deballe ? { ...mail, ...r.mail_deballe, html: "" } : mail, r, conf);
  const cles = C.cles(r, conv.texte, conf);
  const connus = opts.dossiers ? await opts.dossiers.trouver(cles).catch(() => []) : [];
  const d = { extraction: r, ...vide(), role: conv.role, fil: { cles, messages: conv.messages, dossiers_connus: connus.length }, date_mail: dateDuMail(mail),
    interne: { connus, ...(opts.passe ? { passe: opts.passe } : {}), texte_mail: [mail.objet, mail.expediteur, require("./texte").texteMail({ texte: mail.texte, html: mail.html })].filter(Boolean).join("\n").slice(0, 20000) } };
  const fin = () => { d.fin = true; d.duree_ms = Date.now() - t0; return d; };

  /* Message de l'équipe : jamais un lead. On l'ajoute au dossier s'il existe (réponse au prospect). */
  if (conv.role === "equipe" && r.nature === "interne") {
    const dos = choisirDossier(connus, { references: cles.references, relais: cles.relais });
    if (!dos) {
      /* Réponse à un prospect que le système ne connaît pas (le mail d'origine n'est jamais arrivé ici) :
         si la citation contient un prospect (e-mail, relais, téléphone ou message), c'est la seule trace
         du lead → transférée à « non automatisé » pour être vérifiée. Sinon, rien à faire. */
      const trace = cles.email || cles.relais || cles.telephone || conv.messages.some((m) => m.role === "prospect");
      if (!trace) { d.motifs.push("message de l'équipe sans dossier connu : rien à faire"); return fin(); }
      r.nature = "reponse_equipe";
      d.statut = "a_trier";
      d.motifs.push("réponse de l'équipe à un prospect inconnu du système (lead d'origine jamais reçu ?) : à vérifier");
      return fin();
    }
    r.nature = "reponse_equipe";
    d.statut = "suivi";
    d.dossier = { id: dos.id, existant: true, bien_id: dos.bien_id, contact_id: dos.contact_id, recherche_id: dos.recherche_id };
    const tous = C.fusionner(dos.messages || [], conv.messages);
    d.fil.messages_dossier = tous;
    d.fil.reponse_equipe = { date: dateDuMail(mail), auteur: (conv.messages[0] || {}).auteur || null };
    if (actifs(conf).commentaire && dos.contact_id && dos.recherche_id) d.actions.push({ op: "majRecherche", contact: dos.contact_id, id: dos.recherche_id, donnees: { comment: C.commentaire(tous, conf.commentaire || {}) } });
    return fin();
  }

  /* Un mail qu'on ne sait pas classer, mais qui vient d'un prospect déjà suivi : c'est une relance. */
  if ((["inconnu", "reponse_campagne", "direct"].includes(r.nature) && conv.role === "prospect" || r.objet_inconnu) && connus.length) {
    const dos = choisirDossier(connus, { references: cles.references, relais: cles.relais });
    if (dos) { r.nature = "relance"; r.reponse_client = true; if (dos.bien_id && !r.bien.id_crm && !r.bien.reference) { r.bien.id_crm = String(dos.bien_id); r.preuves["bien.id_crm"] = "dossier"; } }
  }

  /* Pas de référence dans le mail, mais une conversation connue (même relais, même e-mail) : le bien est celui du dossier. */
  if (NATURES_LEAD.includes(r.nature) && !r.bien.reference && !r.bien.id_crm && connus.length) {
    const pre = choisirDossier(connus, { references: cles.references, relais: cles.relais });
    if (pre && pre.bien_id) { r.bien.id_crm = String(pre.bien_id); r.preuves["bien.id_crm"] = "dossier"; }
  }

  if (NATURES_LEAD.includes(r.nature) && robot(r)) {
    r.nature = "robot";
    d.alertes.push("formulaire rempli par un robot (scanner de sécurité ou adresse réservée aux essais) : non transmis");
  }
  if (!NATURES_LEAD.includes(r.nature)) {
    d.statut = ["inconnu", "reponse_campagne"].includes(r.nature) ? "a_trier" : (r.nature === "alerte_spam" && (r.bloques || []).length) || r.nature === "hameconnage" ? "alerte" : "ignore";
    if (r.nature === "hameconnage") d.alertes.push("hameçonnage probable (" + (r.expediteur_affiche || "expéditeur") + ") : ne pas ouvrir les liens ni les pièces jointes, ne pas transmettre");
    if (r.nature === "interne" && r.interne_nom) d.alertes.push("écrit par un membre de l'équipe (" + r.interne_nom + ") depuis une adresse personnelle : pas un prospect");
    d.motifs.push(`nature : ${r.nature}`);
    if (r.nature === "alerte_spam" && (r.bloques || []).length) d.alertes.push(`${r.bloques.length} mail(s) de portail bloqué(s) par l'anti-spam : ${r.bloques.join(", ")}`);
    return fin();
  }
  if (r.suspect) d.motifs.push("à vérifier : " + r.suspect);
  /* portail connu, objet inconnu : lu de notre mieux, mais c'est une personne qui décide. Sauf si ce prospect a déjà son dossier (relance). */
  if (r.objet_inconnu && r.nature !== "relance") d.motifs.push(`à vérifier : ${r.portail_nom || r.portail} envoie un contact sous un objet inconnu`);
  /* Jamais automatisés (cas du 12/12 : une demande de confirmation de révocation de mandat, lue « réclamation » par l'IA,
     partait comme une demande d'achat) :
     - une réclamation lue par l'IA : c'est une personne qui la traite ;
     - un mail qui parle de mettre fin à un mandat : c'est le propriétaire qui écrit, pas un acquéreur. La fiche retrouvée
       dans le CRM n'est pas toujours celle du propriétaire du bien : le contrôle de l'étape « contact » ne suffit pas. */
  if (r.reclamation) d.motifs.push("à vérifier : réclamation (lue par l'IA), à traiter par une personne");
  if (FIN_MANDAT.test(d.interne.texte_mail)) d.motifs.push("à vérifier : le mail vient d'un propriétaire au sujet de son mandat (révocation ou résiliation de mandat écrite dans le mail), pas d'un acquéreur");
  /* courrier d'un propriétaire reconnu par l'IA seule (prix, visites, documents…) : même chemin */
  else if (r.proprietaire_ecrit) d.motifs.push("à vérifier : le mail vient d'un propriétaire au sujet de son bien ou de son mandat (lu par l'IA), pas d'un acquéreur");
  for (const x of r.remarques || []) d.alertes.push(x);
  if (r.nature_corrigee) d.alertes.push(`${r.portail_nom || r.portail} : ${r.nature_corrigee}`);
  if (r.a_un_bien_a_vendre) d.alertes.push("le prospect dit avoir aussi un bien à vendre : vendeur potentiel");
  if (r.portail === "inconnu" || r.lu_par.length > 1) {
    const a = r.lecture && r.lecture.apprentissage, g = r.lecture && r.lecture.gabarit;
    const qui = r.portail === "inconnu" ? `nouvel expéditeur « ${r.portail_inconnu} »` : `mail de ${r.portail_nom || r.portail || "source non reconnue"}`;
    /* Un gabarit ne lit seul (simple mention) que s'il a été confirmé par l'IA au moins GABARIT_FIABLE fois sans échec.
       Sinon, comme une lecture par l'IA ou par les règles générales : à vérifier. */
    const fiable = g && !r.lu_par.includes("ia") && g.observations >= GABARIT_FIABLE && !g.echecs;
    if (fiable) d.alertes.push(qui + ` : lu avec un gabarit confirmé ${g.observations} fois (${g.source})`);
    else {
      const motif = qui + (r.lu_par.includes("ia") ? ` : complété par l'IA${a && a.fait !== "rien" ? `, gabarit ${a.fait} (${a.observations} observation(s))` : ""}` : g ? ` : lu avec un gabarit pas encore assez confirmé (${g.observations} fois, ${g.source})` : " : lu par les règles générales");
      d.motifs.push(motif);
      d.interne.motif_lecture = motif;
    }
  }
  if (r.lecture && r.lecture.ia && r.lecture.ia.statut !== "ok") d.alertes.push(r.lecture.etapes.slice(-1)[0] || "IA non disponible");
  d.duree_ms = Date.now() - t0;
  return d;
};

/* 2. Bien : celui du dossier si le mail n'en cite pas d'autre, sinon rapprochement ; puis dossier existant ou nouveau. */
const etapeBien = async (d, crm, conf = {}) => {
  if (d.fin) return d;
  const t0 = Date.now();
  const r = d.extraction, cles = d.fil.cles, connus = (d.interne && d.interne.connus) || [];
  let rb = { bien: null, methode: null, etapes: [], alertes: [] };
  if (actifs(conf).bien) {
    /* référence renumérotée dans le CRM depuis le premier mail : le bien du dossier déjà ouvert pour cette même référence */
    const refs = (cles.references || []).map((x) => String(x).toLowerCase());
    const ouvert = connus.find((x) => x.bien_id && x.reference && refs.includes(String(x.reference).toLowerCase()));
    /* photo de l'annonce dans le mail : comparée à celles des biens candidats si les critères hésitent (dossier d'images public du client) */
    const dossierPhotos = conf.rapprochement && conf.rapprochement.photos_dossier, images = r.images || [];
    const comparerPhotos = images.length && dossierPhotos && crm.photosBien ? (biens) => require("./photo").distances(images, biens, { photosDe: (b) => crm.photosBien(b.id, dossierPhotos) }) : null;
    rb = await rapprocher(r, crm, { ...(conf.rapprochement || {}), texte: d.interne && d.interne.texte_mail, bienConnu: ouvert && ouvert.bien_id, comparerPhotos, agenceBoite: (agenceDeBoite(r, conf) || {}).id });
    for (const a of rb.alertes || []) d.alertes.push(a);
  }
  d.bien = rb.bien; d.rapprochement = { methode: rb.methode, confiance: rb.confiance, motif: rb.motif, etapes: rb.etapes };
  if (actifs(conf).bien && !rb.bien && ["lead", "relance"].includes(r.nature)) d.motifs.push("bien non trouvé : " + rb.motif);
  if (rb.bien && rb.confiance === "basse") d.motifs.push("bien à confirmer : trouvé sur deux critères seulement");

  const dos = choisirDossier(connus, { bienId: rb.bien && rb.bien.id, autreId: rb.bien && rb.bien.apimo ? numeroApimo(rb.bien.apimo) : null, references: cles.references, relais: cles.relais });
  d.dossier = dos
    ? { id: dos.id, existant: true, bien_id: (rb.bien && rb.bien.id) || dos.bien_id, contact_id: dos.contact_id, recherche_id: dos.recherche_id }
    : { id: null, existant: false, bien_id: rb.bien ? rb.bien.id : null, contact_id: null, recherche_id: null };
  d.dossier.cle = { relais: cles.relais, email: cles.email, telephone: cles.telephone, reference: (r.bien && (r.bien.reference || r.bien.id_crm)) || null };
  /* dans un dossier déjà ouvert, le message du prospect est une relance, signé du nom connu */
  if (dos) for (const m of d.fil.messages) if (m.role === "prospect" && m.source === "mail") { if (m.type === "demande") m.type = "relance"; if ((!m.auteur || m.auteur === "Prospect") && dos.nom) m.auteur = dos.nom; }
  d.fil.messages_dossier = C.fusionner((dos && dos.messages) || [], d.fil.messages);
  d.interne = { ...(d.interne || {}), dos: dos || null };
  d.duree_ms = (d.duree_ms || 0) + Date.now() - t0;
  return d;
};

/* 3. Agence, négociateur, contact, origine, et le plan d'écriture dans le CRM (rien n'est exécuté ici). */
const etapeContact = async (d, crm, conf = {}) => {
  if (d.fin) return d;
  const t0 = Date.now();
  const rbBien = d.bien;
  /* Immofacile et Apimo ensemble (crm/deux.js) : le bien dit dans quel logiciel écrire ; la fiche de l'autre logiciel n'est pas reprise pour ce bien */
  const cote = crm.pourBien ? crm.pourBien(rbBien, (d.interne && d.interne.dos) || null) : { crm, dos: (d.interne && d.interne.dos) || null };
  crm = cote.crm;
  const actif = actifs(conf), r = d.extraction, dos = cote.dos, tous = d.fil.messages_dossier || [];
  if (dos && d.interne && dos !== d.interne.dos) d.dossier = { ...d.dossier, contact_id: dos.contact_id, recherche_id: dos.recherche_id };

  /* Agence et négociateur (le négociateur du dossier reste celui du bien) */
  const ag = trouverAgence(r, rbBien, conf);
  d.agence = ag.agence ? { id: ag.agence.id, nom: ag.agence.nom, par: ag.par } : null;
  const negoId = !rbBien ? null : rbBien.negociateur_id ? rbBien.negociateur_id :
    dos && dos.negociateur ? dos.negociateur : ag.agence && ag.agence.negociateur_defaut ? ag.agence.negociateur_defaut : null;
  let negoFinal = negoId;
  if (!negoFinal && rbBien && r.bien && r.bien.titre) { const p = negociateurCite(r.bien.titre, (conf.routage && conf.routage.personnes) || []); if (p) { negoFinal = p.id; d.alertes.push(`négociateur trouvé par son nom dans le titre : ${p.nom}`); } }
  d.negociateur = negoFinal;
  if (rbBien && !rbBien.negociateur_id && rbBien.negociateur_inconnu) d.alertes.push(`négociateur du bien dans Apimo (${rbBien.negociateur_inconnu}) absent de l'équipe de l'application`);
  if (!negoFinal) d.motifs.push("aucun négociateur (bien non trouvé et pas de négociateur par défaut pour l'agence)");

  /* Contact */
  const c = { ...r.contact };
  if (!c.email && c.email_relais && conf.utiliser_relais !== false) { c.email = c.email_relais; d.alertes.push("e-mail du portail (relais) utilisé faute d'e-mail direct"); }
  let rc = { contact: null, action: "aucune", trace: [] };
  if (actif.contact) {
    rc = await resoudreContact(c, crm);
    if ((rc.action === "creer" || (rc.action === "impossible" && !rc.par)) && dos && dos.contact_id && crm.contact) {
      const ex = await crm.contact(dos.contact_id).catch((e) => { rc.trace.push("fiche du dossier illisible : " + e.message); return null; });
      const courriel = (v) => String(v || "").trim().toLowerCase();
      /* rappel d'une demande déjà ouverte (objet inconnu) : la première fois le portail ne donnait que son adresse relais, cette fois la vraie.
         Même téléphone que la fiche du dossier : même personne, pas de deuxième fiche */
      const fin9 = (v) => String(v || "").replace(/\D/g, "").slice(-9), t9 = fin9(c.telephone);
      const memeTel = !!r.objet_inconnu && t9.length === 9 && !!ex && [ex.telephone, ex.mobile, ...(ex.telephones || [])].some((x) => fin9(x) === t9);
      if (ex && (memeTel || !c.email || [ex.email, ...(ex.emails || [])].some((x) => courriel(x) === courriel(c.email)) ||
        (dos.relais && c.email_relais && courriel(c.email) === courriel(c.email_relais) && courriel(c.email) === courriel(dos.relais))))
        rc = { contact: ex, action: "mettre_a_jour", par: "dossier", trace: rc.trace.concat("contact repris du dossier") };
      else if (!ex) rc = { contact: null, action: "impossible", par: "recherche_dossier", trace: rc.trace };
    }
    /* La recherche Immofacile ne renvoie pas le consentement : on relit la fiche trouvée,
       sinon un consentement déjà posé serait remplacé (Immofacile n'en garde qu'un). */
    if (rc.action === "mettre_a_jour" && rc.par !== "dossier" && rc.contact && rc.contact.id != null && crm.contact) {
      const ex = await crm.contact(rc.contact.id).catch(() => null);
      if (ex) rc.contact = { ...rc.contact, ...ex };
      else rc.contact = { ...rc.contact, consentement_inconnu: true };
    }
    if (rc.action === "impossible") d.motifs.push(rc.par && rc.par.startsWith("recherche_")
      ? "recherche du contact CRM indisponible : vérifier avant toute création"
      : "contact impossible : ni e-mail ni téléphone");
    if (rc.action === "creer" && !c.email && c.telephone)
      d.alertes.push("e-mail indisponible : fiche CRM identifiée par téléphone, adresse provisoire non distribuable");
  }
  /* deux logiciels : personne connue seulement dans l'autre → créée là où est le bien, complétée par ce que dit l'autre fiche */
  const ailleurs = cote.autre && rc.action === "creer" ? cote.autre() : null;
  if (ailleurs) {
    const k = ailleurs.contact;
    c.prenom = c.prenom || k.prenom || undefined; c.nom = c.nom || k.nom || undefined; c.telephone = c.telephone || k.mobile || k.telephone || undefined;
    rc.trace = rc.trace.concat(`personne déjà connue dans ${ailleurs.logiciel} (fiche ${k.id})`);
  }
  if (cote.notes) rc.trace = rc.trace.concat(cote.notes);
  d.contact = { id: rc.contact ? rc.contact.id : null, action: rc.action, par: rc.par, trace: rc.trace, ...(cote.logiciel ? { logiciel: cote.logiciel } : {}) };
  d.interne = { ...(d.interne || {}), contact_crm: rc.contact || null, rgpd_disponible: typeof crm.confirmerRgpd === "function" };
  /* le contact est le propriétaire (vendeur) du bien : ce n'est pas un acquéreur */
  const proprietaire = rbBien && rbBien.proprietaire_id && (cote.estProprietaire ? await cote.estProprietaire(c, rc.contact) : !!rc.contact && String(rbBien.proprietaire_id) === String(rc.contact.id));
  if (proprietaire) d.motifs.push("à vérifier : le mail vient du propriétaire du bien (vendeur), pas d'un acquéreur");

  /* Origine */
  const siteCfg = r.portail === "site_agence"
    ? (conf.sites || []).find((s) => {
        const memeOrigine = r.site_origine && String(s.origine || "") === String(r.site_origine);
        const domaineConfig = String(s.domaine || "").toLowerCase().replace(/^www\./, "");
        const domaineMail = String(r.site || "").toLowerCase().replace(/^www\./, "");
        return memeOrigine || (domaineMail && domaineConfig === domaineMail);
      }) || null
    : null;
  const portailMetier = r.portail === "site_agence"
    ? (r.site_nom || (siteCfg ? siteCfg.libelle || (siteCfg.noms && siteCfg.noms[0]) || siteCfg.domaine : r.site || "Site de l'agence"))
    : (r.portail_nom || r.portail);
  /* site_agence reste une information technique de l'extraction ; au niveau métier,
     portail = source = origine = l'agence (son site) */
  if (r.portail === "site_agence") r.portail_nom = portailMetier;
  d.portail = portailMetier;
  d.source = portailMetier;
  /* site d'une agence sans réglage : l'origine du CRM qui porte le nom de l'agence (« agence-hamilton.com » pour « Agence Hamilton ») */
  const sansTld = (x) => String(x || "").toLowerCase().replace(/\.(com|fr|net|org|eu)\b/g, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
  const origineSite = r.portail === "site_agence" && !siteCfg && r.site_nom
    ? ((conf.origines || []).find((o) => sansTld(o.libelle) === sansTld(r.site_nom) || sansTld(o.code) === sansTld(r.site_nom)) || {}).code
    : null;
  const origineCode = r.portail === "site_agence" ? (siteCfg && siteCfg.origine) || r.site_origine || origineSite : (conf.origines_portail || {})[r.portail] || r.portail;
  /* origine du CRM : celle du portail, sinon l'origine par défaut réglée (ex. l'agence elle-même) */
  const origine = (conf.origines || []).find((o) => o.code === origineCode) || (conf.origine_defaut && (conf.origines || []).find((o) => o.code === conf.origine_defaut)) || null;
  d.origine = origine
    ? { code: origine.code, libelle: r.portail === "site_agence" ? portailMetier : (origine.libelle || portailMetier), id: origine.id }
    : { code: origineCode, libelle: portailMetier, id: null };
  if (origine && origine.code !== origineCode) d.origine.par_defaut = true;
  if (!origine && origineCode) d.alertes.push(`origine « ${origineCode} » non reliée à une origine du CRM`);

  /* Plan CRM (rien n'est exécuté ici) */
  const ok = actif.contact && rc.action !== "impossible";
  if (ok && rc.action === "creer") d.actions.push({ op: "creerContact", donnees: { email: c.email, prenom: c.prenom, nom: c.nom, telephone: c.telephone, origine: d.origine.id, agence: d.agence && d.agence.id, negociateur: negoFinal } });
  if (ok && rc.action === "mettre_a_jour") {
    const patch = completer(rc.contact, c);
    if (d.origine && d.origine.id && (!rc.contact || String(rc.contact.origine || "") !== String(d.origine.id))) patch.origine = d.origine.id;
    // Le contact suit le négociateur du bien demandé, même s'il avait déjà un responsable.
    if (rbBien && negoFinal && rc.contact) {
      if (String(rc.contact.negociateur || "") !== String(negoFinal)) patch.negociateur = negoFinal;
      if (d.agence && String(rc.contact.agence || "") !== String(d.agence.id)) patch.agence = d.agence.id;
    }
    if (Object.keys(patch).length) d.actions.push({ op: "majContact", id: rc.contact.id, donnees: patch });
  }
  const passe = (d.interne && d.interne.passe) || {};
  const nouveauBien = rbBien && (passe.relier || rc.action === "creer" ||
    (dos && rc.contact && String(dos.contact_id || "") !== String(rc.contact.id)) ||
    !(dos && String(dos.bien_id) === String(rbBien.id)));
  if (ok && actif.suivi && nouveauBien) d.actions.push({ op: "lierBien", bien: rbBien.id });
  const comment = actif.commentaire ? C.commentaire(tous, conf.commentaire || {}) : null;
  if (ok && actif.projet) {
    const recherchesRelues = rc.contact && Array.isArray(rc.contact.recherches) ? rc.contact.recherches : null;
    const memeContact = dos && rc.contact && String(dos.contact_id) === String(rc.contact.id);
    const projetValide = dos && dos.recherche_id && memeContact &&
      (!recherchesRelues || recherchesRelues.some(p => String(p.id) === String(dos.recherche_id)));
    /* recherche partie sans réponse au passage précédent : si elle est arrivée, on la reprend au lieu d'en créer une autre */
    const retrouvee = !projetValide && passe.recherche_perdue && cote.logiciel !== "apimo" ? Passage.rechercheDeja(recherchesRelues, comment) : null;
    if (retrouvee) d.dossier.recherche_id = retrouvee.id;
    else if (dos && dos.recherche_id && !projetValide) {
      d.alertes.push("ancien projet absent de la fiche CRM du contact : nouveau projet pour cette demande");
      d.dossier.recherche_id = null;
    }
    if (projetValide || retrouvee) { if (comment) d.actions.push({ op: "majRecherche", id: retrouvee ? retrouvee.id : dos.recherche_id, donnees: { comment } }); }
    else {
      const cr = criteresProjet(r, rbBien, conf.marges_projet);
      if (cr) {
        const geo = conf.geographie_recherche || {};
        const rayon = Number(geo.rayon_km);
        const lieu = String(cr.localisation || "").trim();
        const codesPostaux = lieu.match(/\b\d{5}\b/g) || [];
        // Garder le centre déjà transmis. Le rayon suppose un code postal unique en début de champ.
        if (Number.isSafeInteger(rayon) && rayon > 0 && /^\d{5}(?:\s|$)/.test(lieu) && codesPostaux.length === 1 && !/[,;/\n]/.test(lieu))
          cr.rayon_km = rayon;
        // Le pays correspond à l'unité commerciale qui reçoit cette demande.
        const pays = String(geo.pays_par_agence?.[ag.agence?.id] || "").toUpperCase().trim();
        if (/^[A-Z]{2}$/.test(pays)) cr.pays = pays;
        d.actions.push({ op: "creerRecherche", donnees: { ...cr, libelle: `${r.portail_nom || r.portail || "Demande"}${rbBien && rbBien.reference ? " — réf. " + rbBien.reference : ""}`, comment } });
      }
    }
  }
  if (ok && actif.action && conf.action_lead && r.message && !passe.action_faite) d.actions.push({ op: "ajouterAction", donnees: { action_id: conf.action_lead, negociateur: negoFinal, texte: [r.portail_nom, r.message].filter(Boolean).join(" — ").slice(0, 4000), date: d.date_mail || null } });
  if (cote.adapter) d.actions = cote.adapter(d.actions, { negociateur: negoFinal, portail: r.portail, origine: (d.origine || {}).code });
  d.duree_ms = (d.duree_ms || 0) + Date.now() - t0;
  return d;
};

/* 4. Consentement anti-démarchage : un par contact (Immofacile n'en garde qu'un, mis à jour), pas à chaque mail.
   La preuve est le mail d'origine (.eml). */
const etapeConsentement = (d, mail, conf = {}) => {
  if (d.fin) return d;
  const r = d.extraction, dos = (d.interne && d.interne.dos) || null, rcc = (d.interne && d.interne.contact_crm) || null, connus = (d.interne && d.interne.connus) || [];
  const ok = actifs(conf).contact && d.contact && d.contact.action !== "impossible";
  // Une fiche relue est la source de vérité, même si l'ancien dossier disait « consenti ».
  const consentementRelu = rcc && !rcc.consentement_inconnu && typeof rcc.consentement === "boolean";
  if (consentementRelu) d.consentement_crm = { contact_id: rcc.id, actif: rcc.consentement };
  const dejaConsenti = consentementRelu ? rcc.consentement :
    (dos && dos.consentement && d.contact && String(dos.contact_id) === String(d.contact.id)) ||
    connus.some((x) => x.consentement && rcc && String(x.contact_id) === String(rcc.id));
  if (ok && rcc && rcc.consentement_inconnu && !dejaConsenti && conf.consentement && conf.consentement.actif) d.motifs.push("fiche du contact illisible : consentement déjà posé ou non ? à vérifier");
  if (ok && actifs(conf).consentement && conf.consentement && conf.consentement.actif && (!dejaConsenti || conf.consentement.actualiser_motif) && !(rcc && rcc.consentement_inconnu)) {
    const date = dateDuMail(mail) || d.date_mail || new Date();
    const libelle = conf.consentement.libelle || "Demande de contact via {portail} du {date}", portail = String(d.portail || r.site_libelle || r.portail_nom || r.portail || "");
    let motif = gabarit(libelle, { portail, date: dateFr(date) });
    /* Immofacile ne garde que 64 caractères : on raccourcit le nom du portail, pas la date */
    const court = (lib) => { const place = 64 - (gabarit(lib, { portail: "", date: dateFr(date) }).length); return place >= 4 ? gabarit(lib, { portail: portail.length <= place ? portail : portail.slice(0, place - 1).trim() + "…", date: dateFr(date) }) : null; };
    if (motif.length > 64) motif = court(libelle) || court("Contact via {portail} le {date}") || motif;
    d.actions.push({ op: "ajouterConsentement", date: new Date(date).toISOString(), motif, hors_horaires: r.hors_horaires, preuves: [preuveEml(mail)] });
    if (motif.length > 64) d.alertes.push(`motif du consentement trop long (${motif.length} caractères) : Immofacile n'en garde que 64`);
  }
  // Les deux validations sont indépendantes : RGPD peut manquer malgré un consentement actif.
  if (ok && d.interne && d.interne.rgpd_disponible && actifs(conf).consentement && conf.consentement && conf.consentement.actif &&
      !(rcc && rcc.consentement_inconnu) && (!rcc || rcc.conformite !== 1 || rcc.rgpd_consent !== true))
    d.actions.push({ op: "confirmerRgpd" });
  return d;
};

/* 5. Destinataires. Une relance d'un dossier suivi ne va qu'au négociateur (et à son assistant(e)), sauf réglage. */
const etapeDestinataires = (d, conf = {}) => {
  if (d.fin) return d;
  const dos = (d.interne && d.interne.dos) || null;
  if (actifs(conf).notification) {
    /* ce que l'on sait du lead, pour les règles et copies avec condition : le bien du CRM, sinon ce que dit le mail */
    const b = d.bien || {}, m = (d.extraction && d.extraction.bien) || {};
    const ctx = { prix: +b.prix || +m.prix || null, type: b.type || m.type || null, code_postal: b.code_postal || m.code_postal || null,
      portail: d.portail || null, nature: (d.extraction && d.extraction.nature) || null };
    const dest = destinataires(d.negociateur, d.date_mail || new Date(), conf.routage || {}, ctx);
    if (dos && (conf.notifier_relances || "negociateur") === "negociateur") {
      const avant = dest.liste.length;
      dest.liste = dest.liste.filter((x) => (x.roles || [x.role]).some((ro) => ["negociateur", "assistante"].includes(ro)));
      if (dest.liste.length < avant) dest.trace = (dest.trace || []).concat("relance d'un dossier déjà suivi : négociateur et assistant(e) seulement");
    }
    if ((conf.notifier_relances || "negociateur") === "non" && dos) dest.liste = [];
    d.destinataires = dest;
  }
  return conclure(d);
};

/* Contrôle automatique d'une lecture « à vérifier » (nouvel expéditeur, règles générales, IA) : on n'attend pas un
   humain quand tout est prouvé. Rend null si la lecture est validée, sinon la raison (dite telle quelle dans le motif).
   - un bien trouvé avec une confiance suffisante, et un négociateur ;
   - un contact joignable (e-mail, relais du portail ou téléphone) ;
   - chaque valeur lue (nom, prénom, e-mail, téléphone, référence, prix, code postal) présente dans le mail ;
   - le prix et le code postal du mail, s'ils y sont, identiques à ceux du bien du CRM. */
const normTexte = (v) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const controleLecture = (d) => {
  const r = d.extraction || {}, c = r.contact || {}, b = r.bien || {}, bien = d.bien;
  if (!bien) return "bien non trouvé";
  if (d.rapprochement && d.rapprochement.confiance === "basse") return "bien trouvé sur deux critères seulement";
  if (!d.negociateur) return "aucun négociateur";
  if (!(c.email || c.email_relais || c.telephone) || (d.contact && d.contact.action === "impossible")) return "contact injoignable";
  const texte = String((d.interne && d.interne.texte_mail) || "");
  if (!texte) return "texte du mail indisponible";
  const tn = normTexte(texte), chiffres = texte.replace(/\D/g, "");
  const lireNombres = (t) => t.replace(/(?<=\d)[\s.\u202f\u00a0']+(?=\d)/g, "").split(/\D+/).filter(Boolean);
  /* « 296,000 € » : la virgule des milliers à l'anglaise est lue en plus, sans rien retirer à la lecture française */
  const nombres = [...lireNombres(texte), ...lireNombres(texte.replace(/(?<=\d),(?=\d{3}(?!\d))/g, ""))];
  const absent = [];
  for (const [k, v] of [["nom", c.nom], ["prénom", c.prenom], ["e-mail", c.email || c.email_relais], ["référence", b.reference], ["code postal", b.code_postal]])
    if (v && !tn.includes(normTexte(v))) absent.push(`${k} « ${v} »`);
  if (c.telephone && !chiffres.includes(String(c.telephone).replace(/\D/g, "").slice(-9))) absent.push(`téléphone « ${c.telephone} »`);
  if (+b.prix && !nombres.includes(String(Math.round(+b.prix)))) absent.push(`prix « ${b.prix} »`);
  if (absent.length) return "valeur lue absente du mail : " + absent.join(", ");
  if (+b.prix && +bien.prix && Math.abs(+b.prix - +bien.prix) > Math.max(1, +bien.prix * 0.005)) return `prix du mail ${(+b.prix).toLocaleString("fr-FR")} € ≠ prix du bien ${(+bien.prix).toLocaleString("fr-FR")} €`;
  if (b.code_postal && bien.code_postal && ![bien.code_postal, bien.code_postal_reel].map(String).includes(String(b.code_postal))) return `code postal du mail ${b.code_postal} ≠ code postal du bien ${bien.code_postal}`;
  return null;
};
const validerLecture = (d) => {
  const motif = d.interne && d.interne.motif_lecture;
  if (!motif || !d.motifs.includes(motif)) return;
  const raison = controleLecture(d);
  if (raison) { d.motifs[d.motifs.indexOf(motif)] = `${motif} — contrôle automatique non concluant : ${raison}`; return; }
  /* validé seulement si c'est le seul motif : un autre doute (vendeur, bien à confirmer…) garde la main humaine */
  if (d.motifs.length !== 1) return;
  d.motifs = [];
  d.alertes.push(`${motif} — validé automatiquement : valeurs retrouvées dans le mail, bien et négociateur confirmés`);
};

/* Statut final (sauf si la lecture a déjà tranché). */
const conclure = (d) => {
  if (d.fin) return d;
  const r = d.extraction, dos = (d.interne && d.interne.dos) || null;
  validerLecture(d);
  d.statut = d.motifs.length ? "a_verifier" : "pret";
  if (r.nature === "direct" && !d.bien && !dos) { d.statut = "a_trier"; d.motifs.push("mail direct sans bien reconnu"); }
  if (r.suspect === "message de test") d.statut = "a_trier";
  return d;
};

/* Ce qui ne sert qu'entre étapes : retiré du résultat final. */
const nettoyer = (d) => { delete d.interne; delete d.fin; delete d.date_mail; return d; };

/* Traitement complet, sans effet de bord : les cinq étapes à la suite. */
const traiter = async (mail, crm, conf = {}, opts = {}) => {
  const t0 = Date.now();
  let d = await etapeLire(mail, conf, opts);
  d = await etapeBien(d, crm, conf);
  d = await etapeContact(d, crm, conf);
  d = etapeConsentement(d, mail, conf);
  d = etapeDestinataires(d, conf);
  d.duree_ms = Date.now() - t0;
  return nettoyer(d);
};

/* Exécute le plan : en mode « ombre », rien n'est écrit, tout est journalisé.
   Rend aussi les identifiants à garder dans le dossier (contact, projet de recherche). */
const executer = async (dossier, crm, { mode = "ombre", ecrireAVerifier = false } = {}) => {
  const res = [];
  let contactId = dossier.contact && dossier.contact.id;
  let rechercheId = dossier.dossier && dossier.dossier.recherche_id;
  let consentement = !!(dossier.consentement_crm && dossier.consentement_crm.actif &&
    String(dossier.consentement_crm.contact_id) === String(contactId));
  let consentementVerifie = !!(dossier.consentement_crm &&
    String(dossier.consentement_crm.contact_id) === String(contactId));
  /* Lead non automatisé (à vérifier, à trier) : traité à la main, rien n'est écrit dans le CRM (comme l'ancien
     système, qui n'écrivait rien pour un lead en quarantaine), sauf réglage contraire. */
  if (dossier.statut && !["pret", "suivi"].includes(dossier.statut) && !ecrireAVerifier) {
    for (const a of dossier.actions || []) res.push({ op: a.op, fait: false, note: "non automatisé : rien n'est écrit dans le CRM" });
    return { contactId, rechercheId, consentement, consentementVerifie, resultats: res, non_automatise: true };
  }
  for (const a of dossier.actions) {
    if (mode !== "reel") { res.push({ ...a, donnees: a.donnees && a.donnees.comment ? { ...a.donnees, comment: `(${a.donnees.comment.length} caractères)` } : a.donnees, preuves: a.preuves && a.preuves.map((p) => p.nom), fait: false, mode }); continue; }
    try {
      let out;
      if (a.op === "creerContact") { out = await crm.creerContact(a.donnees); contactId = out && out.id; }
      else if (a.op === "majContact") out = await crm.majContact(a.id, a.donnees);
      else if (a.op === "lierBien") out = await crm.lierBien(contactId, a.bien);
      else if (a.op === "creerRecherche") { out = crm.creerRecherche ? await crm.creerRecherche(contactId, a.donnees) : null; if (out && out.id) rechercheId = out.id; }
      else if (a.op === "majRecherche") out = crm.majRecherche ? await crm.majRecherche(a.contact || contactId, a.id, a.donnees) : null;
      else if (a.op === "ajouterAction") out = crm.ajouterAction ? await crm.ajouterAction(contactId, a.donnees) : null;
      else if (a.op === "ajouterConsentement") { out = await crm.ajouterConsentement(contactId, a); consentement = true; consentementVerifie = true; }
      else if (a.op === "confirmerRgpd") {
        if (!contactId) { res.push({ op: a.op, fait: false, ignore: true, note: "aucun contact CRM : RGPD non applicable" }); continue; }
        if (!consentementVerifie || !consentement) { res.push({ op: a.op, fait: false, ignore: true, note: "consentement non confirmé : RGPD non modifié" }); continue; }
        out = crm.confirmerRgpd ? await crm.confirmerRgpd(contactId) : null;
      }
      res.push({ op: a.op, fait: out !== null && !(out && (out.affectation_confirmee === false || out.identite_confirmee === false)),
        ...(out && out.identite_confirmee === false ? { erreur: "téléphone du contact créé non confirmé par relecture CRM" } : {}),
        ...(out && out.affectation_confirmee === false ? { erreur: "affectation du contact créé ou retrouvé non confirmée par relecture CRM" } : {}),
        resultat: out && out.id ? { id: out.id } : !!out, ...(out === null ? { note: "non disponible avec ce CRM" } : {}), ...(out && out.non_pris ? { non_pris: out.non_pris, alerte: "écrit mais pas retrouvé à la relecture : " + out.non_pris.join(", ") } : {}) });
    } catch (e) { res.push({ op: a.op, fait: false, erreur: e.message }); if (a.op === "creerContact") break; }
  }
  return { contactId, rechercheId, consentement, consentementVerifie, resultats: res };
};

module.exports = { traiter, executer, FIN_MANDAT, controleLecture, preuveEml, trouverAgence, choisirDossier, criteresProjet, NATURES_LEAD, ETAPES, etapeLire, etapeBien, etapeContact, etapeConsentement, etapeDestinataires, conclure, nettoyer };
