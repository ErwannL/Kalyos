# Kalyos SDK pour Unreal Engine 5

Plugin C++ minimal (module `Runtime`) qui enveloppe l'[API REST Kalyos v1](../../../docs/api-v1.md) :
connexion du joueur, sauvegardes cloud, succès et classements. Il utilise les modules `HTTP` et `Json` d'Unreal,
sans dépendance externe. Utilisable en Blueprint et en C++.

> **Statut :** écrit selon l'API d'Unreal Engine 5 (5.3 et plus), mais **non compilé** dans le dépôt Kalyos (pas
> d'Unreal Engine dans la CI). Compilez-le dans votre projet avant de l'utiliser et signalez tout écart.

## Installation

1. Copiez le dossier `KalyosSDK` (celui qui contient `KalyosSDK.uplugin`) dans `<VotreProjet>/Plugins/KalyosSDK/`.
2. Pour un projet C++, régénérez les fichiers du projet (clic droit sur le `.uproject`) puis compilez.
   Pour un projet Blueprint seul, Unreal propose de compiler le plugin à l'ouverture.
3. Vérifiez dans *Édition > Plugins > Online* que « Kalyos SDK » est activé.
4. Projet C++ : ajoutez `"KalyosSDK"` à `PublicDependencyModuleNames` dans `<VotreProjet>.Build.cs`.

Prérequis côté Kalyos : le jeu existe et est **publié** dans l'admin, et le joueur a un compte
(`/compte/inscription`). Le `GameSlug` est celui du jeu (par exemple `ascendrya`).

## Principes

- `UKalyosClient` est un `UObject`. Créez-le une fois (par exemple dans votre `GameInstance`) et **gardez une
  référence** (variable Blueprint ou `UPROPERTY`) : si l'objet est détruit, les rappels en attente ne sont plus appelés.
- `BaseUrl` : adresse du serveur sans slash final, en **HTTPS** en production (ex. `https://kalyos.example`).
  `GameSlug` : slug du jeu.
- Toutes les fonctions sont asynchrones et prennent un rappel (delegate dynamique, donc un événement en Blueprint).
  Le premier paramètre est toujours un `FKalyosResult` : testez `bSuccess` d'abord.
- Le **jeton d'accès** (30 jours) reste en mémoire dans le client : il n'est ni sérialisé, ni écrit sur disque, ni
  journalisé (le SDK ne journalise ni en-têtes, ni corps de requête, ni corps de réponse). Le mot de passe n'est
  jamais conservé. Ne le copiez pas non plus dans vos logs. Pour rester connecté entre deux lancements, faites
  reconnecter le joueur ou stockez le jeton avec le coffre de votre plateforme (non fourni par ce SDK).
- Les données d'une sauvegarde sont un **objet JSON** (chaîne `DataJson`), 1 Mo maximum, emplacements 0 à 9.

### Contenu de `FKalyosResult`

| Champ | Sens |
|---|---|
| `bSuccess` | Réponse 2xx |
| `HttpStatus` | Code HTTP (0 si le serveur est injoignable) |
| `ErrorCode` | `unauthorized`, `forbidden_game`, `not_found`, `conflict`, `payload_too_large`, `rate_limited`, `invalid_request`…, ou `network_error` |
| `Message` | Message lisible (français) |
| `bConflict`, `ServerVersion` | Conflit de sauvegarde (409) et version actuelle du serveur |

## Exemple C++

```cpp
#include "KalyosClient.h"

UCLASS()
class UMyGameInstance : public UGameInstance
{
	GENERATED_BODY()

public:
	virtual void Init() override
	{
		Super::Init();
		Kalyos = UKalyosClient::CreateKalyosClient(this, TEXT("https://kalyos.example"), TEXT("ascendrya"));
	}

	void SignIn(const FString& Email, const FString& Password)
	{
		FKalyosPlayerDelegate Done;
		Done.BindUFunction(this, FName("OnLoggedIn"));
		Kalyos->Login(Email, Password, Done);
	}

	UFUNCTION()
	void OnLoggedIn(const FKalyosResult& Result, const FKalyosPlayer& Player)
	{
		if (!Result.bSuccess)
		{
			UE_LOG(LogTemp, Warning, TEXT("Connexion refusée : %s"), *Result.ErrorCode);
			return;
		}
		UE_LOG(LogTemp, Log, TEXT("Bonjour %s"), *Player.DisplayName);
	}

	UPROPERTY()
	TObjectPtr<UKalyosClient> Kalyos;
};
```

Succès et score (le rappel est facultatif : un delegate non lié est simplement ignoré) :

```cpp
Kalyos->UnlockAchievement(TEXT("premier-pas"), FKalyosUnlockDelegate());
Kalyos->SubmitScore(TEXT("meilleur-score"), 12500, FKalyosScoreDelegate());
```

## Exemple Blueprint

1. Dans votre `GameInstance` : `Create Kalyos Client` (Outer = `self`, Base Url, Game Slug) puis **Set** dans une
   variable de type `Kalyos Client` (objet).
2. Écran de connexion : `Login` (Email, Password) ; l'événement `On Complete` est créé en tirant le fil de la
   broche *On Complete* (« Add Custom Event »). `Branch` sur `Result > Success`.
3. Sauvegarde : `Get Save` (Slot) puis stockez `Save > Version` dans une variable `LastVersion` ; à l'écriture,
   appelez `Put Save` (Slot, Data Json, Expected Version = `LastVersion`) et, dans le rappel réussi,
   remplacez `LastVersion` par `Save > Version`.
4. Succès : `Unlock Achievement` (Key). Classement : `Submit Score` puis `Get Leaderboard` (Limit, Around Me).

## Sauvegardes : version attendue et conflit (409)

Chaque écriture porte la **version que vous avez lue** (`0` pour un emplacement vide). Le serveur n'accepte que si
elle égale sa version actuelle, puis renvoie la sauvegarde avec `Version + 1`. C'est ce qui protège contre l'écrasement
d'une sauvegarde plus récente (deux machines, deux sessions). Sinon : **409**, rien n'est écrit, et
`Result.bConflict` vaut vrai avec `Result.ServerVersion`.

```cpp
void UMySaveSystem::Save(int32 Slot, const FString& DataJson)
{
	FKalyosSaveDelegate Done;
	Done.BindUFunction(this, FName("OnSaved"));
	Kalyos->PutSave(Slot, DataJson, LastKnownVersion, Done);
}

void UMySaveSystem::OnSaved(const FKalyosResult& Result, const FKalyosSave& Save)
{
	if (Result.bSuccess)
	{
		LastKnownVersion = Save.Version; // à renvoyer à la prochaine écriture
		return;
	}
	if (Result.bConflict)
	{
		// Une autre session a écrit entre-temps. Relire, puis décider : garder le serveur, garder le local,
		// ou fusionner (demandez au joueur si besoin), et réécrire avec la version relue.
		FKalyosSaveDelegate Reloaded;
		Reloaded.BindUFunction(this, FName("OnConflictReloaded"));
		Kalyos->GetSave(PendingSlot, Reloaded);
		return;
	}
	if (Result.ErrorCode == TEXT("payload_too_large"))
	{
		// Plus d'1 Mo : réduisez la sauvegarde.
	}
}

void UMySaveSystem::OnConflictReloaded(const FKalyosResult& Result, const FKalyosSave& ServerSave)
{
	if (!Result.bSuccess) { return; }
	LastKnownVersion = ServerSave.Version;
	const FString Merged = MergeSaves(PendingLocalJson, ServerSave.DataJson); // votre logique
	Kalyos->PutSave(PendingSlot, Merged, LastKnownVersion, OnSavedDelegate);
}
```

En Blueprint : testez `Result > Conflict`, appelez `Get Save`, fusionnez, puis `Put Save` avec la nouvelle `Version`.

## Autres codes à gérer

| `ErrorCode` | Que faire |
|---|---|
| `unauthorized` (401) | Jeton expiré ou révoqué : refaire `Login` |
| `forbidden_game` (403) | Le `GameSlug` du client ne correspond pas au jeton : vérifier la configuration |
| `score_out_of_range` (422) | Score hors des bornes du classement (0 à 1 000 000 000 par défaut, réglables dans l'admin) : ne pas réessayer tel quel |
| `rate_limited` (429) | Scores : 30 par minute. Attendre, ne pas réessayer en boucle |
| `network_error` | Serveur injoignable : réessayer plus tard, conserver la sauvegarde locale |

## Fichiers

```
KalyosSDK.uplugin
Source/KalyosSDK/KalyosSDK.Build.cs
Source/KalyosSDK/Public/{KalyosSDK.h, KalyosTypes.h, KalyosClient.h}
Source/KalyosSDK/Private/{KalyosSDK.cpp, KalyosClient.cpp}
```
