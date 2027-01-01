/* Entretien des leads, à lancer par un workflow (modèle « Leads immobiliers : chaque heure ») :
   - reprise des mails restés sans lead (panne, redémarrage pendant le traitement) ;
   - relecture des mails laissés de côté faute de budget d'IA ;
   - effacement du texte des vieux mails (durée de conservation réglée).
   Aucune minuterie cachée : c'est le workflow qui décide quand. */
"use strict";
const { nom } = require("./schema");

const db = () => require("@saltcorn/data/db");
const S = () => db().getTenantSchema();
const CURSEURS_CRM = globalThis[Symbol.for("dysizz-flow.reprises-crm")] ||
  (globalThis[Symbol.for("dysizz-flow.reprises-crm")] = new Map());

const reprendreMails = async (limite = 100) => {
  const ids = (await db().query(`select m.id from "${S()}"."${nom("mails")}" m where m.recu_le < now() - interval '10 minutes' and m.recu_le > now() - interval '7 days'
    and not exists (select 1 from "${S()}"."${nom("leads")}" l where l.mail_id = m.id) order by m.date_envoi, m.id limit ${Math.max(1, Math.min(+limite || 100, 500))}`)).rows.map((r) => r.id);
  const out = { a_reprendre: ids.length, repris: 0, mails: [], erreurs: [] };
  for (const id of ids) {
    try { await require("./dossier").traiterMail(id); out.repris++; out.mails.push(id); } catch (e) { out.erreurs.push(`mail ${id} : ${e.message}`); }
  }
  return out;
};

const relireIA = async () => {
  const { reglages } = require("./conf");
  const R = await reglages();
  if (!R.ia_actif) return { relus: 0 };
  const ids = (await db().query(`select mail_id from "${S()}"."${nom("leads")}" where alertes like '%plafond du jour%' and traite_le < date_trunc('day', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris' and traite_le > now() - interval '3 days' and mail_id is not null order by traite_le limit 50`)).rows.map((r) => r.mail_id);
  let n = 0;
  for (const id of ids) { try { await require("./dossier").traiterMail(id); n++; } catch (e) { /* retenté à la prochaine passe */ } }
  await db().query(`delete from "${S()}"."${nom("ia")}" where quand < now() - interval '90 days'`);
  return { relus: n };
};

const retention = async () => {
  const { reglages } = require("./conf");
  const j = +(await reglages()).retention_jours || 0;
  if (j <= 0) return { effaces: 0 };
  const r = await db().query(`update "${S()}"."${nom("mails")}" set corps_texte = '', corps_html = '', source_eml = '' where date_envoi < now() - ($1 || ' days')::interval and (corps_texte <> '' or corps_html <> '' or source_eml <> '')`, [String(j)]);
  return { effaces: r.rowCount || 0 };
};

/* Écriture restée sans réponse du CRM : rejouée quand rien ne peut être fait deux fois. Contact : cherché d'abord, et le CRM
   refuse un doublon (« check_duplicate »). Lien avec le bien : le CRM répond « déjà suivi » (409). Consentement : la fiche est
   relue avant. Fiche du contact : même valeur réécrite. Recherche : retrouvée par sa conversation (passage.js ; crm/apimo.js chez
   Apimo). Immofacile seulement : RGPD relu avant, commentaire de recherche remplacé par le même. Une ligne d'historique, elle,
   ne se retrouve pas : à vérifier à la main. */
const REJOUABLE = new Set(["creerContact", "lierBien", "creerRecherche", "ajouterConsentement", "majContact"]), REJOUABLE_IMMO = new Set(["confirmerRgpd", "majRecherche"]);
const rejouableSansReponse = (e) => /résultat d'écriture inconnu/i.test(e.erreur) && (REJOUABLE.has(e.op) || (REJOUABLE_IMMO.has(e.op) && /^Immofacile /.test(e.erreur)));
/* « conformity non exposée » : Immofacile ne montre pas cette case, l'alerte est sur presque tous les leads et un second
   passage n'y change rien. Seule, rien à reprendre ; elle n'empêche pas de reprendre un vrai échec. */
const vraisEchecs = (l) => l.filter((e) => !/non exposée/i.test(e.erreur));
const aReprendre = (l) => (!l.length || vraisEchecs(l).length > 0) && !l.some((e) => /inconnu|ambigu|déclaré non conforme/i.test(e.erreur) && !rejouableSansReponse(e));
const reprendreCrm = async () => {
  const { reglages } = require("./conf");
  if ((await reglages()).mode !== "reel") return { repris: 0 };
  const { tables } = require("./schema");
  const { candidatsCrm, echecsCrm, lignesPeriode } = require("./reprise_crm");
  const fin = new Date(Date.now() - 10 * 60000), debut = new Date(Date.now() - 7 * 864e5);
  const key = S() + ":" + require("./schema").prefixe();
  const candidats = candidatsCrm(await lignesPeriode(debut, fin), debut, fin)
    .filter((x) => aReprendre(echecsCrm(x)))
    .sort((a,b) => Number(a.id)-Number(b.id));
  const curseur = CURSEURS_CRM.get(key) || 0;
  const rows = [...candidats.filter(x=>Number(x.id)>curseur), ...candidats.filter(x=>Number(x.id)<=curseur)].slice(0,25);
  const rapport = { candidats: rows.length, repris: 0, encore_en_echec: [], erreurs: [], emails_envoyes: 0 };
  for (const row of rows) {
    try {
      await require("./dossier").traiterMail(row.mail_id);
      const actuel = await (await tables()).leads.getRow({ mail_id: row.mail_id });
      if (vraisEchecs(echecsCrm(actuel)).length || !actuel.contact_crm) rapport.encore_en_echec.push(row.id);
      else rapport.repris++;
    } catch (e) { rapport.erreurs.push({ lead_id: row.id, erreur: String(e.message || e).slice(0, 220) }); }
    CURSEURS_CRM.set(key, Number(row.id));
  }
  return rapport;
};

/* Leads devenus « prêts » après une reprise (écriture CRM reprise, lecture IA du lendemain, fiche par téléphone…) :
   ces reprises n'envoient rien. Un lead prêt dont AUCUN destinataire n'a encore été servi part ici, une seule fois,
   avec la même clé que l'envoi normal (lead + destinataire) : jamais de doublon. Fenêtre courte (jours) : un vieux
   lead n'est pas renvoyé en silence ; pour un rattrapage plus ancien, élargir la fenêtre volontairement.
   « mails » : ceux que cette même passe vient de reprendre partent tout de suite ; les autres attendent 10 minutes
   (l'envoi normal est peut-être en cours). Un lead à vérifier ou à trier qui n'a AUCUN envoi est transféré à
   l'adresse « non automatisé », comme il aurait dû l'être (traitement coupé). */
const envoyerDevenusPrets = async ({ jours = 3, limite = 50, mails = [] } = {}) => {
  const p = require("./schema").prefixe(), cle = p + "lead-";
  const rows = (await db().query(`select l.id, l.mail_id, l.dossier from "${S()}"."${nom("leads")}" l
    where l.recu_le > now() - ($1::text || ' days')::interval and (l.traite_le < now() - interval '10 minutes' or l.mail_id = any($3::int[]))
      and (l.statut = 'pret' or (l.statut in ('a_verifier','a_trier') and coalesce(l.nature, '') not in ('inconnu','reponse_campagne')
        and not exists (select 1 from "${S()}"."dzf_envois" e where e.cle like $2::text || l.id || ':%')))
      and coalesce(l.motifs, '') not like '%ancien système%'
      and not exists (select 1 from "${S()}"."dzf_envois" e where e.cle like $2::text || l.id || ':%' and e.cle not like $2::text || l.id || ':non-automatise:%')
    order by (l.statut = 'pret') desc, l.id limit ${Math.max(1, Math.min(+limite || 50, 200))}`, [String(Math.max(1, +jours || 3)), cle, (mails || []).map(Number).filter(Number.isInteger)])).rows;
  const out = { a_envoyer: rows.length, leads_envoyes: [], sans_destinataire: [], erreurs: [] };
  for (const r of rows) {
    try {
      const d = typeof r.dossier === "string" ? JSON.parse(r.dossier) : r.dossier || {};
      d.mail_id = d.mail_id || r.mail_id;
      const m = await require("./envoi").messages(d, { id: r.id, mail_id: r.mail_id });
      if (!m.liste.length) { out.sans_destinataire.push({ lead_id: r.id, raison: m.raison }); continue; }
      const b = await require("../../envois").envoyer(m.liste, { simuler: m.simuler });
      out.leads_envoyes.push({ lead_id: r.id, bilan: b.resume });
    } catch (e) { out.erreurs.push({ lead_id: r.id, erreur: String(e.message || e).slice(0, 220) }); }
  }
  return out;
};

module.exports = { reprendreMails, reprendreCrm, relireIA, retention, envoyerDevenusPrets };
