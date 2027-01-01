/* Immofacile et Apimo ensemble, sans doublon (Sidy, 31/12 : « on lit les deux et on fait de tel sorte a ne pas avoir de doublons a aucun niveau »).
   Le numéro dit de quel logiciel il vient : ceux d'Apimo sont rangés à part (crm/apimo-bien.js). Chaque appel part vers le bon.
   - Bien présent dans les deux (Immofacile écrit « V12_V12 » pour la référence V12) : une seule fiche, avec le numéro et la référence d'Immofacile ;
     les valeurs d'Apimo passent avant, celles d'Immofacile complètent.
   - Bien seulement dans Apimo : son numéro à part.
   - Mandat d'une autre agence repris dans Apimo (même référence ET même date de mandat) : il reste celui de l'autre agence, Apimo est ignoré.
   - Personne : cherchée dans les deux avant toute création, écrite dans un seul logiciel, celui où se trouve le bien. Pour un bien présent dans les
     deux, Apimo (réglage « biens_communs »), sauf si le dossier a déjà sa fiche dans Immofacile. */
"use strict";
const X = require("./apimo-bien");

const JOUR = 24 * 3600e3;
const introuvable = (e) => e && (e.http === 404 || e.http === 403);
const reste = (e) => { if (introuvable(e)) return null; throw e; };

const creer = ({ immo, apimo, reglages: R = {}, magasin: M, maintenant = Date.now }) => {
  const notre = new Set(Object.values(R.agences || {}).map(String)), chez = (b) => !!b && notre.has(String(b.agence_fiche ?? b.agence_id)), logiciel = (id) => (X.estApimo(id) ? "apimo" : "immofacile");
  const doubleRef = (ref) => { const m = /^(.+)_\1$/.exec(String(ref || "").trim()); return m ? m[1].toLowerCase() : null; };
  const noter = (champ, plus) => M.sous("apimo:paires", async () => { const e = await M.lireEtat(); await M.ecrireEtat({ [champ]: { ...(e[champ] || {}), ...plus } }); });

  /* le bien d'Apimo que désigne une fiche d'Immofacile de notre agence ; à référence égale, celui déjà relié, puis celui dont c'est le numéro, puis le premier */
  const cibles = (ref, biens, dejaLie) => { const k = doubleRef(ref); return !k ? [] : biens.filter((a) => a.reference.toLowerCase() === k || String(a.apimo) === k)
    .sort((a, b) => (b.apimo === dejaLie) - (a.apimo === dejaLie) || (String(b.apimo) === k) - (String(a.apimo) === k) || a.apimo - b.apimo); };
  const inverse = (paires, id) => { const x = Object.entries(paires || {}).find(([, i]) => String(i) === String(id)); return x ? Number(x[0]) : null; };

  /* bien d'Apimo → fiche d'Immofacile. Immofacile ne sait pas lister les biens d'une agence (le filtre est accepté, mais sans effet) : la fiche est
     cherchée par sa référence exacte, « V12_V12 » ou « numéro_numéro ». Deux fiches pour un bien : celle qui porte sa référence, puis la plus récente. */
  const chercherFiche = async (a) => {
    const l = (await Promise.all([...new Set([a.reference, String(a.apimo)])].map((r) => immo.biensParReference(`${r}_${r}`)))).flat().filter(chez);
    const note = (f) => (doubleRef(f.reference) === a.reference.toLowerCase() ? 4 : 0) + (f.statut !== "ASupprimer" ? 2 : 0);
    return l.sort((x, y) => note(y) - note(x) || +y.id - +x.id)[0] || null;
  };
  /* Un lien trouvé est gardé, même si la fiche disparaît d'Immofacile (les dossiers gardent leur numéro). « Absent » est revérifié au bout d'un jour,
     ou tout de suite quand un lead cite cette référence (« frais »). */
  const absentConnu = (e, a) => { const v = (e.sans_fiche || {})[a.apimo]; return !!v && v.r === a.reference && maintenant() - v.le < JOUR; };
  const relier = async (a, { frais = false, perdu = false } = {}) => {
    const e = await M.lireEtat(), p = (e.paires || {})[a.apimo]; if (p && !perdu) return { immo: p };
    if (!frais && absentConnu(e, a)) return p ? { immo: p } : {};
    const f = await chercherFiche(a);
    if (f) { if (String(f.id) !== String(p)) await noter("paires", { [a.apimo]: f.id }); return { immo: f.id, fiche: f }; }
    await noter("sans_fiche", { [a.apimo]: { r: a.reference, le: maintenant() } }); return p ? { immo: p } : {};
  };
  /* mandat d'une autre agence repris dans Apimo : même référence et même date de mandat ; verdict gardé sept jours */
  const cleMandat = (a) => `${a.reference}|${a.date_mandat}`;
  const verdictConnu = (e, a) => { const v = (e.verifies || {})[a.apimo]; return v && v.k === cleMandat(a) && maintenant() - v.le < 7 * JOUR ? { garde: true, ailleurs: v.ailleurs || null } : null; };
  const chercherAilleurs = async (a) => {
    let ailleurs = null;
    if (a.date_mandat && a.reference !== String(a.apimo)) for (const b of await immo.biensParReference(a.reference)) if (!chez(b) && (await immo.dateMandat(b.id)) === a.date_mandat) ailleurs = b.id;
    return { ailleurs, neuf: { k: cleMandat(a), le: maintenant(), ...(ailleurs ? { ailleurs } : {}) } };
  };
  /* Les biens pas encore cherchés, quelques-uns à la fois, en tâche de fond : ni un lead ni le bot n'ont alors à attendre. */
  const relierBiens = async ({ max = 1000 } = {}) => {
    const biens = await apimo.tousLesBiens(), e = await M.lireEtat(); let erreur = null, cherches = 0;
    const parTrois = async (file, fn) => {
      const plus = {}; for (let k = 0; k < file.length && !erreur; k += 3) await Promise.all(file.slice(k, k + 3).map(async (a) => { try { const r = await fn(a); plus[r[0]] = { ...(plus[r[0]] || {}), [a.apimo]: r[1] }; } catch (x) { erreur = String(x.message || x).slice(0, 200); } }));
      for (const [c, v] of Object.entries(plus)) await noter(c, v); return Object.values(plus).reduce((n, v) => n + Object.keys(v).length, 0);
    };
    const lie = (x, a) => !!(x.paires || {})[a.apimo];
    cherches = await parTrois(biens.filter((a) => !lie(e, a) && !absentConnu(e, a)).slice(0, max), async (a) => { const f = await chercherFiche(a); return f ? ["paires", f.id] : ["sans_fiche", { r: a.reference, le: maintenant() }]; });
    const f = await M.lireEtat();
    await parTrois(biens.filter((a) => !lie(f, a) && absentConnu(f, a) && !verdictConnu(f, a)).slice(0, max), async (a) => ["verifies", (await chercherAilleurs(a)).neuf]);
    const relies = biens.filter((a) => lie(f, a)).length, absents = biens.filter((a) => !lie(f, a) && absentConnu(f, a)).length;
    return { biens: biens.length, cherches, relies, absents, restent: biens.length - relies - absents, ...(erreur ? { erreur } : {}) };
  };
  const apimoDe = async (i, age) => { if (!chez(i) || !doubleRef(i.reference)) return null; const biens = await apimo.tousLesBiens(age); return cibles(i.reference, biens, inverse((await M.lireEtat()).paires, i.id))[0] || null; };

  const fusionner = (i, a) => {
    if (!a) return i;
    const b = { ...i, agence_id: i.agence_id ?? i.agence_fiche ?? a.agence_id, apimo: a.apimo, ville_id: a.ville_id, pays: a.pays, transaction: a.transaction, utilisateur: a.utilisateur, references: [...new Set([...a.references, String(i.reference)])], statut: a.statut, diffuse: a.diffuse ?? i.diffuse ?? null };
    for (const k of ["surface", "pieces", "chambres", "type", "ville", "code_postal", "negociateur_id"]) b[k] = a[k] || i[k] || null;
    b.prix = a.prix;   // prix masqué dans Apimo : jamais repris d'Immofacile
    if (a.photos && a.photos.length) b.photos = a.photos; if (a.annonce) b.annonce = X.fusionAnnonce(a.annonce, i.annonce);
    return b;
  };
  /* Apimo muet et rien en copie : la fiche d'Immofacile telle quelle, dite « sans Apimo » (aucune personne n'est créée à l'aveugle, voir pourBien) */
  const completer = async (i, age) => { if (!chez(i)) return i; try { return fusionner(i, await apimoDe(i, age)); } catch (e) { return { ...i, sans_apimo: true }; } };

  /* où est ce bien d'Apimo dans Immofacile ? { immo } | { ailleurs } | {} ; « seul » et « ailleurs » sont revérifiés de temps en temps */
  const situer = async (a, o) => {
    const r = await relier(a, o); if (r.immo) return r;
    const v = verdictConnu(await M.lireEtat(), a) || (await chercherAilleurs(a));
    if (!v.garde) await noter("verifies", { [a.apimo]: v.neuf });
    return v.ailleurs ? { ailleurs: v.ailleurs } : {};
  };
  /* un bien d'Apimo tel que l'application le connaît ; null s'il appartient à une autre agence */
  const presenter = async (a, o) => {
    const s = await situer(a, o); if (s.ailleurs) return null; if (!s.immo) return a;
    let i = s.fiche || (await immo.bienParId(s.immo).catch(reste));
    if (!i) { const n = await relier(a, { ...o, perdu: true }); i = n.fiche || null; }   // retirée d'Immofacile : peut-être refaite sous un autre numéro
    return i ? fusionner(i, a) : { ...a, id: s.immo };
  };
  const reunir = async (I, A, o) => {
    const out = [], pris = new Set();
    for (const i of I) {
      const a = chez(i) ? await apimoDe(i).catch(() => undefined) : null; if (a === undefined) { out.push({ ...i, sans_apimo: true }); continue; }
      if (!a) { out.push(i); continue; } if (pris.has(a.apimo)) continue; pris.add(a.apimo);
      const p = (await relier(a, o).catch(() => ({}))).immo; out.push(p && String(p) !== String(i.id) ? (await presenter(a, o).catch(() => null)) || fusionner(i, a) : fusionner(i, a));
    }
    const seuls = A.filter((a) => !pris.has(a.apimo) && pris.add(a.apimo));
    for (let k = 0; k < seuls.length; k += 5) for (const b of await Promise.all(seuls.slice(k, k + 5).map((a) => presenter(a, o)))) if (b && !out.some((x) => String(x.id) === String(b.id))) out.push(b);
    return out;
  };
  /* Apimo muet : ce qu'Immofacile a trouvé suffit ; rien trouvé : l'erreur est dite, jamais « bien introuvable » à tort */
  const lesDeux = async (fi, fa, o) => { const [I, A] = await Promise.all([fi(), fa().catch((e) => ({ e }))]); if (A.e && !I.length) throw A.e; return reunir(I, A.e ? [] : A, o); };
  const parId = async (id, lireImmo, age) => {
    if (X.estApimo(id)) return null;
    let i, err = null; try { i = await lireImmo(); } catch (e) { if (!introuvable(e)) throw e; err = e; }
    if (i) return completer(i, age);
    /* fiche retirée d'Immofacile : le bien continue par Apimo, sous le même numéro */
    const n = inverse((await M.lireEtat()).paires, id), a = n ? (await apimo.tousLesBiens(age)).find((x) => x.apimo === n) : null;
    if (a) return { ...a, id: isFinite(+id) ? +id : id };
    if (err) throw err; return null;
  };
  const versApimo = async (bienId) => { if (X.estApimo(bienId)) return Number(bienId); const n = inverse((await M.lireEtat()).paires, bienId); if (n) return X.numero(n); const a = await apimoDe(await immo.bienParId(bienId).catch(reste)); return a ? X.numero(a.apimo) : null; };
  const de = (id) => (X.estApimo(id) ? apimo : immo);

  /* La vue d'un lead : la personne est cherchée dans le logiciel où l'on écrira, puis dans l'autre ; connue seulement dans l'autre, elle est créée ici et l'autre fiche est dite. */
  const vueDe = (cible) => {
    const ici = cible === "apimo" ? apimo : immo, la = cible === "apimo" ? immo : apimo, nom = cible === "apimo" ? "Immofacile" : "Apimo"; let autre = null, parEmail = false; const notes = [];
    const chercher = (k) => async (v) => {
      if (k === "contactsParEmail") parEmail = true;
      const l = await ici[k](v); if (l.length || autre || (k === "contactsParTelephone" && parEmail)) return l;
      try { const c = (await la[k](v))[0]; if (c) autre = { logiciel: nom, contact: c }; } catch (e) { notes.push(`recherche dans ${nom} impossible : ${e.message}`); }
      return l;
    };
    return { contactsParEmail: chercher("contactsParEmail"), contactsParTelephone: chercher("contactsParTelephone"), autre: () => autre, notes };
  };

  /* une recherche rend la fiche seule, comme Immofacile ; photos et annonce viennent de bienEtPhotos et de biensCorrespondants */
  const leger = (b) => { if (!b) return b; const { photos, annonce, ...reste } = b; return reste; };

  const crm = {
    ...immo, nom: "immofacile + apimo", deux: true, tousLesBiens: undefined,   // recherche par critères : biensParCriteres, qui réunit les deux
    tester: async () => { const [i, a] = await Promise.all([immo.tester(), apimo.tester()]); return { ok: i.ok && a.ok, agences: [...i.agences, ...a.agences] }; },
    /* un numéro d'Apimo mène à la fiche réunie ; Immofacile muet : la fiche d'Apimo telle quelle */
    bienParId: async (id) => { if (!X.estApimo(id)) return leger(await parId(id, () => immo.bienParId(id))); const a = await apimo.bienParId(id); return a && leger(await presenter(a).catch(() => a)); },
    /* ce que lit le bot : le numéro demandé est toujours celui rendu, un dossier ouvert garde le sien */
    bienEtPhotos: async (id, dossier) => { if (X.estApimo(id)) return apimo.bienEtPhotos(id); const b = await parId(id, () => immo.bienEtPhotos(id, dossier), 2 * 60e3); if (!b) throw Object.assign(new Error("bien introuvable"), { http: 404 }); return b; },
    photosBien: async (id, dossier) => (X.estApimo(id) ? apimo.photosBien(id) : immo.photosBien(id, dossier)),
    biensParReference: async (ref) => (await lesDeux(() => immo.biensParReference(ref), () => apimo.biensParReference(ref), { frais: true })).map(leger),
    biensParCriteres: async (q, o = {}) => (await lesDeux(() => immo.biensParCriteres(q, o), () => apimo.biensParCriteres(q, o))).slice(0, o.max || 2).map(leger),
    biensCorrespondants: async (q = {}, { max = 10, dossier = "", exclure = [] } = {}) => {
      const sans = new Set(exclure.map(String)), P = (await M.lireEtat()).paires || {}, tous = exclure.some((x) => X.estApimo(x)) ? await apimo.tousLesBiens().catch(() => []) : [];
      for (const x of exclure) if (X.estApimo(x)) { const a = tous.find((b) => b.id === Number(x)), i = P[X.brut(x)] || (a && (await relier(a).catch(() => ({}))).immo); if (i) sans.add(String(i)); } else { const n = inverse(P, x); if (n) sans.add(String(X.numero(n))); }
      const [I, A] = await Promise.all([immo.biensCorrespondants(q, { max, dossier, exclure: [...sans].filter((x) => !X.estApimo(x)) }), apimo.biensCorrespondants(q, { max: max + 5, exclure: [...sans] }).catch(() => [])]);
      /* un bien de notre agence n'est plus proposé dès qu'Apimo le dit sous offre, vendu ou retiré */
      const deImmo = (await reunir(I, [])).filter((b) => !sans.has(String(b.id)) && (!b.apimo || (b.statut === "EnCours" && b.transaction === "vente"))), connus = new Set(deImmo.map((b) => b.apimo).filter(Boolean));
      const deApimo = (await Promise.all(A.filter((a) => !connus.has(a.apimo)).slice(0, max).map((a) => presenter(a).catch(() => null)))).filter((b) => b && !sans.has(String(b.id)));
      const out = []; for (let k = 0; out.length < max && (k < deImmo.length || k < deApimo.length); k++) for (const b of [deImmo[k], deApimo[k]]) if (b && out.length < max && !out.some((x) => String(x.id) === String(b.id))) out.push({ ...b, photos: (b.photos || []).slice(0, 10) });
      return out;
    },
    /* sans bien précis : Immofacile d'abord, puis Apimo. Un bien suivi dans Apimo est rendu sous ses deux numéros. */
    contactsParEmail: async (e) => { const l = await immo.contactsParEmail(e); return l.length ? l : apimo.contactsParEmail(e).catch(() => []); },
    contactsParTelephone: async (t) => { const l = await immo.contactsParTelephone(t); return l.length ? l : apimo.contactsParTelephone(t).catch(() => []); },
    contact: (id) => de(id).contact(id),
    suivis: async (id) => { if (!X.estApimo(id)) return immo.suivis(id); const l = await apimo.suivis(id), tous = l.length ? await apimo.tousLesBiens().catch(() => []) : [], P = (await M.lireEtat()).paires || {};
      return (await Promise.all(l.map(async (s) => { const n = X.brut(s.bien), a = tous.find((b) => b.apimo === n), i = P[n] || (a && (await relier(a).catch(() => ({}))).immo); return i ? [{ ...s, bien: String(i) }, s] : [s]; }))).flat(); },
    creerContact: ({ logiciel: l, utilisateur, ...d }) => (l === "apimo" ? apimo.creerContact({ ...d, utilisateur }) : immo.creerContact(d)),
    majContact: (id, p) => de(id).majContact(id, p),
    couleurContact: (id, couleur, o) => (X.estApimo(id) ? apimo.couleurContact(id, couleur, o) : immo.couleurContact(id, couleur)),
    creerRecherche: (id, r) => { if (X.estApimo(id)) return apimo.creerRecherche(id, r); const { portail, provenance, negociateur, ville_id, ...x } = r; return immo.creerRecherche(id, x); },
    majRecherche: (id, rid, r) => de(id).majRecherche(id, rid, r),
    ajouterAction: (id, a) => de(id).ajouterAction(id, a),
    ajouterConsentement: (id, a) => de(id).ajouterConsentement(id, a),
    /* case RGPD et conformité : propres à Immofacile ; chez Apimo, le consentement par canal suffit */
    confirmerRgpd: async (id) => (X.estApimo(id) ? { id, confirme: true, sans_objet: true } : immo.confirmerRgpd(id)),
    lierBien: async (contactId, bienId) => {
      if (X.estApimo(contactId)) {
        const n = await versApimo(bienId); if (n) return apimo.lierBien(contactId, n);
        /* bien d'une autre agence, absent d'Apimo : écrit dans la fiche, sans lien possible */
        const b = await immo.bienParId(bienId).catch(reste); await apimo.noterUneFois(contactId, `Demande aussi le bien ${(b && b.reference) || bienId} (Immofacile)`); return { id: contactId, confirme: true, sans_lien: true };
      }
      if (!X.estApimo(bienId)) return immo.lierBien(contactId, bienId);
      const a = (await apimo.tousLesBiens()).find((b) => b.id === Number(bienId)), p = a ? (await relier(a, { frais: true })).immo : ((await M.lireEtat()).paires || {})[X.brut(bienId)]; if (p) return immo.lierBien(contactId, p);
      throw Object.assign(new Error("ce bien n'existe que dans Apimo : la fiche Immofacile du contact ne peut pas y être reliée"), { permanent: true });
    },
    catalogue: async function* (o) { for await (const lot of immo.catalogue(o)) yield await Promise.all(lot.map((i) => completer(i))); },

    relierBiens,

    /* Où écrire ce lead ? Rend { crm, dos, logiciel, adapter } : la vue pour chercher la personne, le dossier sans la fiche de l'autre logiciel, et le plan complété. */
    pourBien: (bien, dos) => {
      if (!bien) {
        /* bien pas retrouvé cette fois (panne, mail sans référence) : un dossier ouvert dans Apimo y reste, sa fiche n'est pas remplacée par celle d'Immofacile */
        if (!dos || !X.estApimo(dos.contact_id)) return { crm, dos };
        const v = vueDe("apimo"); return { dos, autre: v.autre, notes: v.notes, crm: { ...crm, contactsParEmail: v.contactsParEmail, contactsParTelephone: v.contactsParTelephone } };
      }
      const seulement = X.estApimo(bien.id) ? "apimo" : !bien.apimo && !bien.sans_apimo ? "immofacile" : null, ouvert = dos && dos.contact_id && /^\d+$/.test(String(dos.contact_id)) ? logiciel(dos.contact_id) : null;
      /* fiche ou recherche de l'autre logiciel : pas pour ce bien */
      const garde = (id) => (id && /^\d+$/.test(String(id)) && logiciel(id) !== cible ? null : id);
      const cible = seulement || ouvert || (R.biens_communs === "immofacile" ? "immofacile" : "apimo"), v = vueDe(cible);
      /* Apimo muet quand le bien a été lu : on ne sait pas dans quel logiciel il est. Rien n'est cherché ni créé ; la reprise s'en charge. */
      const inconnu = bien.sans_apimo && !ouvert && R.biens_communs !== "immofacile" ? async () => { throw Object.assign(new Error("Apimo n'a pas répondu pour ce bien"), { temporaire: true }); } : null;
      const contact_id = dos && garde(dos.contact_id), recherche_id = dos && (contact_id === dos.contact_id ? garde(dos.recherche_id) : null);
      const mien = dos && (contact_id !== dos.contact_id || recherche_id !== dos.recherche_id) ? { ...dos, contact_id, recherche_id } : dos;
      return {
        logiciel: cible, dos: mien, autre: v.autre, notes: v.notes,
        /* le propriétaire est connu par sa fiche Immofacile : même fiche, sinon même e-mail, sinon même téléphone */
        estProprietaire: async (c, contact) => {
          if (contact && String(contact.id) === String(bien.proprietaire_id)) return true;
          if (cible !== "apimo" || !(c.email || c.telephone)) return false;
          const p = await immo.contact(bien.proprietaire_id).catch(() => null), neuf = (t) => String(t || "").replace(/\D/g, "").slice(-9), bas = (e) => String(e || "").trim().toLowerCase();
          return !!p && (c.email ? [p.email, ...(p.emails || [])].some((e) => bas(e) === bas(c.email)) : (p.telephones || []).some((t) => neuf(t) === neuf(c.telephone)));
        },
        crm: { ...crm, contactsParEmail: inconnu || v.contactsParEmail, contactsParTelephone: inconnu || v.contactsParTelephone, confirmerRgpd: cible === "apimo" ? undefined : crm.confirmerRgpd },
        /* dossier déjà ouvert dans Apimo : le lien contact-bien est redemandé à chaque passage (sans effet s'il existe), il a pu échouer la première fois */
        adapter: (actions, { negociateur, portail, origine: provenance } = {}) => (cible !== "apimo" ? actions : (mien && mien.contact_id && actions.length && !actions.some((a) => a.op === "lierBien") ? [{ op: "lierBien", bien: bien.id }, ...actions] : actions).map((a) => {
          if (a.op === "creerContact") { const { origine, agence, ...d } = a.donnees; return { ...a, donnees: { ...d, logiciel: "apimo", utilisateur: (bien.utilisateur || {}).id || null } }; }
          if (a.op === "majContact") { const { origine, agence, ...d } = a.donnees; return Object.keys(d).length ? { ...a, donnees: { ...d, ...(d.negociateur ? { utilisateur: (bien.utilisateur || {}).id || null } : {}) } } : null; }
          if (a.op === "creerRecherche") return { ...a, donnees: { ...a.donnees, negociateur, portail, provenance, ville_id: bien.ville_id || null, pays: a.donnees.pays || bien.pays || "FR" } };
          return a;
        }).filter(Boolean)),
      };
    },
    /* même ensemble, avec la partie Immofacile remplacée (catalogue local) */
    surImmofacile: async (fn) => creer({ immo: await fn(immo), apimo, reglages: R, magasin: M, maintenant }),
  };
  return crm;
};

module.exports = { creer };
