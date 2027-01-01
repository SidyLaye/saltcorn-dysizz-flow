# Apimo avec Immofacile

Les leads et le bot WhatsApp lisent les deux logiciels et n'écrivent que dans un seul, sans doublon.
Sans le réglage `apimo`, rien ne change : l'application travaille avec Immofacile seul.

## Mise en route
1. Coffre : `<préfixe du CRM>_APIMO` = `fournisseur:jeton` (API v3, https://api.apimo.pro). L'adresse IP du serveur doit être autorisée chez Apimo.
2. Table de configuration des leads, `crm_reglages` : ajouter `apimo` (voir plus bas).
3. Installation neuve : mode `ombre` d'abord (tout est lu, rien n'est écrit), puis `reel`. Application déjà en service avec Immofacile : ne pas repasser en `ombre`, ce mode couperait aussi les écritures dans Immofacile. Commencer plutôt avec `"biens_communs": "immofacile"` : seuls les biens absents d'Immofacile sont alors écrits dans Apimo.

Après l'activation, lancer une fois la reprise horaire (`dzf_leads_reprendre_crm`) : elle relie tous les biens, et son rapport en donne le compte.

La table `ld_apimo` se crée seule. Pour couper Apimo : `"actif": false`.

## Réglages (`crm_reglages.apimo`)
| Clé | Rôle | Par défaut |
|---|---|---|
| `agences` | `{ "agence Apimo": "agence de l'application" }` ; une agence absente n'est jamais lue | obligatoire |
| `agence_contacts` | agence Apimo où créer les contacts | la première |
| `connexions` | autres numéros de fournisseur de l'application : un bien n'y est pas « publié » | aucun |
| `part_jour` | appels par jour ; les relectures de fond s'arrêtent à 70 % | 450 |
| `biens_communs` | où écrire quand le bien est dans les deux : `apimo` ou `immofacile` | `apimo` |
| `negociateurs` | `{ "utilisateur Apimo": "personne de l'équipe" }`, si ni l'adresse ni le nom ne suffisent | aucun |
| `utilisateur_defaut` | utilisateur Apimo quand le négociateur n'y a pas de compte | aucun |
| `origine`, `sous_origines` | provenance de la demande : `{ "code d'origine ou de portail": numéro Apimo }` | 6 (Internet) |
| `consentement_canaux`, `consentement_methode` | canaux et méthode notés pour un accord | `[1]`, 1 |
| `classement` | classement de la demande après la conversation, selon la température du contact | `{ "HOT": 1, "WARM": 3, "COLD": 5 }` |
| `actions`, `action_defaut`, `action_lien` | types d'action Apimo pour l'historique | 10 |

## Règles
- **Bien** : `V12` dans Apimo et `V12_V12` dans Immofacile sont le même bien. Il garde le numéro d'Immofacile, avec les valeurs d'Apimo ; Immofacile complète. Un bien seulement dans Apimo porte le numéro 1 500 000 000 + numéro Apimo.
- **Lien entre les deux fiches** : Immofacile ne sait pas lister les biens d'une agence. Chaque bien d'Apimo est cherché par sa référence exacte (`V12_V12`, ou son numéro Apimo doublé), dans la reprise horaire, ou aussitôt quand un lead cite cette référence. Le lien trouvé est gardé ; un bien absent d'Immofacile est recherché de nouveau au bout d'un jour.
- **Mandat d'une autre agence** repris dans Apimo (même référence et même date de mandat) : le bien reste à l'autre agence.
- **Référence portée par deux biens** et rien d'autre dans le mail : le bien de l'agence dont la boîte a reçu le mail, sinon celui d'Immofacile. Le choix est signalé.
- **Personne** : cherchée par e-mail puis par téléphone dans les deux logiciels, écrite dans celui du bien. Un dossier déjà ouvert garde sa fiche.
- **Logiciel muet** pendant la recherche de la personne : lead « à vérifier », rien n'est écrit ; la reprise ne crée qu'une fiche.
- **Écriture sans réponse** : jamais rejouée à l'aveugle. La reprise horaire relit d'abord Apimo : le lien, la demande ou l'accord déjà là est repris, sinon il est écrit. Une ligne d'historique ou un commentaire mis à jour sans réponse reste à vérifier à la main : rien ne distingue une ligne déjà écrite d'une nouvelle.
- La copie des contacts ne garde que des empreintes, jamais une adresse ni un numéro.
- Les longues listes sont lues par date de modification (`timestamp`), jamais par position : Apimo ne garde pas le même ordre d'une page à l'autre pour les éléments de même date.
- Apimo n'envoie rien au prospect : rapprochement automatique et envois sont coupés sur les demandes créées.

## Limites
- Apimo n'accepte pas de pièce jointe avec le consentement : la preuve reste dans l'application.
- Le propriétaire d'un bien n'est reconnu que s'il est dans Immofacile.
