# maalam

Plateforme de services à domicile pour le Maroc. Un client décrit son besoin,
les artisans de sa ville proposent un prix, le client choisit, paie en espèces
une fois le travail terminé, puis chacun laisse un avis.

Le projet est en français et en arabe (affichage de droite à gauche compris).

## Ce que contient le dépôt

| Dossier         | Rôle                                                                      |
| --------------- | ------------------------------------------------------------------------- |
| `server/`       | API (Node.js 24, Fastify, PostgreSQL), tâches automatiques, site public   |
| `server/site/`  | Feuille de style du site public                                           |
| `server/admin/` | Espace d'administration, servi à l'adresse `/admin/`                      |
| `app/`          | Application Android, iOS et web (Expo SDK 58, React Native)               |

Un seul serveur sert donc quatre choses : l'API (`/api`), le site public (`/`
et `/ar`), l'administration (`/admin/`) et les photos envoyées (`/api/files`).

## Fonctions

**Client**

- Connexion par numéro de téléphone et code SMS.
- Recherche « décrivez votre problème » qui propose le bon métier, 19 métiers, quartiers par ville.
- Recherche d'artisans avec filtres (ville, métier, vérifié, disponible, note) et tri, favoris.
- Demande en quatre étapes : métier, description et photos, lieu, date. Demande urgente, demande de devis à un artisan précis, adresses enregistrées.
- Comparaison des offres, contre-proposition de prix, messagerie (photos, accusés de lecture, réponses rapides).
- Suivi de la mission, report de rendez-vous, signalement d'absence, litige.
- Avis sur quatre critères, reçu, parrainage, aide et messages à l'équipe.
- Export et suppression du compte.

**Artisan**

- Profil complet : photo, nom commercial, présentation, métiers, quartiers, langues, horaires, diplômes, galerie, grille de tarifs.
- Justificatifs et badge « Vérifié », autres badges calculés (très bien noté, répond vite, expérimenté).
- Demandes de sa ville et de ses métiers, offre de prix, refus d'une demande.
- Agenda et jours de repos, tableau de bord (vues, demandes, taux de réponse, gains, conseils).
- Solde prépayé pour la commission, demande de recharge, historique.
- Réponse aux avis.

**Site public**

- Accueil, annuaire par ville et par métier (`/artisans/casablanca/plomberie`), profil d'artisan, « Devenir artisan », aide.
- Aucun téléphone ni adresse n'y figure : la mise en relation se fait dans l'application.
- Titres et descriptions par page, plan du site, données structurées.

**Administration**

- Validation des artisans et des justificatifs, Premium et mise en avant.
- Missions, litiges, utilisateurs, avis signalés, profils signalés.
- Recharges du solde, messages reçus, annonces.
- Catalogue (métiers, villes, quartiers), indicateurs, classement des artisans.
- Exports CSV, journal des actions de l'équipe.

### Règles de fonctionnement

- Le client paie l'artisan directement, en espèces, après le travail. Aucun paiement en ligne.
- La commission (15 % par défaut) est prélevée sur le solde prépayé de l'artisan quand la mission est terminée. Les 3 premières missions sont sans commission.
- Le téléphone et l'adresse ne sont transmis qu'à l'artisan réservé. Avant cela, les coordonnées écrites dans la messagerie sont masquées.
- Un artisan ne reçoit des demandes qu'après validation de son profil par l'équipe.
- Le classement des artisans est un score sur 100 (`server/src/ranking.ts`). Premium ajoute 5 points au plus.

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

| Adresse                          | Contenu          |
| -------------------------------- | ---------------- |
| `http://localhost:8081`          | Application      |
| `http://localhost:4000`          | Site public      |
| `http://localhost:4000/admin/`   | Administration   |

### Se connecter en mode test

Hors production, aucun SMS ne part : le code de connexion s'affiche à l'écran et
dans le terminal du serveur. N'importe quel numéro marocain valide fonctionne.
Le numéro administrateur de test est `06 00 00 00 00`.

### Essayer le parcours complet

1. Connectez-vous avec un premier numéro et publiez une demande.
2. Avec un second numéro : Compte › Devenir artisan, remplissez le profil (même ville et même métier que la demande).
3. Dans l'administration : Artisans › Valider.
4. Côté artisan : Compte › Passer en mode artisan, ouvrez la demande, proposez un prix.
5. Côté client : choisissez l'offre. L'adresse et les téléphones deviennent visibles.
6. Côté artisan : « En route », « Arrivé », « Travail terminé ».
7. Côté client : confirmez, puis laissez un avis.

### Tester sur un téléphone

Installez Expo Go sur le téléphone, connecté au même Wi-Fi que l'ordinateur,
lancez `npm start` dans `app/` et scannez le code QR. L'application trouve le
serveur sur le même ordinateur (port 4000).

## Tests

```
cd server
npm test
```

32 tests couvrent le parcours complet, les fonctions ajoutées, le site public
et les droits d'accès. Dans `app/` : `npm run typecheck` et `npm run lint`.

## Réglages du serveur

| Variable             | Rôle                                                              | Valeur par défaut         |
| -------------------- | ----------------------------------------------------------------- | ------------------------- |
| `NODE_ENV`           | `production` en ligne                                             | (développement)           |
| `PORT`, `HOST`       | Port et interface d'écoute                                        | `4000`, `0.0.0.0`         |
| `DATABASE_URL`       | Adresse du serveur PostgreSQL                                     | base embarquée            |
| `DATA_DIR`           | Dossier de la base embarquée                                      | `./data/pg`               |
| `UPLOAD_DIR`         | Dossier des photos et justificatifs                               | `./data/uploads`          |
| `JWT_SECRET`         | Secret de signature des sessions. Obligatoire en production       | valeur de développement   |
| `ADMIN_PHONES`       | Numéros administrateurs, format `+2126XXXXXXXX`, séparés par `,`  | `+212600000000` en local  |
| `APP_URL`            | Adresse de l'application (boutons du site public)                 | `http://localhost:8081`   |
| `SITE_URL`           | Adresse publique du site (liens canoniques, plan du site)         | déduite de la requête     |
| `COMMISSION_PERCENT` | Commission en % du prix                                           | `15`                      |
| `FREE_JOBS`          | Premières missions sans commission                                | `3`                       |
| `AUTO_CONFIRM_HOURS` | Délai avant validation automatique d'une mission                  | `72`                      |
| `JOB_EXPIRY_DAYS`    | Délai avant expiration d'une demande sans réservation             | `14`                      |

L'application lit une seule variable, au moment de sa construction :
`EXPO_PUBLIC_API_URL`, l'adresse du serveur.

## Mettre en ligne

Les étapes ci-dessous décrivent la marche à suivre. Elles n'ont pas encore été
exécutées sur un hébergement réel.

### À faire avant toute mise en ligne

1. **Brancher un fournisseur de SMS** dans `server/src/sms.ts`. Tant que ce n'est pas fait, le serveur refuse d'envoyer les codes en production et personne ne peut se connecter.
2. **Faire valider les textes juridiques** (écran « Conditions et confidentialité ») par un juriste. Ils sont marqués provisoires.
3. **Faire relire les textes arabes** par un arabophone.

### 1. Le serveur (API, site public, administration)

Il faut un hébergement qui exécute Node.js 24, une base PostgreSQL et un disque
qui conserve les fichiers (photos, justificatifs).

1. Créez la base PostgreSQL. Les tables sont créées et mises à niveau au démarrage du serveur.
2. Copiez le dossier `server/` sur l'hébergement et lancez `npm ci --omit=dev`.
3. Définissez les variables :

   ```
   NODE_ENV=production
   DATABASE_URL=postgres://utilisateur:motdepasse@hote:5432/maalam
   JWT_SECRET=<longue chaîne aléatoire>
   ADMIN_PHONES=+2126XXXXXXXX
   UPLOAD_DIR=/chemin/persistant/uploads
   SITE_URL=https://maalam.ma
   APP_URL=https://app.maalam.ma
   ```

4. Lancez `npm start` sous un gestionnaire de processus (systemd, PM2 ou celui de l'hébergeur).
5. Placez un serveur HTTPS devant (Nginx, Caddy ou celui de l'hébergeur) qui transmet à `http://127.0.0.1:4000`.
6. Vérifiez `https://maalam.ma/api/health`, puis `/`, `/ar` et `/admin/`.
7. Mettez en place une sauvegarde régulière de la base et du dossier `UPLOAD_DIR`.

### 2. L'application web

```
cd app
npm ci
EXPO_PUBLIC_API_URL=https://maalam.ma npx expo export --platform web
```

Sous PowerShell : `$env:EXPO_PUBLIC_API_URL = 'https://maalam.ma'` puis la commande `npx`.

Le dossier `app/dist/` contient un site statique. Déposez-le sur n'importe quel
hébergement statique, à l'adresse choisie pour `APP_URL`. C'est une application
d'une seule page : réglez l'hébergeur pour qu'une adresse inconnue renvoie
`index.html`, sinon l'actualisation d'un écran donne une erreur 404.

### 3. Les applications Android et iOS

Les applications se construisent avec EAS, le service de construction d'Expo
(compte Expo gratuit). La construction iOS se fait sur leurs serveurs : un Mac
n'est pas nécessaire.

1. Dans `app/app.json`, ajoutez un identifiant unique : `android.package` et `ios.bundleIdentifier` (par exemple `ma.maalam.app`). Corrigez aussi la couleur de fond de l'icône Android.
2. Installez l'outil et connectez-vous :

   ```
   npm install -g eas-cli
   eas login
   cd app
   eas build:configure
   ```

3. Dans le fichier `eas.json` créé, ajoutez l'adresse du serveur au profil `production` :

   ```json
   { "build": { "production": { "env": { "EXPO_PUBLIC_API_URL": "https://maalam.ma" } } } }
   ```

4. Construisez :

   ```
   eas build --platform android --profile production
   eas build --platform ios --profile production
   ```

5. Publiez sur les boutiques :

   ```
   eas submit --platform android
   eas submit --platform ios
   ```

Il faut un compte développeur Google Play et un compte Apple Developer, tous
deux payants. Chaque boutique demande une fiche (description, captures d'écran,
politique de confidentialité) et fait une vérification avant publication.

## Ce qui n'est pas fait

- Paiement en ligne.
- Envoi réel de SMS, d'e-mails, de notifications push et de messages WhatsApp Business.
- Fonctions d'intelligence artificielle : la suggestion de métier est une recherche par mots-clés.
- Connexion par e-mail ou par réseaux sociaux.
- Fusion de comptes en double.
- Stockage des photos dans le cloud : elles sont sur le disque du serveur.
