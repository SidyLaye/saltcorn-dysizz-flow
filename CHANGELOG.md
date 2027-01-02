# Journal des versions

## 2.35.4

### Corrigé
- Leads : un portail connu qui envoie un contact sous un objet nouveau n'est plus écarté en silence. Si le mail annonce une personne et donne un moyen de la joindre, il est traité : relance au négociateur quand la personne est déjà suivie, « à vérifier » sinon. Publicités, factures, rapports, recrutement, demandes RGPD, mails de notaires, mises en garde et objets exclus par le client restent écartés.
- Leads, formes maintenant lues comme les autres contacts : Bien'ici (« Un internaute vous a contacté »), CessionPME (« Contact sur l'annonce »), appels manqués de SeLoger et de Rightmove, Idealista (offre de prix, réponse d'un prospect à l'agence). Une « Réponse de… » d'Idealista qui double le premier message reste écartée.
- Leads : rappel d'une demande déjà ouverte, avec la vraie adresse de la personne au lieu de l'adresse relais du premier mail et le même téléphone : la fiche du dossier est reprise, aucune deuxième fiche ni deuxième projet n'est créé. Une adresse déjà connue du CRM garde la priorité.

## 2.35.3

### Corrigé
- Leads, Bien'ici : « Une nouvelle demande d'estimation dans votre secteur ! » était écartée comme un mail sans intérêt. Elle est traitée comme les autres demandes d'estimation : personne, projet et bien à estimer sont lus. L'évaluation donnée par Bien'ici n'est pas gardée comme prix, pour ne pas retrouver un bien qui n'est pas celui de la personne.
- Leads, Superimmo : « Un utilisateur de Superimmo.com veut vous contacter » est un lead.

## 2.35.2

### Corrigé
- Leads : une référence double collée par un portail (« 11811181 » pour « 1181_1181 ») est reconnue. La référence telle qu'écrite est toujours cherchée avant ; rien ne change pour les vraies références courtes comme « 1515 ».
- Bot et fiche PDF : l'agence d'un bien d'Immofacile est lue (elle n'est donnée que dans `manufacturers_id`) et gardée avec le bien. Son nom paraît sur la carte du négociateur, et le bot sait répondre à « vous êtes bien telle agence ? ». Le choix de l'agence d'un lead ne change pas.
- Fiche PDF : l'étoile finale d'un nom d'agence dans le CRM ne s'imprime plus.
- Immofacile, biens suivis d'un contact : la liste est lue en entier, par curseur (`page` est ignoré par l'API et rendait toujours la même page). Un contact de plus de 100 biens n'était jamais « confirmé », alors que le lien existait.
- Immofacile : un lien ou une réaffectation pas encore visible est relu jusqu'à trois fois (moins de 6 secondes, seulement dans ce cas) avant d'être noté « non confirmé ». Rien n'est réécrit.
- Leads : un lien contact-bien raté, ou prévu sur un lead d'abord « à vérifier », est redemandé au passage suivant. Le dossier connaissait déjà le bien et le lien n'était plus jamais fait.
- Leads, reprise horaire : l'alerte « conformity non exposée », présente sur presque tous les leads d'Immofacile, n'empêche plus de reprendre les autres échecs. Seule, elle ne déclenche toujours aucune reprise.
- Leads, reprise horaire : les écritures Immofacile restées sans réponse sont reprises quand rien ne peut être fait deux fois (lien, fiche du contact, consentement, RGPD, recherche). Une recherche déjà arrivée est retrouvée par sa conversation au lieu d'être créée en double. Une ligne d'historique sans réponse reste à vérifier à la main.

## 2.35.1

### Corrigé
- Leads et bot, Apimo : un bien présent dans les deux logiciels n'était pas reconnu. La fiche d'Immofacile donne son agence dans un champ qui n'était pas lu, et la liste des biens d'une agence n'existe pas (le filtre est accepté, sans effet). Chaque bien d'Apimo est maintenant cherché dans Immofacile par sa référence exacte, et le lien trouvé est gardé. Pour un bien présent seulement dans Immofacile, le choix de l'agence d'un lead ne change pas.

### Ajouté
- Leads : la reprise horaire relie en arrière-plan les biens d'Apimo pas encore cherchés dans Immofacile, avec le compte dans le rapport (`apimo` : biens, reliés, absents, restants). Ni un lead ni le bot n'attend cette recherche.

## 2.35.0

### Ajouté
- Leads et bot : Apimo (API v3) à côté d'Immofacile. Les deux logiciels sont lus ensemble, un bien et une personne n'apparaissent qu'une fois, et chaque lead est écrit dans un seul logiciel. Réglage `apimo` de `crm_reglages`, secret `…_APIMO` ; sans ce réglage, rien ne change. Règles et limites : `docs/apimo.md`.
- Leads : quand une même référence désigne un bien d'Apimo et celui d'une autre agence, la boîte qui a reçu le mail départage, et le choix est signalé.
- Leads : la reprise horaire redemande aussi les écritures Apimo restées sans réponse (lien avec le bien, demande, consentement, mise à jour du contact) : chacune relit Apimo avant d'écrire, rien n'est donc créé deux fois.

### Corrigé
- Leads : l'adresse commune d'un portail (Figaro, `leads@…`), la même pour tous ses prospects, n'est plus prise pour l'adresse relais d'une seule personne. Deux personnes intéressées par le même bien étaient rangées dans le même dossier : le message de l'une pouvait se retrouver dans la demande de l'autre, et une demande de trop était créée.
- Création ou ajout de champs à une table par plusieurs processus à la fois : un seul s'en occupe, et chacun relit la base avant d'ajouter. Un processus qui avait vu la table pendant sa création essayait sans fin d'ajouter des colonnes déjà là, et ses mails échouaient jusqu'au redémarrage.
- Leads, Apimo : au-delà d'une page, les listes de contacts, de demandes et de biens sont lues par date de modification et non par position. Apimo mélange d'une page à l'autre les éléments de même date : la liste pouvait être incomplète, et la recherche d'un contact attendait alors la lecture suivante.

## 2.34.0

### Ajouté
- Liaison, sujet `entree` : donne l'adresse qui ouvre les écrans de l'application à une personne de l'autre outil, limités à son périmètre (`tout=1`, ou `agences=…` et / ou `negos=…`, avec `profil` et `nom`). Demande dysizz-ui 3.17.0 et son réglage « espace ».

### Retiré
- Liaison, sujet `lead` (le détail d'une demande) : remplacé par ces écrans. Le sujet `leads` (compter) ne change pas.

## 2.33.1

### Corrigé
- Leads, demandes des sites d'agence : le message du client est lu dans les demandes en français (« Message du client : » était coupé en deux avant « client : », et le message restait vide). En anglais, le message ne contient plus le titre du bien ni la date, et n'est plus coupé par « Bien à vous » ou « Téléphone : ». Contact, bien et nature de la demande : inchangés.

## 2.33.0

### Ajouté
- Liaison avec les autres outils (tableau de pilotage…) : `GET /dzf/liaison/<sujet>`, lecture seule, jeton `LIAISON_JETON` (environnement ou coffre), réponse versionnée. Sujets : `leads` (de quoi compter, sans nom ni coordonnée) et `lead` (le détail d'un lead, seulement dans le périmètre donné ; hors périmètre : 404). Une nouvelle demande est un sujet de plus dans `src/liaison.js`.

## 2.32.0

### Corrigé
- Leads, demandes des sites d'agence : l'expéditeur `no-reply@immo-facile.com` est reconnu comme `no-reply@ac3-groupe.com`. Ces demandes étaient rangées avec les newsletters.
- Bloc « Qui reçoit » : seules les lignes qui changent sont écrites, au lieu de tout effacer puis tout réécrire. Un enregistrement est immédiat et la liste n'est jamais vide ; les doublons et les personnes supprimées sont retirés.
- Cartes de biens : un texte sous une photo ne commence plus au milieu d'une phrase. Sans texte juste, la photo n'est pas montrée.
- Page réservée à l'administrateur : connexion si la session est finie, sinon une page avec un lien vers l'accueil.

### Ajouté
- Bloc « Contrôler une écriture » : `dater` (date de création, date de mise à jour) et `defauts` (valeur d'un champ vide à la création).

## 2.31.2

### Corrigé
- Leads, demandes du site de l'agence : la surface lue dans le titre (terrasse, terrain, grange) ne rejette plus un bien trouvé par sa référence exacte ; l'écart est signalé. Une surface écrite à sa place dans le mail, un prix ou une référence raccourcie sont contrôlés comme avant.
- Leads, contrôle de lecture : un prix écrit à l'anglaise (« 296,000 € ») est reconnu dans le mail.
- Leads, recherche du bien : une référence complète que le CRM ne rend pas est cherchée une seconde fois après 3 secondes. Si le CRM ne répond toujours pas, le motif le dit, au lieu de « référence introuvable ».
- Mails envoyés une seule fois : tous les destinataires sont notés avant le premier envoi ; un envoi coupé (redémarrage) est repris à la passe suivante. Une connexion refusée par le serveur de mail (530, 534, 535, 538) est réessayée, cinq fois au plus. Au-delà de 3 jours, rien n'est renvoyé tout seul.
- Leads, passe horaire : un mail repris est envoyé dans la même passe. Un lead à vérifier ou à trier qui n'a aucun envoi est transféré à l'adresse « non automatisé », dans la même limite de 3 jours.
- Leads, reprise horaire du CRM : une création de contact restée sans réponse est reprise (le contact est cherché d'abord et le CRM refuse les doublons). Les autres écritures sans réponse restent à vérifier à la main.
- Bloc « Verrou » : l'attente réglée (60 s pour les leads) n'est plus coupée à 30 s par le délai général des blocs.

## 2.31.1

### Corrigé
- Bot WhatsApp des leads, phrase sous une photo : parmi les phrases de la description qui parlent du sujet montré, celle dont c'est le premier propos passe d'abord. Une suite de la phrase d'avant (« On y accède… »), un titre en majuscules, une ligne de chauffage ou un projet passent en dernier. Le « local technique pour la piscine » n'est plus pris pour la piscine, ni le « salon de jardin » pour le séjour. Cas constaté : une terrasse sous un figuier décrite par la phrase du porche du gîte. Le tri des photos par l'IA ne change pas et n'est pas refait.

## 2.31.0

### Modifié
- Bot WhatsApp des leads, photos du bien : le texte sous une photo est désormais une phrase de la description de l'annonce, mot pour mot, qui parle de ce que montre cette photo. L'IA de l'application ne fait que trier les photos par sujet (cuisine, chambre, jardin…) ; elle n'écrit plus rien. Une photo dont le sujet n'est pas sûr, ou n'est pas décrit, n'est pas proposée. Le bot reçoit trois photos décrites au plus par langue (`bien_public.photos_decrites`), en plus de la photo principale. Les textes rédigés auparavant (`bien_public.cartes`, événement `cartes_redigees`) ne sont plus produits ni lus.
- Bot WhatsApp des leads, fiche PDF : fabriquée en arrière-plan dès le début de la conversation, en français et en anglais, qu'elle soit envoyée ou non, puis envoyée telle quelle sans relire le CRM. Contenu changé : la fiche est refaite à la lecture suivante du contexte. Bien vu vendu ou retiré : la fiche prête est effacée. Fiche absente (serveur redémarré, préparation en échec) : fabriquée à la demande, comme avant.

### Réglages
- `bot.fiches_avance = false` coupe la préparation des fiches ; `bot.cartes_bot = false` coupe le tri des photos ; `bot.cartes_plafond_jour` (60) reste le plafond quotidien de tris.

## 2.30.11

### Corrigé
- Leads, règles d'envoi lues dans les tables : le congé d'une personne vaut pour toutes ses lignes de l'équipe qui ont la même adresse (par exemple une ligne « assistante » et une ligne « négociateur » quand elle a aussi un compte dans le CRM), quelle que soit la ligne choisie dans le formulaire des absences. Cas constaté : un congé du 07 au 11/12 saisi sur la ligne négociatrice d'une assistante ; ses négociateurs continuaient de l'avoir comme assistante et le remplaçant ne recevait rien.
- Les lignes sans adresse ne sont jamais rapprochées. Une ligne qui a déjà son propre congé aux mêmes dates n'en reçoit pas un second. Le reste du routage (règles, copies, mi-temps, départs) ne change pas.

## 2.30.10

### Corrigé
- Leads : le courrier d'un propriétaire au sujet de son bien, de son mandat ou de la vente en cours (révocation ou résiliation du mandat, prix, visites, documents, réponse à une offre) n'est plus ignoré quand l'IA le rangeait dans « autre ». Cas constaté : une lettre « Résiliation du mandat de vente » classée « autre », transmise à personne. La consigne donnée à l'IA reçoit une catégorie de plus, « proprietaire ». Un mail lu ainsi (confiance d'au moins 0,7) est mis « à vérifier » : transmis au non automatisé, aucune écriture dans le CRM, aucun gabarit appris.
- Les autres catégories, le schéma de réponse et la suite du traitement ne changent pas. Sur le banc de 77 mails réels, relus avec la nouvelle consigne : 0 erreur, deux lettres de propriétaire reconnues, aucune demande d'acheteur lue « proprietaire ».

## 2.30.9

### Corrigé
- Leads : une réclamation et un courrier de fin de mandat ne sont plus traités comme une demande d'achat. Cas constaté : une demande de confirmation de révocation de mandat, lue « réclamation » par l'IA, donc suivie comme un lead ; le bien et le négociateur étaient trouvés, et la fiche retrouvée dans le CRM n'était pas celle du propriétaire du bien, si bien que le contrôle existant (« le contact est le propriétaire du bien ») ne jouait pas. Deux règles fixes mettent désormais le lead « à vérifier » (transmis au non automatisé, aucune écriture dans le CRM) :
  - une réclamation lue par l'IA est toujours traitée par une personne ;
  - un mail qui parle de révoquer, résilier ou dénoncer un mandat, ou d'y mettre fin (français, anglais), quelle que soit la lecture.
- La consigne donnée à l'IA ne change pas.

## 2.30.8

### Corrigé
- Lecture des mails par l'IA (plugin large-language-model) : un modèle qui refuse le réglage « temperature » est rappelé sans ce réglage, puis appelé directement sans lui. Le plugin ne le retire que pour les modèles qu'il connaît ; les modèles qui remplacent `gpt-5-mini` (retiré par OpenAI le 11/12/2026) le refusent, et toute lecture échouait avec eux. Les modèles qui acceptent le réglage gardent la température 0 ; le prompt, le schéma et la suite du traitement ne changent pas.

## 2.30.7

### Ajouté
- Projets de recherche Immofacile : les réglages `geographie_recherche.rayon_km` et `geographie_recherche.pays_par_agence` de `crm_reglages` permettent d'ajouter un rayon au code postal déjà transmis et un pays par unité commerciale. Ces critères complètent la création d'un projet.

## 2.30.6

### Modifié
- Bot SH : la taxe foncière renseignée dans Immofacile (critère 89 « Taxe Foncière », montant non nul) fait maintenant partie des
  données du bien données au bot (`annonce(…, { taxeFonciere: true })`, contexte de la conversation seulement), en français et en
  anglais. Retour Test_Agent n° 18 de Charlotte Pouget (SH, 24/11 : « l'agent ne répond pas […] alors que l'info est bien renseignée
  dans immofacile »), correction demandée par Sidy le 03/12. Le critère 2649 (« Taxe foncière », 0 à 3), la taxe d'habitation et
  les autres montants restent exclus ; fiche PDF, fiche de secours et cartes inchangées.

## 2.30.5

### Modifié
- Fiche PDF du bien SH : la carte du conseiller montre de nouveau son téléphone et son e-mail (table de l'équipe), en français et en
  anglais. Demande de SH du 01/12, transmise par Sidy le 02/12 ; elle remplace le « nom seul » du 17/11. Ni mandat ni honoraires.

### Ajouté
- Point `sh_pdf_fiche` : `renvoyer: true` renvoie la fiche déjà envoyée quand le prospect le demande (textes revus par SH le 01/12 :
  « Souhaitez-vous que je vous la renvoie ? »), sous le même verrou, 4 fiches au plus par dossier ; la réponse porte `renvoyee: true`.
- Bot SH, avis à l'équipe `fiche_non_envoyee` : une fiche en échec (envoi WhatsApp refusé, bien illisible, WhatsApp non réglé) prévient le
  conseiller, même quand le bot n'attendait plus la réponse (relecture du conseil, 02/12). La fiche de secours (sans Gotenberg) porte aussi
  le téléphone et l'e-mail du conseiller.

## 2.30.4

### Ajouté
- Tables de lecture : le tenant racine peut retirer le délai du calcul d'une étape. Le délai d'écriture et les réglages par défaut sont conservés.

## 2.30.3

### Ajouté
- Bot SH, visite rapide (Sidy, 18/11 : « dès le moment où il veut une visite rapide il faut lui mettre en place une visite rapide sans
  demander trop de détails, le mettre en rouge, dire demande de visite rapide, c'est urgent ») : une sortie de visite marquée `urgent`
  est titrée « Demande de visite rapide (urgent) » (mail, action CRM), l'objet du mail commence par « [URGENT] », le contact passe en
  rouge quel que soit son délai, et l'alerte WhatsApp au négociateur dit « urgent » et « visite rapide demandée, c'est urgent ».

## 2.30.2

### Ajouté
- Contexte du bot SH : `enseigne_bien`, l'enseigne de Selection Groupe de l'agence du bien (Selection Habitat, Agence Hamilton,
  Arieg'Immo, Van Den Berg Immobilier, Toit 2 Rêve, Selection Immobilier, Selection Ocean, Selection Med, Selection Senegal), jamais
  la ville ni le nom complet de l'agence. Sidy, 18/11 : à « vous êtes bien Ariègimmo ? », l'agent ne dit jamais « non » ; si c'est
  l'enseigne du bien, il dit oui, sinon il explique que l'enseigne fait partie du groupe (retour n° 14 de Test_Agent).

## 2.30.1

### Modifié
- Fiche PDF du bot SH : déjà envoyée dans une langue, elle part une fois dans l'autre langue quand le bot le demande (`autre_langue`),
  parce que le prospect l'a redemandée en anglais ou en français (rejeu des essais Test_Agent du 18/11 : un prospect anglophone l'a
  redemandée quatre fois). Chaque fiche envoyée garde sa langue ; une fiche d'avant cette version compte comme française.

## 2.30.0

### Modifié
- Fiche PDF du bien envoyée par le bot SH : un seul modèle pour tous les biens, quelle que soit l'agence, celui de Sidy du 13/11
  (« fiche-bien-agence-unifiée_retour SH », feu vert le 17/11). Il remplace les deux modèles du 12/11 (Selection Habitat si le nom de
  l'agence contenait « selection », sinon Agence Hamilton). Les deux marques ensemble : en bas de la couverture et de la dernière page,
  bloc doré Agence Hamilton et bloc vert Selection Habitat (logos blancs tirés du modèle) avec leurs deux sites ; bandeau doré et vert en
  haut des autres pages. Couverture centrée (titre de l'annonce en deux lignes coupé à un mot de liaison, lieu, première phrase de la
  description), « Résumé du bien », caractéristiques et DPE (dépenses d'énergie et date du diagnostic), pièces (bandeau doré pour les
  dépendances), galerie de 18 photos par page, carte du négociateur (marque de son agence, nom, agence), mention « Agence Hamilton —
  Selection Habitat - Entités de Selection Groupe ». L'agence du bien ne donne plus que le nom d'agence de la carte. Polices Lato,
  Jost Light (grand titre, à la place de Brown, police payante du modèle) et Bodoni Moda italique (accroche), toutes sous licence
  SIL OFL 1.1, intégrées à la page. Retirés comme dans le modèle : marque et mandat en pied de page (seul le numéro de page reste),
  ligne des langues parlées, icônes des réseaux sociaux, phrase de relais de l'assistant sous la galerie.
- Fiche du bien, Sidy le 17/11 : ni numéro de mandat (couverture, mention finale), ni téléphone ni e-mail du négociateur (son nom seul,
  règle du 23/10), ni honoraires (ni qui les paie, ni leur montant : encart du prix, ligne « Prix », mention finale), en français comme en
  anglais, alors que le modèle les montre. Annule leur ajout de la 2.29.0. Le bot ne transmet plus que le nom du négociateur à la fiche.
- Fiche du bien : le texte libre « Informations complémentaires » du CRM n'est plus lu (texte interne, 03/11) ; seuls les critères de
  l'annonce remplissent les caractéristiques.

### Corrigé
- Fiche du bien en anglais : « Price: » au lieu de « Price : » dans la mention finale.
- Bot WhatsApp SH : « Lors de votre demande, vous aviez indiqué ce délai … » ne reprend plus que le délai écrit par le lead dans
  sa demande. Le délai d'une recherche du CRM, ou d'un dossier d'essai, était présenté comme dit par le lead (Sidy, 09/11 : « délai …
  à revoir » ; essai de Mokhtar du 12/11 : « dans les 3 mois », qu'il n'avait jamais écrit).
- Mails aux équipes et actions du CRM : « Demande de visite » au lieu de « Demande de visite ou de rendez-vous » (Sidy, 09/11 et 12/11 :
  ce bot ne prend pas de rendez-vous).

## 2.29.0

### Modifié
- Fiche PDF du bien envoyée par le bot SH : modèles de Sidy du 12/11 (« fiche-bien-selection-habitat-v2 » quand le nom de l'agence
  du bien contient « selection », sinon « fiche-bien-agence-hamilton-v1 »). Couverture (logo, lieu, titre de l'annonce, photo, prix,
  chiffres clés), le bien (description, atouts), caractéristiques et DPE, liste des pièces par niveau, galerie (9 photos par page),
  contact (négociateur, téléphone, e-mail, agence), pied de page avec le numéro de mandat. Tout vient de l'annonce et du CRM.
  Remplace la règle « aucune marque sur la fiche » (09/11). Page HTML (police Lato, logos intégrés) imprimée par Gotenberg
  (`bot.gotenberg`, sinon `GOTENBERG_URL`, sinon `http://gotenberg:3000`) ; photos réduites par sharp (1,1 Mo au lieu de 7,4 Mo).
  Sans Gotenberg, la fiche précédente est envoyée et l'échec est noté (`fiche_modele_echec`).

## 2.28.0

### Corrigé
- Bot WhatsApp SH : « Lors de votre demande, vous aviez indiqué un budget de … » ne reprend plus que le budget écrit par le lead
  dans sa demande. Les recherches du CRM, que l'application crée à partir du bien cliqué, donnaient le prix de l'annonce comme
  budget du lead (Sidy, 09/11). Un montant égal au prix de l'annonce n'est jamais présenté comme son budget.
- Bot WhatsApp SH : une question transmise au négociateur (renvoi, la conversation continue) a son propre titre de mail
  (« Question du prospect à reprendre », « Réclamation… », « Recherche d'autres biens à proposer »), n'est plus présentée comme
  un « Lead qualifié », et ne clôt plus la conversation pour le récapitulatif « Demande inachevée » (revue du conseil, 09/11).
- Fiche du bien, aucune marque (Sidy, 09/11 : ni Hamilton ni SH ; le filigrane des photos d'Immofacile est accepté) : un titre
  d'annonce qui cite une enseigne est remplacé par un titre neutre ; les phrases de la description qui signent l'annonce sont retirées (24 descriptions
  sur 99) ; liste des pièces ajoutée ; décimales à la française ; valeurs avec majuscule.

### Modifié
- Fiche du bien en PDF (bot WhatsApp SH) : même mise en page que la fiche commerciale que les assistantes de SH envoient
  (demande de SH du 06/11/2026), sans logo : grande photo, référence, titre, lieu, prix et contact (la personne qui s'occupe
  de la demande et le standard), description, caractéristiques par rubrique, DPE et GES, photos en grille. En français et
  en anglais. Toujours les seuls champs publics de l'annonce.
- Moteur PDF : barres de rubrique, texte centré, rubriques « libellé … valeur », étiquettes DPE et GES, grille de photos,
  photo recadrée à une hauteur donnée.
- Mails aux équipes : libellés des deux réponses du nouveau financement (« Achat », « Mise en relation avec le référent
  financement »).
- Cartes du bien : le nom « Selection Habitat » s'écrit sans accent (demande de SH).

## 2.27.4

### Ajouté
- Cascade avant l'IA : l'empreinte de sens d'un mail inconnu (text-embedding-3-small, 256 nombres, par le plugin
  large-language-model) est comparée à celles des mails déjà lus par l'IA (table `ld_empreintes`). Ses 3 plus proches
  voisins sont des publicités à 90 % de ressemblance ou plus, et aucun lead ne lui ressemble à plus de 70 % : classé
  publicité sans appel à l'IA. Sinon, ou en cas d'erreur, l'IA le lit. Rejeu sur 40 jours (1 753 mails lus par l'IA,
  123 vrais leads, chaque mail comparé aux seuls mails d'avant) : 41 % d'appels évités, aucun lead perdu.

## 2.27.3

### Ajouté
- Alerte WhatsApp à l'administrateur quand l'IA de lecture des mails tombe en panne (3 échecs de suite) ou que le
  plafond du jour est atteint : modèle Meta `ambs_alerte_technique`, numéros du réglage `bot.whatsapp.alertes_admin`,
  une alerte au plus toutes les 6 heures pour tous les processus. Sans réglage, rien ne part.
- Réglage `ia_modele` pris en compte avec le fournisseur « saltcorn » : le modèle choisi lit les mails, le reste du
  plugin garde le sien.
- Recherche par photo : quand la recherche par critères hésite, la photo de l'annonce reçue dans le mail est comparée à
  celles des biens candidats (empreintes dHash et pHash, sharp de Saltcorn) ; retenu seulement si la photo est la même
  et qu'aucun autre candidat n'a une photo proche. Adresses d'images vérifiées (https, port 443, noms publics, aucune
  redirection). Banc sur 349 vrais mails : 304 bons biens, aucune erreur, 45 abstentions.

### Corrigé
- Properstar (annonce sans identifiant) : la commune affichée au-dessus de « Maison · 6 Pièces… » est lue, comme lieu
  approximatif.
- Mail direct dont l'objet recopie le titre d'une annonce (« Immeuble à Villefranche-de-Rouergue, 66 500 € ») : la commune
  est lue, comme lieu approximatif (jamais le nom de l'agence).
- Vrais doublons du CRM (même référence, même prix, mêmes surface, pièces et lieu) : le bien le plus récent est retenu,
  avec une alerte ; deux biens qui diffèrent restent « plusieurs biens possibles ».
- Lecture par l'IA : une candidature, une offre de service ou de partenariat n'est jamais une demande ; la référence du
  bien est celle qui suit « Réf. », jamais l'identifiant de l'agence ou d'une conversation.

## 2.27.2

### Ajouté
- Portails reconnus : Maisons & Appartements (demandes, rendez-vous, appels ; relances vendeur = estimation ;
  lettres d'information = non-lead ; type, commune, pièces et surface lus, commune tenue pour approximative) et
  Etreproprio (« Lead Acheteur - mandat - titre »). Les rapports de quarantaine Hornetsecurity sont des alertes anti-spam.
- Green-Acres écrit aussi depuis vizzit.com : même portail, mêmes règles.

### Corrigé
- Kyero : factures, prélèvements, rapports, lettres et flux ne sont plus lus comme des leads. Instagram rejoint les services.
- Bien non trouvé : le motif dit si la recherche par critères a tourné (prix lu, aucun bien ne concorde) ou si le prix manquait.
- Rattrapage : en mode « appliquer », un lead resté « à vérifier » part au non automatisé comme dans le traitement normal
  (même clé : une adresse déjà servie ne reçoit rien) ; la simulation le dit.

## 2.27.1

### Corrigé
- Mails aux équipes et actions du CRM : les réponses des branches financement, travaux et installation sont écrites en
  mots (« Budget global », « Banque ou courtier »…), plus avec les noms techniques du bot.

## 2.27.0

### Ajouté
- Bot WhatsApp : deux notifications par demande. La première part dès que le prospect commence une demande (visite,
  rappel, financement, travaux, installation ; le bien à vendre l'avait déjà) : mail « … en cours » avec l'échange et ce
  qui est connu, et alerte « en cours » au négociateur pour une visite. La seconde apporte tout : la sortie, ou les
  réponses de la branche finie (financement, travaux, installation).
- Demande commencée puis laissée en route : 30 min après le dernier message du prospect, un récapitulatif « Demande
  inachevée » part aux mêmes personnes, une fois (alerte « inachevé » pour une visite ou un bien à vendre). Lancé par le
  bloc des relances (déclencheur horaire).

## 2.26.9

### Corrigé
- Alertes WhatsApp au négociateur : un portable de l'équipe écrit « 06… » part au numéro international (« 336… ») et est
  reconnu parmi les numéros d'essai ; sans portable dans l'équipe, la personne prend celui de son entrée du registre
  d'essai au même mail.

### Ajouté
- Essais : l'objet des mails commence par « [ESSAI] » et la première valeur des alertes par « ESSAI · », pour qu'un
  négociateur ne prenne jamais un essai pour un vrai lead.

## 2.26.8

### Ajouté
- Bot WhatsApp : réglage `whatsapp.numero_alertes`. Les alertes aux négociateurs (modèle `sh_alerte_nego`) partent de ce
  numéro, avec le même jeton ; la conversation avec le prospect reste sur son numéro. Sans le réglage, rien ne change.
- Bot WhatsApp : un lead vendeur (alerte « prioritaire ») est annoncé au négociateur par le modèle `sh_alerte_vendeur`,
  « Nouveau lead vendeur WhatsApp … », avec les mêmes valeurs que `sh_alerte_nego`.
- Bot WhatsApp : la fiche PDF envoyée au prospect va au journal des conversations (`bot.journal`), comme les messages
  du bot : la plateforme des testeurs l'affiche dans sa vue de la conversation.

## 2.26.7

### Corrigé
- Leads (revue du 19/10) : une référence d'agence en lettres seules (« Référence : GILO ») est lue, si elle est seule dans
  son champ (3 à 12 lettres, pas un mot de remplissage comme « aucune » ou « voir ») ; avant, le bien était cherché sur le
  prix seul et pouvait être un autre bien au prix voisin.
- Une référence de 2 caractères mêlant chiffre et lettre (« 3X ») compte comme une référence d'agence : retenue si un seul
  bien du CRM la porte et qu'aucun fait du mail ne la contredit. Un seul caractère ou deux lettres restent insuffisants.
- Rejeu des 3 925 mails reçus depuis le 01/10 : seuls 4 changent (les 3 « GILO » et le « 3X »). Aucun ancien lead n'est
  retraité ni renvoyé.

## 2.26.6

### Ajouté
- Bot WhatsApp, essais (19/10) : après la remise à zéro d'un numéro d'essai, le vrai message d'accueil repart (modèle
  `sh_ouverture_v3` : photo du bien en tête, prénom, bien, 3 boutons) depuis le numéro de la conversation, et il est enregistré comme
  l'ouverture N0 d'une campagne. L'essai commence comme pour un vrai lead, et les relances peuvent suivre. `envoyerModele` accepte
  une image en tête.

## 2.26.5

### Ajouté
- Bot WhatsApp, essais (19/10) : `sh_contexte` avec `reinitialiser: true` efface, pour un numéro déclaré dans `bot.numeros_essai`
  seulement, ses traces dans l'application (STOP, fiche envoyée, sorties, relances, messages) afin de rejouer un parcours ; les
  écritures CRM restent (recherche et action vendeur pas refaites). Réponse `reinitialise` : vrai, ou faux pour un vrai numéro.

## 2.26.4

### Corrigé
- Leads : un formulaire rempli par un robot n'est plus transmis (19/10 : un scanner de sécurité a envoyé 270 fois le formulaire du
  site, et chaque envoi partait en lead vers le siège et les négociateurs). Sont écartés la signature du scanner Acunetix
  (« pHqghUme ») et les adresses aux domaines ou extensions réservés aux essais (example.com, example.net, .test, .tst, .invalid,
  .localhost, .example). Le lead est rangé « ignoré », avec une alerte, sans écriture dans le CRM ni mail.

## 2.26.3

### Corrigé
- Écritures CRM « une seule fois » (action vendeur, lien avec un autre bien, recherche) : la trace des écritures déjà faites est relue
  sur 1 000 lignes au lieu de 50. Après de nombreux essais sur un numéro sans dossier, une deuxième recherche était créée (17/10).

## 2.26.2

### Ajouté
- Bot WhatsApp (17/10) : une visite annulée par le prospect (événement `annulation` avec `visite`) laisse une action dans l'historique du
  contact et envoie l'alerte WhatsApp « visite annulée » au négociateur et à son assistante, en plus du mail.
- Nouvelle annonce pour le même numéro : si le message d'accueil le plus récent porte sur un autre dossier et que rien n'a été échangé
  depuis sur celui de la conversation, le contexte rendu au bot est celui du nouveau dossier, même quand le prospect répond par écrit.

## 2.26.1

### Ajouté
- Bot WhatsApp, visite déjà transmise (17/10) : événement `visite_modifiee` quand le prospect demande un autre créneau. Action dans
  l'historique du contact (type de la visite, sinon type par défaut), message « Le prospect demande un autre créneau de visite » aux
  équipes et alerte WhatsApp au négociateur et à son assistante (« nouveau créneau de visite : … »). Pour une visite sur un autre bien,
  le négociateur de ce bien est aussi prévenu.

## 2.26.0

### Ajouté
- Bot WhatsApp sur plusieurs numéros (16/10) : la fiche PDF, les relances et l'alerte au négociateur partent du numéro du bot sur lequel
  le lead a écrit (transmis par le bot, gardé avec ses messages), s'il est un des numéros du bot (`whatsapp.phone_number_id` ou
  `whatsapp.numeros`) ; sinon du numéro principal. Jamais de réponse depuis un autre numéro que celui de la conversation.

## 2.25.2

### Corrigé
- Lead vendeur : avec un type d'action « bien à vendre » réglé (`actions.VENDEUR`), les équipes n'étaient plus prévenues (ni mail
  « [PRIORITAIRE] », ni alerte WhatsApp) ; défaut introduit en 2.24.0, vu en essai réel le 16/10. L'action et la couleur rouge
  s'ajoutent désormais au message, sans le remplacer.

## 2.25.1

### Modifié
- Lead vendeur = urgence (décision de Sidy du 16/10) : couleur rouge (réglage `couleurs.HOT`) dans le CRM dès qu'il se déclare vendeur, quel
  que soit son délai d'achat, et elle ne redescend pas tant que la conversation dure ; le mail aux équipes garde le vrai délai du projet.

## 2.25.0

### Modifié
- Carrousel du bien (demande de Sidy du 16/10) : un texte par carte, qui met en valeur ce que montre SA photo, sur 2 lignes avec émojis
  (160 caractères), rédigé par l'IA de Botpress — le bot s'en charge après avoir répondu au lead — et non plus par l'IA de l'application.
  L'application prépare la consigne et les photos (contexte : `cartes_a_rediger`, un seul bot à la fois par bien, plafond du jour
  `cartes_plafond_jour`, `cartes_bot: false` pour couper), contrôle chaque texte (chiffres, années, superlatifs, sujets réservés, aucun
  montant, français dans l'anglais) et le garde avec le bien (événement `cartes_redigees`) ; une réponse pour une annonce qui a changé
  est ignorée. Les anciennes cartes (une ligne par photo) restent lisibles jusqu'à leur réécriture.

### Corrigé
- Cartes : « un coin frais » n'est plus pris pour des frais (seuls « frais d'agence, de notaire… » sont réservés).

## 2.24.3

### Corrigé
- Contexte du bot : statut « relance » quand une relance est le dernier échange, pour que le prospect qui répond après une relance
  reprenne à l'action proposée (slide 21).
- Alerte WhatsApp au négociateur : jamais en mode « simuler » (rien ne part, comme les mails) ; valeur « Demande » sans répétition
  (« visite, projet à moins de 3 mois »).
- Prospect plus intéressé (sortie OUT-5) : aucune relance ensuite ; l'équipe reçoit une information, pas un « lead qualifié ».

## 2.24.2

### Corrigé
- Fiche PDF : jamais pour un bien vendu ou retiré (statut relu dans le CRM) ; réponse « plus en vente » au bot, qui clôt sans fiche.

## 2.24.1

### Corrigé
- Équipe lue dans d'autres tables (écrans Gestion) : le téléphone de chaque personne est gardé ; sans lui, l'alerte WhatsApp au
  négociateur ne trouvait aucun numéro (essai réel du 16/10).
- Alerte WhatsApp sans destinataire : la raison est notée dans la conversation au lieu de rien.

## 2.24.0

### Ajouté
- Bot WhatsApp, relances (script V1.3, slide 21) : bloc horaire « Leads : relancer les prospects silencieux ». R1 à 2 jours, R2 à 5 jours
  seulement si le bien est confirmé en vente à l'instant (sinon sautée), R3 à 10 jours, puis clôture sans message ; silence compté depuis
  le dernier message du bot ; jamais après un STOP, une visite transmise ou une reprise humaine ; après un rappel demandé, R1 seulement ;
  du lundi au samedi, 9 h à 19 h (Paris) ; une seule fois chacune, sous verrou. Modèle dans la langue de la conversation. Coupé par défaut ;
  « essai_seulement » limite aux numéros d'essai. Chaque relance va au journal des conversations (réglage « journal »).
- Écritures CRM du bot (parcours, page 14), coupées par défaut : recherche du prospect liée au bien (une par dossier ; celle de la phase 1
  si elle existe), lien du contact avec l'autre bien visité, action « bien à vendre » (type d'action VENDEUR) ; une seule fois chacune.
- Alerte WhatsApp au négociateur et à son assistante (modèle sh_alerte_nego) quand une visite est demandée ou qu'un bien à vendre est
  déclaré ; réglage « alerte_whatsapp » ; en essai, seulement aux numéros d'essai.

### Corrigé
- Fiche PDF : dépôt du fichier chez Meta jusqu'à 20 s (une fiche avec photos pèse près de 2 Mo ; 4 s ne suffisaient pas).

## 2.23.0

### Ajouté
- Fiche annonce PDF : photos autorisées (4 au plus, téléchargées d'abord, une photo en échec n'apparaît pas), accroche et description
  nettoyée de l'annonce, caractéristiques ; dans la langue du lead (noms et valeurs traduits, prix au format anglais) ; nom du fichier selon
  la langue. Toujours page blanche, sans marque, une seule fois.

## 2.22.0

### Ajouté
- Bot WhatsApp, bien encore en vente : statut du CRM (critère « Statut », diffusion web) lu à l'instant, gardé dans la copie locale
  (`statut_web`), rendu au bot (`en_vente` vrai / faux / inconnu, `statut_lu_le`) ; bien fictif : statut de l'application.
- Équipes prévenues quand un prospect s'intéresse à un bien qui n'est plus en vente.

## 2.21.1

### Corrigé
- Cartes rédigées : nombres groupés selon la langue (5 505 m², 225 000 € ; 5,505 m², €225,000), ponctuation française ; le nom de la commune
  n'est plus pris pour du français dans une ligne anglaise ; version des règles dans l'empreinte (cartes refaites quand les règles changent).

## 2.21.0

### Ajouté
- Bot WhatsApp, cartes du carrousel rédigées par l'IA de l'application (`lib/leads/cartes.js`) : une ligne par photo, qui donne envie
  à partir d'un fait de l'annonce ; chaque ligne est contrôlée (émoji, longueur, nombres et unités présents dans l'annonce, aucun
  montant hors prix, aucun superlatif, rien de réservé, pas de français en anglais), une langue sans 3 lignes valides n'est pas rendue.
  Rédigées en arrière-plan à l'envoi de l'ouverture et à la lecture du contexte, gardées avec le bien (`ld_biens.cartes`), refaites si
  l'annonce change, plafond IA du jour respecté ; rendues au bot (`bien_public.cartes`), y compris pour les autres biens.
- Client IA : `generer(prompt, schema, nom)` (rédaction structurée), en plus de la lecture des mails.
- Valeurs d'annonce en anglais (`lib/leads/traduction.js`, établie sur 739 biens réels) : `details_en`, seulement ce qui se traduit entièrement.

## 2.20.4

### Corrigé
- Bot WhatsApp, contenu de l'annonce : aucun montant autre que le prix ne sort (taxe foncière, charges, dépenses d'énergie,
  coûts, loyer ; une phrase de la description qui cite un montant est retirée entière) — slide 07 du script : « seul le prix de
  l'annonce est communicable ». Distances retirées : le CRM ne donne aucune unité, et « Piscine » (273) y est une distance.
- Retrait de l'alerte « demande à négocier le prix » : la demande d'engagement repart en escalade, comme le prévoit le script.

## 2.20.3

### Corrigé
- Bot WhatsApp : un prospect désinscrit qui envoie plusieurs messages ne déclenche qu'une alerte par 24 h (une par message avant).

## 2.20.2

### Ajouté
- Bot WhatsApp : les équipes sont prévenues quand un prospect désinscrit réécrit (le bot reste muet, un humain décide) et quand
  un prospect demande à négocier le prix (le bot lui propose visite ou rappel avec le négociateur).

## 2.20.1

### Corrigé
- Bot WhatsApp, mail « Lead qualifié » : l'échange cité ne reprend que la conversation en cours (depuis le dernier message
  d'ouverture) ; les conversations plus anciennes du même numéro n'y entrent plus.

## 2.20.0

### Modifié
- Bot WhatsApp, biens correspondants : le lieu dit par le prospect est compris. Une région (« région parisienne », « Île-de-France »,
  « Occitanie », « Pays basque »…) devient ses départements ; un département (« le 91 ») ne garde que les codes postaux qui
  commencent par son numéro (« contient 91 » ramenait aussi 19100) ; une commune est cherchée avec et sans traits d'union ni accents
  (« Onet-le-Château » ne trouvait rien). Recherche légère par terme (sans photos), puis chargement complet des seuls biens montrés ;
  départements mélangés dans le carrousel. Fonction `zonesDe` exportée par l'adaptateur Immofacile.
- Bot WhatsApp, couleur du contact : écrite dès que le délai du projet est connu ou change (événement `temperature`), sans attendre
  une sortie ; jamais réécrite si elle est déjà posée (le lead s'arrête et reprend quand il veut). Chaque écriture tentée reste
  dans une ligne « crm » (prévu, fait, déjà posée, erreur).
- `ecritures_crm` accepte une liste de numéros : seuls ces numéros sont écrits dans le CRM (essais sur un vrai contact).
  Un numéro d'essai peut porter `contact_crm`.

## 2.19.1

### Modifié
- Bot WhatsApp, biens correspondants : les copies des biens trouvés sont enregistrées en arrière-plan ; la réponse au bot n'attend plus (7,8 s mesurées avant).

## 2.19.0

### Ajouté
- Leads, bot WhatsApp : action « biens » (point `sh_biens`) : les biens EN VENTE et DIFFUSÉS qui correspondent à la recherche du
  prospect (lieu, type, budget mini et maxi, pièces, surface ; par défaut le code postal et le type du bien du dossier), avec photo,
  sans le bien de départ ni ceux déjà montrés, une seule requête au CRM. Champs publics et contenu public de l'annonce seulement ;
  chaque bien est copié dans l'application pour la fiche et la visite qui suivent. Adaptateur Immofacile : `biensCorrespondants`.
- Visite demandée sur un autre bien (`autre_bien_id` dans la sortie) : le message part au négociateur du bien d'origine ET à celui
  du nouveau bien, et cite les deux biens.

## 2.18.0

### Ajouté
- Leads, bot WhatsApp : tout le contenu public de l'annonce va au bot, lu dans le CRM avec le bien (même requête, même copie) :
  toutes les caractéristiques (terrain, salles d'eau, chauffage, DPE/GES et dépenses d'énergie, construction, vue,
  stationnement, distances, taxe foncière, charges…), titre et description (français, anglais), détail des pièces.
  Sauf les informations réservées au négociateur et les données internes : mandat, références, adresse, géolocalisation,
  cadastre, secteur, statut, honoraires, prix net vendeur, de départ, estimé, au m², vendeur et cause de la vente,
  occupation et bail, codes d'accès, points forts / faibles, documents et diagnostics, procédures, dates de fiche.
  Dans les textes, toute phrase avec un mail, un lien, un téléphone, une adresse ou un de ces sujets est retirée.
  La fiche PDF reprend jusqu'à 12 caractéristiques publiques.
- Projet connu du lead : en plus de son mail (phase 1), ses recherches actives dans le CRM (budget mini et maxi,
  surface, terrain, pièces, chambres, commune et rayon, délai, bien à revendre, usage, motif), jamais les notes internes
  ni les commentaires ; lecture limitée à 2,5 s et gardée 2 min. Le message du lead au portail est aussi transmis.
  Numéro d'essai : champs `projet` et `message`.

## 2.17.0

### Modifié
- Leads, bot WhatsApp : le bien que montre le bot passe par l'application. À chaque demande, il est relu dans le CRM
  (bien et photos en une seule requête) puis enregistré dans le catalogue local (`ld_biens`), et rendu depuis là.
  - Copie de moins de `fraicheur_bien_s` secondes (120 par défaut, réglage « bot ») : rendue sans appel au CRM.
  - Une seule relecture à la fois par bien dans un processus : une rafale d'appels = un appel au CRM.
  - CRM lent (plus de 3,5 s) ou en panne : la copie enregistrée est rendue, la relecture finit en arrière-plan.
  - Bien inexistant (404, ou 403 : réponse d'Immofacile pour un bien inconnu du site) : marqué supprimé.
  - Un seul enregistrement par bien (doublon d'une course entre processus supprimé).
- Le contexte, les mails aux équipes et la fiche PDF lisent tous le bien de cette façon.
- Phase 1 : quand un dossier est enregistré avec son bien, la copie du bien est préparée aussitôt, en arrière-plan,
  pour qu'au premier message du lead le bot n'attende pas un CRM lent (jusqu'à 11 s mesurés le 15/10/2026).

### Ajouté
- Biens fictifs : champ `fictif` de `ld_biens` (et `photos`, JSON). Un bien fictif n'existe que dans l'application :
  jamais demandé au CRM, jamais marqué supprimé par une synchronisation, jamais proposé au rapprochement des mails,
  sauf par sa référence exacte. Sert aux essais (numéros d'essai, leads d'essai).
- Numéro d'essai : champs `nom` et `email`, repris dans le mail aux équipes.
- Réglage « bot » `essai_routage` : pour un numéro d'essai, les mails partent aux vrais destinataires calculés (négociateur,
  assistant(e), remplaçant…) seulement s'ils sont aussi dans `adresses_essai` : le routage est essayé pour de vrai sans
  que le siège ni personne d'autre ne reçoive.

### Corrigé
- Le rapprochement des mails n'utilise le catalogue local qu'après une synchronisation complète : un catalogue
  partiel (rempli bien par bien par le bot) ne remplace plus le CRM.

## 2.16.1

### Modifié
- Leads, bot WhatsApp : le message envoyé aux équipes quand une conversation aboutit est un « lead qualifié » :
  objet « Lead qualifié WhatsApp · … » (distinct du message d'arrivée du lead), phrase d'introduction, et ligne « Score »
  (scores /100 du bien et, s'il y a lieu, du financement, des travaux et de la relocation ; barème signalé provisoire).
  Les alertes en cours de conversation (bien à vendre, annulation, message après transmission) gardent l'objet « WhatsApp · … ».

## 2.16.0

### Ajouté
- Leads : bloc « Leads : répondre au bot WhatsApp » (`dzf_leads_bot`), à mettre derrière un point d'API protégé par un jeton.
  - « contexte » : le dossier du numéro, les champs publics du bien lus dans le CRM à l'instant (type, pièces, chambres,
    surface, ville, code postal, prix, rien d'autre), le nom de la personne qui reçoit vraiment (remplaçant compris) ;
  - « evenement » : range la conversation (table `ld_bot`), écrit la couleur du contact et une action dans le CRM,
    prévient les équipes par mail selon les règles d'envoi en service ; un tour reçu deux fois n'est pas refait ;
  - « fiche » : fabrique la fiche PDF du bien (page blanche, sans marque) et l'envoie par WhatsApp, une seule fois par
    dossier, jamais après une désinscription.
  - Réglages dans le champ « bot » des réglages du client. Par défaut rien ne part : messages simulés, CRM non écrit.
    Mode « essai » : les messages ne vont qu'aux adresses d'essai ; des numéros d'essai tiennent lieu de prospect.
  - Photos du bien dans le contexte : seulement si le réglage « photos » nomme le dossier d'images publiques
    (ex. `pr_p`), en taille pleine, dans l'ordre de l'annonce, 10 au plus ; sans réglage, aucune photo.
- Immofacile : couleur du contact (`couleurContact`), notée sans être envoyée en mode ombre ; photos d'un bien
  par dossier d'images (`photosBien`, lecture seule).
- PDF : option `producteur` (propriété du document), vide pour un document sans marque.

## 2.15.7

### Corrigé
- Immofacile : un bien dont l'annonce affiche une commune voisine a deux codes postaux (le réel et celui
  « internet »). Seul celui d'internet était comparé : un mail citant le code postal réel était rejeté
  (« bien trouvé mais contredit par le mail »). Les deux sont maintenant acceptés, pour le code postal comme
  pour la ville ; un autre département que les deux reste une contradiction.

## 2.15.6

### Corrigé
- Immofacile, recherche d'un contact par e-mail : le « _ » d'une adresse y est lu comme un joker et, pour certaines
  adresses, la recherche ne répond jamais. Le lead restait « à vérifier » (« recherche du contact CRM indisponible »)
  et chaque reprise échouait de la même façon. Le « _ » est maintenant échappé : même contact retrouvé, en moins
  d'une seconde.
- Référence renumérotée dans le CRM après le premier mail d'un prospect : le bien n'était plus retrouvé au
  retraitement. Le bien du dossier déjà ouvert pour cette même référence est repris, seulement si un fait du mail
  le confirme (prix, code postal, ville…) ; une alerte le signale.

### Amélioré
- Table des leads : index sur le mail d'origine (les tables de lecture qui partent du mail relisaient toute la table).

## 2.15.5

### Ajouté
- « Leads : rattraper des leads » : option « Envoyer les leads devenus prêts » (décochée : le CRM est écrit, aucun
  mail ne part) ; option « En arrière-plan » déclarée, à décocher pour un lancement en ligne de commande
  (`saltcorn run-trigger`), où un travail de fond serait coupé à la fin du processus.

## 2.15.4

### Corrigé
- Mails restés sans lead (traitement interrompu : verrou, CRM trop lent, arrivée en rafale) : rien ne les reprenait
  quand le workflow « chaque heure » n'est pas installé. La reprise horaire « Leads : reprendre les échecs CRM
  récents » les retraite maintenant (7 derniers jours, 40 par passe).

### Ajouté
- « Leads : rattraper des leads (CRM + envoi) » : sans numéros, cherche lui-même depuis une date les mails jamais
  traités, les leads complets bloqués par la seule lecture, les références à suffixe du CRM et les leads prêts jamais
  envoyés ; « leads à laisser de côté » ; tourne en arrière-plan (rapport dans Fichiers). Requêtes vérifiées sur
  PostgreSQL 16.

## 2.15.3

### Ajouté
- « Leads : rattraper des leads précis (CRM + envoi) » : retraite les leads choisis avec la version actuelle.
  « simuler » : lecture seule (CRM en ombre, aucun gabarit appris, rien d'enregistré ni d'envoyé), rapport de ce qui
  serait fait ; « appliquer » : retraitement réel puis envoi une seule fois (clé de l'envoi normal). Un contact saisi à
  la main est retrouvé et mis à jour, pas recréé. `traiterMail` accepte `simulation`.

## 2.15.2

### Corrigé
- Un lead devenu « prêt » après une reprise (écriture CRM reprise, relecture IA du lendemain, fiche par téléphone…)
  n'était jamais envoyé : les reprises n'envoient rien. « Leads : reprises et entretien » envoie maintenant, une seule
  fois, les leads prêts des N derniers jours (3 par défaut) dont aucun destinataire n'a été servi, avec la même clé que
  l'envoi normal (jamais de doublon). Les leads repris de l'ancien système sont écartés. Test :
  `tests/envoi-devenus-prets.test.cjs`. Branché sur la reprise horaire « Leads : reprendre les échecs CRM récents »
  (celle qui tourne en production), qui réessaie aussi désormais les envois en échec.

## 2.15.1

### Corrigé
- Lecture « à vérifier » (nouvel expéditeur, règles générales, complétée par l'IA) : un lead n'est plus bloqué quand
  tout est prouvé. Contrôle automatique : bien trouvé (confiance suffisante) et négociateur, contact joignable,
  chaque valeur lue (nom, prénom, e-mail, téléphone, référence, prix, code postal) retrouvée dans le mail, prix et
  code postal du mail identiques à ceux du bien. Validé : le motif devient une alerte et le lead suit le circuit
  normal (CRM et envoi). Sinon le motif dit pourquoi (« prix du mail 266 000 € ≠ prix du bien 299 900 € »). Un autre
  doute (vendeur, bien sur deux critères…) garde la main humaine.
- Référence avec suffixe du CRM : « 33074 » (portail) retrouve « 33074-EXCL » (Immofacile, recherche exacte),
  seulement avec un fait concordant (code postal, ville, prix) ou si la référence complète est écrite dans le mail.
- Villes : « Ste-Croix » = « Sainte Croix » (seul « St » = « Saint » était reconnu).

## 2.15.0

### Ajouté
- Conditions sur les règles d'envoi et les copies : `prix_au_dela`, `prix_jusqu_a`, `types_bien`, `codes_postaux`
  (débuts), `portails`, `natures` (listes séparées par des virgules). Tout ce qui est rempli doit être vrai ;
  une information inconnue du lead ne remplit pas la condition. Fourchette de prix = les deux bornes.
- « Si / sinon » : une règle dont la condition n'est pas remplie est écartée et la suivante s'applique. Priorité :
  personne, puis groupe ou agence, puis tout le monde ; à niveau égal, la règle avec condition remplie passe devant.
- Le pipeline donne au routage le prix, le type et le code postal du bien (CRM, sinon le mail), le portail et la
  nature. Le bloc « Leads : qui reçoit ? » prend ces valeurs pour tester ; la vue « qui reçoit aujourd'hui » affiche
  les conditions sans les appliquer. La trace dit pourquoi une règle ou une copie est écartée.

## 2.14.18

### Ajouté
- Copies ciblées avec seuil de prix : colonne facultative `prix_au_dela` sur la table des copies
  (`destinataire_custom`, ou `ld_siege`). La copie ne part que si le prix du bien du lead la dépasse strictement.
  Prix inconnu : pas de copie, et la raison est notée dans la trace. Fonctionne avec toutes les portées
  (« personnes », « agence », « groupe », « tous »). Le bloc « Leads : qui reçoit ? » prend un prix à tester, et la
  table « qui reçoit aujourd'hui » affiche la copie avec sa condition. Test : `tests/routage-tables.test.cjs`.

## 2.14.17

### Corrigé
- Routage lu dans les tables (équipe, absences, règles) : l'agence CRM de chaque personne (`agency_id`) n'était pas
  reprise. Le repli « agence du négociateur du bien » ne trouvait donc jamais rien, et un lead dont le bien arrive
  sans agence retombait sur la boîte de réception. Test : `tests/routage-tables.test.cjs`.

## 2.14.16

### Corrigé
- Réaffectation d'une période : quand le négociateur lu dans le CRM ne se retrouve pas dans l'annuaire, l'agence
  est prise sur le négociateur retenu sur le lead. Le rapport donne, par contact, les deux négociateurs et la
  personne trouvée, et en tête l'annuaire vu par l'outil (personnes, dont avec agence).

## 2.14.15

### Corrigé
- « Leads : corriger les affectations CRM d'une période » : chaque contact échouait avant tout contrôle
  (« Cannot read properties of undefined (reading 'getRow') ») ; la table des mails est désormais prise par son nom,
  comme dans le reste du module. Les tests simulent les tables telles qu'elles sont, pour attraper ce cas.

## 2.14.14

### Corrigé
- Agence d'un lead : quand le CRM ne renvoie pas l'agence du bien, on prend celle du négociateur du bien avant de
  regarder la boîte qui a reçu le mail. Sans ce repli, les leads reçus sur la boîte centrale partaient tous chez
  l'agence qui la déclare, quel que soit le bien. Test : `tests/agence.test.cjs`.

### Ajouté
- « Leads : corriger les affectations CRM d'une période » : option **Simuler** (cochée par défaut, n'écrit rien,
  rapport seulement) et option **agence erronée** (id CRM) : seuls les contacts encore rangés dans cette agence
  sont corrigés, et seulement leur agence ; nos leads de la période qui portaient son nom sont alignés.
  Attention : un déclencheur existant sans ces réglages simule désormais au lieu d'écrire.
  Test : `tests/reaffectation-cible.test.cjs`.

## 2.14.2

### Corrigé
- « Qui reçoit un lead » (`dzf_lead_qui_recoit`, table `vue_routage`) : une personne inactive sans remplaçant n'est plus
  marquée « remplacé » ; elle est marquée `inactif` (colonne écrite si elle existe). « Remplacé » = quelqu'un reçoit
  à sa place (congé, mi-temps, départ avec remplaçant), ou personne active qui ne reçoit pas elle-même.

## 2.14.1

- Gabarits et lecture par l'IA :
  - chaque valeur doit avoir la forme de son champ (e-mail, téléphone, nom, ville, code postal, type, prix, surface, pièces, référence) ;
  - un motif doit s'appuyer sur un libellé du mail ;
  - une valeur invalide est refusée à l'apprentissage et à la lecture. Cela évite les erreurs vues dans les anciens gabarits : « Bonjour » lu comme ville, « contact » comme nom, numéro d'assistance du portail comme téléphone.
- Valeurs lues par un gabarit ou par l'IA : mêmes contrôles que les règles (numéros de l'équipe, de l'agence ou du portail ; adresses de l'agence ; relais).
- Nouvelle page « Leads : suivi en direct » (/dysizz-flow/leads/suivi, administrateur) :
  - chiffres par statut ;
  - erreurs d'IA et envois en échec ;
  - erreurs en tête, recherche par e-mail, nom ou référence ;
  - détail de chaque lead avec l'origine de chaque valeur ;
  - rechargement toutes les 30 s.

## 2.14.0

Vérité des mails : chaque mail d'AMBS (8 675) a été lu et comparé au moteur, portail par portail, champ par champ.
Le vrai bien de chaque mail est établi indépendamment du moteur, par la référence présente dans le mail, confirmée par le catalogue Immofacile.

### Bien : trouver le BON bien
- Recherche par critères refaite. Chaque bien du catalogue est noté :
  - le prix est obligatoire, avec au moins un autre fait concordant (surface, pièces, commune ou code postal) ;
  - le type ne filtre plus : « Propriété » sur Leboncoin est une « Maison » dans le CRM ;
  - le bien doit être seul en tête, sinon le lead part en non automatisé avec les biens possibles indiqués.
- Référence donnée mais absente du catalogue (annonce retirée, bien vendu) : il faut deux faits concordants en plus du prix. Le département seul ne suffit jamais. Un prospect était sinon rattaché à un autre bien au même prix.
- Toutes les références du mail sont essayées : celle de l'agence, le mandat, celle du portail, la clé du lien Adapt, l'identifiant Immofacile. L'ordre reste celui de la procédure décrite au client (complète, sans le dernier caractère, segments de droite à gauche), puis les paires de segments.
- Force de la preuve selon la source :
  - identifiant de diffusion (8 caractères ou plus) : un écart toléré et signalé ;
  - référence de l'agence : forte, même courte ;
  - pour une référence exacte de l'agence, un lieu différent (commune voisine affichée) est signalé, pas rejeté.
- Lieu approximatif (Leboncoin, Green-Acres, Rightmove, French-Property, Propriétés le Figaro) : un désaccord de ville ou de code postal n'est jamais une contradiction.
- Surface : jamais celle du terrain, du jardin ou du parc (« JARDIN 2000 M2 », « sur un terrain de 1 390 m² ») ; sauf si le bien est un terrain.
- Projet de recherche tiré du bien : valeurs exactes du bien, sans marge (règle d'AMBS).

### Lecture des portails
- Leboncoin : prix lu dans les réponses sans ligne « Référence » ; ville de l'annonce marquée approximative.
- Green-Acres :
  - la carte ☎/✉ de l'acheteur passe avant un numéro de négociateur cité dans le fil ;
  - la carte de l'agence n'est jamais prise ;
  - « 1234567a-1551 » donne la référence 1551 ;
  - le numéro de mandat est essayé aussi.
- Rightmove : la mention légale « Firm Reference No. » n'est plus prise pour la référence ; « 12345_12345_1234 » donne 1234.
- Figaro : « Annonce 1234-56789 » donne la référence 1234.
- Giraffe : « 1234_Nom » donne 1234.
- Kyero : « réf/id : A/B » est lu.
- Superimmo : prix, ville et code postal lus.
- JamesEdition : nom, e-mail et téléphone du prospect lus.
- Bien'ici : bloc « Rappel de l'annonce » collé au message.
- Ma-Propriété : plus jamais de prix pris dans une adresse web.
- Texte : espace des milliers abîmé par l'encodage (« 136���000 € ») et champs collés (« VillePrice: », « m²86460 ») réparés avant lecture.

### Contact
- Téléphone : aucun indicatif inventé.
  - « 07956288684 » donne +44 ;
  - un numéro à 9 chiffres sans indicatif prend celui du contexte (pays indiqué, e-mail, agence du Sénégal), sinon il reste tel qu'écrit, avec une remarque.
- Civilité retirée du nom (« M Habitat Square », « Mr Andrew ») ; une initiale seule n'est pas un prénom.
- Nom de société affiché (« A DUPONT RENOVATION SERVICES ») : le nom vient de la signature (« Léa MARTIN 06… Envoyé depuis… »).

### Tri
- Un membre de l'équipe qui écrit depuis une adresse personnelle (nom affiché = une personne des réglages) : interne, jamais un prospect.
- Hameçonnage (« a partagé un document », « Expire le », fausse marque WeTransfer, lien vers un autre site) : alerte, jamais transmis.
- Démarchage mieux reconnu (« fondateur de », « nous transformons vos photos… ») ; un acheteur qui parle de la visite virtuelle n'est plus pris pour un démarcheur.

### Mesures (8 675 mails, avant → après)
- Bon bien : 4 531 → 4 570.
- Bien présent dans le mail mais non trouvé : 57 → 7. Les 7 restants sont ambigus pour de bon : même bien sous deux mandats, ou fil de réponses sans le bien.
- Mauvais bien : 2 → 0. Le cas restant compté par l'outil est un faux écart de la vérité, relu à la main.
- Leads complets (contact + bon bien) : 4 507 prêts. Les 18 autres sont non automatisés pour une raison vérifiée :
  - pas d'e-mail ;
  - démarchage ;
  - message de test ;
  - nouvel expéditeur ;
  - agence sans négociateur par défaut.

## 2.13.9

Corrections venues de l'audit complet des 8 675 mails reçus par AMBS. Pour chaque mail, on a comparé trois choses : le contenu du mail, ce que l'ancien système a extrait et écrit dans Immofacile, et ce que le moteur écrirait.
- Téléphone : un numéro de l'équipe ou de l'agence n'est plus jamais pris pour celui du prospect. C'était le cas pour :
  - la signature d'une négociatrice citée dans une relance ;
  - le numéro de l'agence dans l'accusé de réception Green-Acres ;
  - le standard d'un portail en bas de page ;
  - un numéro de TVA ;
  - les numéros bidon (06 00 00 00 00).
  - Les numéros de l'équipe sont lus dans les fiches des personnes. Un réglage « téléphones exclus » permet d'en ajouter d'autres.
- E-mail :
  - une adresse collée au mot suivant (« …@gmail.comdans ») est coupée à la bonne extension ;
  - une adresse « contact@ » ou « info@ » donnée par le prospect sous un libellé e-mail est gardée.
- Noms :
  - la casse est corrigée avant l'écriture dans le CRM (« FONTAINE », « nicolas » deviennent « Fontaine », « Nicolas ») ;
  - un pseudo avec des chiffres n'est jamais un nom ;
  - un seul mot recopié en prénom et en nom n'est rangé qu'une fois ;
  - les mots de service (« secrétariat », « comptabilité ») ne sont jamais des noms.
- Contact sans e-mail : Immofacile ne crée pas de contact sans e-mail, donc le lead passe « à vérifier » au lieu d'échouer.
- Lead non automatisé (à vérifier, à trier) : rien n'est écrit dans le CRM, comme dans l'ancien système. Le réglage « écrire aussi les leads à vérifier » permet de changer ce comportement.
- Sources :
  - CessionPME : une « prise de contact sur l'annonce » est un lead ;
  - Huisenaanbod : le mail est lu dans sa version HTML quand le texte brut n'est qu'un gabarit vide ;
  - création de compte sur un site d'agence, avec le client mais sans bien : transmise à la main au lieu d'être ignorée ;
  - Properstar : le nom est lu dans les demandes de visite.

## 2.13.8

- Nouveau bloc « Leads : vérifier et corriger les gabarits d'un ancien système ». Il vérifie chaque gabarit sur les vrais mails reçus, champ par champ.
  - Pour chaque gabarit actif, il cherche les mails qu'il reconnaît et applique chacun de ses motifs.
  - Il compare avec une lecture de référence du même mail : celle des règles quand elles lisent tout le mail, sinon celle de l'IA (nombre d'appels plafonné).
  - Il contrôle aussi chaque valeur : e-mail valide et hors agence, téléphone valide, nom qui n'est ni un rôle ni un mot vide, référence non vide.
  - Un champ est gardé s'il a lu juste au moins 3 fois, sans aucune erreur. Sinon il est retiré, de même qu'un champ impossible à vérifier (sauf le message du prospect).
  - Le gabarit est retiré s'il ne reconnaît aucun mail, s'il reconnaît les mails d'un autre portail ou des mails qui ne sont pas des leads, ou s'il ne lui reste pas de quoi joindre le prospect avec son nom ou le bien.
  - Les mails que ni les règles ni les gabarits ne savent lire sont lus par l'IA, qui en apprend de nouveaux gabarits.
  - Simulation par défaut. En écriture, les gabarits vérifiés lisent seuls, les gabarits retirés passent en quarantaine (rien n'est effacé) et les gabarits appris sont ajoutés.
  - Le rapport, sans donnée personnelle, arrive dans Fichiers.

## 2.13.7

- Une table Postgres qui porte le nom d'une table à créer, mais que Saltcorn ne connaît pas (reste d'un essai, d'un ancien plugin ou d'un script), bloquait toute l'installation avec « relation "ld_mails" already exists ».
  - Elle est maintenant renommée « <nom>_ancienne_<date> ». Rien n'est effacé : ses données restent.
  - Le bloc « Leads : préparer les tables » dit quelles tables ont été mises de côté.

## 2.13.6

- Serveur à plusieurs processus : une table ou un workflow créé par dysizz-flow est vu partout, sans redémarrage.
  - Avant, seul le processus qui l'avait créé le voyait. Les autres disaient « table absente », ou « relation … already exists » quand on relançait la création.
  - Le modèle du Catalogue, le bloc « Leads : préparer les tables », l'éditeur et les écouteurs préviennent maintenant tous les processus, une fois la requête terminée.
  - Une table déjà créée par un autre processus est retrouvée en base au lieu d'être recréée.

## 2.13.5

Corrections venues du contrôle du CRM sur 50 vrais leads (lecture seule).
- Consentement : un consentement déjà posé sur la fiche n'est plus remplacé.
  - La recherche de contacts d'Immofacile ne renvoie pas le consentement. Le moteur relit donc la fiche trouvée avant de décider.
  - Si la fiche ne peut pas être relue, aucun consentement n'est posé et le lead passe « à vérifier ».
- Motif du consentement : 64 caractères au plus (limite d'Immofacile). Le nom du portail est raccourci, la date est toujours gardée.
- Idealista : l'e-mail du prospect est lu même quand sa ligne contient aussi un lien vers Idealista.
- Contrôle du CRM, plus précis :
  - « autre fiche » dit si c'est un doublon dans le CRM (même e-mail ou même téléphone) ou une vraie différence, et comment le moteur l'a trouvée ;
  - un e-mail ou un téléphone présent dans le mail mais non lu par le moteur est signalé à part ;
  - un consentement que le moteur remplacerait est signalé.

## 2.13.4

- Réponse de l'équipe (« Re : ») à un prospect que le système ne connaît pas : elle n'est plus perdue.
  - Si le mail cité contient un prospect (e-mail, relais du portail, téléphone ou message), c'est peut-être la seule trace d'un lead jamais reçu : le mail est transféré à « non automatisé », pour être vérifié.
  - Rien n'est écrit dans le CRM. Sans prospect cité (message interne), rien ne change : rien à faire.
  - Vu au banc d'essai : 58 mails de ce type sur 8 672.

## 2.13.3

- Banc d'essai et contrôle du CRM en arrière-plan : on voit où ils en sont, et ils ne peuvent plus tourner sans fin.
  - Un nouveau clic pendant le travail montre l'étape et l'avancement (ex. « rejeu du moteur : 3 200 / 8 627 »).
  - Délais maximaux : 90 s par lecture par l'IA, 1 min par lecture Immofacile, 2 min par lead contrôlé, 2 h en tout. Au-delà, « …-erreur.json » donne la dernière étape atteinte.
  - Un travail resté bloqué n'empêche plus d'en relancer un (verrou libéré après 2 h).
  - Le travail tourne dans un contexte propre (même tenant, connexions communes), plus dans celui de la requête du bouton.
- Contrôle du CRM : 50 leads par défaut.
- Rapprochement : une référence très courte (moins de 4 caractères, ex. « 12 ») n'est plus une preuve suffisante à elle seule. Le bien doit être confirmé par les faits du mail (ville, code postal, prix, surface).
- Giraffe : une référence accolée à des lettres dans le nom du projet (ex. « AGX12345 ») est lue.
- Zefir : quand le mail dit « Coordonnées de l'acheteur : » avec le nom sur la ligne suivante, c'est ce nom qui est lu. Avant, « l'acheteur » était pris pour le nom du prospect.
- Banc d'essai et contrôle du CRM : les domaines de l'agence sont repris des réglages Leads et des boîtes des agences (hors messageries publiques). Le champ ne sert plus qu'à en ajouter : laissé vide, il faisait prendre les réponses de l'équipe (« Re : ») pour des prospects.
- Tous les portails, l'IA et les gabarits : un rôle (acheteur, acquéreur, prospect, contact, client, internaute, vendeur, madame, monsieur…) n'est jamais retenu comme prénom ou nom, donc jamais écrit dans le CRM.

## 2.13.2

- Banc d'essai et contrôle du CRM : ils tournent en arrière-plan. Le bouton « Tester » répond tout de suite et le rapport arrive dans Fichiers à la fin. Avant, un travail de plusieurs minutes (IA, lectures Immofacile) faisait couper la requête par le proxy, avec l'erreur « Bad Gateway ».
  - Si le travail échoue, un fichier « …-erreur.json » dit pourquoi.
  - Un seul banc (ou contrôle) à la fois : un deuxième clic répond « déjà en cours ».
  - Réglage « En arrière-plan » : décoché, le bouton attend la fin.

## 2.13.1

- Nouveau bloc « Leads : contrôle du CRM (fiches ↔ mails) », en lecture seule. Pour des leads déjà écrits dans le CRM (par l'ancien système, ou par celui-ci une fois en service), il relit chaque fiche et la compare avec le mail d'origine et avec ce que le moteur ferait. Rien n'est écrit, et le rapport ne contient aucune donnée personnelle.
  - **Recherche** : le moteur cherche le contact et le bien dans le vrai CRM, en lecture seule. On voit s'il retrouve la même fiche que l'ancien, ou s'il en créerait une.
  - **Lecture** : e-mail, téléphone, prénom et nom de la fiche comparés au mail.
  - **Fiche** : origine, groupe « Demandeur », négociateur et agence du bien, bien suivi, consentement (présence, motif de 64 caractères au plus, date, preuve).
  - **Écriture** : chaque valeur que le moteur écrirait, contrôlée au bon format et comparée à la fiche réelle. Cela couvre e-mail, téléphone ou mobile, prénom, nom, origine, négociateur, agence, bien suivi et consentement.
- Immofacile : lecture des biens suivis d'un contact et du détail de son consentement, permise en lecture seule.
- Leads, gabarits : un gabarit ne lit seul un mail qui part sans vérification que s'il a été confirmé par l'IA au moins 3 fois, sans échec. Sinon le mail est à vérifier, comme un mail lu par l'IA ou par les règles générales.
- Leads, gabarits d'un ancien système : ils sont repris comme **candidats**, à confirmer par l'IA avant de servir. Sur les vrais mails d'AMBS, 84 gabarits « actifs » de l'ancien avaient presque tous 0 observation, et ceux qui ont servi au banc donnaient un mauvais e-mail 4 fois sur 11.
- Banc d'essai, diagnostic des écarts :
  - pour chaque écart, le motif et la règle de l'ancien système (anonymisés) ;
  - quand les deux systèmes ne trouvent pas le même bien, la ligne du mail (anonymisée) où l'ancien avait lu sa référence ou l'identifiant du bien ;
  - un bien entré dans le catalogue après le mail est signalé à part.
- Banc d'essai, présentation : les exemples montrent d'abord les écarts graves (autre bien, autre e-mail ou téléphone, autre identité, lead perdu), et le rapport indique les domaines de l'agence utilisés.
- Banc d'essai : l'IA lit 100 mails par défaut (0 pour la couper), y compris depuis un déclencheur réglé avant cette version.

## 2.13.0

Banc d'essai complet (règles, gabarits, IA) et références lues d'après les vrais mails.

- Banc d'essai : les gabarits de l'ancien système (table `gabarit_version`) ou ceux de la solution Leads (`ld_gabarits`) sont copiés en mémoire et utilisés pendant le rejeu. Le banc n'écrit plus rien, même dans les gabarits.
- Banc d'essai : option « IA : nombre de mails lus par l'IA ». L'IA réglée dans les réglages Leads lit un échantillon des mails que ni les règles ni les gabarits ne savent lire, réparti entre les portails. Ce qu'elle apprend sert ensuite aux autres mails de la même forme, comme en production.
- Banc d'essai : chaque étage de lecture est mesuré à part (règles, gabarit, IA), et un mail qui aurait eu besoin de l'IA sans l'avoir eue est compté « IA non appelée » au lieu de fausser la décision.
- French-Property : la référence retenue est celle du bien (« Détails du bien - Réf. », « votre bien N »), celle de la demande devient la référence du portail. L'identifiant du bien placé sous « Détails du bien » est lu et n'est plus pris pour le prix. La commune est lue après le département.
- Arkadia : l'identifiant Arkadia (« ABCD-T… ») et la référence de l'agence sont lus dans l'objet.
- Kyero : la référence est lue (« [F3FB…] »).
- Moulin.nl : titre, référence de l'objet (« (…) ») et identifiant du portail lus.
- Nouveau bloc « Leads : recevoir un mail rangé par un autre système » : recopie un mail déjà rangé par un ancien système dans la table des mails reçus, une seule fois, puis lance le traitement. La solution tourne ainsi en mode ombre à côté de l'ancien, sans deuxième connexion à la boîte.

## 2.12.2

Corrections tirées du banc d'essai sur les 8 612 vrais mails d'AMBS.

- Un mail qui n'est pas un lead (ni client ni bien : expéditeur inconnu, réponse à une campagne) n'est plus transféré au « non automatisé » ; seuls les leads à qui il manque quelque chose (bien, agence, négociateur, contact) et les mails directs d'un particulier y partent.
- Réponse d'absence reconnue à son texte (objet « Re : … »), avec deux signes obligatoires (l'absence et « pour toute demande… » / « je n'aurai pas accès… ») ; jamais pour un mail de portail.
- Démarchage : un acheteur qui demande une brochure ou cite le site internet n'est plus signalé (règle resserrée sur les vrais signes de démarchage).
- Zefir : « Un acheteur Zefir souhaite visiter… » est un lead acheteur (et non une estimation) ; coordonnées, bien, prix, ville et code postal lus.
- Banc d'essai : toute valeur après « Libellé : » est masquée (un nom qui revenait souvent pouvait passer) ; identité comparée prénom + nom ensemble ; e-mail relais compté ; forme des références (lettres → A, chiffres → 9) ; raison du rejet d'un bien ; bien de l'ancien absent du catalogue signalé à part.

## 2.12.1

- Leads, site d'agence (AC3) : une « création de compte » n'est un lead que si le mail porte le client (e-mail ou téléphone) et un bien.
- Banc d'essai : quelques exemples anonymisés de chaque portail, même sans écart (voir la forme des mails).
- Leads, site d'agence (AC3) : la source est l'agence nommée dans la demande (« Demande auprès de SELECTION HABITAT » → Selection Habitat), jamais « AC3 » ; dans le CRM, l'origine est celle du site de cette agence (réglage `sites`, sinon l'origine qui porte son nom).
- Nouveau bloc « Leads : banc d'essai sur les mails d'un ancien système » : rejoue le traitement sur les mails déjà reçus et compare, mail par mail, avec ce que l'ancien système avait trouvé (source, e-mail, téléphone, nom, prénom, référence, bien, agence, négociateur, décision). Lecture seule. Rapport sans donnée personnelle dans Fichiers : accords par portail et par champ, type de chaque écart, squelette anonymisé des mails en écart.
- Leads : alerte quand le motif du consentement dépasse 64 caractères (Immofacile coupe au-delà).

## 2.12.0

- Leads : un lead qui ne peut pas être automatisé (bien, agence, négociateur ou contact introuvable, expéditeur inconnu) est **transféré tel quel**, avec son objet d'origine, à l'adresse réglée dans `adresse_non_automatise` (ex. une boîte « non automatisé »). Plusieurs adresses possibles. Sans adresse : rien ne part, comme avant.
- Leads : format des mails envoyés au choix (`format_envoi`) : `resume` (fiche du lead, défaut) ou `origine` (le mail reçu tel quel, son objet d'origine, l'en-tête d'origine et la liste des destinataires).
- Leads : un mail d'un portail connu dont l'objet n'est pas reconnu, mais qui porte les coordonnées d'un prospect et un bien, est traité comme un lead (alerte notée) : un portail qui change ses objets ne fait plus perdre de leads en silence.
- Portails déclarés par le client (`ld_portails`) : une adresse exacte en plus des domaines (formulaire d'un site qui écrit depuis le domaine de l'agence) ; champ `origine` (code d'une origine du CRM). Réglage `origine_defaut` : origine utilisée quand le portail n'en a pas.

## 2.11.1

- Leads : l'équipe et les règles d'envoi peuvent être lues dans les tables d'une application (ex. écrans Gestion : `equipe`, `absence`, `regle_envoi`, `destinataire_custom`), avec l'identifiant du CRM de chaque personne (réglage `routage_tables` de `ld_reglages`, ex. `{"equipe":"equipe","absence":"absence","regle":"regle_envoi","copies":"destinataire_custom","id":"user_id"}`). Une seule source pour l'équipe.
- Routage « tables » : option `id` (colonne de l'équipe qui porte l'identifiant utilisé sur les biens). Testé.
- Bloc « Leads : reprendre les gabarits d'un ancien système » : les gabarits de lecture appris (ex. table `gabarit_version`) sont repris ; plus besoin de l'IA pour ces formes de mails.

## 2.11.0

Tout le backend des leads immobiliers est maintenant dans dysizz-flow, avec des blocs réutilisables : le plugin dysizz-leads n'est plus nécessaire (le désinstaller).

- **Catalogue** : deux modèles.
  - « Leads immobiliers : traiter chaque mail reçu » : lecture, bien, agence et contact, consentement anti-démarchage, qui reçoit, CRM (ombre ou réel), enregistrement, puis **envoi du lead aux destinataires**. Crée les tables à l'installation.
  - « Leads immobiliers : chaque heure » : catalogue des biens, reprises des mails restés sans lead, envois en échec réessayés, conservation.
- **Blocs Leads** (catégorie « Leads immobiliers ») : préparer les tables, préparer le mail reçu, lire, retrouver le bien, contact, consentement, qui reçoit, écrire dans le CRM, enregistrer, préparer les mails du lead, traiter en un bloc, synchroniser le catalogue, reprises et entretien. Les tables portent un **préfixe réglable** (`ld_` par défaut) : plusieurs jeux de tables possibles.
- Tables complétées d'après les tables de l'ancien système : groupes, valeurs lues et leur provenance, messages des demandes, copies ciblées (agence, groupe, personnes), règles par agence ou par groupe, remplaçant en cas de départ, nouvelles colonnes des biens et de l'équipe.
- **Nouveaux blocs génériques** :
  - « Table : créer ou compléter » : crée une table ou ajoute les champs qui manquent (liens, listes de choix, droits, index), sans jamais rien supprimer ;
  - « Mail : envoyer une seule fois (avec reprise) » : une clé par envoi, jamais deux fois, échec noté ; « Mail : reprendre les envois en échec », abandon après 5 essais ou une erreur définitive ; mode « simuler ».
- Modèles du Catalogue : canal du déclencheur (écouteur de boîte mail) et blocs lancés une fois à l'installation.
- Plus aucune minuterie cachée : les tâches horaires sont un workflow visible.

## 2.10.0

- Leads, routage « tables » : **copies ciblées**. Une adresse de `destinataire_custom` peut recevoir en copie :
  - tous les leads (`portee` = « tous », comme avant) ;
  - ou seulement ceux d'une agence (`agence`), d'un groupe (`groupe`, membres au moment de l'envoi) ou de personnes choisies (`personnes` = "3,7,9").
- Moteur : `conf.copies` = `[{ email, nom, cible }]` à côté de `conf.siege`.
- Éditeur de workflows : les workflows faits à la main (comme `automatisation`) s'affichent enfin reliés.
  - « Étape suivante » écrite en JavaScript : noms d'étapes avec ou sans guillemets, conditions imbriquées (`a ? x : (b ? y : z)`). Chaque lien porte sa condition en clair (« si gabarit », « sinon »), en vert ou en rouge.
  - Rangement en couches : chaque étape sous celles qui y mènent, moins de croisements, retours en arrière ignorés.
  - Un grand workflow s'ouvre en haut, à une taille lisible ; « Tout voir » montre l'ensemble.
- Moteur leads **en étapes** (`etapeLire`, `etapeBien`, `etapeContact`, `etapeConsentement`, `etapeDestinataires`) : chacune peut être un bloc de workflow (dysizz-leads 1.4). `traiter` les enchaîne ; résultat identique, vérifié mail par mail, y compris quand le dossier passe par le contexte JSON d'un workflow (`tests/etapes.test.cjs`).
- Bloc « Verrou » : peut attendre que le verrou se libère (réglage « attendre jusqu'à », en secondes), puis s'arrêter en erreur si le temps est dépassé.
- Immofacile : le jeton est gardé d'un adaptateur à l'autre (clé = empreinte de l'adresse, du site et des identifiants) : un workflow en étapes ne redemande pas un jeton à chaque étape.

## 2.9.0

- Éditeur de workflows :
  - Le déclencheur montre qui lance réellement le workflow (« Lancé à chaque ajout dans action_lot »). Ce sont les déclencheurs de table (bloc « Lancer un autre workflow ») et les étapes d'autres workflows. Avant, il affichait « À la main ».
  - La liste des lanceurs, avec un lien vers chacun, est dans le panneau du déclencheur. La liste des workflows les résume (« lancé par 34 déclencheurs sur lead, lead_bien… »).
  - La condition « seulement si » est écrite en clair dans chaque étape, et plus seulement sous forme d'icône.
  - Police du kit partout : certains textes passaient en police serif du navigateur.
  - Astuces : le bouton `{ }` ne passe plus à la ligne.
- Aide du filtre des blocs de table : « modifier » et « supprimer » refusent un filtre vide.

## 2.8.0

- **Lancer un autre workflow** :
  - un contexte vide (`{}`) transmet bien tout le contexte actuel, comme l'annonce l'aide (avant : le workflow recevait un contexte vide) ;
  - lancé par un déclencheur de table, le workflow voit chaque colonne de la ligne, `null` si elle est vide : une condition « only if » sur un champ laissé vide ne bloque plus le workflow en « Running » ;
  - option `cumuler` : pendant un regroupement, les valeurs d'une rafale sont réunies en liste (ex. les leads touchés) ; `"*"` ou plus de 2000 valeurs donnent `null` (= tout recalculer).
- **Table : lire (SQL)** : `$1` dans la requête reçoit la liste des clés à recalculer (null = tout) ; les commentaires `--` et `/* */` sont acceptés ; une liste de clés vide ne lit rien.
- **Table : modifier** : option `ignorer_vides` pour les modifications en lot (seuls les champs remplis s'appliquent, seuls les critères posés filtrent ; un filtre vide est refusé).
- Blocs d'écriture de table (ajouter, modifier, tenir à jour) : une écriture refusée par Saltcorn (droits, champ protégé) devient une erreur ; avant, le bloc annonçait un succès.
- Moteur : un réglage JSON enregistré comme objet voit ses `{{ }}` remplacés à chaque niveau.
- **Leads : règles d'envoi lues dans les tables** : règle pour un **groupe** ou une **agence** (les personnes de l'équipe qui en font partie), une règle personnelle passe avant ; un groupe vide ne vise personne (et non plus tout le monde) ; relais d'absence par **adresse libre** (`remplacant_adresse`) ; assistant(e) avec les valeurs lisibles « reçoit », « ne reçoit pas », « remplacé(e) ».

## 2.7.0

- Nouveau bloc **Table : tenir à jour une table de lecture** : une requête SELECT (jointures, dernières valeurs, regroupements) recalcule une table ; seules les lignes qui ont changé sont écrites, les lignes disparues sont retirées, et l'on peut ne recalculer que quelques clés. La requête tourne en lecture seule ; l'écriture est faite par le bloc, en paramètres, dans la seule table choisie. Les pages lisent ensuite cette table au lieu de tout recalculer dans le navigateur.
- **Lancer un autre workflow** : option « regrouper » ; vingt événements en rafale (un mail qui écrit vingt lignes) ne lancent le workflow qu'une fois, jamais deux en parallèle.
- Sécurité multi-tenant : les requêtes SQL écrites dans les blocs (lecture et table de lecture) ne lisent que les tables du tenant hors du tenant racine (règles dans `src/garde.js`).
- **Leads : règles d'envoi lues dans les tables** de l'équipe (`"tables"` au lieu d'un JSON) : personnes, assistant(e)s, temps partiel et jours travaillés, absences (congés, longue durée, départ sans date de fin) avec leur relais, règles pour une personne ou un **groupe**, destinataires en copie.
- Nouveau bloc **Leads : tenir à jour « qui reçoit aujourd'hui »** : pour chaque négociateur, les adresses qui recevraient un lead aujourd'hui et pourquoi. Lancé à chaque changement de l'équipe et toutes les heures, la fin d'un congé se voit seule.
- Nouveau bloc **Table : contrôler une écriture** (événement Validate) : refuse une écriture selon une condition (ex. écrire sur le ticket d'un autre) et recopie des valeurs d'une ligne liée ; vérifié par le serveur pour les formulaires comme pour l'API.
- Correction : les exemples de « Leads : qui reçoit ? » lisaient `destinataires` ; le résultat est `liste`.
- Tests : `tests/lecture.test.cjs` contre un vrai PostgreSQL, ajouté à la CI.

## 2.6.2

- Calcule les congés et jours travaillés dans le fuseau configuré du routage ; les dates de calendrier restent littérales (UTC reste le défaut).
- Suit les remplacements par identifiant, sans confondre deux personnes de même nom avec une boucle.
- Un mi-temps sans jour coché passe au remplaçant prévu. Une règle individuelle prime sur une règle de groupe, puis sur la règle générale.
- Supprime la copie automatique à l'assistante d'un négociateur inactif ; un remplacement explicitement réglé reste appliqué.
- Conserve les indicateurs d'erreur permanente et d'écriture ambiguë entre actions imbriquées pour éviter une nouvelle tentative externe.

## 2.6.1

- Réunit les fonctions locales 2.5/2.6 avec le cloisonnement des tenants, le bloc parcours et les corrections de build publiés sur main.
- Conserve les deux historiques 2.4.1/2.4.2 ci-dessous, issus de branches distinctes.
- Applique les contrôles du coffre aux accès IA et à la comparaison des secrets ; sépare les caches IA par fournisseur, modèle, endpoint et nom de clé.
- Borne les appels Immofacile (authentification et corps compris), reprend les lectures et signale les écritures ambiguës sans les rejouer.
- Ajoute le bloc générique `dzf_http_borne` pour réutiliser cette protection depuis les workflows Saltcorn.

## 2.6.0

L'IA revient, comme dans l'ancien AMBS, mais en dernier recours et avec apprentissage automatique.

- Lecture en trois étages (`lecture.lire`) : règles des portails connus → gabarits appris → IA seulement si le mail reste inconnu ou incomplet. `traiter` l'utilise ; sans IA ni gabarits, rien ne change.
- `ia` : même schéma que l'ancien nœud qualifier_ia (champs, critères du prospect, motifs regex, phrase de signature). Fournisseurs : plugin « large-language-model » de Saltcorn, OpenAI (ou API compatible), Anthropic. Le mail est placé entre balises et déclaré « donnée » ; chaque valeur rendue doit se retrouver dans le mail, sinon elle est refusée ; cache par empreinte ; nouvelles tentatives sur 429/5xx.
- `apprentissage` : chaque motif proposé par l'IA est rejoué sur le mail et doit retrouver la valeur lue ; motif refusé s'il contient une donnée du mail ou s'il est trop coûteux. Formes regroupées (source + nature + signature) ; une variante validée 2 fois dans une forme vue 3 fois devient active (règle d'AMBS). Plusieurs mises en page actives en même temps ; un gabarit qui échoue 3 fois de suite est suspendu et l'IA réapprend. Import de `gabarit_version` d'AMBS (`depuisAmbs`).
- Plateforme qui transmet les coordonnées de quelqu'un d'autre (adresse non personnelle) : n'est plus prise pour un mail direct du prospect (son nom affiché n'est plus pris pour celui du prospect) ; lue par gabarit ou IA.
- API : `iaDepuisCoffre` (clé lue dans l'environnement puis le coffre, jamais renvoyée ; cache séparé par client).
- Test : un portail jamais vu est appris en 3 mails puis lu sans IA ; changement de mise en page réappris ; IA en panne ou au plafond sans casse. Corpus AMBS : aucune régression.

## 2.5.0

Moteur « leads » revu autour du dossier (prospect × bien) et de la conversation.

- `conversation` : qui écrit (prospect, portail, équipe), clés du fil (relais du portail, e-mail, téléphone, référence citée), messages du mail et historique recopié (« Messages précédents » de Leboncoin, citations « Le … a écrit : », « De : … Envoyé : »), dates ramenées en UTC, signatures retirées, empreinte anti-doublon, commentaire CRM reconstruit et borné.
- `traiter` : réponse de l'équipe = événement du dossier (jamais un lead), réponse du prospect sans référence = relance avec le bien du dossier, projet de recherche créé une fois à partir des critères du bien, commentaire mis à jour ensuite, consentement une fois par contact, relances notifiées au négociateur seulement (réglable), étapes coupables par client, négociateur retrouvé par son nom ou un alias dans un titre (projets Giraffe), vendeur potentiel signalé, mail du propriétaire du bien signalé.
- `dossiers` : dépôt en mémoire et règle de mise à jour partagée avec dysizz-leads.
- Portails déclarés sans code (domaines, objets, libellés, référence) et détection d'un portail inconnu ; libellés coupés sur deux lignes recollés ; en-têtes de transfert en tableau HTML.
- Immofacile : projet de recherche avec les clés XML du site (`/criterias/search-requests`), `majRecherche` (commentaire), `ajouterAction`, `contact` avec `?include=origin,groups,…` (la relecture de l'ancien service ne les demandait pas), catalogue par curseur.
- Écouteurs : en-têtes de fil (In-Reply-To, References), empreinte, source `.eml` gardée (preuve), un seul serveur par boîte (verrou Postgres).
- `verrou` (Postgres, verrous consultatifs) et `secretEgal` (comparaison à temps constant) exposés aux autres plugins ; blocs externes réenregistrés si un plugin se charge après dysizz-flow.
- Tests : mutations de mails (99 variantes), fil de conversation complet, Immofacile en réel contre un faux serveur ; `tools/corpus.cjs` pour la non-régression sur un corpus réel. CI sur Node 18, 20 et 22, publication sur étiquette.

## 2.4.2

Revu sur les 7 658 mails réels de la sauvegarde AMBS, comparés un par un à ce que l'ancien service a fait (journal d'exécution, champs, biens, destinataires).

- Nouvelles variantes lues : ParuVendu (l'identifiant Immofacile est dans la réf. pro), Bien'ici location, bailleur et appel manqué, Green-Acres « Nouveau contact pour l'agence », SeLoger Luxe, eKonsilio transféré, Châteaux pour tous (hébergeur tiers), Stonimmo / Annonce-Immobilier, Adapt (formulaire de recherche : l'adresse est celle du prospect), Jestimo rendez-vous et « démarchage hors horaires autorisé ».
- Mail de portail repassé par une boîte de l'agence (« TR: » depuis la boîte des non-traités) : le portail est reconnu au texte.
- Bien'ici : « immo-facile-405876 » dans at_id_compte est le compte de l'agence, plus un identifiant de bien.
- Identifiant Immofacile (8 chiffres) caché dans une référence (« 985_985_60945370 ») essayé en premier.
- Rapprochement : une preuve faible (référence tronquée, segment, critères) doit avoir un fait qui distingue le bien (prix, surface, code postal, ville) ; une ville ou un type différents la bloquent sauf si deux faits distinctifs concordent. « 32562-32562 » vaut la référence complète. Loyer comparé au prix du bien loué.
- Prix : le capital social en bas de mail n'est plus pris pour un prix ; loyer « 600 €/mois » lu à part.
- Noms : le mot en capitales est le nom (« MATHIEU Jérémie ») ; « Nom : Jean Dupont » est découpé ; téléphone donné dans le message récupéré.
- Mails directs : envoi en nombre, [SPAM], codes de connexion, sociétés sans référence → « à trier » ; mail direct sans bien reconnu → « à trier ». Réponse d'un particulier (« Re: ») avec la référence dans la citation → relance.
- Signalé « à vérifier » : démarchage (photographe, brochures, référencement…), message de test, prospect qui dit avoir déjà trouvé.
- Immofacile : relecture du contact après écriture ; ce qui n'a pas été pris est signalé (l'ancien service n'a jamais retrouvé origin / group / phone à la relecture). Contact sans négociateur rattaché à celui du bien.

## 2.4.1

- Adaptateur Immofacile aligné sur la documentation OpenAPI V2 : consentement (reason 64 caractères max, consent_date, proofs[] rangées dans Documents confidentiels/Consentement), valeurs des critères par `/criterias/product/{id}/values` (code « model »), clés XML lues sur le site (NbPieces ou NbPiece), recherche de biens avec `?fetch=` (biens complets sans appel de détail), contacts triés du plus récent (createdAt, mobilePhone), suivi sans corps (409 = déjà suivi), note du prospect en action si un type d'action est réglé, recherche d'acquéreur (`/customers/{id}/search-requests`) pour les leads « recherche ».

## 2.4.0

- **Famille OVHcloud (14 blocs)** : tout gérer sans ouvrir l'espace client — clé d'accès, services qui expirent, domaines, enregistrements DNS sans doublon, sous-domaine complet en un bloc (DNS + hébergement + SSL, vérification publique), zone (export / import, DNSSEC), redirections, e-mails MX Plan, hébergement, VPS, dédiés, Public Cloud, factures. Client signé commun : horloge OVH mesurée une fois, reprise sur 429/5xx, erreurs lisibles.
- **Famille Leads immobiliers (6 blocs)** et moteur `lib/leads` : lecture déterministe des mails de 30 portails (chaque champ dit d'où il vient), rapprochement du bien selon la procédure « non-conformes » (référence, moins le dernier caractère, segments de droite à gauche, critères un par un, contradiction = rejet), contact (priorité à l'e-mail puis au plus récent), consentement anti-démarchage avec le mail d'origine en preuve, destinataires (règles, congés, mi-temps, chaîne de remplacement, siège). Adaptateurs CRM Immofacile V2 et Salesforce, mode ombre (écritures bloquées au niveau HTTP). Mesuré sur 4 000 vrais mails : moins d'1 ms par mail ; même bien que l'ancien système dans 1 794 cas sur 1 803 (les 9 écarts : identifiant CRM donné par le portail, ou référence tronquée par l'ancien) ; 216 biens retrouvés que l'ancien envoyait en quarantaine ; 24 laissés « à vérifier » que l'ancien trouvait. Mêmes destinataires dans 1 780 cas sur 1 827 (écarts dus aux changements de réglages depuis).
- **Écouteurs de boîtes mail** (IMAP IDLE) : remplacent le plugin imap-idle ; événement `DzfMailRecu` pour les workflows.
- API pour les autres plugins : `dysizz_flow_api.leads` (moteur), `crmDepuisCoffre` (CRM dont les secrets restent dans le coffre), `ecouteurs`.

## 2.3.1

- Flux plus solides : nouvel essai si le site coupe la connexion, flux YouTube en 404 lus par la playlist « mises en ligne » de la chaîne, et une page web donnée à la place d'un flux fait chercher le flux tout seul (lien annoncé par la page, puis /feed, /rss.xml…). Le flux trouvé est rendu dans `<sortie>_chaines`.

## 2.3.0

- **79 nouveaux blocs (182 en tout)**, du plus simple au plus poussé : stockage (S3 signé v4, ZIP, WebDAV, IPFS), documents (PDF sans service externe, Gotenberg, Excel, Word avec modèles, QR SEPA, OCR/Tika), IA avancée (images, voix, vision, agent avec outils, RAG), blockchain (Ethereum et compatibles avec signature des transactions, Bitcoin, cours), DevOps (GitHub, GitLab, Docker, Dokploy, Kubernetes, Cloudflare, OVHcloud), données externes (PostgreSQL, Meilisearch, Elasticsearch, Qdrant, ClickHouse, InfluxDB, Supabase, Airtable, Notion, Google Sheets, Baserow, NocoDB), objets connectés (MQTT, WebSocket, Home Assistant), pratique (météo, adresses, itinéraires, jours fériés, SIRENE, change, Wikipédia, IBAN/TVA, cron, Stripe), messageries libres (Matrix, Mattermost, Gotify, Pushover, Signal).
- Résultats fichiers au choix : fichier Saltcorn ou base64 passé au bloc suivant (ex. Excel → S3, QR → PDF).
- Catalogue : météo du matin, export Excel vers S3, PDF à chaque facture (avec QR de paiement), suivi d'un portefeuille crypto, assistant IA pour les pages (crée aussi son point d'API).
- Points d'API : nouvelle protection « session » (utilisateur connecté, anti-CSRF) pour les widgets des pages.
- Les réglages d'un bloc peuvent s'afficher selon un autre réglage (showIf).
- Cryptographie blockchain : @noble/curves et @noble/hashes (audités), inclus au build.

## 2.2.0

- **Emploi : chercher dans plusieurs sources** (`dzf_emplois`) : France Travail, Adzuna, Jooble (clés gratuites), Arbeitnow, Remotive, RemoteOK, Jobicy, Himalayas (sans clé), flux RSS. Filtre mots-clés / lieu / télétravail / alternance / date, dédoublonnage, bilan par source.
- **Surveillance avancée** : scénario d'API avec vérifications, expiration de domaine (RDAP), liste noire (DNSBL), page modifiée, DNS modifié, Prometheus, note de sécurité A-F.
- **Articles : trouver une image** (og:image) pour les flux sans image.
- Tests : chaque fichier dans son propre processus.

## 2.1.0

- **Éditeur visuel de workflows** (`/dysizz-flow/workflows`) : toile façon n8n, blocs reliés par des flèches, glisser-déposer, « si… sinon… » sans code, formulaire simple pour chaque bloc avec le bouton **{ }** pour insérer une variable, onglet Code pour les techniciens, JSON du workflow entier, annuler / rétablir, essai avec le contexte affiché et l'étape en erreur surlignée. Tout est enregistré en une fois : plus de lag en tapant. Il lit et écrit les vrais workflows Saltcorn.
- **Catalogue** : 18 modèles en cartes avec un petit schéma, filtres par thème ; les tables qui manquent peuvent être créées toutes seules ; le workflow s'ouvre directement dans l'éditeur. Nouveaux : rapport du jour par e-mail, webhook signé sans doublon, alerte sur seuil, relance après N jours.
- Bouton « Ouvrir dans l'éditeur visuel » sur les pages natives des workflows Saltcorn.
- Tuiles sur l'accueil Dysizz, coffre utilisable par les autres plugins (`dysizz_flow_api`).
- IMAP : en plus du texte, le HTML nettoyé (`html`) et `contenu` (HTML s'il existe, sinon texte).
- Correction : le bloc CVE renvoyait un champ `id` qui entrait en conflit avec l'id des tables ; il s'appelle maintenant `cve`.

## 2.0.0

- 103 blocs (39 avant) : sécurité (13), surveillance (7), logs et métriques (6), tâches et planification (9), et des compléments en données, transformer, API, messagerie, IA et contrôle.
- Moteur : essais avec pause croissante, erreurs définitives sans nouvel essai, secrets lus dans l'environnement puis dans le coffre, métriques par bloc écrites une fois par heure.
- Points d'API publics `/dzf/api/<nom>` : jeton ou HMAC, limite de débit, compte d'exécution au choix.
- Coffre de secrets chiffré, page Supervision, versions des blocs perso avec retour arrière.
- Blocs apportés par d'autres plugins (`dysizz_flow_blocks`, préfixe `dzx_`).
- 4 nouveaux modèles : surveillance de sites, santé de la plateforme, veille CVE, file de travaux.
- Tables : `dzf_metriques`, `dzf_mesures`, `dzf_secrets`, `dzf_planifs`, `dzf_points`, `dzf_file`, `dzf_versions` ; les champs ajoutés par une mise à jour sont créés tout seuls.
- Corrections : le verrou ne provoque plus d'erreur SQL (compatible avec « Tester » de Saltcorn), les lectures de tables ne renvoient jamais les mots de passe ni les jetons.

## 1.0.0

- 39 blocs workflow (données, transformer, réseau, messagerie, IA, services, contrôle), utilisables comme étapes de workflow, déclencheurs ou boutons.
- Réglages sans code avec `{{variables}}`, code visible pour chaque bloc, essai en direct.
- Atelier : blocs perso (réglages + code), enregistrés dans `dzf_blocs`, disponibles sans redémarrage sur tous les serveurs, export / import JSON.
- 10 modèles de workflows installables.
- Journal des erreurs, verrous, cache et limite de débit (Redis ou table), client Redis intégré.

## Historique de la branche de maintenance

## 2.4.2

- **Exécuter un parcours** (`dzf_parcours`, catégorie Contrôle) : déroule un schéma dessiné avec le widget « parcours » de dysizz-ui (début, étapes, conditions oui/non, validations, blocs, workflows, fin). Pour construire chez un client son propre outil de workflow : ses équipes dessinent, ce bloc exécute.
  - **Sécurité** : le schéma vient des données, pas de l'admin. Seuls les blocs et workflows listés par l'admin dans le bloc peuvent tourner ; les conditions passent toujours par le bac à sable des formules Saltcorn, même dans le tenant racine ; un parcours ne peut pas en lancer un autre ; limite d'étapes contre les boucles.
  - **Validation** : une étape « Validation » arrête le parcours (statut `en_attente`, étapes suivantes renvoyées) ; on reprend avec « Reprendre à l'étape ».
  - **Simulation** : suit le chemin et évalue les conditions sans rien lancer.
  - Numéroté 2.4.2 pour ne pas entrer en collision avec les 2.5.0 / 2.6.0 restées sur le PC de Sidy.

## 2.4.1

- **Cloisonnement entre tenants** (`src/garde.js`). Un admin de tenant n'est plus forcément l'admin du serveur :
  - les secrets du serveur (base, sessions, clé du coffre, Redis) ne sont **jamais** lisibles depuis un workflow, un point d'API, un écouteur ou un CRM, même demandés par leur nom ;
  - hors tenant racine, seules les variables listées dans `DZF_ENV_PARTAGEES` (réglée sur le serveur) sont lisibles ; sinon chaque tenant utilise son propre coffre ;
  - les conditions et expressions JavaScript (« Liste : filtrer », « Vérifier une condition ») tournent dans le bac à sable des formules Saltcorn hors tenant racine, compilées une seule fois par liste.
- « Liste : filtrer » : l'expression n'est plus interpolée (`{{ }}`). Une valeur reçue ne peut plus devenir du code ; les variables s'écrivent `ctx.nom`.
- Build : `index.js` identique quel que soit le dossier de lancement (la CI était rouge à chaque push).
