#pragma once

#include "CoreMinimal.h"
#include "KalyosTypes.generated.h"

/** Résultat d'un appel à l'API Kalyos (transport + erreur JSON `{error:{code,message}}`). */
USTRUCT(BlueprintType)
struct KALYOSSDK_API FKalyosResult
{
	GENERATED_BODY()

	/** Vrai si la réponse HTTP est un 2xx. */
	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	bool bSuccess = false;

	/** Code HTTP (0 si le serveur n'a pas répondu). */
	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	int32 HttpStatus = 0;

	/** Code d'erreur de l'API (`unauthorized`, `conflict`, `rate_limited`, …) ou `network_error` / `invalid_response`. */
	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	FString ErrorCode;

	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	FString Message;

	/** Vrai pour un 409 : la version envoyée n'est pas celle du serveur (voir ServerVersion). */
	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	bool bConflict = false;

	/** Version actuelle de la sauvegarde sur le serveur lors d'un conflit (sinon -1). */
	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	int32 ServerVersion = -1;
};

USTRUCT(BlueprintType)
struct KALYOSSDK_API FKalyosPlayer
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	FString Id;

	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	FString DisplayName;
};

/** Une sauvegarde cloud. Pour ListSaves, DataJson reste vide (métadonnées seulement). */
USTRUCT(BlueprintType)
struct KALYOSSDK_API FKalyosSave
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	int32 Slot = 0;

	/** Version serveur : à renvoyer telle quelle dans PutSave (0 pour un emplacement vide). */
	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	int32 Version = 0;

	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	FString Checksum;

	/** Date de dernière écriture (ISO 8601, UTC). */
	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	FString UpdatedAt;

	/** Données de la sauvegarde : objet JSON sérialisé. */
	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	FString DataJson;
};

USTRUCT(BlueprintType)
struct KALYOSSDK_API FKalyosAchievement
{
	GENERATED_BODY()

	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	FString Key;

	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	bool bHidden = false;

	/** Vide pour un succès caché non débloqué. */
	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	FString Name;

	/** Vide pour un succès caché non débloqué. */
	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	FString Description;

	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	bool bUnlocked = false;

	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	FString UnlockedAt;
};

USTRUCT(BlueprintType)
struct KALYOSSDK_API FKalyosLeaderboardEntry
{
	GENERATED_BODY()

	/** Rang de compétition : les ex æquo partagent le rang. */
	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	int32 Rank = 0;

	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	FString DisplayName;

	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	int64 Score = 0;

	/** Vrai pour la ligne du joueur connecté. */
	UPROPERTY(BlueprintReadOnly, Category = "Kalyos")
	bool bIsMe = false;
};

// Rappels pour Blueprint : chacun reçoit d'abord le FKalyosResult (tester bSuccess).
DECLARE_DYNAMIC_DELEGATE_OneParam(FKalyosResultDelegate, const FKalyosResult&, Result);
DECLARE_DYNAMIC_DELEGATE_TwoParams(FKalyosPlayerDelegate, const FKalyosResult&, Result, const FKalyosPlayer&, Player);
DECLARE_DYNAMIC_DELEGATE_TwoParams(FKalyosSaveDelegate, const FKalyosResult&, Result, const FKalyosSave&, Save);
DECLARE_DYNAMIC_DELEGATE_TwoParams(FKalyosSaveListDelegate, const FKalyosResult&, Result, const TArray<FKalyosSave>&, Saves);
DECLARE_DYNAMIC_DELEGATE_TwoParams(FKalyosAchievementsDelegate, const FKalyosResult&, Result, const TArray<FKalyosAchievement>&, Achievements);
DECLARE_DYNAMIC_DELEGATE_TwoParams(FKalyosUnlockDelegate, const FKalyosResult&, Result, bool, bNewlyUnlocked);
DECLARE_DYNAMIC_DELEGATE_FourParams(FKalyosScoreDelegate, const FKalyosResult&, Result, int64, BestScore, int32, Rank, bool, bImproved);
DECLARE_DYNAMIC_DELEGATE_FourParams(FKalyosLeaderboardDelegate, const FKalyosResult&, Result, const TArray<FKalyosLeaderboardEntry>&, Entries, int32, MyRank, int64, MyScore);
