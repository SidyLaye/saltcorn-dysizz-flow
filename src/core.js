/* dysizz-flow — constantes et petits utilitaires partagés */
"use strict";

const PLUGIN = "dysizz-flow";
const VERSION = typeof __DZF_VERSION__ !== "undefined" ? __DZF_VERSION__ : "dev";
const isAdmin = (req) => !!(req && req.user && req.user.role_id === 1);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
/* page d'administration ouverte par quelqu'un d'autre : session finie → connexion (puis retour ici) ; sinon une vraie page, avec un lien pour repartir */
const denied = (res) => {
  const req = res.req || {};
  const pageVoulue = req.method === "GET" && !req.xhr && /text\/html/.test(String((req.headers || {}).accept || ""));
  if (pageVoulue && !(req.user && req.user.id)) return res.redirect("/auth/login?dest=" + encodeURIComponent(req.originalUrl || "/"));
  if (pageVoulue && typeof res.sendWrap === "function") return res.status(403).sendWrap("Page réservée", { above: [{ type: "blank", isHTML: true, contents: '<div style="max-width:560px;margin:12vh auto;text-align:center"><h1 style="font-size:1.4rem">Cette page est réservée à l’administrateur</h1><p><a href="/">Retour à l’accueil</a></p></div>' }] });
  return res.status(403).send("Réservé aux administrateurs");
};
/* empreinte courte et stable d'un objet (pour savoir si tu as modifié une vue) */
const stable = (v) => (Array.isArray(v) ? `[${v.map(stable).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().filter((k) => k !== "rndid").map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(",")}}` : JSON.stringify(v));
const hash = (v) => {
  const s = stable(v);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
};
/* texte brut depuis du HTML (flux RSS, mails) : jamais de balise stockée */
const plain = (html, max = 0) => {
  let s = String(html == null ? "" : html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/p>|<\/div>|<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(+n); } catch (e) { return " "; } })
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => { try { return String.fromCodePoint(parseInt(n, 16)); } catch (e) { return " "; } })
    .replace(/[ \t\r\f\v]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
  if (max && s.length > max) s = s.slice(0, max - 1).replace(/\s+\S*$/, "") + "…";
  return s;
};
const safeUrl = (u) => (/^https?:\/\//i.test(String(u || "")) ? String(u).slice(0, 1000) : "");

module.exports = { PLUGIN, VERSION, isAdmin, esc, denied, hash, stable, plain, safeUrl };
