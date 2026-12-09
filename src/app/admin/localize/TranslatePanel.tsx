"use client";

import { useRouter } from "next/navigation";
import { adminT } from "@/i18n/admin";
import { INTL_LOCALE, type Lang } from "@/i18n/config";
import { useState, useTransition } from "react";
import { estimateAction, translateAction } from "./actions";
import type { TranslationEstimate, TranslationResult } from "@/lib/localize/service";

/** Traduction IA : uniquement sur clic, avec estimation des tokens à confirmer avant tout appel au modèle. */
export default function TranslatePanel({ fileId, lang }: { fileId: string; lang: Lang }) {
  const t = adminT(lang).localize.translate;
  const nf = new Intl.NumberFormat(INTL_LOCALE[lang]);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [estimate, setEstimate] = useState<TranslationEstimate | null>(null);
  const [ids, setIds] = useState<string[]>([]);
  const [result, setResult] = useState<TranslationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selected = (): string[] => [...document.querySelectorAll<HTMLInputElement>("input[data-select-entry]:checked")].map((i) => i.value);

  const ask = () =>
    start(async () => {
      setError(null);
      setResult(null);
      const sel = selected();
      const r = await estimateAction(fileId, sel);
      if (r.error || !r.estimate) return setError(r.error ?? t.estimateFailed);
      setIds(sel);
      if (r.estimate.entries === 0) return setError(t.nothing);
      setEstimate(r.estimate);
    });

  const confirm = () =>
    start(async () => {
      setError(null);
      const r = await translateAction(fileId, ids);
      setEstimate(null);
      if (r.error) return setError(r.error);
      setResult(r.result ?? null);
      router.refresh();
    });

  return (
    <div className="loc-translate">
      {!estimate && (
        <button type="button" onClick={ask} disabled={pending}>
          {t.button}
        </button>
      )}
      {estimate && (
        <div role="group" aria-label={t.confirmGroup}>
          <p>
            {t.estimate(
              estimate.entries,
              ids.length > 0 ? t.selection : t.file,
              nf.format(estimate.totalTokens),
              nf.format(estimate.inputTokens),
              nf.format(estimate.outputTokens),
              nf.format(estimate.usedToday),
              nf.format(estimate.dailyLimit),
            )}
            {estimate.truncated && t.truncated}
            {estimate.skipped > 0 && t.skipped(estimate.skipped)}
          </p>
          <div className="admin-actions">
            <button type="button" onClick={confirm} disabled={pending}>
              {t.confirm}
            </button>
            <button type="button" className="secondary" onClick={() => setEstimate(null)} disabled={pending}>
              {adminT(lang).common.cancel}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="admin-error">
          {error}
        </p>
      )}
      {result && (
        <p role="status">
          {t.done(result.translated)}
          {result.warnings > 0 ? t.warnings(result.warnings) : ""}.
          {result.conflicts.length > 0 && t.conflicts(result.conflicts.map((r) => r.key).join(", "))}
          {result.rejected.length > 0 && t.rejected(result.rejected.map((r) => r.key).join(", "))}
        </p>
      )}
    </div>
  );
}
