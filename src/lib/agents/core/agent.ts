import type { AgentDefinition } from "./types";

const AGENT_ID = /^[a-z][a-z0-9-]*$/;
const ENV_NAME = /^[A-Z][A-Z0-9_]*$/;
// Contrainte de l'API Messages sur le nom d'un outil.
const TOOL_NAME = /^[A-Za-z0-9_-]{1,64}$/;

/** Valide et renvoie la définition d'un agent. Lève une erreur au chargement du module si elle est incohérente. */
export function defineAgent(def: AgentDefinition): AgentDefinition {
  if (!AGENT_ID.test(def.id)) throw new Error(`Agent « ${def.id} » : l'identifiant doit être en minuscules (a-z, 0-9, tiret).`);
  if (def.enableEnv !== undefined && !ENV_NAME.test(def.enableEnv)) throw new Error(`Agent « ${def.id} » : enableEnv doit être un nom de variable d'environnement (A-Z, 0-9, _).`);
  const names = new Set<string>();
  for (const tool of def.tools) {
    if (!TOOL_NAME.test(tool.name)) throw new Error(`Agent « ${def.id} » : nom d'outil invalide « ${tool.name} ».`);
    if (names.has(tool.name)) throw new Error(`Agent « ${def.id} » : outil « ${tool.name} » déclaré deux fois.`);
    names.add(tool.name);
    if (tool.confirm && !tool.summarize) throw new Error(`Agent « ${def.id} » : l'outil « ${tool.name} » est confirm: true sans summarize.`);
    if (tool.confirm && tool.access === "public") throw new Error(`Agent « ${def.id} » : l'outil d'action « ${tool.name} » ne peut pas être public.`);
  }
  return def;
}
