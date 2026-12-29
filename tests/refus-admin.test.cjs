/* Page d'administration ouverte sans en avoir le droit : connexion, vraie page, ou réponse courte selon qui demande. */
"use strict";
const assert = require("node:assert/strict");
const { denied } = require("../src/core");
const essai = (req) => { const r = { req, status(c) { r.code = c; return r; }, send(t) { r.texte = t; return r; }, redirect(u) { r.vers = u; return r; }, sendWrap(t, l) { r.page = l.above[0].contents; return r; } }; denied(r); return r; };
const html = { accept: "text/html,application/xhtml+xml" };
assert.equal(essai({ method: "GET", headers: html, originalUrl: "/dysizz-x/y?a=1" }).vers, "/auth/login?dest=" + encodeURIComponent("/dysizz-x/y?a=1"), "session finie : connexion, puis retour à la page");
const autre = essai({ method: "GET", headers: html, originalUrl: "/x", user: { id: 2, role_id: 40 } });
assert.equal(autre.code, 403); assert.match(autre.page, /réservée à l’administrateur/); assert.match(autre.page, /href="\/"/);
for (const r of [{ method: "POST", headers: html }, { method: "GET", headers: { accept: "application/json" } }, { method: "GET", headers: html, xhr: true, user: { id: 2 } }]) { const x = essai(r); assert.equal(x.code, 403); assert.equal(x.texte, "Réservé aux administrateurs"); assert.equal(x.vers, undefined); }
assert.equal(essai(undefined).code, 403);
console.log("Refus d'une page d'administration OK");
