/* Registre des portails : comment reconnaître l'expéditeur, la nature du mail
   (lead, relance, estimation, non-lead) et les règles propres à sa mise en page.
   Les règles communes (fiche « Libellé : valeur ») sont dans fiche.js. */
"use strict";
const V = require("./valeurs");
const { bloc, nettoyerLigne } = require("./fiche");
const { cle } = require("./texte");

const dom = (s) => { const t = String(s || ""); const m = t.match(/<[^>]*@([\w.-]+)>/) || t.match(/@([\w.-]+)/); return m ? m[1].toLowerCase() : ""; };
const ligneApres = (L, re, n = 1) => { const i = L.findIndex((l) => re.test(l)); return i >= 0 ? L[i + n] || "" : ""; };
const cherche = (L, re) => { for (const l of L) { const m = l.match(re); if (m) return m; } return null; };

/* Chaque portail : id, nom, test(expediteur, objet), nature(objet, texte), regles(ctx) qui complète r. */
/* objets des mails écrits par le formulaire des sites d'agence (AC3 / Immofacile) */
const OBJET_SITE = /^\s*(demande aupr[èe]s de|request to|cr[ée]ation (de )?compte sur|account creation on)\s+\S/i;
/* Bien’ici transmet une personne qui veut vendre ou connaître la valeur d’un bien : une estimation, comme chez Maisons & Appartements et Jestimo */
const ESTIMATION_BIENICI = /demande d.estimation/i;
const PORTAILS = [
  {
    id: "leboncoin", nom: "Leboncoin", test: (d, o) => /(^|\.)leboncoin\.fr$/.test(d),
    nature: (o, t, d) => {
      if ((/^messagerie\./.test(d) || !/leboncoin/.test(d)) && /nouveau message pour/i.test(o)) return "lead";
      if (/demande de contact .*page pro/i.test(o)) return "recherche";
      return "non_lead";
    },
    regles: ({ L, o, r, texte }) => {
      const m = o.match(/nouveau message pour\s*[«"“](.+?)[»"”]/i);
      if (m) { r.bien.titre = m[1]; Object.assign(r.bien, V.faitsTitre(m[1]), r.bien); }
      /* L'interlocuteur est la ligne après l'e-mail ; le message est entre « ». */
      const i = L.findIndex((l) => /^e-?mail\s*:/i.test(l));
      if (i >= 0 && L[i + 1] && !/[«"]/.test(L[i + 1]) && !/^[^:]{2,25}:/.test(L[i + 1]) && !r.contact.nom_complet) r.contact.nom_complet = L[i + 1];
      /* message suivant d'une conversation : pas d'e-mail, le nom est juste avant le message « … » */
      if (i < 0 && !r.contact.nom_complet) { const k = L.findIndex((l) => /^vous avez un nouveau message/i.test(l)); if (k >= 0 && L[k + 1] && /^[«"]/.test(L[k + 2] || "") && !/[«":]/.test(L[k + 1])) r.contact.nom_complet = L[k + 1]; }
      const g = texte.match(/«\s*([\s\S]*?)\s*»/);
      if (g) r.message = g[1].trim();
      const bonjour = L[0] && L[0].match(/^bonjour\s+(.+?),?$/i);
      if (bonjour) r.agence_nommee = bonjour[1];
      const tail = L.findIndex((l) => /^référence\s*:/i.test(l));
      if (tail > 1) { const pr = V.prix(L[tail - 1]); if (pr) r.bien.prix = pr; }
      /* Réponse dans un fil (« Vous avez un nouveau message ») : pas de ligne « Référence », le prix suit le titre
         de l'annonce, rappelé en bas du mail juste avant « Lien : ». */
      if (!r.bien.prix) {
        const lien = L.map((l, k) => (/^lien\s*:/i.test(l) ? k : -1)).filter((k) => k > 0).pop();
        const t = m && L.map((l, k) => (l === m[1] ? k : -1)).filter((k) => k >= 0).pop();
        const k = t !== undefined && t >= 0 && L[t + 1] && /^\d[\d\s.\u00a0\u202f]*\s*€$/.test(L[t + 1]) ? t + 1 : lien > 0 && /^\d[\d\s.\u00a0\u202f]*\s*€$/.test(L[lien - 1]) ? lien - 1 : -1;
        if (k > 0) { const pr = V.prix(L[k]); if (pr) { r.bien.prix = pr; r.preuves["bien.prix"] = "portail:leboncoin:rappel"; } }
      }
      /* « Ville : » est la commune affichée par l'annonce, parfois une commune voisine de celle du bien */
      r.bien.lieu_approche = true;
    },
  },
  {
    id: "green_acres", nom: "Green-Acres", test: (d) => /green-acres\.(com|fr)$|(^|\.)vizzit\.com$/.test(d),   /* « … via Vizzit » <…@email.vizzit.com> : nouvelle adresse d'envoi de Green-Acres (09/11) */
    nature: (o) => (/buyer replied|a répondu|replied/i.test(o) ? "relance" : /demande d.information|nouveau contact|new contact/i.test(o) ? "lead" : "non_lead"),
    regles: ({ L, o, r, texte, conf = {} }) => {
      const ref = texte.match(/\((?:reference|référence)\s*([\w-]+)\)|^(?:reference|référence)\s*:\s*([\w-]+)/im);
      if (ref) r.bien.reference = ref[1] || ref[2];
      /* « 1234567a-1551 » : code de l'agence chez Green-Acres, puis la référence de l'agence (celle du CRM) */
      const ga = String(r.bien.reference || "").match(/^\d{6,8}[a-z]-(.+)$/i);
      if (ga) { r.bien.reference_portail = r.bien.reference; r.bien.reference = ga[1]; }
      /* « Référence : 12039375326 Mandat n° 5678 » : le mandat est une autre référence possible du bien */
      const mandat = texte.match(/mandat\s*n[°o]\s*:?\s*([\w-]+)/i);
      if (mandat && mandat[1] !== r.bien.reference) r.bien.references_autres = [...new Set([...(r.bien.references_autres || []), mandat[1]])];
      if (!r.bien.reference) { const rm = texte.match(/r[ée]f[ée]rence (?:de l.annonce )?(?:est|is)\s*:?\s*([\w-]*\d[\w-]*)/i); if (rm) r.bien.reference = rm[1]; }
      const t = o.match(/-\s*([^-]+?)\s*-\s*(?:Achat|Location|Buy|Rent)\s*-\s*(.+?)(?:\s+\d+\s*m²|$)/i);
      if (t) { r.bien.type = V.typeBien(t[1]) || r.bien.type; r.bien.ville = r.bien.ville || t[2].trim(); }
      r.bien.surface = r.bien.surface || V.surface(o); r.bien.prix = r.bien.prix || V.prix(o);
      const pl = L.find((l) => /^[\d  .,]+\s*€$/.test(l)); if (pl) r.bien.prix = V.prix(pl);
      const ty = L.findIndex((l) => /^analyse du profil$/i.test(l)); if (ty >= 0 && V.typeBien(L[ty + 1])) r.bien.type = r.bien.type || V.typeBien(L[ty + 1]);
      /* Carte ☎ / ✉ : celle de l'acheteur, sauf dans une réponse où c'est la carte de l'agence (« SELECTION HABITAT RUFFEC »).
         Elle passe avant tout numéro lu ailleurs dans le fil (celui d'un négociateur qui a répondu, par exemple). */
      const tel = L.findIndex((l) => l === "☎");
      const carte = tel > 0 ? L[tel - 1] : "";
      const carteAgence = /\b(selection|s[ée]lection habitat|hamilton|agence|immobili|immo\b|ariegimmo|toit)/i.test(carte) || (conf.agences || []).some((a) => a.nom && cle(carte) === cle(a.nom));
      if (tel >= 0 && !carteAgence && V.telephone(L[tel + 1])) { r.contact.telephone = L[tel + 1]; r.preuves["contact.telephone"] = "portail:green_acres:carte"; }
      const env = L.findIndex((l) => l === "✉");
      if (env >= 0 && !carteAgence) {
        const e = V.email(L[env + 1]);
        if (e && /@email\.green-acres\.com$/i.test(e)) { if (!/^agence-/i.test(e)) r.contact.email_relais = e; }
        else if (e) { r.contact.email = e; r.preuves["contact.email"] = "portail:green_acres:carte"; }
      }
      const rep = texte.match(/^(.+?) has replied to you/m) || texte.match(/^(.+?) vous a répondu/m);
      if (rep && !r.contact.nom_complet) r.contact.nom_complet = rep[1];
      const tete = L.findIndex((l) => /^(.+?)\s+-\s+\d{1,2}(\/\d{1,2}\/\d{4}|\s+\w+\s+\d{4})(\s+à\s+\d.*)?$/.test(l));
      if (tete >= 0) {
        if (!r.contact.nom_complet) r.contact.nom_complet = L[tete].replace(/\s+-\s+\d.*$/, "");
        const fin = L.slice(tete + 1).findIndex((l) => /^(vos coordonnées|reply to this|répondez à cet|contact offert|you  ?-|vous  ?-)/i.test(l) || /^(you|vous)\s+-\s+\d/i.test(l));
        r.message = L.slice(tete + 1, fin >= 0 ? tete + 1 + fin : tete + 12).join("\n");
      }
      /* Green-Acres affiche souvent la grande ville la plus proche, pas la commune du bien. */
      r.bien.lieu_approche = true;
      const lieu = cherche(L, /^([A-Za-zÀ-ÿ' -]+)\s*\((\d{5})\)$/);
      if (lieu) { r.bien.ville = lieu[1].trim(); r.bien.code_postal = lieu[2]; }
      const f = cherche(L, /(\d+)\s*m²\s*[–-]\s*(\d+)\s*(rooms|pièces)/i);
      if (f) { r.bien.surface = +f[1]; r.bien.pieces = +f[2]; }

    },
  },
  {
    id: "giraffe360", nom: "Giraffe (visite virtuelle restreinte)", test: (d) => /giraffe360\.com$/.test(d),
    nature: (o) => (/prospect|accès accordé|access granted|nouveau prospect/i.test(o) ? "lead" : "non_lead"),
    regles: ({ L, r }) => {
      if (r.contact.nom && /\s/.test(r.contact.nom) && !r.contact.prenom) { r.contact.nom_complet = r.contact.nom; delete r.contact.nom; }
      const p = cherche(L, /projet\s*:?\s*(.+?)(?:\s+https?:|$)/i) || [null, ligneApres(L, /^nouveau prospect pour le projet$/i).replace(/\s+https?:.*$/, "")];
      const titre = (p && p[1]) || "";
      if (titre) {
        r.bien.titre = titre;
        const ref = titre.match(/\bREF\.?\s*(\d{3,})/i) || titre.match(/^(\d{3,6})_/) || titre.match(/\b(\d{4,6})\b(?!\s*,)/);
        if (ref) r.bien.reference = ref[1];
        /* référence accolée à des lettres (« SEL12345 ») : essayée telle quelle, puis comme référence du portail */
        const colle = titre.match(/\b([A-Z]{2,6}-?\d{3,6})\b/);
        if (colle) { if (!r.bien.reference) r.bien.reference = colle[1]; else if (colle[1] !== r.bien.reference) r.bien.reference_portail = colle[1]; }
        const lc = titre.match(/([A-ZÀ-Ÿ' -]{3,})\s*\((\d{5})/);
        if (lc) { r.bien.ville = lc[1].trim(); r.bien.code_postal = lc[2]; }
      }
    },
  },
  {
    id: "seloger", nom: "Se Loger", test: (d) => /seloger\.com$/.test(d),
    nature: (o) => (/acquéreur est intéressé|internaute|locataire|contact|tenté de vous joindre/i.test(o) ? "lead" : /confier son projet/i.test(o) ? "recherche" : "non_lead"),
    regles: ({ L, r, texte, o }) => {
      /* appel manqué : un numéro et le numéro de l'annonce chez SeLoger, rien d'autre (le second numéro est celui de l'agence) */
      if (/tenté de vous joindre/i.test(o)) {
        const t = texte.match(/appel manqué du\s*(?:tel:\+*)?\s*(\+?\d[\d .]{7,})/i), a = texte.match(/votre annonce\s*\(\s*([\w-]*\d[\w-]*)\s*\)/i);
        for (const k of Object.keys(r.contact)) delete r.contact[k]; delete r.bien.reference;
        if (t) r.contact.telephone = t[1].trim(); if (a) r.bien.reference_portail = a[1];
        r.appel_manque = true; r.message = "Appel manqué : le prospect a tenté de joindre l'agence par téléphone (SeLoger).";
        return;
      }
      const n = texte.match(/^(.+?) s'intéresse à ce/m);
      if (n) { r.contact.nom_complet = n[1].replace(/e-?mail\s*:?.*$/i, "").trim(); delete r.contact.nom; delete r.contact.prenom; }
      const i = L.findIndex((l) => /^ref\. de/i.test(l));
      if (i >= 0) { const w = L.slice(i, i + 4).map((l) => l.replace(/^.*?:\s*/, "")); const j = w.findIndex((l) => /^[A-Z]{0,4}-?\d[\w-]*$/i.test(l)); if (j >= 0) r.bien.reference = w[j]; }
      const fin = L.findIndex((l) => /^ref\. de/i.test(l));
      const lo = L.slice(0, fin > 0 ? fin : 40).map(V.loyer).find(Boolean); if (lo) { r.bien.loyer = lo; r.projet = "location"; }
      const k = L.findIndex((l, j) => (fin < 0 || j < fin) && (V.prix(l) || V.loyer(l)));
      if (k >= 0) {
        if (V.prix(L[k])) r.bien.prix = V.prix(L[k]);
        const v = L.slice(k + 1, k + 5);
        const cp = v.find((x) => /^\d{5}$/.test(x)); if (cp) r.bien.code_postal = cp;
        if (v[0] && /^[A-ZÀ-Ÿ' -]{2,}$/.test(v[0])) r.bien.ville = v[0];
        const ty = v.find((x) => V.typeBien(x)); if (ty) r.bien.type = V.typeBien(ty);
      }
      /* « CARCASSONNE, 11000 » (SeLoger Luxe) */
      const vc = cherche(L.slice(0, fin > 0 ? fin : 40), /^([A-ZÀ-Ÿ][A-ZÀ-Ÿa-zà-ÿ' -]+),\s*(\d{5})$/);
      if (vc) { r.bien.ville = vc[1].trim(); r.bien.code_postal = vc[2]; }
      if (!r.bien.code_postal) { const lc = L.slice(0, k + 12).filter((l) => !/annonce|contact|r[ée]f|client/i.test(l)).map(V.lieu).find((x) => x.code_postal); if (lc) Object.assign(r.bien, lc); }
      const bl = L.slice(k).join(" ");
      r.bien.pieces = r.bien.pieces || V.pieces(bl); r.bien.surface = r.bien.surface || V.surface(bl);
      const m = L.findIndex((l) => /^découvrir$/i.test(l));
      if (m >= 0) { const s = L.slice(m + 1).findIndex((l) => !/^(son|projet)$/i.test(l)); if (s >= 0) r.message = bloc(L, m + 1 + s + 1, L[m + 1 + s]).replace(/\nmailto:[\s\S]*$/, ""); }
      /* le téléphone du prospect est avant le pied de page (où SeLoger met son propre numéro) */
      const pied = L.findIndex((l) => /^ce message a été envoyé|^pour toutes questions|^cet email vous est adressé|^mes interlocuteurs/i.test(l));
      const tel = cherche(pied > 0 ? L.slice(0, pied) : L, /^<?tel:(\+?[\d ]{8,})/i); if (tel) r.contact.telephone = tel[1].replace(/\s+/g, "");
    },
  },
  {
    id: "figaro", nom: "figaro immo", test: (d) => /^immobilier\.lefigaro\.fr$|explorimmo/.test(d),
    nature: (o) => (/vous adresse un contact|contact|s'intéresse|intéressé/i.test(o) ? "lead" : "non_lead"),
    regles: ({ L, o, r, texte }) => {
      const prog = texte.match(/identifiant programme\s*:\s*(\S+)/i);
      if (prog) { r.bien.reference = prog[1]; const cp = texte.match(/code postal du programme\s*:\s*(\d{5})/i); if (cp) r.bien.code_postal = cp[1]; const v = texte.match(/ville du programme\s*:\s*(.+)/i); if (v) r.bien.ville = v[1].trim(); const m = texte.match(/souhaitées par l.internaute\s*:\s*([\s\S]+?)(?:\n-\s|$)/i); if (m) r.message = m[1].trim(); return; }
      const a = o.match(/annonce\s+([\w-]+(?:\s+bis)?)/i) || texte.match(/votre annonce\s+([\w-]+)\s+visible/i);
      if (a) r.bien.reference = a[1];
      /* « Annonce 1234-56789 » : la première partie est la référence de l'agence (le « model » du CRM) */
      const fa = String(r.bien.reference || "").match(/^([\w]{3,})-(\d+)$/); if (fa) { r.bien.reference_portail = r.bien.reference; r.bien.reference = fa[1]; }
      const i = L.findIndex((l) => /visible sur/i.test(l));
      if (i >= 0) {
        const fin = L.slice(i + 1).findIndex((l) => /^voir votre annonce|^voici ses coordonnées/i.test(l));
        const v = L.slice(i + 1, fin > 0 ? i + 1 + fin : i + 9).join(" ");
        r.bien.type = L.slice(i + 1, i + 6).map(V.typeBien).find(Boolean) || r.bien.type;
        const cp = v.match(/\b(\d{5})\b/); if (cp) r.bien.code_postal = cp[1];
        r.bien.surface = V.surface(v); r.bien.pieces = V.pieces(v); r.bien.prix = V.prix(v);
      }
    },
  },
  {
    id: "proprietes_figaro", nom: "Propriétés le Figaro", test: (d) => /proprietes\.lefigaro\.fr$/.test(d),
    nature: () => "lead",
    regles: ({ L, texte, r }) => {
      const ref = texte.match(/votre référence\s*:\s*([\w-]+)/i); if (ref) r.bien.reference = ref[1];
      const rp = texte.match(/référence propriétés le figaro\s*:\s*(\d+)/i); if (rp) r.bien.reference_portail = rp[1];
      const i = L.findIndex((l) => /^son projet\s*:/i.test(l));
      if (i >= 0) { const j = L.slice(i + 1).findIndex((l) => !/^(achat|vente|location|maison|appartement|a un bien|[A-ZÀ-Ÿ][\wÀ-ÿ' -]+$)/i.test(l) || l.length > 40); if (j >= 0) r.message = bloc(L, i + 2 + j, L[i + 1 + j]); }
      /* le projet (« Achat », la ville, les types, « A un bien à vendre ») précède le vrai message */
      if (r.message && /a un bien à vendre\s*:/i.test(r.message)) { const v = r.message.match(/a un bien à vendre\s*:\s*(oui|non)/i); if (v) r.a_un_bien_a_vendre = /oui/i.test(v[1]); r.message = r.message.split("\n").slice(r.message.split("\n").findIndex((l) => /a un bien à vendre\s*:/i.test(l)) + 1).join("\n").trim(); }
      const k = L.findIndex((l) => /^annonce concernée/i.test(l));
      if (k >= 0) {
        const v = L.slice(k + 1, k + 6);
        const lc = v.map(V.lieu).find((x) => x.ville); if (lc) Object.assign(r.bien, lc);
        const s = v.join(" "); r.bien.prix = V.prix(s); r.bien.surface = V.surface(s); r.bien.pieces = V.pieces(s); r.bien.chambres = V.chambres(s);
        r.bien.type = V.typeBien(v[0]) || r.bien.type;
      }
    },
  },
  {
    id: "french_property", nom: "FRENCH PROPERTY", test: (d) => /french-property\.com$/.test(d),
    nature: (o) => (/enquiry|demande/i.test(o) && !/confirmation/i.test(o) ? "lead" : "non_lead"),
    regles: ({ L, texte, r }) => {
      /* la référence du BIEN (« Détails du bien - Réf. », « votre bien N ») d'abord ; celle de la demande ensuite */
      const rb = texte.match(/(?:property details - ref|détails du bien - réf\.?)\s*:\s*([\w-]+)/i) || texte.match(/(?:enquiry on your property|demande concernant votre bien)\s+([\w-]+)/i);
      const rd = texte.match(/(?:enquiry - ref|demande de renseignements - réf\.?)\s*:\s*([\w-]+)/i);
      if (rb) r.bien.reference = rb[1]; else if (rd) r.bien.reference = rd[1];
      if (rd && rb && rd[1] !== rb[1]) r.bien.reference_portail = rd[1];
      const i = L.findIndex((l) => /^(property details|détails du bien)/i.test(l));
      if (i >= 0) {
        /* sous « Détails du bien » : parfois une ligne avec l'identifiant du bien, puis le titre, le prix, « Lieu : Région, Département (NN), Commune » */
        const sous = L.slice(i + 1, i + 6);
        const idl = sous.find((l) => /\b6\d{7}\b/.test(l) && !/[€$£]/.test(l)); if (idl) r.bien.id_crm = idl.match(/\b(6\d{7})\b/)[1];
        r.bien.titre = sous.find((l) => l !== idl && /[a-zà-ÿ]{3}/i.test(l) && !/^(location|lieu)\s*:/i.test(l) && !/^https?:/i.test(l)) || L[i + 1];
        if (r.bien.titre) for (const [k, v] of Object.entries(V.faitsTitre(r.bien.titre) || {})) if (r.bien[k] === undefined && v !== null && v !== undefined) r.bien[k] = v;
        /* le lieu affiché est souvent un village voisin (« Near Saint-Antonin ») */
        r.bien.lieu_approche = true;
        r.bien.prix = V.prix(sous.filter((l) => l !== idl).join(" "));
        const lo = texte.match(/(?:location|lieu)\s*:\s*(.+)/i);
        if (lo) {
          const parts = lo[1].split(",").map((x) => x.trim()), k = parts.findIndex((x) => /\(\d{2,3}\)/.test(x));
          const ville = k >= 0 ? parts[k + 1] || null : parts[parts.length - 1];
          if (ville && !/^(france|frankrijk|frankreich|francia)$/i.test(ville)) r.bien.ville = ville;
          const dep = lo[1].match(/\((\d{2,3})\)/); if (dep) r.bien.departement = dep[1];
        }
      }
      const m = L.findIndex((l) => /^message\s*:/i.test(l));
      if (m >= 0) {
        const msg = bloc(L, m + 1, L[m].replace(/^message\s*:\s*/i, ""));
        const req = L.slice(m + 1).filter((l, j, a) => /^requests\s*:/i.test(a[0]) || true);
        const q = texte.match(/(?:requests|demandes)\s*:\s*\n([\s\S]*?)\n(?:purchase timescale|calendrier d'achat|property details|détails du bien)/i);
        r.message = [msg, q ? "Demandes : " + q[1].replace(/\n/g, ", ").replace(/\*\s*/g, "") : ""].filter(Boolean).join("\n");
      }
    },
  },
  {
    id: "properstar", nom: "Properstar", test: (d) => /properstar\.com$/.test(d),
    nature: (o) => (/nouveau message|new message|demande|visite|tour request/i.test(o) ? "lead" : "non_lead"),
    regles: ({ L, texte, r }) => {
      const n = texte.match(/=\s*(?:nouveau message de|new message from|nouvelle demande de visite de|new (?:tour|visit) request from)\s+(.+?)\s*=/i) || texte.match(/de la part de\s+([A-ZÀ-Ÿ][^.\n=]{2,60})\./); if (n) r.contact.nom_complet = n[1].trim();
      const i = L.findIndex((l) => /^=\s*(nouveau message|new message)/i.test(l));
      if (i >= 0) r.message = bloc(L, i + 1);
      const j = L.findIndex((l) => /annonce désirée|desired listing/i.test(l));
      if (j >= 0) {
        const fin = L.slice(j + 1).findIndex((l) => /^==/.test(l)); const s = L.slice(j + 1, fin > 0 ? j + 1 + fin : j + 8).join(" "); r.bien.titre = L[j + 1];
        const k = L.slice(j + 1, j + 6).findIndex((l) => /·/.test(l)), pt = k >= 0 ? L[j + 1 + k] : null;
        r.bien.type = V.typeBien(pt ? pt.split("·")[0] : L[j + 1]); r.bien.surface = V.surface(s); r.bien.pieces = V.pieces(s); r.bien.chambres = V.chambres(s); r.bien.prix = V.prix(s);
        /* la commune est la ligne juste au-dessus de « Maison · 6 Pièces… » (« Prendeignes ») ; une fin de titre coupé peut
           y ressembler : elle ne fait que confirmer un bien, jamais le rejeter (audit du 09/11) */
        const c = k > 0 ? L[j + k] : null;
        if (!r.bien.ville && c && /^\p{Lu}[\p{L}' -]{1,40}$/u.test(c)) { r.bien.ville = c; r.bien.lieu_approche = true; }
      }
    },
  },
  {
    id: "bienici", nom: "BIEN ICI", test: (d) => /bienici\.com$/.test(d),
    nature: (o) => (/contact .*acquéreur|contact prospect|contact vendeur|contact candidat|contact bailleur|locataire|tenté de vous contacter|internaute vous a contact/i.test(o) ? "lead" : ESTIMATION_BIENICI.test(o) ? "estimation" : "non_lead"),
    regles: ({ L, o, texte, liens, r }) => {
      /* demande d'estimation : le bien est celui de la personne, pas un des nôtres ; l'évaluation de Bien'ici n'est donc pas gardée comme prix.
         Les lignes arrivent collées (« …du prospectClaire MARTINTéléphone : ») et la commune peut être à la ligne après le code postal */
      if (ESTIMATION_BIENICI.test(o)) {
        const plat = texte.replace(/\s+/g, " "), champ = (re) => { const m = plat.match(re); return m ? m[1].trim() : null; };
        r.contact.nom_complet = champ(/coordonnées du prospect\s*(.{2,60}?)\s*(?:Téléphone|E-mail|Projet)\s*:/);
        r.contact.telephone = champ(/Téléphone\s*:\s*(\+?\d[\d .]{8,})/); r.contact.email = V.email(champ(/E-mail\s*:\s*(\S+@\S+)/) || "");
        const projet = champ(/Projet\s*:\s*(.{3,120}?)\s*Les détails du bien/), bien = (champ(/détails du bien à estimer\s*(.{3,400}?)\s*(?:Évaluation|Nous vous souhaitons)/) || "").replace(/m²(?=\S)/g, "m² ");
        r.message = ["Demande d'estimation reçue par Bien'ici.", projet && `Projet : ${projet}.`, bien && `Bien à estimer : ${bien}`].filter(Boolean).join("\n");
        const debut = bien.split(" * ")[0], lieu = debut.match(/(\d{5}) (\p{Lu}[\p{L}' -]+)$/u);
        r.bien.type = V.typeBien(debut.split(/[\d,]/)[0]); r.bien.pieces = V.pieces(debut); r.bien.surface = V.surface(debut);
        if (lieu) { r.bien.code_postal = lieu[1]; r.bien.ville = lieu[2].trim(); }
        r.bien.prix = null;
        return;
      }
      const appel = (o + "\n" + texte).match(/(?:rappelez-le au|pouvez le rappeler à ce numéro\s*:?)\s*([+\d][\d .]{8,})/i);
      if (appel) { r.contact.telephone = appel[1].trim(); r.appel_manque = true; if (!r.message) r.message = "Appel manqué : le prospect a tenté de joindre l'agence par téléphone (Bien'ici)."; }
      /* « Un internaute vous a contacté depuis Bien'ici » : sans annonce ; message et nom sont collés à leur titre */
      if (/internaute vous a contact/i.test(o)) {
        const q = texte.match(/voici ses coordonnées\s*([^\n:]{2,60}?)\s*(?:téléphone|e-?mail)\s*:/i), m = texte.match(/voici son message\s*:?\s*([\s\S]+?)\s*voici ses coordonnées/i);
        if (q) { r.contact.nom_complet = q[1].trim(); delete r.contact.nom; delete r.contact.prenom; }
        if (m) r.message = m[1].trim();
      }
      if (/locataire/i.test(o)) r.projet = "location";
      const a = o.match(/annonce\s+([\w-]+)\s+à\s+(.+)$/i); if (a) { r.bien.reference = a[1]; r.bien.ville = a[2].trim(); }
      /* at_id_compte=immo-facile-405876 : c'est le compte (l'agence) chez Bien'ici, pas le bien */
      const id = liens.map((u) => u.match(/at_id_compte=immo-facile-(\d{5,7})\b/)).find(Boolean); if (id) r.agence_crm = id[1];
      const pid = liens.map((u) => u.match(/immo-facile-(\d{8})\b/)).find(Boolean); if (pid) r.bien.id_crm = pid[1];
      const c = texte.match(/ses coordonnées\s*([^\n]+?)\s+téléphone\s*:\s*([+\d ().-]+)/i);
      if (c) { r.contact.nom_complet = c[1].trim(); r.contact.telephone = c[2]; }
      /* « Cordialement.Rappel de l’annonce » : le bloc peut être collé à la fin du message */
      const i = L.findIndex((l) => /rappel de l.annonce/i.test(l));
      if (i >= 0) { const v = [L[i].replace(/^.*rappel de l.annonce\s*/i, ""), ...L.slice(i + 1, i + 5)].filter(Boolean); const s = v.join(" "); r.bien.type = V.typeBien(v[0]); r.bien.pieces = V.pieces(s); r.bien.surface = V.surface(s); r.bien.prix = V.prix(s); const lc = v.map(V.lieu).find((x) => x.code_postal); if (lc) Object.assign(r.bien, lc); }
      const m = texte.match(/(?:son message|message)\s*:\s*\n?([\s\S]*?)\n(?:rappel de l|voir l)/i); if (m && !r.message) r.message = m[1].trim();
    },
  },
  {
    /* 13/12/2026 : les formulaires des sites partent aussi de « no-reply@immo-facile.com » ; même mail, même objet. On ne retient que
       les objets du formulaire : le reste d'immo-facile.com (assistance, factures, retours d'envoi) garde sa règle « service ». */
    id: "site_agence", nom: "Site d'agence (AC3)", test: (d, o) => /ac3-groupe\.com$/.test(d) || (/(^|\.)immo-facile\.com$/.test(d) && OBJET_SITE.test(String(o || ""))),
    /* création de compte sur le site : un lead seulement si le mail porte le client (e-mail ou téléphone) ET un bien */
    valider: ({ o, r }) => (/cr[ée]ation (de )?compte|account creation|account created/i.test(o)
      ? ((r.contact.email || r.contact.telephone) && (r.bien.reference || r.bien.titre || r.bien.id_crm) ? "lead" : r.contact.email || r.contact.telephone ? ((r.suspect = "création de compte sur le site, sans bien : à traiter à la main"), "lead") : "non_lead") : null),
    nature: (o) => (/résolution de votre demande|demande d.assistance|ticket/i.test(o) ? "non_lead" : /demande|request|création compte|account/i.test(o) ? "lead" : "non_lead"),
    regles: ({ L, o, texte, r }) => {
      const cl = texte.match(/(?:client|customer)\s*:\s*([^\n]+)/i);
      if (cl) {
        const parts = cl[1].replace(/\s+(e-?mail|t[ée]l[ée]phone|phone)\s*:.*$/i, "").split(/\s+-\s+/).map((x) => x.trim());
        const em = parts.find((x) => V.email(x)), tel = parts.find((x) => V.telephone(x) && !V.email(x));
        const noms = parts.filter((x) => x !== em && x !== tel && !/email|t[ée]l/i.test(x));
        if (noms.length >= 2 && noms.every((x) => !/\s/.test(x))) { r.contact.nom = noms[0]; r.contact.prenom = noms[1]; }
        else if (noms.length) r.contact.nom_complet = noms.join(" ");
        if (em) r.contact.email = V.email(em);
        if (tel) r.contact.telephone = tel;
      }
      const de = texte.match(/(?:TEXT_DE|^De)\s*:\s*(.+?)\s+-\s+(\S+@\S+)/im);
      if (de) { r.contact.email = r.contact.email || V.email(de[2]); if (!r.contact.nom && !r.contact.nom_complet) r.contact.nom_complet = de[1]; }
      const ref = texte.match(/\((?:reference|référence)\s*:\s*([\w-]+)\)/i); if (ref) r.bien.reference = ref[1];
      const b = texte.match(/^(?:Biens?|Properties)\s+(.+?)\s*\((?:reference|référence)/im) || texte.match(/^(.+?)\s*\((?:reference|référence)\s*:/im);
      /* surface lue dans le titre : ce peut être celle d'une terrasse, d'un terrain ou d'une grange (contrôle du 29/12) */
      if (b) { const f = V.faitsTitre(b[1]); if (f.surface && !r.bien.surface) r.bien.surface_titre = true; r.bien.titre = b[1]; Object.assign(r.bien, { ...f, ...r.bien }); const v = b[1].match(/(?:^|\s)à\s+([\wÀ-ÿ' -]+)$/i); if (v && !r.bien.ville) r.bien.ville = v[1]; }
      const nego = texte.match(/(?:nego|pour l'agence|for the real estate)\s*:\s*([^\n]+?)(?:\s+(?:client|customer)\s*:|$)/im); if (nego && nego[1].trim()) r.agence_nommee = nego[1].trim();
      /* Le message est entre son libellé et le bien. Deux mises en page : « message, puis Biens titre (reference : …) »,
         ou « :Biens, titre, date, -> message, puis Biens ». Lu dans le texte : ses mots (« Bien à vous », « Téléphone : ») ne le coupent pas. */
      const mc = texte.match(/(?:message du client|customer message)[^\S\n]*:([\s\S]*)$/i);
      if (mc) {
        const fl = /^\s*(?:properties|biens?)[^\S\n]*\n/i.test(mc[1]) && mc[1].match(/\n[^\S\n]*->([\s\S]*)$/);
        const suite = "\n" + (fl ? fl[1] : mc[1]);
        const fin = suite.search(/\n[^\S\n]*(?:(?:properties|biens?)[^\S\n]*(?:\n|$)|(?:properties|biens?)[^\n]*\(r[ée]f[ée]rence\s*:|\[(?:nous contacter|contact us)\])/i);
        r.message = (fin >= 0 ? suite.slice(0, fin) : suite).split("\n").map(nettoyerLigne).filter(Boolean).join("\n");
      }
      const d = texte.match(/délai du projet\s*:\s*(.+)/i); if (d) r.delai = d[1].trim();
      /* l'agence dont le site a reçu la demande (« Demande auprès de SELECTION HABITAT », « Request to … ») : c'est elle la source, pas AC3 */
      const ag = String(o || "").match(/(?:demande auprès de|request to|création (?:de )?compte sur|account creation on)\s+(.+?)\s*$/i);
      if (ag && ag[1].trim()) { const n = V.nomPropre(ag[1].trim()); r.site_nom = n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : n; }
      const oc = texte.match(/origine du contact\s*:\s*(.+)/i); if (oc) r.origine_declaree = oc[1].trim();
      if (/n'a pas accepté d'?[eê]tre recontacté par e-?mail/i.test(texte)) r.consentement_email = false;
    },
  },
  {
    id: "bellespierres", nom: "Belles Pierres", test: (d) => /bellespierres\.com$/.test(d), nature: (o) => (/demande/i.test(o) ? "lead" : "non_lead"),
    regles: ({ L, r }) => {
      const i = L.findIndex((l) => /^vous avez une demande d/i.test(l) && !/sur bellespierres/i.test(l));
      if (i >= 0) { const s = L.slice(i + 1, i + 6).join(" "); r.bien.titre = L[i + 1]; r.bien.type = V.typeBien(L[i + 1]); r.bien.prix = V.prix(s); r.bien.surface = V.surface(s); r.bien.pieces = V.pieces(s); r.bien.chambres = V.chambres(s); const v = L[i + 1].match(/.*(?:^|\s)à\s+([^:|]+?)\s*:/); if (v) r.bien.ville = v[1].trim(); }
      const k = L.findIndex((l) => /^référence de l.annonce\s*:?$/i.test(l)); if (k >= 0) r.bien.reference = L[k + 1];
    },
  },
  {
    id: "ma_propriete", nom: "Ma Propriété.fr", test: (d) => /ma-propriete\.fr$/.test(d), nature: (o) => (/message|projet/i.test(o) ? "lead" : "non_lead"),
    regles: ({ texte, r }) => {
      const t = texte.match(/titre de l.annonce\s*\*?\s*:\s*\*?\s*([\s\S]+?)\s*\*?\s*\n\s*\*?\s*r[ée]f[ée]rence de l.annonce/i) || texte.match(/titre de l.annonce\s*\*?\s*:\s*\*?\s*(.+?)\s*\*?$/im);
      if (t) r.bien.titre = t[1].replace(/\s*\*\s*/g, " ").replace(/\s+/g, " ").trim();
      /* le prix de l'adresse web de l'annonce (« ?prix=25000 ») est souvent faux : il n'est jamais pris */
      if (r.preuves && /lien|url/.test(String(r.preuves["bien.prix"] || ""))) delete r.bien.prix;
    },
  },
  {
    id: "rightmove", nom: "RIGHTMOVE", test: (d) => /rightmove\.co\.uk$/.test(d), nature: (o) => (/lead|enquiry|missed call/i.test(o) ? "lead" : "non_lead"),
    regles: ({ texte, r, o }) => {
      if (/missed call/i.test(o)) {
        const t = (o + "\n" + texte).match(/(?:missed call from|telephone lead at .{5,60}? from)\s*(\+?\d[\d ]{7,})/i);
        for (const k of Object.keys(r.contact)) delete r.contact[k]; delete r.bien.reference;
        if (t) r.contact.telephone = t[1].trim();
        r.appel_manque = true; r.message = "Appel manqué : le prospect a tenté de joindre l'agence par téléphone (Rightmove).";
        return;
      }
      const a = texte.match(/^address:\s*(.+)$/im); if (a) { const p = a[1].split(","); r.bien.ville = p[p.length - 1].trim(); }
      const b = texte.match(/^bedrooms:\s*(\d+)/im); if (b) r.bien.chambres = +b[1];
      const t = texte.match(/^type:\s*(.+)$/im); if (t) r.bien.type = V.typeBien(t[1]);
      const ph = texte.match(/^phone\s*:\s*(\+?[\d ()-]{8,})/im); if (ph && V.telephone(ph[1])) r.contact.telephone = V.telephone(ph[1]);
      const rf = texte.match(/^reference\s*:\s*([\w-]+)/im); if (rf) r.bien.reference = rf[1];
      /* « 12345_12345_1234 » : code de l'agence chez Rightmove (répété), puis la référence de l'agence */
      const rr = String(r.bien.reference || "").match(/^(\d+)_\1_(.+)$/); if (rr) { r.bien.reference_portail = r.bien.reference; r.bien.reference = rr[2]; }
      /* l'adresse affichée est souvent la commune voisine */
      r.bien.lieu_approche = true;
      if (/^\d+$/.test(String(r.bien.reference || "")) && /firm reference no\.?\s*\d/i.test(texte) && !rf) delete r.bien.reference;
    },
  },
  {
    id: "paruvendu", nom: "Paru-vendu", test: (d) => /paruvendu(pro)?\.fr$/.test(d), nature: (o) => (/contact/i.test(o) ? "lead" : "non_lead"),
    regles: ({ L, o, texte, r }) => {
      const ref = o.match(/réf\.\s*:\s*([\w]+)/i) || texte.match(/réf\. pro\s*:\s*(\S+)/i); if (ref) r.bien.reference_portail = ref[1];
      const own = (r.bien.reference_portail || "").match(/_(\d+)$/); if (own) r.bien.reference = own[1];
      const idc = (r.bien.reference_portail || "").match(/^(6\d{7})_/); if (idc) r.bien.id_crm = idc[1];
      const i = L.findIndex((l) => /^réf\. pro/i.test(l));
      if (i >= 0) { const s = L.slice(i + 1, i + 3).join(" "); r.bien.prix = V.prix(s); r.bien.surface = V.surface(s); r.bien.pieces = V.pieces(s); r.bien.type = V.typeBien(s); const lc = s.match(/([\wÀ-ÿ' -]+)\s*\((\d{5})\)/); if (lc) { r.bien.ville = lc[1].replace(/^.*€\s*/, "").trim(); r.bien.code_postal = lc[2]; } }
      const k = L.findIndex((l) => /^répondez à ce contact/i.test(l)); if (k >= 0) { r.contact.nom_complet = L[k + 2]; delete r.contact.nom; delete r.contact.prenom; }
      const m = L.findIndex((l) => /^voici son message/i.test(l)); if (m >= 0) r.message = bloc(L, m + 1).replace(/\nmailto:.*$/s, "");
    },
  },
  {
    id: "jestimo", nom: "Jestimo estimation en ligne", test: (d) => /jestim(o|online)\.(com|fr)$/.test(d), nature: (o) => (/piste|réaction|estimation|rendez-vous/i.test(o) ? "estimation" : "non_lead"),
    regles: ({ texte, r }) => {
      const c = texte.match(/contacter\s+(.+?)\s+sur l.adresse\s+email\s+(\S+@\S+?)\s+ou\s+au\s+([+\d ]+)/i);
      if (/démarchage hors horaires autorisé/i.test(texte)) r.hors_horaires = true;
      if (c) { r.contact.nom_complet = c[1]; r.contact.email = V.email(c[2]); r.contact.telephone = c[3]; }
      const a = texte.match(/située (?:au|à)\s+(.+?),\s*(\d{5})\s+([A-Za-zÀ-ÿ' -]+?)(?:\s+a\s|\.|\n|$)/i); if (a) { r.bien.adresse = a[1]; r.bien.code_postal = a[2]; r.bien.ville = a[3].trim(); }
      const e = texte.match(/pré-estimation du bien\s*:\s*([\d  ]+)\s*€/i); if (e) r.bien.prix = V.prix(e[1] + " €");
    },
  },
  { id: "ekonsilio", nom: "eKonsilio (chat)", test: (d) => /ekonsilio\.(fr|com)$/.test(d), nature: (o, t) => (/nouvelle demande de contact|lead acqu[ée]reur|lead vendeur|voici les informations concernant ce contact/i.test(o + "\n" + t) ? "lead" : "non_lead"), regles: ({ texte, r }) => { const m = texte.match(/# commentaire\s*\n([\s\S]*?)\n#/i); if (m) r.message = m[1].trim(); } },
  /* Zefir : « Un acheteur Zefir souhaite visiter l'un de vos biens », « Cet acheteur attend votre retour » : un ACHETEUR */
  { id: "zefir", nom: "Zefir (Zefir)", test: (d) => /zefir\.fr$/.test(d),
    nature: (o, t) => (/acheteur|visiter|visite/i.test(o + "\n" + String(t).slice(0, 800)) ? "lead" : /vendeur|estimation|estimer/i.test(o) ? "estimation" : "non_lead"),
    regles: ({ L, texte, r }) => {
      const i = L.findIndex((l) => /^coordonn[ée]es de/i.test(l));
      /* « Coordonnées de Paul Martin : » ou « Coordonnées de l'acheteur : » suivi du nom sur la ligne d'après */
      if (i >= 0) { let n = L[i].replace(/^coordonn[ée]es de\s*/i, "").replace(/\s*:\s*$/, "").trim();
        if (!n || /^(l['’]|la |le |du |de la |votre |cet |ce )?(acheteur|acqu[ée]reur|prospect|contact|client|vendeur|internaute)s?$/i.test(n)) n = L[i + 1];
        if (n && !/[📞📧@]/u.test(n) && !/\d{4}/.test(n)) r.contact.nom_complet = V.nomPropre(n); }
      const t = texte.match(/📞\s*([+\d][\d .]{8,})/u); if (t) r.contact.telephone = t[1].trim();
      const e = texte.match(/📧\s*(\S+@\S+)/u); if (e) r.contact.email = V.email(e[1]);
      const b = L.find((l) => /(vendre|vente)\s*-\s*\w+/i.test(l)); if (b) { r.bien.titre = b; Object.assign(r.bien, { ...V.faitsTitre(b), ...r.bien }); const ty = b.match(/-\s*(maison|appartement|terrain|propri[ée]t[ée]|immeuble|local|grange|moulin|villa)/i); if (ty) r.bien.type = V.typeBien(ty[1]); }
      const pr = L.find((l) => /\d[\d  .]*\s*€/.test(l)); if (pr) r.bien.prix = V.prix(pr);
      const lc = texte.match(/🗺️?\s*([^\n(]+?)\s*\((\d{5})\)/u); if (lc) { r.bien.ville = lc[1].trim(); r.bien.code_postal = lc[2]; }
    } },
  { id: "cessionpme", nom: "CessionPME", test: (d) => /cessionpme\.com$/.test(d), nature: (o) => (/prise de contact|contact sur l.annonce/i.test(o) ? "lead" : "non_lead"),
    regles: ({ o, texte, r }) => {
      const ref = (o.match(/référence\s+CessionPME\s+([\w-]+)/i) || texte.match(/référence\s+CessionPME\s+([\w-]+)/i) || [])[1]; if (ref) r.bien.reference = ref;
      const n = texte.match(/Monsieur ou Madame\s+([^\n(]+?)\s*(?:\(|\n|Email)/i); if (n) r.contact.nom_complet = n[1].trim();
      const e = texte.match(/Email\s*:\s*(\S+@\S+)/i); if (e) r.contact.email = V.email(e[1]);
      const t = texte.match(/t[ée]l[ée]phone\s*:\s*(\+?[\d .]{8,})/i); if (t) r.contact.telephone = t[1].trim();
      const pr = texte.match(/Prix de vente\s*([\d  .]+)\s*€/i); if (pr) r.bien.prix = V.prix(pr[1] + " €");
      const sf = texte.match(/Surface\s*([\d  .,]+)\s*m/i); if (sf) r.bien.surface = V.surface(sf[1] + " m²");
      /* le rappel de l'annonce arrive parfois collé : « LocalisationLectoureSurface350 m²Prix de vente404 260 € » */
      const lo = texte.match(/Localisation\s*(\S[^\n]*?)\s*(?=Surface\s*\d|Prix de vente|Description|\n|$)/i); if (lo) r.bien.ville = lo[1].trim().slice(0, 60);
      const ms = texte.match(/envoie le message suivant\s*:\s*([\s\S]+?)\s*Pour consulter l.historique/i); if (ms) r.message = ms[1].trim();
    } },
  { id: "huisenaanbod", nom: "HUISenAANBOD.nl", test: (d) => /huisenaanbod\.nl$/.test(d), nature: (o, t) => (/#naamaanvrager|#vraag|#adv_details/i.test(t) ? "non_lead" : "lead") },
  { id: "kyero", nom: "KYERO", test: (d) => /kyero\.com$/.test(d),
    /* factures, prélèvements, rapports, lettres et flux : correspondance du portail, pas des leads (audit du 09/11) */
    nature: (o) => (/facture|invoice|paiement|payment|pr[ée]lever|rapport hebdomadaire|weekly report|renseignements sur vos services|a note from kyero|flux ubiflow/i.test(o) ? "non_lead" : "lead"),
    regles: ({ o, texte, r }) => {
      const m = texte.match(/\*\*\[([A-Z0-9-]{5,})\]\s*\*\*/) || o.match(/:\s*([A-Z0-9-]{5,})\/?\s*$/); if (m && /\d/.test(m[1])) r.bien.reference = m[1];
      const ri = (o + "\n" + texte).match(/r[ée]f\s*\/\s*id\s*:\s*([\w-]+)\s*\/\s*([\w-]*)/i);
      if (ri) { if (/\d/.test(ri[1])) r.bien.reference = ri[1]; if (ri[2]) r.bien.reference_portail = ri[2]; }
    } },
  { id: "jamesedition", nom: "JAMES EDITION", test: (d) => /jamesedition\.com$/.test(d), nature: (o) => (/enquiry|inquiry|demande|request|message|lead|contact/i.test(o) && !/app is here|newsletter|webinar|report|rapport/i.test(o) ? "lead" : "non_lead"),
    regles: ({ L, r }) => {
      const apres = (re) => { const i = L.findIndex((l) => re.test(l)); return i >= 0 ? (L[i + 1] || "").replace(/\s*\(\s*tel:.*$/i, "").trim() : ""; };
      const n = apres(/^lead name$/i); if (n) { r.contact.nom_complet = n; delete r.contact.nom; delete r.contact.prenom; }
      const e = V.email(apres(/^lead email$/i)); if (e) r.contact.email = e;
      const t = V.telephone(apres(/^lead phone number$/i)); if (t) r.contact.telephone = t;
      const ref = apres(/^internal reference$/i); if (/^[\w-]*\d[\w-]*$/.test(ref)) r.bien.reference = ref;
      const ti = L.findIndex((l) => /^listing$/i.test(l)); if (ti >= 0 && L[ti + 1]) { r.bien.titre = L[ti + 1].replace(/\s*\(\s*https?:.*$/, "").trim(); Object.assign(r.bien, V.faitsTitre(r.bien.titre), r.bien); }
    } },
  { id: "chateauxpourtous", nom: "Châteaux pour tous", test: (d, o) => /chateauxpourtous/.test(d) || /^chateauxpourtous[\w-]* a un contact/i.test(o), nature: () => "lead",
    regles: ({ L, o, r }) => { const m = o.match(/ref\.\s*([\w-]+)/i); if (m) r.bien.reference = m[1]; r.bien.prix = V.prix(o); const i = L.findIndex((l) => /^il s.agit de/i.test(l)); if (i >= 0) { r.contact.nom_complet = V.nomPropre(L[i + 1].replace(/^monsieur ou madame\s+/i, "").replace(/^(miss|mister|mr|mrs|ms)\s+/i, "")); delete r.contact.nom; delete r.contact.prenom; } } },
  { id: "meretdemeures", nom: "MERS ET DEMEURES", test: (d) => /meretdemeures|mersetdemeures/.test(d), nature: () => "lead" },
  { id: "moulin", nom: "Moulin.nl", test: (d) => /moulin\.nl$/.test(d), nature: () => "lead",
    regles: ({ L, o, r }) => {
      /* « Object: <titre de l'annonce> » ; objet « Property request: '<titre> (<réf>)' » ; « ID: » est l'identifiant du portail */
      const t = cherche(L, /^object\s*:\s*(.+)$/i); if (t) r.bien.titre = t[1].trim();
      const ref = o.match(/\(\s*([\w-]*\d[\w-]*)\s*\)\s*'?\s*(?:by\b|$)/i); if (ref) r.bien.reference = ref[1];
      const id = cherche(L, /^id\s*:\s*(\d+)\s*$/i); if (id && !r.bien.reference_portail) r.bien.reference_portail = id[1];
    } },
  { id: "idealista", nom: "Idealista", test: (d) => /idealista\.(fr|com)$/.test(d), /* « Réponse de X » arrive à la même seconde que « Nouveau message de X » : c'est le même message, sauf si l'agence a déjà écrit
       (« Votre dernier message : »), alors le prospect répond vraiment */
    double: (o) => /^\W*r[ée]ponse de .+ concernant/i.test(o),
    nature: (o, t) => (/^\W*r[ée]ponse de .+ concernant/i.test(o) ? (/votre dernier\s+message\s*:/i.test(t) ? "relance" : "non_lead")
      : /contact|message|demande|intéress|nouvelle offre de/i.test(o) && !/compte|mot de passe|bienvenue/i.test(o) ? "lead" : "non_lead"),
    regles: ({ L, o, r, texte }) => {
      const n = o.match(/(?:message|r[ée]ponse|offre) de (.+?) (?:concernant|pour votre)/i); if (n) { r.contact.nom_complet = n[1]; delete r.contact.nom; delete r.contact.prenom; }
      const e = L.findIndex((l) => { const m = V.email(l); return m && !/idealista\./i.test(m.split("@")[1] || ""); }); if (e >= 0) { r.contact.email = V.email(L[e]); const f = L.slice(e + 1).findIndex((l) => /^(réponse depuis|réf\.|code de l)/i.test(l)); r.message = L.slice(e + 1, f >= 0 ? e + 1 + f : e + 8).join("\n"); }
      const t = L.find((l) => /^\+?[\d ]{9,}/.test(l)); if (t) r.contact.telephone = t.replace(/\[.*$/, "");
      const rep = texte.match(/messages de [\s\S]{2,80}?nouveaux\s*\n([\s\S]+?)\nr[ée]pondre\n/i); if (rep) r.message = rep[1].trim();
      const pr = L.find((l) => /^[\d.  ]+\s*€$/.test(l)); if (pr) r.bien.prix = V.prix(pr);
      const a = o.match(/réf\.\s*:\s*(\w+),\s*([^,]+?)\s*-\s*.*,\s*([^,]+)$/i); if (a) { r.bien.reference = a[1]; r.bien.type = V.typeBien(a[2]); r.bien.ville = a[3].trim(); }
    } },
  { id: "arkadia", nom: "Arkadia", test: (d, o) => /arkadia/.test(d) || /sur arkadia/i.test(o), nature: () => "lead",
    regles: ({ o, texte, r }) => {
      const m = o.match(/annonce n°\s*([\w-]+)/i); if (m) r.bien.reference_portail = m[1];
      /* « Au sujet de … ABCD-T123 / B7ACE… sur Arkadia » : l'identifiant Arkadia, puis la référence de l'agence */
      const d = (o + "\n" + texte).match(/\b([A-Z]{2,}-[A-Z]?\d+)\s*\/\s*([A-Z0-9][\w-]{3,})/i);
      if (d) { r.bien.reference_portail = r.bien.reference_portail || d[1]; if (!/^sur$/i.test(d[2])) r.bien.reference = d[2]; }
    } },
  { id: "snpi", nom: "Sites partenaires SNPI (Apimo)", test: (d, o) => /apimo\.(com|net|fr)$/.test(d) && /demande|contact/i.test(o), nature: () => "lead" },
  { id: "adapt", nom: "Adapt immobilier", test: (d) => /adaptinformatique\.fr$|adaptimmobilier/.test(d), nature: (o) => (/recherche/i.test(o) ? "recherche" : "lead"),
    regles: ({ L, o, r, liens }) => {
      /* « Voir l'annonce : [1111](…detail.htm?cle=22222222222) » : la clé du lien est l'identifiant de diffusion du bien */
      const cle = (liens || []).map((u) => u.match(/adaptimmobilier\.com\/[^?]*\?(?:[^#]*&)?cle=(\d{6,})/i)).find(Boolean);
      if (cle && cle[1] !== r.bien.reference) r.bien.references_autres = [...new Set([...(r.bien.references_autres || []), cle[1]])];
      if (!/recherche/i.test(o)) return;
      for (const k of ["ville", "code_postal", "adresse"]) if (r.bien[k]) { r.contact[k] = r.bien[k]; delete r.bien[k]; }
      const i = L.findIndex((l) => /^sa recherche$/i.test(l));
      if (i >= 0) { const z = L.slice(i + 1, i + 14); const g = (re) => (z.find((l) => re.test(l)) || "").replace(/^[^:]*:\s*/, "");
        const loc = [g(/^ville\s*:/i), g(/^département\s*:/i)].filter(Boolean).join(" ("); if (loc) r.recherche.localisation = loc + (loc.includes("(") ? ")" : "");
        const bmax = g(/^budget max/i); if (bmax) r.recherche.budget_max = +bmax.replace(/\D/g, "") || undefined;
        const smin = g(/^surface habitable min/i); if (smin) r.recherche.surface_min = +smin.replace(/[^\d]/g, "") || undefined;
        const ty = g(/^bien de type/i); if (ty) r.recherche.type = V.typeBien(ty) || ty;
        const op = g(/^opération/i); if (op) r.projet = /location/i.test(op) ? "location" : "achat"; }
    } },
  /* Maisons & Appartements (origine Immofacile « maisons_appartements ») : fiche « Libellé : valeur » lue par les règles communes,
     plus le bloc « Cette demande concerne le bien suivant » (type, commune, pièces, surface) ; relances vendeur = estimation ; lettres d'info = non-lead */
  {
    id: "maisons_appartements", nom: "Maisons & Appartements", test: (d) => /(^|\.)maisonsetappartements\.fr$/.test(d),
    nature: (o) => (/r[ée]pondre [àa] ce vendeur|estimation/i.test(o) ? "estimation"
      : /demande d.information concernant un bien|rendez-vous demand[ée]|d[ée]sire [êe]tre appel[ée]|appel entrant/i.test(o) ? "lead" : "non_lead"),
    regles: ({ L, r }) => {
      const i = L.findIndex((l) => /^cette demande concerne le bien suivant/i.test(l));
      const bloc = i >= 0 ? L.slice(i + 1, i + 8) : [];
      const tv = bloc.map((l) => l.match(/^(.{3,40}?)\s+à vendre\s*-\s*(.{2,60})$/i)).find(Boolean);   // « Maison/Villa à vendre - Larressore »
      if (tv) { if (!r.bien.ville) r.bien.ville = tv[2].trim(); const ft = V.faitsTitre(tv[1]) || {}; if (ft.type && !r.bien.type) r.bien.type = ft.type; }
      /* commune affichée par le portail, parfois la grande ville voisine (Bayonne pour Sames, Dax pour Goos) : elle confirme, jamais ne contredit */
      r.bien.lieu_approche = true;
      const ps = bloc.map((l) => l.match(/^(\d{1,2})\s*pi[èe]ces?\s*-\s*(\d{1,5}(?:[.,]\d+)?)\s*m/i)).find(Boolean);   // « 4 pièces - 86 m² »
      if (ps) { if (!r.bien.pieces) r.bien.pieces = +ps[1]; if (!r.bien.surface) r.bien.surface = parseFloat(ps[2].replace(",", ".")); }
      const tel = L.map((l) => l.match(/^voici son t[ée]l[ée]phone\s*:\s*(.+)$/i)).find(Boolean);   // « Appel entrant » : seul le numéro est donné
      if (tel && !r.contact.telephone) { const t = V.telephone(tel[1]); if (t) r.contact.telephone = t; }
    },
  },
  /* Etreproprio : « Lead Acheteur - 29381 - Maison et moulin… - Êtreproprio.com » ; « Mandat : » est lu par les règles communes.
     Le titre n'est pas converti en faits (« … grand terrain » donnerait le type terrain pour une maison). */
  {
    id: "etreproprio", nom: "Etreproprio", test: (d) => /(^|\.)etreproprio\.com$/.test(d),
    nature: (o) => (/lead acheteur/i.test(o) ? "lead" : "non_lead"),
    regles: ({ o, r }) => {
      const m = o.match(/lead acheteur\s*-\s*([\w-]*\d[\w-]*)\s*-\s*(.+?)(?:\s*-\s*[êe]tre ?proprio.*)?$/i);
      if (m) { if (!r.bien.reference) r.bien.reference = m[1]; if (!r.bien.titre) r.bien.titre = m[2].trim(); }
    },
  },
  { id: "annonces_diverses", nom: "Autres portails", test: (d) => /(stonimmo\.com|lesannoncesducommerce\.fr|annonce-immobilier\.com|lesiteimmo\.com|superimmo(pro)?\.com|contact\.superimmopro\.com|belles-demeures|jetrouvetous\.fr|immobilier\.email)$/.test(d),
    regles: ({ texte, o, r }) => {
      const a = texte.match(/annonce concern[ée]e\s*:?\s*([\d\s.\u00a0\u202f]+€)?\s*([A-Za-zÀ-ÿ' -]+?)\s*\((\d{5})\)/i);
      if (a) { if (a[1] && !r.bien.prix) r.bien.prix = V.prix(a[1]); r.bien.ville = r.bien.ville || a[2].trim(); r.bien.code_postal = r.bien.code_postal || a[3]; }
      const rf = texte.match(/\br[ée]f\.?\s*:\s*([\w-]*\d[\w-]*)/i); if (rf && !r.bien.reference) r.bien.reference = rf[1];
      const no = o.match(/annonce\s*n[°o]\s*([\w-]*\d[\w-]*)/i); if (no && !r.bien.reference && !r.bien.reference_portail) r.bien.reference_portail = no[1];
    },
    nature: (o) => (/vous avez (un|une) (nouveau |nouvelle )?(contact|demande|message)|nouveau message|nouveau contact|^\W*contact\b|contact .*annonce|internaute|demande d.information|souhaite (plus d.)?information|nouveau contact|a un contact|intéressé par|veut vous contacter/i.test(o) && !/collaborateurs|profil|page agence|saviez-vous|soyez prêt|tenez vos clients|facture|abonnement|newsletter/i.test(o) ? "lead" : "non_lead") },
  /* Rapport de quarantaine anti-spam : ce n'est pas un lead mais il peut en cacher. */
  /* Rapport de quarantaine Hornetsecurity (nouvel anti-spam d'un client, octobre 2026) : pas un lead ; son contenu n'est qu'en HTML */
  { id: "hornetsecurity", nom: "Rapport anti-spam (Hornetsecurity)", test: (d) => /(^|\.)hornetsecurity\.com$/.test(d), nature: () => "alerte_spam" },
  { id: "vade", nom: "Rapport anti-spam", test: (d) => /vadesecure\.com$/.test(d), nature: () => "alerte_spam",
    regles: ({ texte, r }) => { r.bloques = (texte.match(/^.{3,40}\|.+\|\s*\d+\s*k\s*\|.+$/gm) || []).map((l) => l.split("|")[0].trim()).filter((x) => /properstar|green|leboncoin|seloger|figaro|bienici|rightmove|french|giraffe|ac3|immo/i.test(x)); } },
  { id: "bruit", nom: "Service / newsletter", test: (d) => /(immo-facile\.(fr|com)|orisha\.com|gedeon\.im|canva\.com|firebaseapp\.com|toutvendre\.fr|opinionsystem\.fr|notaires\.fr|cci\.fr|tiktok\.com|news\.leboncoin\.fr|gestiviag\.com|communication-snpi\.com|centre-conventions-collectives\.fr|linkedin\.com|facebookmail\.com|instagram\.com|google\.com)$/.test(d), nature: () => "non_lead" },
];

/* Signature dans le texte : sert quand l'expéditeur d'origine est perdu
   (mail de portail retransféré depuis une boîte de l'agence). */
const SIGNATURES = {
  leboncoin: /l.équipe leboncoin|leboncoin\.fr\/ad\/|vous a contacté sur leboncoin/i,
  seloger: /seloger\.com|un acquéreur est intéressé par un de vos biens/i,
  green_acres: /green-acres\.(com|fr)/i,
  figaro: /immobilier\.lefigaro\.fr|visible sur figaro immobilier/i,
  proprietes_figaro: /propriétés le figaro|proprietes\.lefigaro\.fr/i,
  bienici: /l.équipe bien.ici|bienici\.com/i,
  properstar: /properstar\.(com|fr)/i,
  paruvendu: /paruvendu(pro)?\.fr/i,
  french_property: /french-property\.com/i,
  site_agence: /ac3-groupe\.com|message du client\s*:|customer message\s*:/i,
  ekonsilio: /ekonsilio/i,
  annonces_diverses: /lesiteimmo\.com|superimmo|annonce-immobilier\.com/i,
  rightmove: /rightmove\.co\.uk/i,
  bellespierres: /bellespierres\.com/i,
};
const detecterParTexte = (texte) => {
  const t = String(texte || "").slice(0, 6000);
  for (const [id, re] of Object.entries(SIGNATURES)) if (re.test(t)) return PORTAILS.find((p) => p.id === id) || null;
  return null;
};

/* Portail déclaré par le client (table ld_portails), sans code :
   { id, nom, domaines: ["exemple-immo.fr", "formulaire@agence.fr"], objets_lead: ["nouveau contact", "demande"],
     objets_non_lead: ["facture"], libelles: { "tél. perso": "telephone" }, reference: "Réf\\s*:\\s*(\\S+)" }
   Les expressions sont testées sans tenir compte des majuscules ; une expression invalide est ignorée. */
const re = (x) => { try { return new RegExp(x, "i"); } catch (e) { return null; } };
const declare = (p) => {
  /* « domaines » : un domaine (tous ses expéditeurs) ou une adresse complète (ce seul expéditeur, ex. le formulaire d'un site
     qui écrit depuis le domaine de l'agence : les autres adresses de ce domaine restent des mails de l'équipe) */
  const tout = (p.domaines || []).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  const adr = tout.filter((x) => x.includes("@")), dom_ = tout.filter((x) => !x.includes("@"));
  const oui = (p.objets_lead || []).map(re).filter(Boolean), non = (p.objets_non_lead || []).map(re).filter(Boolean);
  const ref = p.reference ? re(p.reference) : null;
  return {
    id: p.id || "declare_" + (tout[0] || "x").replace(/\W+/g, "_"), nom: p.nom || tout[0], declare: true, libelles: p.libelles || null,
    test: (d, o, a) => dom_.some((x) => d === x || d.endsWith("." + x)) || (!!a && adr.includes(a)),
    exclu: (o) => non.some((r) => r.test(o)),
    nature: (o) => (non.some((r) => r.test(o)) ? "non_lead" : !oui.length || oui.some((r) => r.test(o)) ? p.nature || "lead" : "non_lead"),
    regles: ref ? ({ o, texte, r }) => { const m = (o + "\n" + texte).match(ref); if (m && !r.bien.reference) r.bien.reference = (m[1] || m[0]).trim(); } : undefined,
  };
};

/* Portails du code d'abord (testés), puis ceux déclarés par le client. */
const detecter = (mail, declares = []) => {
  const d = dom(mail.expediteur), o = String(mail.objet || "");
  const a = (String(mail.expediteur || "").match(/[\w.+-]+@[\w.-]+/) || [""])[0].toLowerCase();
  return PORTAILS.find((p) => p.test(d, o)) || declares.map(declare).find((p) => p.test(d, o, a)) || null;
};

module.exports = { PORTAILS, detecter, detecterParTexte, declare, dom };
