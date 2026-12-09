"use client";

import { useActionState } from "react";
import type { Achievement, Leaderboard } from "@/db/schema";
import {
  saveAchievementAction,
  saveLeaderboardAction,
  type DataFormState,
} from "../actions-donnees";

export function AchievementForm({ gameId, achievement }: { gameId: string; achievement?: Achievement }) {
  const [state, action, pending] = useActionState<DataFormState, FormData>(saveAchievementAction, {});
  const editing = Boolean(achievement);
  return (
    <form className="admin-form" action={action} noValidate>
      <h2>{editing ? `Éditer le succès « ${achievement!.key} »` : "Créer un succès"}</h2>
      <input type="hidden" name="gameId" value={gameId} />
      <input type="hidden" name="id" value={achievement?.id ?? ""} />
      <label htmlFor="a-key">Clé (a-z, 0-9, _ . -, 64 max ; fixe après création)</label>
      <input
        id="a-key"
        name="key"
        required
        maxLength={64}
        pattern="[a-z0-9_.\-]+"
        defaultValue={achievement?.key ?? ""}
        readOnly={editing}
      />
      <label htmlFor="a-name">Nom</label>
      <input id="a-name" name="name" required maxLength={100} defaultValue={achievement?.name ?? ""} />
      <label htmlFor="a-description">Description</label>
      <textarea id="a-description" name="description" maxLength={500} defaultValue={achievement?.description ?? ""} />
      <label className="admin-check" htmlFor="a-hidden">
        <input id="a-hidden" name="hidden" type="checkbox" defaultChecked={achievement?.hidden ?? false} />
        Succès caché (nom et description masqués tant qu&apos;il n&apos;est pas débloqué)
      </label>
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending}>
        {editing ? "Enregistrer le succès" : "Créer le succès"}
      </button>
    </form>
  );
}

export function LeaderboardForm({ gameId, leaderboard }: { gameId: string; leaderboard?: Leaderboard }) {
  const [state, action, pending] = useActionState<DataFormState, FormData>(saveLeaderboardAction, {});
  const editing = Boolean(leaderboard);
  return (
    <form className="admin-form" action={action} noValidate>
      <h2>{editing ? `Éditer le classement « ${leaderboard!.key} »` : "Créer un classement"}</h2>
      <input type="hidden" name="gameId" value={gameId} />
      <input type="hidden" name="id" value={leaderboard?.id ?? ""} />
      <label htmlFor="l-key">Clé (a-z, 0-9, _ . -, 64 max ; fixe après création)</label>
      <input
        id="l-key"
        name="key"
        required
        maxLength={64}
        pattern="[a-z0-9_.\-]+"
        defaultValue={leaderboard?.key ?? ""}
        readOnly={editing}
      />
      <label htmlFor="l-name">Nom</label>
      <input id="l-name" name="name" required maxLength={100} defaultValue={leaderboard?.name ?? ""} />
      <label htmlFor="l-order">Ordre (fixe après création)</label>
      {editing ? <input type="hidden" name="order" value={leaderboard!.order} /> : null}
      <select id="l-order" name={editing ? undefined : "order"} defaultValue={leaderboard?.order ?? "desc"} disabled={editing}>
        <option value="desc">Décroissant (le plus grand score gagne)</option>
        <option value="asc">Croissant (le plus petit score gagne, ex. chrono)</option>
      </select>
      <label htmlFor="l-min">Score minimum accepté (entier, 0 par défaut)</label>
      <input id="l-min" name="minScore" inputMode="numeric" pattern="-?[0-9]+" placeholder="0" defaultValue={leaderboard?.minScore ?? ""} />
      <label htmlFor="l-max">Score maximum accepté (entier, 1000000000 par défaut)</label>
      <input id="l-max" name="maxScore" inputMode="numeric" pattern="-?[0-9]+" placeholder="1000000000" defaultValue={leaderboard?.maxScore ?? ""} />
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending}>
        {editing ? "Enregistrer le classement" : "Créer le classement"}
      </button>
    </form>
  );
}
