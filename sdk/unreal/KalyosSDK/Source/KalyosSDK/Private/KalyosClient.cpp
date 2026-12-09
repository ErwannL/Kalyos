#include "KalyosClient.h"

#include "KalyosSDK.h"
#include "Dom/JsonObject.h"
#include "Dom/JsonValue.h"
#include "GenericPlatform/GenericPlatformHttp.h"
#include "HttpModule.h"
#include "Interfaces/IHttpRequest.h"
#include "Interfaces/IHttpResponse.h"
#include "Policies/CondensedJsonPrintPolicy.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Serialization/JsonWriter.h"
#include "UObject/Package.h"

// Sécurité : ce fichier ne journalise jamais le jeton, les en-têtes, les corps de requête (mot de passe
// à la connexion) ni les corps de réponse. Seuls le verbe, le code HTTP et le code d'erreur de l'API le sont.

namespace
{
	using FCondensedWriter = TJsonWriter<TCHAR, TCondensedJsonPrintPolicy<TCHAR>>;

	FString ToJsonString(const TSharedRef<FJsonObject>& Object)
	{
		FString Out;
		const TSharedRef<FCondensedWriter> Writer = TJsonWriterFactory<TCHAR, TCondensedJsonPrintPolicy<TCHAR>>::Create(&Out);
		FJsonSerializer::Serialize(Object, Writer);
		return Out;
	}

	bool ParseJsonObject(const FString& Text, TSharedPtr<FJsonObject>& OutObject)
	{
		const TSharedRef<TJsonReader<TCHAR>> Reader = TJsonReaderFactory<TCHAR>::Create(Text);
		return FJsonSerializer::Deserialize(Reader, OutObject) && OutObject.IsValid();
	}

	FKalyosResult MakeFailure(const FString& Code, const FString& Message, int32 HttpStatus = 0)
	{
		FKalyosResult R;
		R.bSuccess = false;
		R.HttpStatus = HttpStatus;
		R.ErrorCode = Code;
		R.Message = Message;
		return R;
	}

	int32 SlotOrInvalid(int32 Slot)
	{
		return (Slot >= 0 && Slot <= 9) ? Slot : INDEX_NONE;
	}

	FKalyosSave ParseSaveFields(const TSharedPtr<FJsonObject>& Json, bool bWithData, FString& OutDataError)
	{
		FKalyosSave Save;
		double Number = 0.0;
		if (Json->TryGetNumberField(TEXT("slot"), Number)) { Save.Slot = static_cast<int32>(Number); }
		if (Json->TryGetNumberField(TEXT("version"), Number)) { Save.Version = static_cast<int32>(Number); }
		Json->TryGetStringField(TEXT("checksum"), Save.Checksum);
		Json->TryGetStringField(TEXT("updated_at"), Save.UpdatedAt);
		if (bWithData)
		{
			const TSharedPtr<FJsonObject>* DataObject = nullptr;
			if (Json->TryGetObjectField(TEXT("data"), DataObject) && DataObject != nullptr)
			{
				Save.DataJson = ToJsonString(DataObject->ToSharedRef());
			}
			else
			{
				OutDataError = TEXT("Cette sauvegarde ne contient pas un objet JSON (le SDK Unreal ne gère que les objets).");
			}
		}
		return Save;
	}
}

UKalyosClient* UKalyosClient::CreateKalyosClient(UObject* Outer, const FString& InBaseUrl, const FString& InGameSlug)
{
	UKalyosClient* Client = NewObject<UKalyosClient>(Outer ? Outer : GetTransientPackage());
	Client->BaseUrl = InBaseUrl;
	Client->GameSlug = InGameSlug;
	return Client;
}

FString UKalyosClient::ServerUrl(const FString& Path) const
{
	FString Root = BaseUrl;
	Root.TrimStartAndEndInline();
	while (Root.EndsWith(TEXT("/")))
	{
		Root.LeftChopInline(1);
	}
	return Root + Path;
}

FString UKalyosClient::GameUrl(const FString& Suffix) const
{
	return ServerUrl(TEXT("/api/v1/games/") + FGenericPlatformHttp::UrlEncode(GameSlug) + Suffix);
}

void UKalyosClient::SendRequest(const FString& Verb, const FString& Url, const FString& Body, bool bAuthorized, FRawCallback Callback)
{
	if (BaseUrl.IsEmpty())
	{
		Callback(MakeFailure(TEXT("invalid_config"), TEXT("BaseUrl n'est pas configurée.")), nullptr);
		return;
	}
	if (bAuthorized && AccessToken.IsEmpty())
	{
		Callback(MakeFailure(TEXT("unauthorized"), TEXT("Aucun joueur connecté : appelez Login d'abord."), 401), nullptr);
		return;
	}

	const TSharedRef<IHttpRequest, ESPMode::ThreadSafe> Request = FHttpModule::Get().CreateRequest();
	Request->SetURL(Url);
	Request->SetVerb(Verb);
	Request->SetHeader(TEXT("Accept"), TEXT("application/json"));
	if (!Body.IsEmpty())
	{
		Request->SetHeader(TEXT("Content-Type"), TEXT("application/json; charset=utf-8"));
		Request->SetContentAsString(Body);
	}
	if (bAuthorized)
	{
		Request->SetHeader(TEXT("Authorization"), TEXT("Bearer ") + AccessToken);
	}

	TWeakObjectPtr<UKalyosClient> WeakThis(this);
	// Garantit un seul appel du rappel, même si ProcessRequest échoue après avoir déjà notifié.
	const TSharedRef<bool, ESPMode::ThreadSafe> bFired = MakeShared<bool, ESPMode::ThreadSafe>(false);
	Request->OnProcessRequestComplete().BindLambda(
		[WeakThis, bFired, Verb, Callback = MoveTemp(Callback)](FHttpRequestPtr, FHttpResponsePtr Response, bool bConnected)
		{
			if (*bFired)
			{
				return;
			}
			*bFired = true;
			if (!WeakThis.IsValid())
			{
				return; // client détruit : on n'appelle plus personne
			}
			FKalyosResult Result;
			TSharedPtr<FJsonObject> Json;
			if (!bConnected || !Response.IsValid())
			{
				Result = MakeFailure(TEXT("network_error"), TEXT("Le serveur Kalyos est injoignable."));
			}
			else
			{
				const int32 Status = Response->GetResponseCode();
				const FString Text = Response->GetContentAsString();
				const bool bHasBody = !Text.TrimStartAndEnd().IsEmpty();
				const bool bParsed = bHasBody && ParseJsonObject(Text, Json);
				if (Status >= 200 && Status < 300)
				{
					Result.bSuccess = true;
					Result.HttpStatus = Status;
					if (bHasBody && !bParsed)
					{
						Result = MakeFailure(TEXT("invalid_response"), TEXT("Réponse du serveur illisible."), Status);
					}
				}
				else
				{
					Result = MakeFailure(TEXT("http_error"), FString::Printf(TEXT("Erreur HTTP %d."), Status), Status);
					const TSharedPtr<FJsonObject>* ErrorObject = nullptr;
					if (bParsed && Json->TryGetObjectField(TEXT("error"), ErrorObject) && ErrorObject != nullptr)
					{
						(*ErrorObject)->TryGetStringField(TEXT("code"), Result.ErrorCode);
						(*ErrorObject)->TryGetStringField(TEXT("message"), Result.Message);
						double ServerVersion = 0.0;
						if ((*ErrorObject)->TryGetNumberField(TEXT("server_version"), ServerVersion))
						{
							Result.ServerVersion = static_cast<int32>(ServerVersion);
						}
					}
					Result.bConflict = (Status == 409);
					UE_LOG(LogKalyos, Warning, TEXT("%s -> HTTP %d (%s)"), *Verb, Status, *Result.ErrorCode);
				}
			}
			Callback(Result, Json);
		});

	if (!Request->ProcessRequest())
	{
		// ProcessRequest a échoué : on déclenche le rappel en échec (sans doublon grâce à bFired).
		Request->OnProcessRequestComplete().ExecuteIfBound(Request, nullptr, false);
	}
}

// --- Compte -----------------------------------------------------------------

void UKalyosClient::Login(const FString& Email, const FString& Password, const FKalyosPlayerDelegate& OnComplete)
{
	const TSharedRef<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("email"), Email);
	Body->SetStringField(TEXT("password"), Password);
	Body->SetStringField(TEXT("game"), GameSlug);

	TWeakObjectPtr<UKalyosClient> WeakThis(this);
	SendRequest(TEXT("POST"), ServerUrl(TEXT("/api/v1/auth/login")), ToJsonString(Body), false,
		[WeakThis, OnComplete](const FKalyosResult& Result, const TSharedPtr<FJsonObject>& Json)
		{
			FKalyosPlayer Player;
			FKalyosResult Final = Result;
			if (Result.bSuccess && Json.IsValid() && WeakThis.IsValid())
			{
				FString Token;
				const TSharedPtr<FJsonObject>* PlayerObject = nullptr;
				if (Json->TryGetStringField(TEXT("access_token"), Token) && !Token.IsEmpty()
					&& Json->TryGetObjectField(TEXT("player"), PlayerObject) && PlayerObject != nullptr)
				{
					WeakThis->AccessToken = Token;
					(*PlayerObject)->TryGetStringField(TEXT("id"), Player.Id);
					(*PlayerObject)->TryGetStringField(TEXT("display_name"), Player.DisplayName);
				}
				else
				{
					Final = MakeFailure(TEXT("invalid_response"), TEXT("Réponse de connexion inattendue."), Result.HttpStatus);
				}
			}
			OnComplete.ExecuteIfBound(Final, Player);
		});
}

void UKalyosClient::Logout(const FKalyosResultDelegate& OnComplete)
{
	TWeakObjectPtr<UKalyosClient> WeakThis(this);
	SendRequest(TEXT("POST"), ServerUrl(TEXT("/api/v1/auth/logout")), FString(), true,
		[WeakThis, OnComplete](const FKalyosResult& Result, const TSharedPtr<FJsonObject>&)
		{
			if (WeakThis.IsValid())
			{
				WeakThis->AccessToken.Empty(); // jeton oublié quoi qu'il arrive
			}
			OnComplete.ExecuteIfBound(Result);
		});
}

void UKalyosClient::Me(const FKalyosPlayerDelegate& OnComplete)
{
	SendRequest(TEXT("GET"), ServerUrl(TEXT("/api/v1/me")), FString(), true,
		[OnComplete](const FKalyosResult& Result, const TSharedPtr<FJsonObject>& Json)
		{
			FKalyosPlayer Player;
			const TSharedPtr<FJsonObject>* PlayerObject = nullptr;
			if (Result.bSuccess && Json.IsValid() && Json->TryGetObjectField(TEXT("player"), PlayerObject) && PlayerObject != nullptr)
			{
				(*PlayerObject)->TryGetStringField(TEXT("id"), Player.Id);
				(*PlayerObject)->TryGetStringField(TEXT("display_name"), Player.DisplayName);
			}
			OnComplete.ExecuteIfBound(Result, Player);
		});
}

// --- Sauvegardes ------------------------------------------------------------

void UKalyosClient::ListSaves(const FKalyosSaveListDelegate& OnComplete)
{
	SendRequest(TEXT("GET"), GameUrl(TEXT("/saves")), FString(), true,
		[OnComplete](const FKalyosResult& Result, const TSharedPtr<FJsonObject>& Json)
		{
			TArray<FKalyosSave> Saves;
			const TArray<TSharedPtr<FJsonValue>>* Items = nullptr;
			if (Result.bSuccess && Json.IsValid() && Json->TryGetArrayField(TEXT("saves"), Items) && Items != nullptr)
			{
				for (const TSharedPtr<FJsonValue>& Item : *Items)
				{
					const TSharedPtr<FJsonObject>* Object = nullptr;
					if (Item.IsValid() && Item->TryGetObject(Object) && Object != nullptr)
					{
						FString Ignored;
						Saves.Add(ParseSaveFields(*Object, false, Ignored));
					}
				}
			}
			OnComplete.ExecuteIfBound(Result, Saves);
		});
}

void UKalyosClient::GetSave(int32 Slot, const FKalyosSaveDelegate& OnComplete)
{
	if (SlotOrInvalid(Slot) == INDEX_NONE)
	{
		OnComplete.ExecuteIfBound(MakeFailure(TEXT("invalid_request"), TEXT("Emplacement invalide : 0 à 9.")), FKalyosSave());
		return;
	}
	SendRequest(TEXT("GET"), GameUrl(FString::Printf(TEXT("/saves/%d"), Slot)), FString(), true,
		[OnComplete](const FKalyosResult& Result, const TSharedPtr<FJsonObject>& Json)
		{
			FKalyosSave Save;
			FKalyosResult Final = Result;
			if (Result.bSuccess && Json.IsValid())
			{
				FString DataError;
				Save = ParseSaveFields(Json, true, DataError);
				if (!DataError.IsEmpty())
				{
					Final = MakeFailure(TEXT("unsupported_data"), DataError, Result.HttpStatus);
				}
			}
			OnComplete.ExecuteIfBound(Final, Save);
		});
}

void UKalyosClient::PutSave(int32 Slot, const FString& DataJson, int32 ExpectedVersion, const FKalyosSaveDelegate& OnComplete)
{
	if (SlotOrInvalid(Slot) == INDEX_NONE || ExpectedVersion < 0)
	{
		OnComplete.ExecuteIfBound(MakeFailure(TEXT("invalid_request"), TEXT("Emplacement (0 à 9) ou version invalide.")), FKalyosSave());
		return;
	}
	// DataJson doit être un objet JSON valide ; on le réinsère tel quel dans l'enveloppe.
	TSharedPtr<FJsonObject> Check;
	if (!ParseJsonObject(DataJson, Check))
	{
		OnComplete.ExecuteIfBound(MakeFailure(TEXT("invalid_request"), TEXT("DataJson doit être un objet JSON valide.")), FKalyosSave());
		return;
	}
	const FString Body = FString::Printf(TEXT("{\"data\":%s,\"version\":%d}"), *ToJsonString(Check.ToSharedRef()), ExpectedVersion);
	SendRequest(TEXT("PUT"), GameUrl(FString::Printf(TEXT("/saves/%d"), Slot)), Body, true,
		[OnComplete](const FKalyosResult& Result, const TSharedPtr<FJsonObject>& Json)
		{
			FKalyosSave Save;
			if (Result.bSuccess && Json.IsValid())
			{
				FString Ignored;
				Save = ParseSaveFields(Json, true, Ignored);
			}
			OnComplete.ExecuteIfBound(Result, Save);
		});
}

void UKalyosClient::DeleteSave(int32 Slot, const FKalyosResultDelegate& OnComplete)
{
	if (SlotOrInvalid(Slot) == INDEX_NONE)
	{
		OnComplete.ExecuteIfBound(MakeFailure(TEXT("invalid_request"), TEXT("Emplacement invalide : 0 à 9.")));
		return;
	}
	SendRequest(TEXT("DELETE"), GameUrl(FString::Printf(TEXT("/saves/%d"), Slot)), FString(), true,
		[OnComplete](const FKalyosResult& Result, const TSharedPtr<FJsonObject>&)
		{
			OnComplete.ExecuteIfBound(Result);
		});
}

// --- Succès -----------------------------------------------------------------

void UKalyosClient::ListAchievements(const FKalyosAchievementsDelegate& OnComplete)
{
	SendRequest(TEXT("GET"), GameUrl(TEXT("/achievements")), FString(), true,
		[OnComplete](const FKalyosResult& Result, const TSharedPtr<FJsonObject>& Json)
		{
			TArray<FKalyosAchievement> Achievements;
			const TArray<TSharedPtr<FJsonValue>>* Items = nullptr;
			if (Result.bSuccess && Json.IsValid() && Json->TryGetArrayField(TEXT("achievements"), Items) && Items != nullptr)
			{
				for (const TSharedPtr<FJsonValue>& Item : *Items)
				{
					const TSharedPtr<FJsonObject>* Object = nullptr;
					if (!Item.IsValid() || !Item->TryGetObject(Object) || Object == nullptr)
					{
						continue;
					}
					FKalyosAchievement A;
					(*Object)->TryGetStringField(TEXT("key"), A.Key);
					(*Object)->TryGetBoolField(TEXT("hidden"), A.bHidden);
					(*Object)->TryGetStringField(TEXT("name"), A.Name);               // absent si null : reste vide
					(*Object)->TryGetStringField(TEXT("description"), A.Description); // idem
					(*Object)->TryGetBoolField(TEXT("unlocked"), A.bUnlocked);
					(*Object)->TryGetStringField(TEXT("unlocked_at"), A.UnlockedAt);
					Achievements.Add(A);
				}
			}
			OnComplete.ExecuteIfBound(Result, Achievements);
		});
}

void UKalyosClient::UnlockAchievement(const FString& Key, const FKalyosUnlockDelegate& OnComplete)
{
	if (Key.IsEmpty())
	{
		OnComplete.ExecuteIfBound(MakeFailure(TEXT("invalid_request"), TEXT("Clé de succès vide.")), false);
		return;
	}
	SendRequest(TEXT("POST"), GameUrl(TEXT("/achievements/") + FGenericPlatformHttp::UrlEncode(Key) + TEXT("/unlock")), FString(), true,
		[OnComplete](const FKalyosResult& Result, const TSharedPtr<FJsonObject>& Json)
		{
			bool bNewly = false;
			if (Result.bSuccess && Json.IsValid())
			{
				Json->TryGetBoolField(TEXT("newly_unlocked"), bNewly);
			}
			OnComplete.ExecuteIfBound(Result, bNewly);
		});
}

// --- Classements ------------------------------------------------------------

void UKalyosClient::SubmitScore(const FString& LeaderboardKey, int64 Score, const FKalyosScoreDelegate& OnComplete)
{
	if (LeaderboardKey.IsEmpty())
	{
		OnComplete.ExecuteIfBound(MakeFailure(TEXT("invalid_request"), TEXT("Clé de classement vide.")), 0, 0, false);
		return;
	}
	// Écrit à la main : SetNumberField passe par un double, on garde l'entier exact.
	const FString Body = FString::Printf(TEXT("{\"score\":%lld}"), static_cast<long long>(Score));
	SendRequest(TEXT("POST"), GameUrl(TEXT("/leaderboards/") + FGenericPlatformHttp::UrlEncode(LeaderboardKey) + TEXT("/scores")), Body, true,
		[OnComplete](const FKalyosResult& Result, const TSharedPtr<FJsonObject>& Json)
		{
			double Best = 0.0;
			double Rank = 0.0;
			bool bImproved = false;
			if (Result.bSuccess && Json.IsValid())
			{
				Json->TryGetNumberField(TEXT("best"), Best);
				Json->TryGetNumberField(TEXT("rank"), Rank);
				Json->TryGetBoolField(TEXT("improved"), bImproved);
			}
			OnComplete.ExecuteIfBound(Result, static_cast<int64>(Best), static_cast<int32>(Rank), bImproved);
		});
}

void UKalyosClient::GetLeaderboard(const FString& LeaderboardKey, int32 Limit, bool bAroundMe, const FKalyosLeaderboardDelegate& OnComplete)
{
	if (LeaderboardKey.IsEmpty())
	{
		OnComplete.ExecuteIfBound(MakeFailure(TEXT("invalid_request"), TEXT("Clé de classement vide.")), TArray<FKalyosLeaderboardEntry>(), 0, 0);
		return;
	}
	const int32 SafeLimit = FMath::Clamp(Limit, 1, 100);
	const FString Query = FString::Printf(TEXT("?limit=%d&around_me=%s"), SafeLimit, bAroundMe ? TEXT("true") : TEXT("false"));
	SendRequest(TEXT("GET"), GameUrl(TEXT("/leaderboards/") + FGenericPlatformHttp::UrlEncode(LeaderboardKey) + Query), FString(), true,
		[OnComplete](const FKalyosResult& Result, const TSharedPtr<FJsonObject>& Json)
		{
			TArray<FKalyosLeaderboardEntry> Entries;
			int32 MyRank = 0;
			int64 MyScore = 0;
			if (Result.bSuccess && Json.IsValid())
			{
				const TArray<TSharedPtr<FJsonValue>>* Items = nullptr;
				if (Json->TryGetArrayField(TEXT("entries"), Items) && Items != nullptr)
				{
					for (const TSharedPtr<FJsonValue>& Item : *Items)
					{
						const TSharedPtr<FJsonObject>* Object = nullptr;
						if (!Item.IsValid() || !Item->TryGetObject(Object) || Object == nullptr)
						{
							continue;
						}
						FKalyosLeaderboardEntry E;
						double Number = 0.0;
						if ((*Object)->TryGetNumberField(TEXT("rank"), Number)) { E.Rank = static_cast<int32>(Number); }
						(*Object)->TryGetStringField(TEXT("display_name"), E.DisplayName);
						if ((*Object)->TryGetNumberField(TEXT("score"), Number)) { E.Score = static_cast<int64>(Number); }
						(*Object)->TryGetBoolField(TEXT("is_me"), E.bIsMe);
						Entries.Add(E);
					}
				}
				// `me` vaut null si le joueur n'a pas de score : on garde alors MyRank = 0.
				const TSharedPtr<FJsonObject>* MeObject = nullptr;
				if (Json->TryGetObjectField(TEXT("me"), MeObject) && MeObject != nullptr)
				{
					double Number = 0.0;
					if ((*MeObject)->TryGetNumberField(TEXT("rank"), Number)) { MyRank = static_cast<int32>(Number); }
					if ((*MeObject)->TryGetNumberField(TEXT("score"), Number)) { MyScore = static_cast<int64>(Number); }
				}
			}
			OnComplete.ExecuteIfBound(Result, Entries, MyRank, MyScore);
		});
}
