#pragma once

#include "CoreMinimal.h"
#include "UObject/Object.h"
#include "KalyosTypes.h"
#include "KalyosClient.generated.h"

/**
 * Client REST de la plateforme joueurs Kalyos (API v1).
 *
 * Gardez une référence au client (variable Blueprint ou UPROPERTY) pendant les appels : les rappels
 * ne sont pas exécutés si l'objet a été détruit. Le jeton d'accès reste en mémoire : il n'est ni
 * sérialisé, ni écrit sur disque, ni journalisé.
 */
UCLASS(BlueprintType, Blueprintable)
class KALYOSSDK_API UKalyosClient : public UObject
{
	GENERATED_BODY()

public:
	/** Crée un client. Outer peut être nul (paquet transitoire). */
	UFUNCTION(BlueprintCallable, Category = "Kalyos", meta = (DisplayName = "Create Kalyos Client"))
	static UKalyosClient* CreateKalyosClient(UObject* Outer, const FString& InBaseUrl, const FString& InGameSlug);

	/** URL du serveur, sans slash final (ex. https://kalyos.example). Utilisez HTTPS en production. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Kalyos")
	FString BaseUrl;

	/** Slug du jeu publié sur Kalyos (ex. ascendrya) ; il doit correspondre au jeton. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Kalyos")
	FString GameSlug;

	UFUNCTION(BlueprintPure, Category = "Kalyos")
	bool IsLoggedIn() const { return !AccessToken.IsEmpty(); }

	// --- Compte -------------------------------------------------------------

	/** Connexion : le jeton est gardé en mémoire. Le mot de passe n'est jamais conservé. */
	UFUNCTION(BlueprintCallable, Category = "Kalyos|Account")
	void Login(const FString& Email, const FString& Password, const FKalyosPlayerDelegate& OnComplete);

	/** Révoque le jeton côté serveur et l'oublie localement (même si l'appel réseau échoue). */
	UFUNCTION(BlueprintCallable, Category = "Kalyos|Account")
	void Logout(const FKalyosResultDelegate& OnComplete);

	UFUNCTION(BlueprintCallable, Category = "Kalyos|Account")
	void Me(const FKalyosPlayerDelegate& OnComplete);

	// --- Sauvegardes cloud (emplacements 0 à 9, 1 Mo max) ---------------------

	/** Métadonnées des emplacements utilisés (DataJson vide). */
	UFUNCTION(BlueprintCallable, Category = "Kalyos|Saves")
	void ListSaves(const FKalyosSaveListDelegate& OnComplete);

	/** Lit un emplacement. 404 (ErrorCode not_found) s'il est vide. */
	UFUNCTION(BlueprintCallable, Category = "Kalyos|Saves")
	void GetSave(int32 Slot, const FKalyosSaveDelegate& OnComplete);

	/**
	 * Écrit un emplacement. DataJson : objet JSON. ExpectedVersion : la Version lue par GetSave (0 si vide).
	 * Si le serveur a une autre version : Result.bConflict, Result.ServerVersion ; rien n'est écrit.
	 */
	UFUNCTION(BlueprintCallable, Category = "Kalyos|Saves")
	void PutSave(int32 Slot, const FString& DataJson, int32 ExpectedVersion, const FKalyosSaveDelegate& OnComplete);

	UFUNCTION(BlueprintCallable, Category = "Kalyos|Saves")
	void DeleteSave(int32 Slot, const FKalyosResultDelegate& OnComplete);

	// --- Succès ----------------------------------------------------------------

	UFUNCTION(BlueprintCallable, Category = "Kalyos|Achievements")
	void ListAchievements(const FKalyosAchievementsDelegate& OnComplete);

	/** Débloque un succès (idempotent : bNewlyUnlocked est faux s'il l'était déjà). */
	UFUNCTION(BlueprintCallable, Category = "Kalyos|Achievements")
	void UnlockAchievement(const FString& Key, const FKalyosUnlockDelegate& OnComplete);

	// --- Classements -----------------------------------------------------------

	/** Envoie un score ; le serveur garde le meilleur selon l'ordre du classement (30 envois/min max). */
	UFUNCTION(BlueprintCallable, Category = "Kalyos|Leaderboards")
	void SubmitScore(const FString& LeaderboardKey, int64 Score, const FKalyosScoreDelegate& OnComplete);

	/** Top Limit (1 à 100), ou fenêtre centrée sur le joueur si bAroundMe. */
	UFUNCTION(BlueprintCallable, Category = "Kalyos|Leaderboards")
	void GetLeaderboard(const FString& LeaderboardKey, int32 Limit, bool bAroundMe, const FKalyosLeaderboardDelegate& OnComplete);

private:
	using FRawCallback = TFunction<void(const FKalyosResult&, const TSharedPtr<class FJsonObject>&)>;

	/** Jeton Bearer : volontairement hors UPROPERTY (jamais sérialisé) et jamais journalisé. */
	FString AccessToken;

	FString ServerUrl(const FString& Path) const;
	FString GameUrl(const FString& Suffix) const;
	void SendRequest(const FString& Verb, const FString& Url, const FString& Body, bool bAuthorized, FRawCallback Callback);
};
