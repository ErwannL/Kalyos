"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { estimateAction, translateAction } from "./actions";
import type { TranslationEstimate, TranslationResult } from "@/lib/localize/service";

const nf = new Intl.NumberFormat("fr-FR");

/** Traduction IA : uniquement sur clic, avec estimation des tokens à confirmer avant tout appel au modèle. */
export default function TranslatePanel({ fileId }: { fileId: string }) {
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
      if (r.error || !r.estimate) return setError(r.error ?? "Estimation impossible.");
      setIds(sel);
      if (r.estimate.entries === 0) return setError("Aucune entrée à traduire (les entrées relues ne sont jamais écrasées).");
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
          Traduire (IA)
        </button>
      )}
      {estimate && (
        <div role="group" aria-label="Confirmer la traduction IA">
          <p>
            {estimate.entries} entrée(s) à traduire{ids.length > 0 ? " (sélection)" : " (fichier)"} — estimation : ≈ {nf.format(estimate.totalTokens)} tokens
            ({nf.format(estimate.inputTokens)} en entrée, {nf.format(estimate.outputTokens)} en sortie). Déjà consommé aujourd&apos;hui :{" "}
            {nf.format(estimate.usedToday)} / {nf.format(estimate.dailyLimit)}.
            {estimate.truncated && " Lot limité à 100 entrées : relancez pour la suite."}
            {estimate.skipped > 0 && ` ${estimate.skipped} entrée(s) ignorée(s) (relues ou vides).`}
          </p>
          <div className="admin-actions">
            <button type="button" onClick={confirm} disabled={pending}>
              Confirmer la traduction
            </button>
            <button type="button" className="secondary" onClick={() => setEstimate(null)} disabled={pending}>
              Annuler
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
          {result.translated} entrée(s) traduite(s) par l&apos;IA
          {result.warnings > 0 ? `, ${result.warnings} avertissement(s) de cohérence` : ""}.
          {result.conflicts.length > 0 &&
            ` Ignorée(s) (modifiée(s) pendant la traduction) : ${result.conflicts.map((r) => r.key).join(", ")}.`}
          {result.rejected.length > 0 && ` Refusées (placeholders) : ${result.rejected.map((r) => r.key).join(", ")}.`}
        </p>
      )}
    </div>
  );
}
