/* Adaptateur Apimo API v3 (https://api.apimo.pro), même interface que les autres CRM.
   - Apimo ne sait chercher ni un bien par référence ni un contact par e-mail, et limite les appels par jour. L'application garde donc une copie des
     biens et, pour les contacts, seulement l'empreinte de leurs e-mails et téléphones ; elle ne relit que ce qui a changé (« timestamp »).
   - Apimo crée un nouveau contact à chaque appel, sans vérifier les doublons : la recherche et la création se font sous un même verrou,
     juste après une relecture des derniers contacts.
   - Apimo répond parfois 200 avec un refus dans le corps, et « null » pour un contact absent : le corps est toujours lu.
   - Une écriture sans réponse n'est jamais rejouée. « lectureSeule » bloque toute écriture avant le réseau (mode ombre).
   Secret : « apimo » = numéro de fournisseur:jeton. Réglages : cfg.apimo (voir docs, « Apimo »). Copie : cfg.magasin (tables/apimo.js), en mémoire sinon. */
"use strict";
const X = require("./apimo-bien");
const { typeBien } = require("../valeurs");
const { cle } = require("../texte");
const { resoudreContact, completer, recent, PRENOM_MANQUANT, NOM_MANQUANT, emailTelephone, emailIndisponible } = require("../contact");

/* change dès que la conversion d'un bien change : la copie est alors entièrement relue */
const VERSION = 1;
const HEURE = 3600e3, JOUR = 24 * HEURE;
/* une relecture reprend deux minutes avant la dernière modification vue : rien n'est manqué entre deux lectures (secondes) */
const REPRISE = 120;
const sha = (t) => require("crypto").createHash("sha256").update(t).digest("base64url").slice(0, 27);
const neuf = (t) => String(t || "").replace(/\D/g, "").slice(-9);
const courriel = (e) => String(e || "").trim().toLowerCase();
const cleEmail = (e) => (/^\S+@\S+$/.test(courriel(e)) ? sha("e:" + courriel(e)) : null);
const cleTel = (t) => { const x = neuf(t); return x.length === 9 && !/^(\d)\1+$/.test(x) ? sha("t:" + x) : null; };
const clesContact = (c) => [...new Set([cleEmail(c.email), cleEmail(c.spouse_email), cleTel(c.phone), cleTel(c.mobile), cleTel(c.spouse_mobile)].filter(Boolean))];
const mots = (s) => cle(s).split(/[^a-z0-9]+/).filter(Boolean).sort().join(" ");
const TYPES_DEMANDE = { appartement: [1], maison: [2], terrain: [3], local: [4, 7, 9], immeuble: [6], parking: [5], garage: [5], bureau: [7] };

/* Copie en mémoire (essais, rejeu) ; la vraie est dans tables/apimo.js. Même interface. */
const magasinMemoire = () => {
  let etat = {}; const B = new Map(), C = new Map(), files = new Map();
  return {
    lireEtat: async () => ({ ...etat }), ecrireEtat: async (p) => { etat = { ...etat, ...p }; },
    /* compte un appel ; faux si le plafond du jour est atteint */
    compter: async (jour, plafond) => { if (etat.jour !== jour) etat = { ...etat, jour, appels: 0 }; if (etat.appels >= plafond) return false; etat.appels++; return true; },
    biens: async () => [...B.values()], poserBiens: async (l, { complet } = {}) => { if (complet) B.clear(); for (const b of l) B.set(b.id, b); },
    contacts: async (k) => [...C.values()].filter((c) => c.cles.includes(k)).map(({ numero, agence, cree_le }) => ({ numero, agence, cree_le })),
    contactParNumero: async (n) => { const c = C.get(Number(n)); return c ? { numero: c.numero, agence: c.agence, cree_le: c.cree_le } : null; },
    poserContacts: async (l) => { for (const c of l) C.set(c.numero, c); },
    sous: async (k, fn) => { const avant = files.get(k) || Promise.resolve(); const p = avant.catch(() => {}).then(fn); files.set(k, p); try { return await p; } finally { if (files.get(k) === p) files.delete(k); } },
  };
};

/* Apimo ↔ équipe : la même personne = même adresse, sinon même nom. Une personne active passe avant une ancienne, un négociateur avant une autre ligne. */
const personneDe = (u, personnes = [], alias = {}) => {
  if (!u) return null;
  const force = alias[String(u.id)]; if (force) return personnes.find((p) => String(p.id) === String(force)) || null;
  const nego = (l) => (l.length > 1 && l.some((p) => p.role === "negociateur") ? l.filter((p) => p.role === "negociateur") : l);
  const actifs = personnes.filter((p) => p.actif !== false), mail = courriel(u.email), nom = mots(u.nom);
  const parMail = (l) => (mail ? nego(l.filter((p) => courriel(p.email) === mail)) : []), parNom = (l) => (nom ? nego(l.filter((p) => mots(p.nom) === nom)) : []);
  const seul = (l) => (new Set(l.map((p) => String(p.id))).size === 1 ? l[0] : null);
  return parMail(actifs)[0] || seul(parNom(actifs)) || parMail(personnes)[0] || seul(parNom(personnes)) || null;
};

const creer = (cfg = {}) => {
  const A = cfg.apimo || {}, M = cfg.magasin || magasinMemoire(), f = cfg.fetch || fetch, maintenant = cfg.maintenant || Date.now;
  const attendre = cfg.attendre || ((ms) => new Promise((ok) => setTimeout(ok, ms)));
  const agences = A.agences || {}, numeros = Object.keys(agences).map(Number), principale = Number(A.agence_contacts || numeros[0]);
  const part = +A.part_jour || 450, personnes = A.personnes || [], alias = A.negociateurs || {}, canaux = A.consentement_canaux || [1];
  const paris = (d) => X.heureParis(d);
  let entete = null, connexions = (A.connexions || []).map(String);
  const jeton = async () => {
    if (entete) return entete;
    const s = await cfg.secret("apimo");
    if (!/^\s*\d+:\S+\s*$/.test(String(s || ""))) throw Object.assign(new Error("identifiants Apimo absents (coffre : apimo, « fournisseur:jeton »)"), { permanent: true });
    connexions = [...connexions, String(s).trim().split(":")[0]];
    return (entete = "Basic " + Buffer.from(String(s).trim()).toString("base64"));
  };

  const appel = async (methode, chemin, { params = {}, corps, fond = false, delai } = {}) => {
    const lecture = methode === "GET", nom = `Apimo ${methode} ${chemin.replace(/\d+(_\d+)*/g, "{id}")}`;
    if (!lecture && cfg.lectureSeule) throw Object.assign(new Error(`écriture bloquée (mode ombre) : ${nom}`), { permanent: true, ombre: true });
    const auth = await jeton(), q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) for (const x of [].concat(v)) q.append(k, String(x));
    const inconnu = (cause) => Object.assign(new Error(`${nom} : résultat d'écriture inconnu, vérifier avant reprise`), { cause, ambiguous: true, permanent: true });
    for (let essai = 1; ; essai++) {
      /* les relectures de fond s'arrêtent avant la fin de la part du jour : il reste toujours des appels pour traiter un lead */
      if (!(await M.compter(paris(maintenant()).slice(0, 10), fond ? Math.floor(part * 0.7) : part))) throw Object.assign(new Error(`${nom} : nombre d'appels du jour atteint`), { quota: true, temporaire: true });
      const ctrl = new AbortController(), to = setTimeout(() => ctrl.abort(), delai || cfg.delai_ms || 15000);
      let r, tx;
      try {
        r = await f(`https://api.apimo.pro${chemin}${q.size ? "?" + q : ""}`, { method: methode, signal: ctrl.signal, headers: { Authorization: auth, Accept: "application/json", ...(corps ? { "Content-Type": "application/json" } : {}) }, ...(corps ? { body: JSON.stringify(corps) } : {}) });
        tx = await r.text();
      } catch (e) {
        if (!lecture) throw inconnu(e);
        if (essai < 2) { await attendre(1000); continue; }
        throw Object.assign(new Error(`${nom} : pas de réponse`), { cause: e, temporaire: true });
      } finally { clearTimeout(to); }
      if (r.status >= 500) { if (!lecture) throw inconnu(); if (essai < 2) { await attendre(1000); continue; } }
      let j, lisible = true; try { j = JSON.parse(tx); } catch (e) { lisible = false; }
      const refus = j && !Array.isArray(j) && j.detail && (j.status || j.title);
      if (r.ok && lisible && !refus) return j;
      if (r.ok && !lisible && !lecture) throw inconnu();
      const http = r.ok ? Number(refus && j.status) || 0 : r.status;
      /* le détail d'un refus peut reprendre une valeur envoyée (e-mail, téléphone) : seuls le statut et les noms de champs sont gardés */
      const champs = [...new Set(String(refus ? JSON.stringify(j) : "").match(/\b(contact|user|lastname|firstname|company|email|phone|mobile|country|locations?|types?|category|price|area|rooms|date|properties|consents|language|referral|scope)\b/g) || [])];
      throw Object.assign(new Error(`${nom} → ${!lisible ? "réponse illisible" : r.ok ? "refusé" : "HTTP " + r.status}${champs.length ? " (" + champs.join(", ") + ")" : ""}`),
        { http, permanent: !lecture || (http >= 400 && http < 500 && http !== 429), ...(http === 429 ? { temporaire: true, permanent: false } : {}) });
    }
  };
  /* Liste entière ou erreur, jamais une liste partielle. Apimo trie par date de modification, mélange d'une page à l'autre les éléments de même date et déplace à la
     fin ce qui est modifié pendant la lecture : avancer par position en saute. La page suivante reprend donc à la dernière date vue, comprise.
     Les autres listes (équipe, actions) tiennent en une page ; au-delà, les pages se chevauchent un peu. */
  const PAR_DATE = ["properties", "contacts", "requests"];
  const liste = async (chemin, champ, params, limite, o) => {
    const vus = new Map(); let horodatage = 0, annonce = null, depuis = Number(params.timestamp) || 0;
    for (let debut = 0; ;) {
      const j = await appel("GET", chemin, { ...o, params: { ...params, ...(depuis ? { timestamp: depuis } : {}), limit: limite, offset: debut } }), l = j && j[champ], total = Number(j && j.total_items);
      if (!Array.isArray(l) || !Number.isInteger(total)) throw Object.assign(new Error(`Apimo ${champ} : liste illisible`), { temporaire: true });
      annonce ??= total;
      for (const x of l) if (x && x.id != null) vus.set(Number(x.id), x);
      const date = Number(j.timestamp) || 0, fin = debut + l.length; horodatage = Math.max(horodatage, date);
      if (fin >= total && vus.size >= annonce) return { elements: [...vus.values()], horodatage };
      if (fin >= total || !l.length) throw Object.assign(new Error(`Apimo ${champ} : liste incomplète (${vus.size} sur ${annonce})`), { temporaire: true });
      if (PAR_DATE.includes(champ) && date > depuis) { depuis = date; debut = 0; } else debut = Math.max(debut + 1, fin - Math.min(20, Math.floor(limite / 10)));
    }
  };

  /* une copie de moins d'un jour sert encore quand Apimo ne répond pas, ou quand la part du jour est atteinte ; un échec récent n'est pas retenté tout de suite */
  const avecSecours = async (nom, rafraichir, encoreBonne) => {
    const k = nom + "_echec_le", e = await M.lireEtat();
    try {
      if (e[k] && maintenant() - e[k] < 2 * 60e3) throw Object.assign(new Error("Apimo ne répond pas (dernier essai il y a moins de 2 minutes)"), { temporaire: true, recent: true });
      await rafraichir();
      if (e[k]) await M.ecrireEtat({ [k]: null });
    } catch (x) {
      if (!x.recent && !x.quota) await M.ecrireEtat({ [k]: maintenant() });
      if (!encoreBonne(await M.lireEtat())) throw x;
    }
  };

  /* ── Copie des biens ── */
  const perimetre = JSON.stringify([VERSION, agences]);
  const biensAJour = (e, age) => e.perimetre === perimetre && e.biens_le && maintenant() - e.biens_le < age;
  const rafraichirBiens = async (age) => {
    if (biensAJour(await M.lireEtat(), age)) return;
    await M.sous("apimo:biens", async () => {
      const e = await M.lireEtat(), t = maintenant(); if (biensAJour(e, age)) return;   // un autre traitement vient de le faire
      const complet = e.perimetre !== perimetre || !e.biens_ts || !(t - e.biens_complet_le < JOUR);
      /* toutes les étapes (sans « step », Apimo ne rend que les biens en cours) ; partners : les portails où le bien est publié */
      const r = await liste(`/agencies/${numeros.join("_")}/properties`, "properties", { "step[]": [1, 2, 3, 4], with: "partners", ...(complet ? {} : { timestamp: e.biens_ts - REPRISE }) }, 1000, { fond: !!e.biens_le, delai: 60000 });
      if (complet && !r.elements.length) throw Object.assign(new Error("Apimo ne rend aucun bien : la copie est gardée"), { temporaire: true });
      await M.poserBiens(r.elements.filter((p) => numeros.includes(Number(p.agency))).map((p) => X.convertir(p, { agences, connexions })), { complet });
      await M.ecrireEtat({ perimetre, biens_ts: r.horodatage || e.biens_ts, biens_le: t, ...(complet ? { biens_complet_le: t } : {}) });
    });
  };
  const lesBiens = async (age = 15 * 60e3) => {
    if (!biensAJour(await M.lireEtat(), age)) await avecSecours("biens", () => rafraichirBiens(age), (e) => biensAJour(e, JOUR));
    return (await M.biens()).filter((b) => !b.supprime).map(affecter);
  };
  const affecter = (b) => { const p = personneDe(b.utilisateur, personnes, alias); return { ...b, negociateur_id: p ? p.id : null, ...(p || !b.utilisateur ? {} : { negociateur_inconnu: b.utilisateur.nom || String(b.utilisateur.id) }) }; };
  const unBien = async (id, age) => (X.estApimo(id) ? (await lesBiens(age)).find((b) => b.id === Number(id)) || null : null);
  const absent = () => Object.assign(new Error("bien introuvable dans Apimo"), { http: 404 });

  /* ── Équipe d'Apimo (une fois par jour) ── */
  const utilisateurs = async () => {
    const e = await M.lireEtat();
    if (e.utilisateurs && maintenant() - e.utilisateurs_le < JOUR) return e.utilisateurs;
    try {
      const out = [];
      for (const a of numeros) for (const u of (await liste(`/agencies/${a}/users`, "users", {}, 1000)).elements) out.push({ id: Number(u.id), agence: a, nom: [u.firstname, u.lastname].filter(Boolean).join(" "), email: u.email || null, actif: u.active !== false && u.active !== 0 });
      await M.ecrireEtat({ utilisateurs: out, utilisateurs_le: maintenant() });
      return out;
    } catch (x) { if (e.utilisateurs) return e.utilisateurs; throw x; }
  };
  /* négociateur de l'équipe → utilisateur actif d'Apimo, dans l'agence de la fiche si possible */
  const utilisateurDe = async (personne, agence, secours) => {
    const l = (await utilisateurs()).filter((u) => u.actif), pour = (u) => { const p = personneDe(u, personnes, alias); return !!p && String(p.id) === String(personne); };
    const m = personne == null ? [] : l.filter(pour), u = m.find((x) => x.agence === agence) || m[0] || l.find((x) => x.id === Number(secours)) || l.find((x) => x.id === Number(A.utilisateur_defaut));
    if (!u) throw Object.assign(new Error("aucun utilisateur actif d'Apimo pour ce négociateur : à relier dans les réglages"), { permanent: true });
    return u.id;
  };

  /* ── Contacts ── */
  const rafraichirContacts = async (age, seules = numeros) => {
    const vieilles = (e) => seules.filter((a) => { const c = (e.contacts || {})[a]; return !c || !(maintenant() - c.le < age); });
    if (!vieilles(await M.lireEtat()).length) return;
    await M.sous("apimo:contacts", async () => {
      for (const a of vieilles(await M.lireEtat())) {
        const c = ((await M.lireEtat()).contacts || {})[a], t = maintenant();
        const r = await liste(`/agencies/${a}/contacts`, "contacts", c && c.ts ? { timestamp: c.ts - REPRISE } : {}, 10000, { fond: age > 0 && !!c, delai: c ? 30000 : 90000 });
        await M.poserContacts(r.elements.map((x) => ({ numero: Number(x.id), agence: a, cree_le: X.instant(x.created_at), cles: clesContact(x) })));
        await M.ecrireEtat({ contacts: { ...(await M.lireEtat()).contacts, [a]: { ts: r.horodatage || (c && c.ts) || 0, le: t } } });
      }
    });
  };
  const versContact = async (c) => {
    const tel = [c.mobile, c.phone, c.spouse_mobile].filter(Boolean), etat = (c.subscriptions || []).filter((s) => s && canaux.includes(Number(s.type)));
    const refus = etat.some((s) => Number(s.optout) === 1), oui = !refus && canaux.every((k) => etat.some((s) => Number(s.type) === k && Number(s.optout) === 0)), s = etat[0];
    const u = (await utilisateurs().catch(() => [])).find((x) => x.id === Number(c.user)), p = personneDe(u, personnes, alias);
    /* sans e-mail : même adresse de repère que les fiches Immofacile créées par téléphone, pour que la même règle s'applique */
    const repere = !c.email && tel.some((t) => neuf(t).length === 9) ? emailTelephone(tel.find((t) => neuf(t).length === 9), "apimo") : null;
    return { id: X.numero(c.id), apimo: Number(c.id), agence_apimo: Number(c.agency), utilisateur: Number(c.user) || null, email: c.email || repere, emails: [c.email, c.spouse_email].filter(Boolean), telephone: c.phone || null, mobile: c.mobile || null,
      telephones: tel.map((t) => String(t).replace(/[^\d+]/g, "")), prenom: c.firstname || null, nom: c.lastname || c.name || null, cree_le: X.instant(c.created_at), agence: agences[String(c.agency)] ?? null, negociateur: p ? p.id : null,
      consentement: oui, rgpd: null, rgpd_consent: null, conformite: refus ? 2 : null, origine: null, groupes: [], projets: [],
      consentement_detail: oui ? { raison: (s && s.source) || null, date: X.instant(s && s.updated_at), hors_horaires: null, preuves: 0 } : null };
  };
  const brutContact = async (id) => {
    if (!X.estApimo(id)) return null;
    const n = X.brut(id), su = await M.contactParNumero(n);
    for (const a of su ? [su.agence] : numeros) { const c = await appel("GET", `/agencies/${a}/contacts/${n}`); if (c && Number(c.id) === n) return { ...c, agency: c.agency || a }; }
    return null;
  };
  const lireContact = async (id) => { const c = await brutContact(id); return c ? versContact(c) : null; };
  const contactsPrets = (age) => avecSecours("contacts", () => rafraichirContacts(age), (e) => numeros.every((a) => e.contacts && e.contacts[a] && maintenant() - e.contacts[a].le < JOUR));
  /* Du plus récent au plus ancien ; le premier est relu et vérifié (la copie peut dater), les autres sont seulement comptés. */
  const parCle = async (k) => {
    if (!k) return [];
    await contactsPrets(6 * HEURE);
    const l = (await M.contacts(k)).sort((a, b) => String(b.cree_le || "").localeCompare(String(a.cree_le || "")) || b.numero - a.numero);
    while (l.length) {
      const c = await brutContact(X.numero(l[0].numero));
      const reste = l.splice(0, 1)[0];
      if (c && clesContact(c).includes(k)) return [await versContact(c), ...l.map((x) => ({ id: X.numero(x.numero), cree_le: x.cree_le }))];
      await M.poserContacts([{ ...reste, cles: c ? clesContact(c) : [] }]);
    }
    return [];
  };
  const contactsParEmail = (e) => parCle(cleEmail(e)), contactsParTelephone = (t) => parCle(cleTel(t));

  /* ── Écritures ── */
  const PRIS = { email: (a, b) => courriel(a) === courriel(b), phone: (a, b) => neuf(a) === neuf(b), mobile: (a, b) => neuf(a) === neuf(b), user: (a, b) => Number(a) === Number(b), firstname: (a, b) => cle(a) === cle(b), lastname: (a, b) => cle(a) === cle(b) };
  /* relu après écriture : ce qu'Apimo n'a pas pris est dit */
  const nonPris = async (id, corps) => {
    try { const c = await brutContact(id); return c ? Object.keys(corps).filter((k) => PRIS[k] && !PRIS[k](c[k], corps[k])) : ["relecture impossible : contact absent"]; }
    catch (e) { return ["relecture impossible : " + e.message]; }
  };
  /* écriture sans réponse : on regarde si elle est passée avant de la déclarer inconnue ; jamais refaite */
  const incertaine = async (ecrire, verifier) => { try { return await ecrire(); } catch (e) { if (!e.ambiguous) throw e; const v = await verifier().catch(() => null); if (v) return v; throw e; } };
  const contactOuErreur = async (id) => { const c = await brutContact(id); if (!c) throw Object.assign(new Error("contact introuvable dans Apimo"), { http: 404, permanent: true }); return c; };
  const chemin = (c, suite) => `/agencies/${Number(c.agency)}${suite}`;
  const recopier = async (id, c) => M.poserContacts([{ numero: Number(id), agence: Number(c.agency), cree_le: c.cree_le || X.instant(c.created_at), cles: clesContact(c) }]);

  const majContact = async (id, p) => {
    const c = await contactOuErreur(id), corps = {}, manque = [];
    for (const [k, v] of [["email", p.email], ["firstname", p.prenom], ["lastname", p.nom], ["mobile", p.mobile], ["phone", p.telephone]]) if (v && !PRIS[k](c[k], v)) corps[k] = v;
    if (p.negociateur) {
      /* sans compte à son nom : l'utilisateur du bien dans Apimo ; à défaut le contact garde le sien, c'est dit, et rien n'est à reprendre (une reprise n'y changerait rien) */
      const u = await utilisateurDe(p.negociateur, Number(c.agency), p.utilisateur).catch((e) => { if (!e.permanent) throw e; return null; });
      if (!u) manque.push("négociateur sans compte Apimo"); else if (u !== Number(c.user)) corps.user = u;
    }
    if (Object.keys(corps).length) {
      await appel("PUT", chemin(c, `/contacts/${Number(c.id)}`), { corps });
      await recopier(c.id, { ...c, ...corps });
      manque.push(...await nonPris(id, corps));
    }
    if ("email" in corps && manque.some((k) => k === "email" || k.startsWith("relecture"))) throw new Error("e-mail réel non confirmé après remplacement de l'adresse provisoire");
    if (p.negociateur && manque.some((k) => k === "user" || k.startsWith("relecture"))) throw new Error("réaffectation du contact CRM non confirmée par relecture : " + manque.join(", "));
    return { id, ...(manque.length ? { non_pris: manque } : {}) };
  };
  const creerContact = async (d) => {
    const k = cleEmail(d.email) || cleTel(d.telephone);
    if (!k) throw Object.assign(new Error("contact impossible : ni e-mail ni téléphone"), { permanent: true });
    return M.sous("apimo:contact:" + k, async () => {
      /* dernier contrôle avant de créer : quelqu'un a pu saisir la personne dans Apimo depuis la dernière lecture */
      await rafraichirContacts(0, [principale]);
      const rc = await resoudreContact({ email: d.email, telephone: d.telephone }, moi);
      if (rc.action === "impossible") throw Object.assign(new Error("recherche du contact Apimo indisponible : rien n'est créé"), { temporaire: true });
      if (rc.contact) {
        const p = completer(rc.contact, d); if (d.negociateur && String(rc.contact.negociateur || "") !== String(d.negociateur)) Object.assign(p, { negociateur: d.negociateur, utilisateur: d.utilisateur });
        const r = await majContact(rc.contact.id, p);
        return { ...r, id: rc.contact.id, deja: true };
      }
      const user = await utilisateurDe(d.negociateur, principale, d.utilisateur), mobile = /^\+33[67]\d{8}$/.test(d.telephone || "");
      const corps = { user, category: 1, firstname: d.prenom || PRENOM_MANQUANT, lastname: d.nom || NOM_MANQUANT, ...(d.email ? { email: d.email } : {}), ...(d.telephone ? { [mobile ? "mobile" : "phone"]: d.telephone } : {}), language: [A.langue || "fr"] };
      const debut = X.instant(paris(maintenant() - 5 * 60e3));
      const r = await incertaine(() => appel("POST", `/agencies/${principale}/contacts`, { corps }), async () => {
        await rafraichirContacts(0, [principale]);
        const n = recent((await M.contacts(k)).filter((x) => String(x.cree_le || "") >= debut).map((x) => ({ ...x, id: x.numero }))); return n ? { id: n.numero } : null;
      });
      const n = Number(r && r.id); if (!n) throw new Error("Apimo : création sans identifiant de contact confirmé");
      await recopier(n, { ...corps, agency: principale, cree_le: new Date(maintenant()).toISOString() });
      const id = X.numero(n), non_pris = await nonPris(id, corps), douteux = (c) => non_pris.some((x) => x === c || x.startsWith("relecture"));
      return { id, ...(non_pris.length ? { non_pris } : {}), ...(!d.email && (douteux("phone") || douteux("mobile")) ? { identite_confirmee: false } : {}), ...(douteux("user") ? { affectation_confirmee: false } : {}) };
    });
  };

  const actions = async (c) => (await liste(chemin(c, `/contacts/${Number(c.id)}/actions`), "actions", {}, 500)).elements;
  const biensDes = (l) => { const vus = new Map(); for (const a of l) for (const p of a.properties || []) { const id = Number(p && p.id != null ? p.id : p); if (id && !vus.has(id)) vus.set(id, X.instant(a.created_at)); } return [...vus].map(([id, cree_le]) => ({ bien: String(X.numero(id)), cree_le })); };
  /* Une action chez Apimo : un appel, un message, une visite… Les rendez-vous de l'agenda ne sont jamais créés d'ici (calendar_is : non). */
  const poserAction = async (c, a) => {
    const t = paris(a.date && new Date(a.date).getTime() < maintenant() ? a.date : maintenant()), user = await utilisateurDe(a.negociateur, Number(c.agency), c.user);
    return appel("POST", chemin(c, "/actions"), { corps: { type: a.type, method: a.methode || 2, user, contact: Number(c.id), date: t.slice(0, 10), time_start: t.slice(11, 16), subject: String(a.objet || "").slice(0, 255), ...(a.texte ? { content: String(a.texte).slice(0, 4000) } : {}), ...(a.biens ? { properties: a.biens } : {}), calendar_is: false } });
  };
  const corpsDemande = (r) => {
    const o = {}, types = TYPES_DEMANDE[r.type], ville = String(r.localisation || "").replace(/\b\d{5}\b/g, "").replace(/[(),]/g, " ").trim();
    if (r.transaction) o.category = r.transaction === "location" ? 2 : 1;
    if (types) o.types = types;
    o.country = /^[A-Z]{2}$/.test(r.pays || "") ? r.pays : "FR";
    if (r.ville_id) o.locations = [Number(r.ville_id)]; else if (ville) o.locations = [{ city: ville }];
    if (+r.budget_max > 0) o.price = { max: +r.budget_max, currency: "EUR" };
    if (+r.surface_min > 0) o.area = { min: +r.surface_min };
    if (+r.pieces_min > 0) { o.rooms = +r.pieces_min; o.rooms_operator = 2; }
    return o;
  };
  /* Recherche créée mais réponse perdue : retrouvée parmi les recherches modifiées depuis (même contact, même première ligne du commentaire). Si Apimo
     ne permet pas de la relire, le doute est noté ; la reprise le lève avant d'écrire, elle ne crée jamais une deuxième recherche à l'aveugle. */
  const douter = (k, v) => M.sous("apimo:doute", async () => {
    const n = Object.fromEntries(Object.entries((await M.lireEtat()).en_doute || {}).filter(([x, le]) => x !== k && maintenant() - le < 60 * JOUR)); if (v) n[k] = v;
    await M.ecrireEtat({ en_doute: n });
  });
  const uneRecherche = (contactId, r, creer) => M.sous(`apimo:recherche:${contactId}`, async () => {
    const marque = String(r.libelle || r.comment || "").split("\n")[0], k = sha(`r:${contactId}:${marque}`), t = maintenant();
    const retrouver = async (depuis) => {
      const c = await contactOuErreur(contactId), l = (await liste(chemin(c, "/requests"), "requests", { timestamp: Math.floor(depuis / 1000) - 5 * 60 }, 1000)).elements;
      const x = l.filter((d) => Number(d.contact) === Number(c.id) && String(d.comment || "").split(/\r?\n|<br\s*\/?>/i).some((x) => cle(x) === cle(marque))).sort((a, b) => a.id - b.id)[0];
      return x ? { id: X.numero(x.id), deja: true } : null;
    };
    const doute = ((await M.lireEtat()).en_doute || {})[k];
    if (doute) { const v = await retrouver(doute); await douter(k, null); if (v) return v; }
    try { return await creer(); } catch (e) {
      if (!e.ambiguous) throw e;
      await douter(k, t); const v = await retrouver(t).catch(() => null); if (!v) throw e;
      await douter(k, null); return v;
    }
  });
  const demande = async (c, id) => { if (!X.estApimo(id)) return null; const j = await appel("GET", chemin(c, `/requests/${X.brut(id)}`)), x = j && (j.requests || [])[0]; return x && Number(x.id) === X.brut(id) && Number(x.contact) === Number(c.id) ? x : null; };
  /* sans « country », Apimo remet le pays de l'agence : il est toujours renvoyé */
  const majDemande = async (contactId, id, corps) => {
    const c = await contactOuErreur(contactId), x = await demande(c, id);
    if (!x) throw Object.assign(new Error("recherche introuvable dans Apimo pour ce contact"), { http: 404, permanent: true });
    await appel("PUT", chemin(c, `/requests/${Number(x.id)}`), { corps: { country: x.country || "FR", ...corps } });
    return { id };
  };

  /* mêmes règles que chez Immofacile : en vente, publié, avec photo, et au moins un critère */
  const biensCorrespondants = async (q = {}, { max = 10, exclure = [] } = {}) => {
    const z = q.lieu ? require("./immofacile").zonesDe(q.lieu) : null, type = TYPES_DEMANDE[typeBien(q.type) || q.type] ? typeBien(q.type) || q.type : null, sans = new Set(exclure.map(String));
    if (!(z && z.termes.length) && !type && !(+q.prix_max > 0) && !(+q.prix_min > 0) && !(+q.pieces_min > 0) && !(+q.surface_min > 0)) return [];
    const lieu = (b) => (z.prefixes ? z.prefixes.some((p) => String(b.code_postal || "").startsWith(p)) : z.termes.some((t) => cle(`${b.code_postal || ""} ${b.ville || ""} ${b.pays === "MU" ? "ile maurice" : ""}`).includes(cle(t))));
    return (await lesBiens()).filter((b) => b.statut === "EnCours" && b.transaction === "vente" && b.diffuse && b.photos.length && !sans.has(String(b.id)) && (!z || lieu(b)) && (!type || b.type === type)
      && (!(+q.prix_max > 0) || (b.prix && b.prix <= +q.prix_max)) && (!(+q.prix_min > 0) || (b.prix && b.prix >= +q.prix_min)) && (!(+q.pieces_min > 0) || b.pieces >= +q.pieces_min) && (!(+q.surface_min > 0) || b.surface >= +q.surface_min))
      .sort((a, b) => String(b.maj_le || "").localeCompare(String(a.maj_le || ""))).slice(0, max).map((b) => ({ ...b, photos: b.photos.slice(0, 10) }));
  };

  const moi = {
    nom: "apimo", lectureSeule: !!cfg.lectureSeule,
    tester: async () => { const l = await utilisateurs(); return { ok: true, agences: numeros.map((a) => ({ id: a, nom: `Apimo ${a}`, utilisateurs: l.filter((u) => u.agence === a && u.actif).length })) }; },
    tousLesBiens: lesBiens,
    bienParId: (id) => unBien(id), photosBien: async (id) => ((await unBien(id)) || { photos: [] }).photos,
    /* ce que lit le bot : relu si la dernière lecture a plus de deux minutes (un appel relit tous les biens modifiés) */
    bienEtPhotos: async (id) => { const b = await unBien(id, 2 * 60e3); if (!b) throw absent(); return b; },
    biensParReference: async (ref) => { const k = String(ref).trim().toLowerCase(); return (await lesBiens()).filter((b) => b.references.some((x) => x.toLowerCase() === k)).slice(0, 5); },
    biensParCriteres: async (q, o) => require("./memoire").creer({ biens: await lesBiens() }).biensParCriteres(q, o),
    biensCorrespondants, contactsParEmail, contactsParTelephone, contact: lireContact,
    suivis: async (id) => { const c = await brutContact(id); return c ? biensDes(await actions(c)) : []; },
    capacites: ["contact", "suivi", "projet", "commentaire", "action", "consentement"],
    creerContact, majContact,
    /* suivi d'un bien : une action « message » qui relie le contact et le bien, une seule fois */
    lierBien: async (contactId, bienId) => {
      if (!X.estApimo(bienId)) throw Object.assign(new Error("ce bien n'est pas dans Apimo : liaison impossible"), { permanent: true });
      return M.sous(`apimo:lien:${contactId}:${bienId}`, async () => {
        const c = await contactOuErreur(contactId), lie = async () => (biensDes(await actions(c)).some((s) => s.bien === String(bienId)) ? { id: contactId, confirme: true } : null);
        if (await lie()) return { id: contactId, deja: true, confirme: true };
        const b = await unBien(bienId); if (!b) throw absent();
        await incertaine(() => poserAction(c, { type: +A.action_lien || 10, negociateur: b.negociateur_id, objet: `Demande reçue sur le bien ${b.reference}`, biens: [X.brut(bienId)] }), lie);
        const ok = await lie(); if (!ok) throw new Error("liaison du contact au bien non confirmée par relecture Apimo");
        return ok;
      });
    },
    ajouterAction: async (contactId, a) => {
      const c = await contactOuErreur(contactId), texte = String(a.texte || "");
      const objet = texte.split("\n")[0].slice(0, 255), debut = X.instant(paris(maintenant() - 5 * 60e3));
      const r = await incertaine(() => poserAction(c, { type: +(A.actions || {})[a.action_id] || +A.action_defaut || 10, methode: /^whatsapp/i.test(texte) ? 5 : 2, negociateur: a.negociateur, date: a.date, objet, texte }),
        async () => (await actions(c)).find((x) => x.subject === objet && String(X.instant(x.created_at) || "") >= debut) || null);
      return { id: r && r.id ? X.numero(r.id) : null };
    },
    /* une ligne dans l'historique du contact, écrite une seule fois */
    noterUneFois: async (contactId, objet) => M.sous(`apimo:note:${contactId}`, async () => {
      const c = await contactOuErreur(contactId); if ((await actions(c)).some((a) => a.subject === objet)) return { id: contactId, deja: true };
      await poserAction(c, { type: +A.action_defaut || 10, objet }); return { id: contactId };
    }),
    creerRecherche: async (contactId, r) => uneRecherche(contactId, r, async () => {
      const c = await contactOuErreur(contactId), base = corpsDemande(r), commentaire = [r.libelle, r.comment].filter(Boolean).join("\n");
      /* aucun envoi automatique de biens par Apimo au prospect : « auto » (rapprochement automatique) et l'abonnement aux envois sont coupés, comme l'alerte e-mail d'Immofacile */
      const corps = { contact: Number(c.id), user: await utilisateurDe(r.negociateur, Number(c.agency), c.user), active: true, auto: false, emailing: { subscription: 1 }, referral: +A.origine || 6, ...base, ...(commentaire ? { comment: commentaire } : {}) };
      const S = A.sous_origines || {}, sr = S[r.provenance] || S[r.portail]; if (sr) corps.subreferral = Number(sr);
      let out;
      try { out = await appel("POST", chemin(c, "/requests"), { corps }); }
      catch (e) {
        /* commune inconnue d'Apimo : la recherche est créée sans secteur, dit dans le commentaire */
        if (!corps.locations || ![400, 422].includes(e.http)) throw e;
        const { locations, ...reste } = corps; out = await appel("POST", chemin(c, "/requests"), { corps: { ...reste, comment: [`Secteur demandé : ${r.localisation}`, commentaire].filter(Boolean).join("\n") } });
      }
      return { id: out && out.id ? X.numero(out.id) : null };
    }),
    majRecherche: async (contactId, id, r) => {
      const corps = { ...(r.comment != null ? { comment: String(r.comment) } : {}), ...(r.criteres ? corpsDemande(r.criteres) : {}) };
      return Object.keys(corps).length ? majDemande(contactId, id, corps) : { id };
    },
    /* Apimo n'a pas de couleur de contact : la température va dans le classement de sa recherche (1 très actif, 3 normal, 5 très peu actif) */
    couleurContact: async (contactId, couleur, { recherche, niveau } = {}) => {
      const rang = (A.classement || { HOT: 1, WARM: 3, COLD: 5 })[niveau];
      if (!rang) return { id: contactId, sans_effet: "température inconnue" };
      if (!X.estApimo(recherche)) throw Object.assign(new Error("aucune recherche Apimo pour ce contact : température non écrite"), { permanent: true });
      await majDemande(contactId, recherche, { ranking: rang }); return { id: contactId };
    },
    /* Consentement par canal (téléphone par défaut). Un refus déjà noté dans Apimo n'est jamais remplacé. La preuve (le mail) reste dans l'application : Apimo n'accepte pas de pièce. */
    ajouterConsentement: async (contactId, a) => {
      const c = await contactOuErreur(contactId), avant = await versContact(c);
      if (avant.conformite === 2) throw Object.assign(new Error("ce contact a refusé d'être contacté (Apimo) : vérification manuelle requise"), { permanent: true });
      const recu = paris(Math.min(new Date(a.date).getTime() || maintenant(), maintenant()));
      await appel("PUT", chemin(c, `/contacts/${Number(c.id)}`), { corps: { consents: canaux.map((type) => ({ type, optout: 0, method: +A.consentement_methode || 1, source: String(a.motif || "").slice(0, 64), received_at: recu })) } });
      const apres = await lireContact(contactId);
      if (!apres || !apres.consentement) throw new Error("consentement écrit mais non confirmé sur la fiche Apimo : à vérifier");
      return { id: contactId, confirme: true };
    },
  };
  return moi;
};

module.exports = { creer, magasinMemoire, personneDe, clesContact, cleEmail, cleTel, VERSION };
