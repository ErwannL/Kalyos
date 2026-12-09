import "server-only";
import { AnthropicTranslator, resolveAnthropicApiKey } from "./anthropic";
import { FakeTranslator } from "./fake-translator";
import { TranslationError, type Translator } from "./translator";

/**
 * Traducteur de l'application. `LOCALIZE_TRANSLATOR=fake` (tests uniquement) n'est honoré que hors production ou avec
 * `E2E_TEST_ROUTES=1` (le serveur e2e tourne en production) ; sinon la clé ANTHROPIC_API_KEY est exigée.
 */
export function getTranslator(): Translator {
  if (process.env.LOCALIZE_TRANSLATOR === "fake" && (process.env.NODE_ENV !== "production" || process.env.E2E_TEST_ROUTES === "1")) {
    return new FakeTranslator();
  }
  if (!resolveAnthropicApiKey()) {
    throw new TranslationError("Traduction IA non configurée : ANTHROPIC_API_KEY (ou CLAUDE_API_KEY) est absente de l'environnement du serveur.");
  }
  return new AnthropicTranslator();
}
