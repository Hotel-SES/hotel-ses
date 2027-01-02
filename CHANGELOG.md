# Journal des versions

Chaque version porte un numéro `X.Y.Z` (`package.json`), une étiquette git `vX.Y.Z` et une publication sur GitHub avec ces notes. Le numéro s’affiche sur la page de connexion et en bas des **Paramètres** : indiquez-le en signalant un problème.

- **Y** augmente avec un lot de nouveautés, **Z** avec des corrections seules.
- La version **1.0.0** sera celle validée par l’hôtel pour un usage réel.

## Non publié

### Nom
- **L’application s’écrit désormais MAHO**, en majuscules partout : onglets du navigateur, alertes, pages légales, fiche de mot de passe et rapports.

### Arrivées sans papier
- **Enregistrement des clients sans papier** : le client scanne le QR code de la réception et remplit sa fiche sur son téléphone, en français, anglais, arabe, allemand, italien ou russe. Il ajoute les adultes qui l’accompagnent, compte les enfants et signe. Son téléphone affiche un code de 4 caractères.
- **« Arrivées » dans le menu de la réception** : les fiches s’affichent aussitôt. On retrouve un client par son code, une partie de son nom, sa pièce ou sa chambre. La réception vérifie chaque pièce d’identité, corrige si besoin, donne la chambre et confirme. Rien ne change dans les chambres avant cela.
- **Client déjà venu** : reconnu par sa nationalité et sa pièce d’identité, jamais par son nom seul.
- **Client sans téléphone** : « Ajouter » permet à la réception de remplir sa fiche.
- **L’administrateur ouvre et ferme le formulaire**, et peut changer le QR code, dans Arrivées › QR code. Seuls la réception et l’administrateur voient les fiches, effacées 6 mois après le départ.

### Délogements
- **« Délogement » sur l’accueil de la réception**, et « Déloger » sur une chambre occupée : on choisit la nouvelle chambre et on écrit la cause, obligatoire. Le client garde le même séjour, ses fiches et son nombre d’occupants.
- **Chambre quittée utilisée ou non** : utilisée, elle passe « À nettoyer » et la gouvernance est prévenue ; non utilisée, elle garde son état et redevient libre, avec un raccourci pour signaler un problème à la maintenance.
- **« Chambres délogées » dans Gouvernance › Chambres** : l’ancienne et la nouvelle chambre, la cause et qui a délogé le client, jusqu’à ce que la chambre soit propre.
- **« Délogements du jour » sur l’accueil de la réception**, et l’origine du client sur la page de sa nouvelle chambre.

### Services clients
- **« Services clients » dans le menu** de la réception, de la gouvernance et de la direction : ce qu’un client demande de préparer dans sa chambre, décoration florale, anniversaire de mariage, lune de miel, gâteau, accueil bébé…
- **La réception demande** : la chambre, le service, le client (Standard, VIP ou Top VIP), la date et l’heure, et une note qui précise le besoin. Elle peut modifier ou annuler le service tant qu’il n’est pas prêt. La gouvernance est prévenue à chaque fois.
- **La gouvernance répond avec une photo** : « C’est prêt » ouvre l’appareil photo ou les images du téléphone. Sans photo, le service reste à préparer. La réception, la direction et l’administrateur sont prévenus et voient la photo sous « Prêts ».
- **Les retards en premier, puis jour par jour**, les clients Top VIP en tête de chaque jour.
- **Un client délogé garde ses services** : ceux qui restent à préparer passent dans sa nouvelle chambre.
- **Configuration › Services clients** : l’administrateur et le responsable informatique ajoutent, renomment, classent et archivent les services proposés.

### Rapport étages
- **« Rapport étages » dans le menu de la gouvernance** : la feuille papier devient un formulaire. Chambres prêtes par type, chambres tardives avec leur heure, day use, chambres douche (chambre du client, chambre prêtée, de quelle heure à quelle heure), carte rouge, refus de service, passes, offices et objets trouvés. Le brouillon s’enregistre tout seul.
- **Seules les chambres libres et propres sont proposées** comme prêtes. Leur état est vérifié une seconde fois à la signature.
- **« Signer et envoyer »** verrouille le rapport et prévient la réception, qui le lit à l’écran. Une correction crée une nouvelle version ; les anciennes restent lisibles.
- **« Imprimer »** sort une feuille A4 avec l’en-tête de l’hôtel. Les cases vides restent imprimées, pour finir au stylo.
- **« Rapports passés »** retrouve le rapport signé de chaque jour.
- **Chambre douche** : à la fin de l’heure, la chambre prêtée passe « À nettoyer ».
- **« Objets trouvés »** : où l’objet a été trouvé, où il a été laissé, une photo. Il reste « À rendre » jusqu’à ce qu’on note à qui il a été remis.
- **Configuration › Types de chambres** : double, triple ou quadruple, chambre par chambre ou par côté de couloir.
- **Paramètres › Référence du rapport étages** : identification, révision et date d’application imprimées en haut de la feuille.

### Barres de défilement
- **La même barre fine partout** : pages, menu, tableaux, listes, messages, choix de l’heure et zones de texte, en clair comme en sombre. Le menu la montre aussi. Les rangées qui glissent de côté, comme les onglets, n’en ont pas.

### Chargements
- **Chaque page se dessine avant d’arriver** : pendant le chargement, l’écran montre déjà la forme de ce qui vient, cartes, listes, calendriers, tableaux ou discussions, à la même place et à la même taille.
- **Les fenêtres aussi** : une chambre ou une requête s’ouvre tout de suite, puis son contenu la remplit sans que rien ne saute.
- **Ce qui arrive après** suit la même règle : historique, photos, réunions, anciens messages et résultats de recherche.

### Taux d’occupation réel
- **« Arrivée » et « Départ » enregistrent les dates du séjour**. Le taux d’occupation dans Analyses est calculé à partir de ces dates.

### Photos comme preuve
- **À la création** d’une réclamation, d’une intervention ou d’une demande, une photo montre le problème à la personne qui la prendra.
- **« Prendre une photo » et « Ajouter une image »** sur chaque carte de Gouvernance, Maintenance et « Mon service ». Avant la prise en charge, la photo est rangée sous « Problème » ; ensuite, sous « Preuve ». Sur un téléphone, le premier bouton ouvre l’appareil photo.
- **« Marquer comme résolue »** propose aussi d’ajouter une photo du travail fait.
- **Les photos se voient partout où la requête apparaît** : sur les cartes, dans l’historique, sur la chambre et sur la réclamation liée. Chaque photo porte le nom de la personne, la date et l’heure.

### Notes du chef
- **« Note » sur chaque carte** : le chef de service laisse une ou plusieurs notes sur une requête, les modifie ou les supprime. L’équipe les lit directement sur la carte, dans les détails et dans l’historique.

### Affecter une requête
- **« Affecter à… »** remplace « Confier à… » sur les pages Maintenance, Gouvernance et « Mon service ».
- **Le chef peut changer la personne jusqu’à la résolution**, dans son équipe, avec « Affecter à quelqu’un d’autre ». Le délai ne repart pas de zéro.
- **Les deux personnes sont prévenues** : celle qui reçoit la requête, et celle qui ne l’a plus. C’est aussi le cas quand la réception ou la direction change la personne.
- **Le journal d’activité** indique qui l’a déplacée, de qui et à qui.

### Sécurité
- **Journal d’activité** : seul le serveur y écrit, avec le nom de la fiche de l’employé. Personne ne peut y ajouter une ligne à la place d’un autre.
- **Formulaire d’arrivée** : un contrôle invisible arrête les robots, sans rien demander au client. Une même connexion envoie au plus 20 fiches en 10 minutes, et le formulaire reste ouvert jusqu’à 2 000 fiches en attente.

### Comptes
- **La fiche d’un administrateur** ne peut être modifiée ou supprimée que par un administrateur, y compris hors de l’application. Les RH peuvent toujours le noter présent ou absent.
- **Mot de passe** : 6 caractères suffisent, lettres ou chiffres au choix.

### Délais réglables
- **Configuration › Délais** (administrateur et responsable informatique) : le temps pour résoudre une requête Urgente, Haute ou Normale, et le moment où la direction est alertée d’un retard.
- **Un problème peut avoir son propre délai**, par exemple 20 min pour des serviettes. Il remplace le délai « Normale ».
- **Un nouveau délai vaut pour la suite** : les requêtes déjà ouvertes gardent leur échéance.

### Historique du travail fait
- **« Marquer comme résolue » demande ce qui a été fait** : une réponse courante d’un geste (« Réparé », « Pièce remplacée »…) ou quelques mots.
- **« Historique » dans le menu** : le travail résolu, jour par jour, avec sa note, et une recherche par chambre. Chaque employé voit le sien, le chef celui de son équipe. La réception, les RH, la direction et l’administrateur voient tous les services, un onglet chacun. Un filtre choisit une personne, et une requête résolue depuis moins de 7 jours se rouvre de là.
- **« Annuler » garde l’échéance d’origine** : une intervention en retard le reste. Seul « Rouvrir » donne un nouveau délai.
- **La note se lit aussi** sur la réclamation, l’intervention ou la demande, dans l’historique de la chambre et dans le fichier Excel.

### Toutes les pages sur le modèle de Gouvernance
- **Le même principe partout**, sur ordinateur et sur téléphone : ce qui demande une action d’abord, en grandes cartes, le reste en lignes simples. Toucher ouvre les détails. Une seule barre de recherche, avec « Filtrer ».
- **Tableau de bord, Chambres, Réclamations, Interventions, Demandes, Personnel, Comptes, Configuration, Emploi du temps et Calendrier** suivent ce modèle. L’emploi du temps garde les heures exactes, le calendrier garde la semaine et le mois.
- **Analyses** : trois onglets, Réclamations, Interventions et Chambres (avec les demandes à la gouvernante). Les chiffres de la période et les problèmes les plus fréquents d’abord, le reste sous « En détail ». La période se choisit d’un bouton. Les RH voient aussi l’onglet Chambres. « Exporter » réunit PDF et Excel.
- **Droits d’accès** : un onglet par accès et un interrupteur par droit. « Comparer » montre tous les accès côte à côte.
- **Journal d’activité** : par jour, en phrases (« Sarra Bouslama a résolu la requête 508 »).
- **Paramètres** : une page courte, « Cet appareil » puis « Mon compte ».
- **Une chambre** : les problèmes ouverts d’abord, puis le séjour et l’historique, sur un seul écran au lieu de quatre onglets. Toucher « Occupée » change le nombre de clients.
- **Une réclamation, une intervention, une demande** s’ouvre pour être lue : la chambre, le problème, le bouton à utiliser, puis les détails et le suivi. « Modifier » ouvre le formulaire.
- **Messages** : les discussions non lues en premier, sous « Non lues ».

### Suivi entre services
- **Chambre hors service** : la gouvernante (ou la direction) met une chambre hors service en envoyant l’intervention. La réception est prévenue et ne peut plus y enregistrer d’arrivée. Une fois réparée, la gouvernante la contrôle puis la remet en service.
- **Validation des RH** : une personne ajoutée par le chef de la maintenance ne peut se connecter qu’après l’accord des RH, dans Personnel, « À valider ».
- **Avis client en réclamation** : le marketing ou l’administrateur note le problème lu dans un avis, avec ou sans numéro de chambre. Le service est prévenu et Analyses montre les problèmes venus des avis.
- **Chambre réparée** : la gouvernante est prévenue dès qu’une intervention est terminée, même si ce n’est pas elle qui l’a envoyée, pour contrôler la chambre.
- **Envoyer le rapport** : dans Analyses, « Exporter » › « Envoyer » transmet le rapport de la période à la direction ou aux RH, qui l’ouvrent d’un geste.
- **Avis clients** : l’administrateur a aussi Tripadvisor et HolidayCheck dans son menu.

### Groupes d’office
- **Un groupe par service**, créé par Maho dès que le service compte deux personnes. Il suit Personnel : une personne embauchée, déplacée ou partie y entre ou en sort toute seule.
- **« Annonces »** réunit tout le personnel. La direction, les RH et les chefs de service y écrivent ; les autres lisent et réagissent.
- **« Chefs de service »** réunit les chefs, les RH et la direction.
- **« Chambres »** réunit la réception, la gouvernance et le service technique.
- Ces groupes ne se suppriment pas, ne se renomment pas et ne se quittent pas ; on peut les mettre en sourdine. Le chef peut y ajouter un invité d’un autre service.

### Chefs de service
- **Un seul chef par service** : en nommer un nouveau remplace l’ancien, et la fiche annonce qui est remplacé. Un chef qui change de service n’est plus chef.
- **Le chef est visible** : badge « Chef » dans Personnel, l’emploi du temps, les horaires et la page du service ; Analyses montre le chef et le nombre d’employés de chaque service, repris dans la feuille « Équipes » du fichier Excel (RH et administrateur).
- **« Mon service »** : la restauration, la sécurité et tout autre service qui reçoit des demandes ont leur page, comme la maintenance. Les employés prennent et résolvent les demandes, le chef voit l’équipe et les confie.

### Comptes de l’équipe
- **La maintenance gère ses comptes** : le chef du service technique (ou l’administrateur) ajoute un employé et redonne un mot de passe depuis « Comptes de l’équipe » dans le menu, pour son service seulement. Nommer un chef, retirer ou déplacer une personne reste aux RH.

### Marketing
- **Section « Marketing » du menu**, pour l’accès marketing : « Avis clients » et « Calendrier éditorial ».
- **Avis clients** : Tripadvisor et HolidayCheck ouvrent l’espace hôtelier du site, dans un nouvel onglet, pour lire les avis et y répondre. La connexion se fait sur chaque site.
- **Calendrier éditorial** : les publications par mois ou par semaine, chacune avec son canal et son statut (Idée, En préparation, Prêt, Publié). Ce sont les événements « Marketing » du calendrier, sur leur propre page.

### Analyses
- **« Exporter » › Excel** : les demandes de la période dans un classeur, avec une feuille pour la maintenance (délais en heures), une pour les problèmes et une pour les services.

### Moins d’étapes sur téléphone
- **Maintenance, Gouvernance et « Mon service »** : une seule liste, ses propres travaux puis « À prendre », et un seul grand bouton par carte. Toucher la carte ouvre les photos, « Confier à… » et « Résolue par… ». Le chef voit en dessous le reste de l’équipe.
- **Accueil de la réception** : trois grands boutons (Réclamation, Intervention, Demande), puis ce qui est en retard. « Incident passé » est dans le menu.
- **Créer** : la chambre, le problème en un geste, « Envoyer ». La priorité et les détails sont repliés ; une photo s’ajoute juste après l’envoi.
- **Listes** : une ligne par élément, et les filtres derrière « Filtrer ».

### Réclamations, interventions, demandes
- **Trois types au lieu de « Demandes »** : une **réclamation** vient d’un client et la réception la suit, une **intervention** part à la maintenance, une **demande** part à la gouvernante. La réception choisit le type au moment de créer, et chacun a sa page dans le menu, avec le nombre d’ouvertes. Les anciennes sont classées selon leur service ; celles de la restauration et de la sécurité sont des réclamations, toujours visibles dans « Mon service ». Le fichier Excel a une colonne « Type ».
- **« Créer une intervention »** sur une réclamation ouverte : la chambre, la priorité et les détails sont repris, et la maintenance est prévenue. La réclamation montre où en est l’intervention ; son auteur est prévenu quand elle est résolue.
- **Dans chaque service**, l’onglet « Les miennes » dit de quoi il s’agit : « Mes interventions », « Mes demandes » ou « Mes réclamations ».
- **Alertes de retard.** Elles nomment le type : « Intervention en retard », « Demande en retard », « Réclamation en retard ».
- **Gouvernance** : onglets « Demandes » (reçues de la réception), « Interventions » (envoyées à la maintenance, avec leur avancement) et « Chambres ».
- **Flexibles** : « Flexible de douche » et « Flexible de toilette » s’ajoutent aux problèmes du service technique.
- **Lampes** : « Lampe filetage E27 », « Lampe filetage E14 (flamme) », « Lampe baïonnette B22 » et « Spot » s’ajoutent aux problèmes du service technique, qui sait quoi apporter.
- **Plus d’attribution automatique** : une nouvelle demande n’est confiée à personne d’office. Un membre du service la prend (« Prendre en charge ») ou un chef de service la confie (« Confier à… »). En Gouvernance et au Service technique, les personnes en poste et le chef de service reçoivent « Nouvelle demande à prendre ». Avant, elle partait toujours à la même personne.
- Un employé déclaré absent ne garde pas ses demandes ouvertes : elles reviennent « À prendre » dans son service, qui est prévenu. « Annuler » les lui rend, sauf celles prises entre-temps.
- **Demandes en retard** : chaque demande a un délai selon sa priorité (Urgente 15 min, Haute 1 h, Normale 4 h). Avant ce délai, elle affiche le temps qui lui reste (« Reste 3 h », en orange vers la fin) ; passé ce délai, « En retard · 2 h », dans les listes, les pages d’équipe et le tableau de bord. La page de la demande indique l’heure limite. Le chef du service est prévenu (la direction s’il n’y en a pas), puis la direction une heure plus tard, sur la cloche et sur le téléphone.
- **« Nouvelle intervention »** : en Gouvernance, on signale ce qui est cassé dans une chambre au service technique (problème, détails, photos), depuis le bas de l’écran (en haut sur un ordinateur) ou « Intervention » sur une chambre. Elle arrive « À prendre » à la maintenance.
- **« Rouvrir »** : une demande résolue depuis moins de 7 jours dont le problème revient est rouverte au lieu d’en créer une nouvelle. Elle revient « À prendre », le service et la personne qui l’avait sont prévenus, et son suivi garde qui l’a rouverte. Pour la réception, la direction et le chef du service (onglet « Équipe »).

### Accès
- **Un compte désactivé perd l’accès tout de suite** : il est déconnecté partout, ses écrans ouverts reviennent à la page de connexion, il ne reçoit plus d’alertes, ses demandes ouvertes reviennent « À prendre » et il quitte une réunion en cours. Avant, il gardait l’accès jusqu’à une heure.
- Un changement d’accès, de service ou de chef de service s’applique aussitôt : les écrans de la personne se rechargent avec ses nouveaux droits.
- Un nouveau mot de passe temporaire déconnecte les appareils de la personne.

### Affichage
- **Installer l’application depuis Paramètres** : « Installer l’application » reste disponible après avoir fermé l’invitation. Elle disparaît une fois l’application installée.
- **Le nom de l’hôtel d’abord** : la page de connexion affiche le nom de l’hôtel, avec « Propulsé par MAHO » dessous, comme le menu. L’onglet du navigateur porte aussi le nom de l’hôtel (« Chambres · Hôtel Méditerranée »), comme l’application installée : « Méditerranée » sous l’icône de l’écran d’accueil, le nom de l’hôtel dans les invitations à installer, et le logo seul sur l’écran de lancement de l’iPhone. Une application déjà installée sur iPhone garde l’ancien nom : la retirer de l’écran d’accueil puis l’ajouter à nouveau.
- **Menu en sections** : le travail du jour en premier, puis « Équipe », « Pilotage » et « Administration ». Un menu court reste une seule liste.
- **Une seule échelle de texte** (12, 14, 16, 20 et 24 px, rien sous 12 px) sur tous les écrans. Sur téléphone, les lignes secondaires des listes passent à 12 px et les messages à 14 px.
- Sur téléphone, le message de confirmation garde toute la largeur pour son texte : « Annuler » passe dessous.
- Sur téléphone, les cartes de demande ont moins de marge et une icône plus petite, pour laisser la place au texte.

## 0.4.0 — 10/12/2026

### Nom
- **L’application s’appelle désormais Maho** : onglets du navigateur, écran de connexion, menu, application installée, alertes, pages légales et rapport imprimé. Son icône, l’icône de l’onglet et l’écran de démarrage reprennent le logo choisi dans **Paramètres › Hôtel** : un nouveau logo les remplace partout. Le menu affiche le nom de l’hôtel, « Propulsé par MAHO » en dessous. Une application déjà installée prend le nouveau nom et la nouvelle icône à sa prochaine mise à jour (sur iPhone, il faut la réinstaller depuis Safari).

### Réunions
- **Réunions vidéo** : la caméra en haut d’une discussion démarre une réunion avec ses membres. Les autres reçoivent l’invitation sur n’importe quelle page (sonnerie, « Ignorer » / « Rejoindre ») et une alerte sur leur téléphone, même application fermée, qui reste à l’écran jusqu’à ce qu’on y réponde.
- **Préparation avant d’entrer**, comme sur Meet, sur place dans la discussion (aucune autre page ne s’ouvre) : son image, micro activé et caméra coupée par défaut ; le navigateur demande l’accès ici, pas au milieu de la réunion. « Annuler » termine une réunion où personne n’est entré.
- **Lien de la réunion** : « Copier le lien » (le partage du téléphone sur mobile). Ouvert sans être connecté, il mène à la connexion puis revient à la réunion.
- **La réunion continue ailleurs dans l’application** : « Réduire » la garde dans une petite fenêtre déplaçable sur ordinateur, une bulle et une barre verte « Réunion en cours · Revenir » sur téléphone. Fermer l’onglet demande confirmation.
- **La réunion dans la discussion** : sur ordinateur, la réunion s’affiche au-dessus des messages, qu’on continue de lire et d’écrire ; une poignée règle sa hauteur, « Plein écran » lui donne la page. Sur téléphone, elle occupe l’écran ; « Discussion » la réduit à un bandeau au-dessus des messages, avec un compteur des nouveaux messages.
- La discussion garde une ligne courte par réunion : « Réunion · 12:14 · 25 s · 2 personnes », « Réunion manquée » ou « Réunion en cours » avec « Rejoindre ». Inscrite au Journal d’activité. Rien n’est enregistré (ni image ni son).
- Une réunion terminée ouverte depuis une alerte ou un lien mène à sa discussion, sur sa ligne.
- Un appel ne donne plus deux alertes à l’écran : la sonnerie seulement, sans ligne dans la cloche ; le téléphone ne sonne pas en plus quand l’application est ouverte.
- Écrans de réunion aux couleurs du thème, clair ou sombre.
- **Réunions planifiées** : ⋮ › « Planifier une réunion » dans une discussion, par n’importe lequel de ses membres : titre, horaire, répétition, rappels, note. Elle entre dans le calendrier de chaque membre (couleur à part, icône caméra) et laisse une ligne dans la discussion. À l’heure, l’application sonne chez les membres qui l’ont ouverte ; « Rejoindre » est possible dix minutes avant. Son auteur la modifie ou l’annule (une fois ou toute la série). Inscrites au Journal d’activité.
- **Onglet Réunions** : les réunions en cours, à venir et passées, avec « Rejoindre ». « + » › « Planifier une réunion » demande la discussion puis ouvre le même formulaire.
- **Partage d’écran en grand** : « Agrandir » (ou un double-clic) sur l’écran partagé l’ouvre par-dessus l’application, sans le rogner ; « Plein écran » lui donne tout l’écran, Échap revient. Sur un téléphone tenu droit, un écran large pivote d’un quart de tour pour prendre toute la hauteur.

### Notifications
- Quand le navigateur refuse d’inscrire l’appareil aux alertes, Paramètres dit pourquoi au lieu d’un message d’échec : sur Brave, où elles sont coupées par défaut, le réglage à activer. Un appareil inscrit avec une ancienne clé du serveur se réinscrit seul.
- **Alertes même application fermée** pour ce que l’application envoie d’elle-même : les rappels, les rappels d’événements (désormais à la minute près, au lieu de toutes les 5 minutes) et la sonnerie d’une réunion planifiée, qui sonne comme un appel.
- **Alertes activées d’office** : à la première touche dans l’application, le navigateur demande lui-même d’autoriser les notifications ; une fois autorisées, l’appareil reçoit les alertes sans autre réglage. Un appareil déjà autorisé se réenregistre seul pour la personne connectée. « Désactiver sur cet appareil » dans Paramètres reste respecté.

### Messages
- **Mentionner quelqu’un** : dans un groupe, « @ » propose les membres. La personne mentionnée est alertée sur son téléphone et dans ses notifications, même si elle a mis le groupe en sourdine. « @tous » prévient tout le groupe ; il est réservé à qui gère le groupe (direction, RH, chef du service).
- **Liens cliquables** : une adresse web dans un message (https://… ou www.…) s’ouvre d’un clic ; un autre site dans un nouvel onglet, une page de l’application sur place.
- **Tout l’historique** : une discussion s’ouvre sur ses 50 derniers messages ; remonter charge les précédents, sans que l’écran saute, jusqu’à « Début de la discussion ». Avant, seuls les 200 derniers étaient visibles.
- **En direct, sans rechargement** : un nouveau message, une modification, une suppression, une réaction ou un « Lu » apparaît aussitôt dans la discussion ouverte, même dans les anciens messages ; la liste et les compteurs se mettent à jour seuls. Chaque personne ne reçoit que ses propres discussions.
- La page Messages ne redemande plus les autres pages en boucle en arrière-plan (correctif de Next.js 16.5).
- Le navigateur peut maintenant demander l’accès au micro (messages vocaux) et à la caméra (réunions) : l’application le lui interdisait.
- **Messages vocaux** : le micro du champ de saisie enregistre (jusqu’à 5 minutes) en montrant le son capté, puis « Supprimer » ou « Envoyer ». Si aucun son n’arrive (micro coupé ou mauvais micro), l’application le dit, indique où choisir le micro (réglages du site dans le navigateur) et n’envoie rien. Le message s’écoute dans la discussion avec son onde : toucher l’onde y va directement. L’alerte du téléphone dit « Message vocal ».
- **Invitations du calendrier plus claires** : la notification dit qu’il s’agit d’un événement et nomme le service invité (« Syrine Ellouze invite le service Réception à l’événement « apero » », puis « Calendrier · le … à … »).
- Les comptes administrateurs rangés par erreur dans la Réception et le Service technique sont dans la Direction, comme le veut leur fonction : ils ne reçoivent plus ce qui est destiné à ces services.
- **En ligne** : un point vert sur la photo d’une personne dans la liste des discussions et dans « Membres du groupe », et « En ligne » en haut de la discussion, quand elle a l’application ouverte à l’écran. Rien n’est enregistré.
- **« … écrit »** : pendant qu’une personne écrit, les autres le voient sous le nom de la discussion (« écrit… », ou « Amira écrit… » dans un groupe). Rien n’est enregistré.
- **Renommer un groupe** : qui gère le groupe (direction, RH, administrateur, ou le chef de son service) le renomme depuis le menu ⋮ ou « Membres du groupe ». Les membres voient le nouveau nom aussitôt, et le changement est inscrit au Journal d’activité avec l’ancien nom.
- **Rechercher dans tous les messages** : la recherche de Messages trouve aussi les messages, sous les noms de discussions, parmi ceux qu’on a le droit de lire. Les accents ne comptent pas et un début de mot suffit (« cafe chamb » trouve « café … chambres ») ; les mots trouvés sont surlignés. Un résultat ouvre la discussion sur ce message, même très ancien, mis en évidence un instant. La loupe d’une discussion cherche dans celle-ci seulement, sur ordinateur comme sur téléphone.
- **Chacun reste responsable de ses messages** : un message se modifie dans les 15 minutes et se supprime dans l’heure qui suit son envoi (le menu indique le temps restant). Rien n’est perdu : le texte d’origine et les fichiers supprimés restent dans l’historique, que la direction, les RH et l’administrateur ouvrent par « Historique » dans le menu du message. Chaque modification ou suppression est aussi inscrite au Journal d’activité, sans le texte.
- **Messages infalsifiables** : la base de données inscrit elle-même le nom de l’expéditeur, l’heure d’une modification et d’une suppression. Un message supprimé ne peut plus être modifié ni rétabli, et son texte est effacé.
- **Réactions** : un émoji par personne sur un message, comme sur WhatsApp. Un autre émoji remplace le sien, le même le retire ; « + » ouvre tous les émojis. Toucher une réaction montre qui a réagi. Elles arrivent en direct ; un message supprimé perd ses réactions.
- Sur téléphone, choisir « Réagir », « Répondre » ou un émoji ne rouvre plus le menu du message.
- **Groupes à la place des canaux** : « Canaux » disparaît. Annonces, Service technique et Gouvernance deviennent des groupes, avec leurs membres et leurs messages. On ne rejoint plus un groupe de soi-même : on y est ajouté.
- **Qui gère les groupes** : la direction, les RH et l’administrateur créent des groupes pour n’importe quel service, ou plusieurs, et ajoutent ou retirent n’importe qui ; un chef de service crée les groupes de son service et y ajoute ou en retire les personnes de son service. Les autres écrivent dans leurs groupes et peuvent en sortir. La base de données applique la même règle.
- **Ajouter tout un service à un groupe**, comme dans un événement : en créant un groupe ou dans « Ajouter des personnes », « Ajouter un service entier » coche d’un coup les personnes d’un service (un second appui les retire), et on peut encore en décocher une. Le groupe garde ces personnes : quelqu’un qui arrive ensuite dans le service s’ajoute à la main.
- **L’administrateur voit et lit tous les groupes**, même ceux dont il n’est pas membre (pas la direction ni les RH), pour les gérer. Il les lit sans y écrire, réagir ni laisser de marque de lecture ; pour écrire, il s’ajoute au groupe (« M’ajouter pour écrire ») et les membres le voient dans la liste. Les discussions à deux restent privées.
- **Membres du groupe** (menu ⋮ d’un groupe) : la liste des membres pour tous ; « Ajouter des personnes » et « Retirer » pour qui gère le groupe. Une personne ajoutée est prévenue.
- **Filtre « Réunions »** dans Messages, à côté de Toutes, Non lues et Groupes : les réunions en cours et à venir. La recherche reste à sa place sur ce filtre : taper y ramène à toutes les discussions, où sont les résultats.
- Un champ de formulaire inactif se voit désormais comme tel (grisé, curseur interdit).
- **Recherches plus tolérantes** : dans les choix de personnes (groupes, événements), la liste des discussions et le journal d’activité, les accents et l’ordre des mots ne comptent plus (« reception ahmed » trouve Ahmed Dridi, de la Réception).
- **Messages garde le menu de l’application** : sur ordinateur, le menu et la barre du haut restent affichés ; sur téléphone, la liste des discussions garde la barre du bas (Accueil · Messages · Calendrier · Notifications), et une discussion ouverte prend tout l’écran, comme WhatsApp, pour laisser la place au clavier. Les réunions n’ont pas d’onglet à part : le bouton « + » propose Nouvelle discussion, Nouveau groupe, Démarrer une réunion et Planifier une réunion. Sur un écran de moins de 1280 px, la liste et la discussion s’affichent l’une après l’autre.

### Mises à jour en direct
- Après une longue veille (ordinateur ou téléphone), la connexion en direct se rétablit d’elle-même. Avant, « Mises à jour en direct suspendues » pouvait rester affiché jusqu’au rechargement de la page, sans que rien n’arrive.
- Une coupure de quelques secondes ne déclenche plus l’avertissement : il n’apparaît qu’après 8 secondes sans connexion.
- L’emploi du temps (et les horaires dans le calendrier) se met à jour en direct : un changement fait par un collègue s’affiche sans recharger.

### Modifications simultanées
- Une modification ne s’enregistre que si ce qu’elle change est encore tel que vous l’avez vu. Si quelqu’un l’a changé entre-temps, rien n’est enregistré : un message le dit et l’écran montre la version à jour, pour décider à nouveau en connaissance de cause. Avant, la dernière personne à enregistrer effaçait sans le savoir le changement de l’autre.
- La règle vaut partout : demandes (modifier, supprimer, prendre en charge, résoudre), chambres (séjour, clients, ménage, actions groupées et leur « Annuler »), calendrier, emploi du temps, Configuration, fiche de l’hôtel, droits d’accès, Personnel et Comptes.
- Actions groupées : les éléments encore tels quels sont modifiés, les autres restent comme ils sont et le message dit combien.
- Une demande supprimée affiche « Cette demande a été supprimée » au lieu de la page introuvable.

### Ordinateur

- « Se déconnecter » devient un bouton à côté de l’engrenage, sur la ligne du compte en bas du menu, avec son info-bulle au survol.

### Téléphone
- Le texte revient à la taille standard (14 px, 12 px pour les libellés), comme sur ordinateur : la taille un cran plus grande de la 0.3.0 chargeait trop les écrans. Les champs de saisie restent à 16 px pour que l’iPhone ne zoome pas.
- Calendrier : l’en-tête tient sur une ligne (période précédente, aujourd’hui, période suivante, rappel, « Événement ») et deux fois moins haut ; les quatre calques (Moi, Hôtel, Services, Marketing) tiennent sur une ligne ; un rappel garde la largeur pour son texte.
- Calendrier : chaque calque a sa couleur, bien distincte même pour un daltonien (Moi en noir, Hôtel en bleu, Services en orange, Marketing en vert d’eau). Avant, Moi, Services et Marketing se ressemblaient.
- Calendrier : la vue choisie (Semaine ou Mois) est gardée sur l’appareil et revient à la prochaine ouverture.
- Fiche d’une chambre : « Séjour » ne propose que l’action possible, « Enregistrer l’arrivée » pour une chambre libre, « Enregistrer le départ » pour une chambre occupée. Le serveur refuse l’autre.

### Base de données
- 27 migrations (41 à 67 du README), appliquées sur la base de production entre le 08/12 et le 10/12/2026.

## 0.3.0 — 08/12/2026

### Comptes et accès
- **Droits d’accès modifiables** : l’administrateur coche ou décoche ce que chaque accès peut faire (« Modifier », puis « Enregistrer » liste les changements et le nombre de comptes touchés), et peut revenir aux valeurs par défaut. La base de données applique les mêmes droits. Le responsable informatique et la direction les consultent.
- Une personne s’ajoute seulement depuis **Personnel** : son service, puis une fonction de ce service, qui donne l’accès. « Comptes » ne change plus que l’identifiant et l’accès.
- Les accès s’appellent « Accès réception », « Accès RH », « Accès direction »… pour ne plus les confondre avec les services. Nouvel **Accès marketing**.
- **Chef de service** : une case dans Personnel, pour n’importe quel service.
- Mot de passe : 6 caractères au moins.

### Configuration
- Une seule page **Configuration** : chambres et blocs (administrateur), services, fonctions, problèmes et canaux (informatique et administrateur).
- Un service est archivé, jamais supprimé ; Réception, Service technique et Gouvernance se renomment mais restent.

### Calendrier
- Un calendrier pour tous, en calques : **Moi**, **Services**, **Hôtel** et **Marketing**.
- **Événements** pour tout l’hôtel ou pour un service, avec les personnes ou les services entiers concernés, prévenus dès l’ajout. Ils se répètent (jours, semaines, mois, années) jusqu’à une date ou un nombre de fois ; une seule date ou toute la série se modifie.
- **Rappels** sur un événement, autant qu’il faut et au moment voulu ; un rappel manqué part quand même tant que l’événement n’a pas commencé. « Me le rappeler » crée un rappel personnel lié à l’événement.
- « + Événement » est le bouton principal, « Rappel » le second.

### Emploi du temps
- **Emploi du temps** (ex-Planning) par service : les RH et l’administrateur modifient tous les services, un chef de service le sien ; la direction et l’informatique consultent.
- **Remplir plusieurs jours** : un horaire, un repos ou une absence posé sur plusieurs jours d’un coup ; chaque personne est prévenue une fois.
- Les autres employés voient leurs horaires, repos et absences dans leur calendrier.
- Sur téléphone et tablette : la semaine en bandeau, puis le jour choisi par service ou par horaire.

### Demandes et chambres
- **Photos** sur une demande : jusqu’à 6, allégées sur l’appareil.
- **Actions groupées** sur les demandes, les chambres à nettoyer et le plan des chambres (jusqu’à 500), avec « Annuler » pendant 10 minutes sur ses propres changements.
- **Recherche** (Ctrl K, « / » ou la loupe) : pages, chambres, demandes et personnes, selon les droits de chacun.

### Messages et notifications
- Les **images** s’affichent dans la conversation et s’ouvrent en plein écran.
- Les images sont **allégées avant l’envoi** (1600 px au plus, format WebP) : une photo de 1,6 Mo est envoyée en 199 Ko. On peut choisir une image jusqu’à 40 Mo.
- Les compteurs de messages et de rappels se mettent à jour en direct (ils restaient figés).
- **La cloche** ouvre la liste des notifications juste en dessous, avec « Tout lire ».

### Téléphone
- Barre du bas : **Accueil · Messages · Calendrier · Notifications**, avec leurs compteurs ; le **Menu** est en haut à droite.
- Plus aucun défilement de côté : chaque page tient dans la largeur de l’écran.
- Texte un cran plus grand, espacements adaptés à l’écran.
- Tirer vers le bas pour actualiser, dans l’application installée.
- Messages tient dans l’écran de l’application installée sur Android.

### Analyses
- Demandes par jour de la semaine et par heure, filtrables par service.

### Divers
- L’export PDF en mode sombre ne blanchit plus l’écran.
- Nouvelle page « Page introuvable ».
- Sur un appareil réglé sur un autre fuseau, les heures sont marquées « Heures de l’hôtel (UTC+1) ».
- Visite guidée, désactivée par défaut (réglage `PRODUCT_TOUR`).

### Listes
- **Services qui reçoivent des demandes** : le responsable informatique choisit, d’un interrupteur, les services proposés dans les formulaires de demande. Un service coupé garde ses demandes mais n’en reçoit plus. Les formulaires affichent désormais le vrai nom du service (« Conciergerie »).
- **À ajouter à la liste ?** : un problème écrit en « Autre » 3 fois ou plus en 30 jours est proposé, ses variantes presque identiques réunies (« de / du plafond »). Un clic l’ajoute à la liste du service et, au choix, y déplace ses anciennes demandes ; les mots d’origine restent dans le journal d’activité.
- **Fonctions** : la liste des fonctions des employés se gère comme les problèmes (ajouter, renommer, ordonner, archiver). Les RH la retrouvent dans la fiche employé.
- **Blocs** : les blocs de l’hôtel (ailes, bâtiments) deviennent une liste, dans l’ordre du plan. Bloc A et Bloc B y sont déjà.

### Chambres
- **Hors liste** (onglet Tendances) : chaque problème signalé en « Autre » pour la chambre, avec combien de fois et la dernière date.
- **Parc des chambres** : une chambre a le numéro inscrit sur sa porte (« 12A » compris), un étage choisi de -5 à 200 (rez-de-chaussée, sous-sols) et un bloc de la liste. Plus de règle sur le premier chiffre ni sur les numéros en 13.
- **Ajouter une série** : des chambres sur un même étage et un même bloc, d’un premier à un dernier numéro, tous ou un sur deux, en excluant une fin (13). Les numéros déjà pris sont laissés tels quels.
- **Couloirs** : un interrupteur choisit si le plan sépare chaque couloir en impairs et pairs (activé pour cet hôtel) ou l’affiche sur une seule rangée.
- Le QR code d’une porte ne change plus que si son numéro change : les codes imprimés restent valables.

### Hôtel
- **Paramètres › Hôtel** (administrateur) : nom, description, ville, pays et logo de l’hôtel. Ils s’affichent à la connexion, dans le menu, sur la fiche de remise d’un compte, dans le rapport PDF et dans les pages de confidentialité et de conditions. Sans logo, l’initiale de l’hôtel s’affiche.

### Application
- Chaque envoi sur GitHub est vérifié automatiquement : types, tests et compilation.

### Base de données
- 21 migrations (20 à 40 du README), appliquées sur la base de production les 04/12 et 07/12/2026 ; toutes vérifiées le 08/12/2026.

### Pas encore disponible
- Appels vidéo et vocaux, réunions et messages vocaux (boutons « Bientôt disponible »).
- Non vérifié : l’export PDF depuis un téléphone ou l’application installée sur iPhone, ni l’envoi d’images depuis un vrai iPhone (format WebP, photos HEIC).

## 0.2.0 — 04/12/2026

Première version numérotée : elle regroupe tout ce que l’application fait aujourd’hui.

### Comptes et accès
- Un compte personnel par employé (`prenom.nom`), créé par le responsable informatique ; mot de passe temporaire à changer à la première connexion, fiche de remise imprimable.
- Chaque rôle voit sa partie : réception, RH, direction, service technique, gouvernance, responsable informatique, administrateur.
- **Droits d’accès** : qui peut faire quoi, en lecture (informatique, direction).
- **Journal d’activité** : qui a fait quoi, et quand, y compris « pour le compte de ».

### Demandes et chambres
- Plan des 340 chambres par étage, bloc et côté ; fiche de chambre avec séjour, ménage, demandes, historique et tendances.
- Demandes envoyées au premier employé disponible du service ; espaces **Service technique** et **Gouvernance** pour les prendre en charge et les résoudre.
- **Listes** : l’hôtel gère lui-même la liste des problèmes de chaque service (ajouter, renommer, ordonner, archiver).
- « Autre » demande un nom court, affiché partout où le problème apparaît.

### Équipe
- **Planning** : horaires exacts par jour, absences, total de la semaine.
- **Calendrier** : agenda de rappels, pour soi ou pour un collègue.

### Communication
- **Messages** : conversations directes, groupes et canaux ; fichiers joints, accusés de lecture, compteurs en direct.
- **Notifications** : la cloche, et les alertes sur le téléphone (sur iPhone, une fois l’application ajoutée à l’écran d’accueil).

### Analyses
- Une période au choix, comparée à la précédente : demandes, services, heures, occupation (direction), effectif (RH).
- Problèmes les plus signalés, et chaque « Autre » sous son nom ; un clic ouvre les demandes concernées.
- **Exporter en PDF** : un rapport officiel de 2 pages, en tableaux, avec qui l’a exporté, quand, les numéros de page et une ligne de visa.

### Application
- S’installe sur téléphone et ordinateur ; les mises à jour s’installent seules.
- Thème clair ou sombre ; le numéro de version est affiché (connexion, Paramètres).

### Base de données
- Aucune migration à appliquer pour cette version : les 19 migrations listées dans le README sont déjà sur la base de production (15, 17 et 18 vérifiées le 04/12/2026 ; la 16, la tâche planifiée des rappels, ne se vérifie pas par l’API).

### Pas encore disponible
- Appels vidéo et vocaux, réunions et messages vocaux (boutons « Bientôt disponible »).
- Suggérer d’ajouter à la liste un « Autre » qui revient souvent.
- Choisir, dans les Listes, les services qui reçoivent des demandes (aujourd’hui fixés dans le code).
- Non vérifié : l’export PDF depuis un téléphone ou l’application installée sur iPhone.
