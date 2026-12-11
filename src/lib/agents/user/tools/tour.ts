import { z } from "zod";
import { defineTool } from "../../core/tool";

export const startGuidedTour = defineTool({
  name: "startGuidedTour",
  description:
    "Démarre la visite guidée du site dans l'interface. À appeler quand la personne demande comment le site fonctionne, " +
    "veut une visite ou une présentation du site. Ne lit aucune donnée ; après l'appel, dis en une phrase que la visite démarre.",
  input: z.object({}),
  access: "public",
  async run() {
    return { data: { started: true }, clientAction: { type: "start_tour", tour: "user" } };
  },
});
