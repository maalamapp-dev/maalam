# maalam

Plateforme de services à domicile pour le Maroc : un client publie une demande,
les artisans de sa ville proposent un prix, le client choisit, paie en espèces
après le travail, puis chacun laisse un avis.

Le projet contient trois parties :

| Dossier        | Rôle                                                              |
| -------------- | ----------------------------------------------------------------- |
| `server/`      | API (Node.js, Fastify, PostgreSQL) et tâches automatiques         |
| `server/admin/`| Espace d'administration, servi par l'API à l'adresse `/admin/`    |
| `app/`         | Application Android, iOS et web (Expo / React Native)             |

## Lancer en local

Il faut Node.js 24 ou plus récent.

```
cd server
npm install
npm start
```

Le serveur écoute sur le port 4000. Sans variable `DATABASE_URL`, il utilise une
base PostgreSQL embarquée, enregistrée dans `server/data/` (supprimez ce dossier
pour repartir de zéro).

Dans un second terminal :

```
cd app
npm install
npm run web
```

L'application s'ouvre sur http://localhost:8081.

### Se connecter en mode test

Hors production, aucun SMS ne part : le code de connexion s'affiche à l'écran et
dans le terminal du serveur. N'importe quel numéro marocain valide fonctionne.

L'administration est sur http://localhost:4000/admin/. Le numéro administrateur
de test est `06 00 00 00 00`.

### Essayer le parcours complet

1. Connectez-vous avec un premier numéro et publiez une demande.
2. Avec un second numéro : Compte → Devenir artisan, remplissez le profil
   (même ville et même catégorie que la demande).
3. Dans l'administration : Artisans → Valider.
4. Côté artisan : Compte → Passer en mode artisan, ouvrez la demande, proposez un prix.
5. Côté client : choisissez l'offre. L'adresse et les téléphones deviennent visibles.
6. Côté artisan : « En route », « Arrivé », « Travail terminé ».
7. Côté client : confirmez, puis laissez un avis.

### Tester sur un téléphone

Installez l'application Expo Go sur le téléphone, connecté au même Wi-Fi que
l'ordinateur, puis lancez `npm start` dans `app/` et scannez le code QR.
L'application trouve le serveur toute seule sur le même ordinateur (port 4000).

## Tests

```
cd server
npm test
```

Les tests couvrent le parcours complet (demande, offres, réservation, étapes,
confirmation, avis, commission, litige, annulation, suspension, tâches automatiques).

Dans `app/` : `npm run typecheck` et `npm run lint`.

## Réglages du serveur

Variables d'environnement :

| Variable             | Rôle                                                       | Valeur par défaut        |
| -------------------- | ---------------------------------------------------------- | ------------------------ |
| `PORT`               | Port d'écoute                                              | `4000`                   |
| `DATABASE_URL`       | Adresse d'une base PostgreSQL. Vide : base embarquée       | vide                     |
| `JWT_SECRET`         | Secret des sessions. **Obligatoire en production**         | valeur de test           |
| `ADMIN_PHONES`       | Numéros administrateurs, séparés par des virgules          | `+212600000000` en test  |
| `COMMISSION_PERCENT` | Commission prélevée sur le solde de l'artisan              | `15`                     |
| `FREE_JOBS`          | Nombre de premières missions sans commission               | `3`                      |
| `AUTO_CONFIRM_HOURS` | Délai avant validation automatique d'un travail terminé    | `72`                     |
| `JOB_EXPIRY_DAYS`    | Durée de vie d'une demande sans réservation                | `14`                     |

Pour l'application : `EXPO_PUBLIC_API_URL` donne l'adresse du serveur
(nécessaire dès que le serveur n'est plus sur le même ordinateur).

## Règles de fonctionnement

- Paiement en espèces, directement à l'artisan. La plateforme ne détient pas
  l'argent des clients.
- La commission est prélevée sur un solde prépayé de l'artisan, rechargé par
  l'équipe depuis l'administration. Un artisan sans solde suffisant ne peut pas
  proposer de prix, sauf pendant ses missions gratuites.
- L'adresse précise et les numéros de téléphone ne sont visibles qu'après la
  réservation. Avant, les numéros et e-mails écrits dans la messagerie sont masqués.
- Un artisan qui annule une mission réservée la remet en ligne pour les autres.
- Un litige bloque la mission jusqu'à la décision de l'équipe.

## Avant une mise en production

Ces points ne sont pas faits :

- **Envoi des SMS** : `server/src/sms.ts` refuse d'envoyer un code en production tant
  qu'un fournisseur de SMS n'est pas branché.
- **Publication sur les stores** : icônes, écran d'accueil, comptes Google Play
  et Apple, puis compilation avec EAS.
- Notifications push, photos des demandes, pièces d'identité des artisans,
  distance par GPS, paiement en ligne, site web public.
- **Textes arabes** à faire relire par une personne dont c'est la langue.
- **Validation juridique** par un avocat marocain : conditions d'utilisation,
  données personnelles (loi 09-08, déclaration à la CNDP), statut des artisans,
  et tout projet de paiement en ligne (loi 103-12).

## Fonctions ajoutées (spécification maalam.ma)

- **Client** : recherche « décrivez votre problème » avec suggestion de métier par mots-clés, 19 métiers, quartiers par ville, recherche d'artisans avec filtres et tri, favoris, demande de devis à un artisan précis, demande urgente, photos jointes, préférence de contact, comparaison des offres, report de rendez-vous, signalement d'absence, avis détaillé (4 critères), reçu, parrainage, export et suppression du compte.
- **Artisan** : profil complet (photo, nom commercial, tarifs, langues, horaires, quartiers, diplômes, galerie), justificatifs et badge « Vérifié », agenda et jours de repos, tableau de bord (vues, demandes, taux de réponse, gains, conseils), réponse aux avis, refus d'une demande.
- **Messagerie** : photos, accusés de lecture, messages automatiques de suivi.
- **Administration** (`/admin/`) : justificatifs, Premium et mise en avant, catalogue (métiers, villes, quartiers), annonces, indicateurs et classement des artisans, avis signalés, journal des actions.
- **Classement** : score sur 100 (`server/src/ranking.ts`) ; Premium ajoute 5 points au plus.

Les photos sont stockées sur le disque du serveur (`UPLOAD_DIR`, par défaut `server/data/uploads`).

### Non réalisé (demande un service extérieur ou une décision)

Paiement en ligne, envoi réel de SMS / e-mails / notifications push / WhatsApp Business, fonctions d'intelligence artificielle (la suggestion de métier est une recherche par mots-clés), connexion par e-mail ou réseaux sociaux, fusion de comptes en double, stockage cloud et moteur de recherche dédié. Les textes juridiques de l'application sont provisoires et les textes arabes sont à faire relire.

## Site web public

Le serveur sert aussi le site public, sans connexion, en français (`/`) et en arabe (`/ar`) :

- `/` : accueil (recherche par métier et ville, métiers, artisans recommandés, questions fréquentes) ;
- `/artisans/<ville>/<métier>` : annuaire (`maroc` pour toutes les villes) ;
- `/artisan/<id>` : profil public (présentation, tarifs, réalisations, avis). Aucun téléphone ni adresse ;
- `/devenir-artisan`, `/aide`, `/sitemap.xml`, `/robots.txt`.

Code : `server/src/routes/site.ts` et `server/site/site.css`. Deux réglages : `APP_URL` (adresse de l'application, pour les boutons « Publier une demande ») et `SITE_URL` (adresse publique du site, pour les liens canoniques).

Autres ajouts : grille de tarifs de l'artisan, page Aide avec messages à l'équipe (réponse depuis `/admin/` › Messages), réponses rapides dans la messagerie, rappel des demandes en cours sur l'accueil, « Publier à nouveau » sur une demande annulée ou expirée.

## Ajouts suivants

- **Contre-proposition** : sur une offre, le client propose un prix plus bas ; l'artisan accepte (son offre passe à ce prix) ou garde le sien.
- **Adresses enregistrées** : jusqu'à 10 par compte, proposées à la création d'une demande.
- **Demande de recharge** : l'artisan annonce un versement depuis « Mon solde » ; l'équipe crédite depuis `/admin/` › Recharges une fois l'argent reçu.
- **Signalement d'un profil** d'artisan, traité dans `/admin/` › Signalements.
- **Partage d'un profil** avec le lien de sa page sur le site.
- **Exports CSV** (utilisateurs, artisans, missions) depuis le tableau de bord de l'administration.

Code serveur : `server/src/routes/more.ts`, tests : `server/test/more.test.ts`.
