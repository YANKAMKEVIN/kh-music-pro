# Signer les installateurs (V30)

Sans signature, macOS et Windows affichent un avertissement au premier lancement (« développeur non identifié », « Windows a protégé votre ordinateur »), et le Mac ne peut pas se mettre à jour tout seul. La construction sur GitHub est prête : dès que les certificats sont rangés dans les secrets du dépôt, les installateurs sortent signés, sans autre changement.

Ce qui manque n'est pas du code : il faut des certificats au nom du propriétaire, qui sont payants. Rien n'a donc été signé pour l'instant.

## Mac (signature + notarisation Apple)

1. S'inscrire à l'**Apple Developer Program** (99 $ par an, au nom de Kevin).
2. Dans Xcode ou sur developer.apple.com, créer un certificat **Developer ID Application**, puis l'exporter en fichier `.p12` avec un mot de passe.
3. Créer un **mot de passe pour application** sur appleid.apple.com (pour la notarisation).
4. Dans GitHub, dépôt `kh-music-pro` > Settings > Secrets and variables > Actions, ajouter :
   - `MAC_CSC_LINK` : le fichier `.p12` encodé en base64 (`base64 -i certificat.p12 | pbcopy`) ;
   - `MAC_CSC_KEY_PASSWORD` : son mot de passe ;
   - `APPLE_ID` : l'adresse du compte Apple ;
   - `APPLE_APP_SPECIFIC_PASSWORD` : le mot de passe pour application ;
   - `APPLE_TEAM_ID` : l'identifiant d'équipe (10 caractères, page Membership).

Avec ces secrets, la construction Mac signe, fait notariser par Apple, ajoute l'archive `.zip` nécessaire à la mise à jour automatique et marque l'application comme signée : la mise à jour du Mac passe alors du mode « télécharger la nouvelle version » au mode automatique.

## Windows

Depuis 2023, les certificats de signature de code classiques sont livrés sur une clé matérielle et ne peuvent plus servir sur un serveur de construction. Deux possibilités :

- **Azure Artifact Signing** (anciennement « Trusted Signing », service de Microsoft, abonnement mensuel ; conditions d'accès aux développeurs individuels à vérifier selon le pays). Il faudra ajouter à `package.json` les réglages `win.azureSignOptions` donnés par le compte (nom de l'éditeur, point d'accès, compte et profil de certificat) et les secrets `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`.
- Un ancien certificat au format `.pfx`, s'il en existe un : secrets `WIN_CSC_LINK` (fichier en base64) et `WIN_CSC_KEY_PASSWORD`, déjà pris en charge par la construction.

La mise à jour automatique de Windows fonctionne déjà sans signature (Windows affiche simplement l'avertissement à l'installation).

## Vérifier

Après la première construction signée : sur le Mac, `codesign -dv --verbose=2 "/Applications/KH Music Pro.app"` doit afficher « Developer ID Application » et `spctl -a -vv` doit répondre « accepted, source=Notarized Developer ID ».
