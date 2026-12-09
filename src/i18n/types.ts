/** Remplace chaque chaîne littérale par `string` (et garde les fonctions de message) : la forme de `fr.ts` devient le contrat. */
export type Widen<T> = T extends string
  ? string
  : T extends (...args: infer A) => string
    ? (...args: A) => string
    : { [K in keyof T]: Widen<T[K]> };
