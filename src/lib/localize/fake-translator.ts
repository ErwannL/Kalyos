import { checkPlaceholders } from "./placeholders";
import { planBatches, type TranslateOutput, type TranslateRequest, type Translator } from "./translator";

/**
 * Traducteur factice pour les tests (aucun appel réseau) : préfixe la source par « [langue] ». Le terme source reste
 * tel quel, ce qui permet de vérifier que le ConsistencyChecker corrige les termes verrouillés.
 */
export class FakeTranslator implements Translator {
  async translate(req: TranslateRequest): Promise<TranslateOutput> {
    const out: TranslateOutput = { items: [], rejected: [], warnings: [], usage: { inputTokens: 0, outputTokens: 0 } };
    for (const batch of planBatches(req.items)) {
      const usage = { inputTokens: batch.length * 10, outputTokens: batch.length * 10 };
      out.usage.inputTokens += usage.inputTokens;
      out.usage.outputTokens += usage.outputTokens;
      await req.onUsage?.(usage);
      const drafts = batch.map((i) => ({ id: i.id, source: i.source, target: `[${req.targetLang}] ${i.source}` }));
      const enforced = await req.memory.enforce({ targetLang: req.targetLang, items: drafts });
      const fixed = new Map(enforced.items.map((i) => [i.id, i.target]));
      for (const d of drafts) {
        const text = fixed.get(d.id) ?? d.target;
        if (checkPlaceholders(d.source, text).ok) out.items.push({ id: d.id, text });
        else out.rejected.push({ id: d.id, reason: "Placeholders altérés." });
      }
      out.warnings.push(...enforced.warnings);
    }
    return out;
  }
}
