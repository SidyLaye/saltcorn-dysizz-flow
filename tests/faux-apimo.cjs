"use strict";
/* Faux serveur Apimo pour les essais (données inventées) : mêmes adresses, mêmes enveloppes et mêmes bizarreries que le vrai
   (refus en HTTP 200, « null » pour un contact absent, aucun contrôle de doublon, pays remis à zéro sans « country »). */
const paris = (ms) => new Date(ms).toLocaleString("sv-SE", { timeZone: "Europe/Paris" });
const bien = (o = {}) => ({ id: 700001, reference: "V12", agency: 11, step: 1, status: 1, category: 1, type: 2, subtype: 14, user: { id: 9, active: true, firstname: "Ana", lastname: "Essai", email: "ana@agence.example" },
  agreement: { type: 1, reference: "77", start_at: "2026-10-02", end_at: null }, country: "FR", city: { id: 5, name: "Villedessai", zipcode: "06990" }, area: { unit: 1, value: 142 }, rooms: 5, bedrooms: 3, price: { value: 850000, hide: false, currency: "EUR" },
  exchanges: [{ provider: 40 }], services: [11], orientations: [], areas: [], regulations: [], pictures: [{ rank: 1, url: "https://images.example/apimo.jpg", internet: 1 }],
  comments: [{ language: "fr", title: "Villa d'essai", comment: "Une villa calme." }], updated_at: "2026-12-30 10:00:00", ...o });
const faux = ({ biens = [bien()], contacts = [], utilisateurs, heure = Date.parse("2026-12-31T09:00:00Z") } = {}) => {
  const S = { heure, biens, contacts: contacts.map((c) => ({ agency: 11, user: 9, subscriptions: [], created_at: "2026-01-05 10:00:00", updated_at: "2026-01-05 10:00:00", ...c })), demandes: [], actions: [], appels: [], suite: 1000,
    utilisateurs: utilisateurs || [{ id: 9, agency: 11, active: true, firstname: "Ana", lastname: "Essai", email: "ana@agence.example" }, { id: 8, agency: 11, active: true, firstname: "Bob", lastname: "Test", email: "bob@agence.example" }], panne: null };
  const ts = (x) => Math.floor(Date.parse(String(x.updated_at).replace(" ", "T") + "+01:00") / 1000);
  const page = (cle, l, q) => { const d = +q.get("timestamp") || 0, tri = l.filter((x) => ts(x) >= d).sort((a, b) => ts(a) - ts(b)), p = tri.slice(+q.get("offset") || 0, (+q.get("offset") || 0) + (+q.get("limit") || 20)); return { total_items: tri.length, timestamp: p.length ? ts(p[p.length - 1]) : null, [cle]: p }; };
  const maintenant = () => paris(S.heure);
  const traiter = (m, u, corps) => {
    const q = u.searchParams, c = u.pathname; let r;
    if ((r = c.match(/^\/agencies\/([\d_]+)\/properties$/))) return page("properties", S.biens.filter((b) => r[1].split("_").includes(String(b.agency)) && q.getAll("step[]").includes(String(b.step))), q);
    if ((r = c.match(/^\/agencies\/(\d+)\/users$/))) return { total_items: S.utilisateurs.filter((x) => x.agency === +r[1]).length, users: S.utilisateurs.filter((x) => x.agency === +r[1]) };
    if ((r = c.match(/^\/agencies\/(\d+)\/contacts$/))) {
      if (m === "GET") return page("contacts", S.contacts.filter((x) => x.agency === +r[1]), q);
      if (!corps.user || !(corps.lastname || corps.company)) return { status: 400, title: "Bad Request", detail: "user or lastname missing" };
      const x = { id: ++S.suite, agency: +r[1], subscriptions: [], created_at: maintenant(), updated_at: maintenant(), ...corps }; S.contacts.push(x); return { id: x.id, created_at: x.created_at };
    }
    if ((r = c.match(/^\/agencies\/(\d+)\/contacts\/(\d+)$/))) {
      const x = S.contacts.find((k) => k.id === +r[2] && k.agency === +r[1]); if (m === "GET") return x || null;
      if (!x) return { status: 404, title: "Not Found", detail: "contact not found" };
      const { consents, ...reste } = corps; Object.assign(x, reste, { updated_at: maintenant() });
      for (const k of consents || []) x.subscriptions = [...x.subscriptions.filter((s) => +s.type !== k.type), { type: k.type, optout: String(k.optout), method: k.method, source: k.source, updated_at: k.received_at }];
      return { id: x.id };
    }
    if ((r = c.match(/^\/agencies\/(\d+)\/contacts\/(\d+)\/actions$/))) return page("actions", S.actions.filter((a) => a.contact === +r[2]), q);
    if (/^\/agencies\/\d+\/actions$/.test(c)) { const x = { id: ++S.suite, created_at: maintenant(), updated_at: maintenant(), ...corps, properties: (corps.properties || []).map((id) => ({ id: String(id) })) }; S.actions.push(x); return { id: x.id }; }
    if (m === "GET" && /^\/agencies\/\d+\/requests$/.test(c)) return page("requests", S.demandes, q);
    if (/^\/agencies\/\d+\/requests$/.test(c)) { if ((corps.locations || []).some((l) => l && l.city === "Inconnuville")) return { http: 422, status: 422, title: "Unprocessable", detail: "locations: unknown city" }; const x = { id: ++S.suite, updated_at: maintenant(), ...corps }; S.demandes.push(x); return { id: x.id }; }
    if ((r = c.match(/^\/agencies\/\d+\/requests\/(\d+)$/))) { const x = S.demandes.find((d) => d.id === +r[1]); if (m === "GET") return { total_items: x ? 1 : 0, requests: x ? [x] : [] }; Object.assign(x, { country: "FR(remis)" }, corps); return { id: x.id }; }
    return { http: 404, status: 404, title: "Not Found", detail: c };
  };
  S.fetch = async (url, o = {}) => {
    const u = new URL(url), corps = o.body ? JSON.parse(o.body) : null, m = o.method || "GET";
    S.appels.push({ m, c: u.pathname, q: u.search, corps, auth: o.headers && o.headers.Authorization });
    const p = S.panne && S.panne(m, u.pathname, S); if (p && p !== "apres") { if (p === "reseau") throw new Error("réseau"); return { ok: p < 400, status: p, text: async () => "<html>panne</html>" }; }
    const j = traiter(m, u, corps); if (p === "apres") throw new Error("réponse perdue");
    const http = (j && j.http) || 200; if (j) delete j.http;
    return { ok: http < 400, status: http, text: async () => JSON.stringify(j) };
  };
  S.ecritures = () => S.appels.filter((a) => a.m !== "GET");
  S.vider = () => { S.appels.length = 0; };
  return S;
};
module.exports = { faux, bien, paris };
