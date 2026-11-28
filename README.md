# XORA — Site vitrine

Site vitrine de **XORA**, la plateforme SaaS multi-associations de **Lexora Inc.**
(© 2026 Lexora Inc. — Tous droits réservés).

XORA permet aux associations — notamment au Congo — de gérer toute leur vie
associative : tontines, réunions, entraide, fonctionnement, assurance, prêts,
charges, membres, documents, bilans de fin d'exercice, paiements Mobile Money
(MTN, Airtel, Orange Money) et messagerie entre membres.

## 100 % open source, zéro build

Site statique, sans framework propriétaire ni étape de build :

| Brique | Licence |
| --- | --- |
| HTML / CSS / JavaScript vanilla | — |
| Police Inter (Google Fonts) | SIL Open Font License (OFL) |
| Pictogrammes Lucide (CDN unpkg) | ISC |
| Code du site | MIT (voir `LICENSE`) |

Aucune image externe obligatoire : les visuels sont des dégradés, des formes
CSS/SVG et des pictogrammes Lucide. La maquette de tableau de bord du hero
est en pur HTML/CSS.

## Pages

| Fichier | Contenu |
| --- | --- |
| `index.html` | Accueil : hero + maquette de tableau de bord, 12 fonctionnalités, comment ça marche, pilote FAMILLE F5, confiance/sécurité, aperçu des tarifs, FAQ, CTA |
| `fonctionnalites.html` | Détail des 12 modules + 3 types d'association (Générale / Entraide / Mixte) |
| `tarifs.html` | Tarifs détaillés + bascule Mensuel/Annuel + comparatif (plans chargés depuis l'API) |
| `abonnement.html` | Formulaire d'abonnement (plan pré-sélectionné via `?plan=<id ou nom>`, envoi réel vers l'API), instructions de paiement après envoi |
| `merci.html` | Page de confirmation après une demande d'abonnement |
| `cgu.html` | Conditions générales d'utilisation de XORA (Lexora Inc.) |
| `confidentialite.html` | Politique de confidentialité (loi congolaise n° 29-2019 du 10 octobre 2019) |
| `styles.css` | Styles (palette XORA, responsive mobile d'abord) |
| `script.js` | Menu mobile, tarifs dynamiques, bascule tarifaire, pré-sélection du plan, envoi du formulaire vers l'API |

## Tarifs : ils viennent de la base de données

**Aucun prix n'est figé dans le site.** Au chargement, `script.js` appelle
l'endpoint public de la plateforme :

- `GET {API}/api/v1/portail/plans` — plans actifs (`Actif = true`), triés
  par prix mensuel : `id`, `nom`, `description`, `prixMensuelXAF`,
  `prixAnnuelXAF`, `plafondMembres` (`null` = illimité), `modulesInclus`,
  `essaiJours`, `optionsJson`.
- L'URL de l'API est une seule constante en haut de `script.js`
  (`XORA_API_BASE`, préprod : `https://lexora-api-hnrx.onrender.com`) —
  à mettre à jour lors de la migration production (Hetzner).

Conséquence : quand le super-admin crée, modifie ou désactive un plan dans
l'espace admin (`/api/v1/admin/plans`, permission `abonnement:gerer`), le
site affiche la nouvelle valeur immédiatement, sans redéploiement — quel
que soit le nombre de plans. Un plan sans prix fixé n'est pas souscriptible
en ligne : le site affiche « Prix à confirmer » et renvoie vers le contact.

**Repli si l'API est injoignable** (délai 8 s) : le site affiche les valeurs
du seed en base (Gratuit 0 FCFA / 20 membres, Starter 10 000 FCFA/mois ou
100 000 FCFA/an / 100 membres / essai 30 jours, Pro 25 000 FCFA/mois ou
250 000 FCFA/an / illimité) avec la mention « Tarifs affichés à titre
indicatif : la plateforme est momentanément injoignable, les prix seront
confirmés à la validation de votre demande. »

> Prix en francs CFA (XAF). Paiement en V1 par Mobile Money (MTN, Airtel,
> Orange Money) ou virement bancaire manuel. Le paiement par carte arrive
> bientôt.

## Abonnement : envoi réel vers la plateforme

Le formulaire `abonnement.html` envoie une demande à :

- `POST {API}/api/v1/portail/souscrire` — `CreerDemandeSouscriptionRequest` :
  `nomAssociation`, `typeAssociation` (`Generale` sans accent / `Entraide` /
  `Mixte` — la valeur avec accent serait rejetée par l'API),
  `presidentNom`, `presidentEmail`, `presidentTelephone` (tel que saisi),
  `planId` (GUID du plan choisi, `null` en mode repli), `periodicite`
  (`Mensuelle` / `Annuelle`), `moyenPaiementPremierPeriode` (`MTN` /
  `Airtel` / `Virement` — seuls moyens acceptés par l'API en V1).
- La demande est créée **en attente de validation** par le super-admin :
  le portail ne crée jamais une association active directement. En cas de
  succès (201), le site affiche le récapitulatif et les instructions de
  paiement. En cas d'échec, il affiche une erreur explicite et conserve les
  données saisies — **aucune fausse confirmation**.

Le téléphone est conservé tel que saisi : le `0` initial (ex. `069446193`)
n'est jamais retiré ; le serveur le normalise en E.164 Congo
(`242` + numéro à 9 chiffres). Un numéro invalide est refusé par le
formulaire avant l'envoi.

## Développement local

Aucune installation nécessaire. Servir le dossier avec n'importe quel serveur
statique, par exemple :

```bash
python3 -m http.server 8000
# puis ouvrir http://localhost:8000
```

## Déploiement (Render)

`render.yaml` déclare un site statique (`type: static`, `publishDir: .`,
aucune commande de build). Le déploiement se fait depuis le dépôt GitHub du
projet ; chaque push sur la branche principale redéploie le site.

## Protection anti-robot (formulaire d'abonnement)

Le formulaire `abonnement.html` est protégé par trois couches, sans
aucun service tiers de suivi :

- **ALTCHA 3.7.0 (MIT)** — captcha open source par preuve de travail
  (SHA-256) : le visiteur coche une case, le navigateur résout le défi en
  arrière-plan, sans puzzle ni image. Widget chargé depuis jsDelivr
  (version épinglée `altcha@3.7.0`, `dist/main/altcha.min.js` +
  `altcha.i18n.min.js` pour les libellés français). Le défi est généré
  côté site en attendant que la plateforme le fournisse.
- **Honeypot** — champ invisible `siteweb` : un robot qui remplit tous
  les champs se trahit, l'envoi est bloqué côté site.
- **Temps minimum** — l'envoi est refusé moins de 4 secondes après le
  chargement du formulaire.

Le payload ALTCHA est transmis dans la demande (`altcha`) pour la
future vérification serveur.

**Vérification serveur (à venir, côté plateforme)** — pour bloquer
aussi les robots qui appellent l'API directement, l'API devra vérifier
le payload : endpoint de défi `GET /api/v1/portail/captcha/challenge`
+ vérification HMAC dans `POST /api/v1/portail/souscrire`, avec la
bibliothèque officielle `altcha-lib-dotnet` (MIT). Sans cette
vérification, le captcha bloque les robots qui remplissent le
formulaire dans un navigateur, pas les appels directs à l'API
(l'API a déjà une limitation de débit).

## Contact

- E-mail de contact affiché sur le site : **contact@lexora-inc.com**
  — adresse de contact **à confirmer** (elle n'a pas encore été validée comme
  boîte réelle de Lexora Inc.).
- WhatsApp : **+242 06 944 61 93** (`https://wa.me/242069446193`) — bouton
  flottant sur toutes les pages + lien dans le pied de page.
- Propriétaire : Lexora Inc.
