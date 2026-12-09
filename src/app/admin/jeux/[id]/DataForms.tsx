"use client";

import { useActionState } from "react";
import type { Achievement, Leaderboard } from "@/db/schema";
import { adminT } from "@/i18n/admin";
import type { Lang } from "@/i18n/config";
import {
  saveAchievementAction,
  saveLeaderboardAction,
  type DataFormState,
} from "../actions-donnees";

export function AchievementForm({ gameId, achievement, lang }: { gameId: string; achievement?: Achievement; lang: Lang }) {
  const t = adminT(lang);
  const a = t.achievements;
  const [state, action, pending] = useActionState<DataFormState, FormData>(saveAchievementAction, {});
  const editing = Boolean(achievement);
  return (
    <form className="admin-form" action={action} noValidate>
      <h2>{editing ? a.editTitle(achievement!.key) : a.createTitle}</h2>
      <input type="hidden" name="gameId" value={gameId} />
      <input type="hidden" name="id" value={achievement?.id ?? ""} />
      <label htmlFor="a-key">{a.keyLabel}</label>
      <input
        id="a-key"
        name="key"
        required
        maxLength={64}
        pattern="[a-z0-9_.\-]+"
        defaultValue={achievement?.key ?? ""}
        readOnly={editing}
      />
      <label htmlFor="a-name">{t.common.name}</label>
      <input id="a-name" name="name" required maxLength={100} defaultValue={achievement?.name ?? ""} />
      <label htmlFor="a-description">{a.description}</label>
      <textarea id="a-description" name="description" maxLength={500} defaultValue={achievement?.description ?? ""} />
      <label className="admin-check" htmlFor="a-hidden">
        <input id="a-hidden" name="hidden" type="checkbox" defaultChecked={achievement?.hidden ?? false} />
        {a.hiddenLabel}
      </label>
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending}>
        {editing ? a.saveEdit : a.create}
      </button>
    </form>
  );
}

export function LeaderboardForm({ gameId, leaderboard, lang }: { gameId: string; leaderboard?: Leaderboard; lang: Lang }) {
  const t = adminT(lang);
  const l = t.leaderboards;
  const [state, action, pending] = useActionState<DataFormState, FormData>(saveLeaderboardAction, {});
  const editing = Boolean(leaderboard);
  return (
    <form className="admin-form" action={action} noValidate>
      <h2>{editing ? l.editTitle(leaderboard!.key) : l.createTitle}</h2>
      <input type="hidden" name="gameId" value={gameId} />
      <input type="hidden" name="id" value={leaderboard?.id ?? ""} />
      <label htmlFor="l-key">{t.achievements.keyLabel}</label>
      <input
        id="l-key"
        name="key"
        required
        maxLength={64}
        pattern="[a-z0-9_.\-]+"
        defaultValue={leaderboard?.key ?? ""}
        readOnly={editing}
      />
      <label htmlFor="l-name">{t.common.name}</label>
      <input id="l-name" name="name" required maxLength={100} defaultValue={leaderboard?.name ?? ""} />
      <label htmlFor="l-order">{l.orderLabel}</label>
      {editing ? <input type="hidden" name="order" value={leaderboard!.order} /> : null}
      <select id="l-order" name={editing ? undefined : "order"} defaultValue={leaderboard?.order ?? "desc"} disabled={editing}>
        <option value="desc">{l.descOption}</option>
        <option value="asc">{l.ascOption}</option>
      </select>
      <label htmlFor="l-min">{l.minLabel}</label>
      <input id="l-min" name="minScore" inputMode="numeric" pattern="-?[0-9]+" placeholder="0" defaultValue={leaderboard?.minScore ?? ""} />
      <label htmlFor="l-max">{l.maxLabel}</label>
      <input id="l-max" name="maxScore" inputMode="numeric" pattern="-?[0-9]+" placeholder="1000000000" defaultValue={leaderboard?.maxScore ?? ""} />
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending}>
        {editing ? l.saveEdit : l.create}
      </button>
    </form>
  );
}
