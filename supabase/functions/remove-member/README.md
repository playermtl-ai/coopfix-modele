# Retrait administrateur

Appliquer la migration `member_archive` avant de déployer cette fonction.
Déployer avec `supabase functions deploy remove-member`. La vérification JWT reste activée; le service vérifie aussi le compte Auth et le rôle actuel dans la base.

Les variables intégrées `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` restent exclusivement côté serveur. Ne jamais les placer dans Vite.

Le retrait supprime le compte de connexion et conserve un profil archivé pour les anciens billets et leurs échanges. Les politiques bloquent immédiatement l'ancien identifiant, même avec un jeton encore valide. Les administrateurs conservent les billets. Une réinscription avec le même courriel confirmé récupère les billets, sans récupérer l'ancien rôle ni les anciennes sessions. Une autre personne à la même adresse ne récupère rien.

Ce retrait opérationnel ne remplace pas le traitement d'une demande d'effacement de données personnelles, qui nécessite d'évaluer la conservation des archives de la coop et leur anonymisation.
