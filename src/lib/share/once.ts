/**
 * Petit cache de promesses, borné : une valeur n'est calculée qu'une fois par clé, et les demandes simultanées attendent le
 * même calcul. Un échec n'est pas gardé.
 */
export function onceCache<T>(max: number) {
  const entries = new Map<string, Promise<T>>();
  return (key: string, compute: () => Promise<T>): Promise<T> => {
    const known = entries.get(key);
    const value = known ?? compute();
    // Réinsérée à chaque lecture : la première clé de la Map est la moins récemment demandée.
    entries.delete(key);
    entries.set(key, value);
    if (entries.size > max) entries.delete(entries.keys().next().value!);
    if (!known) {
      value.catch(() => {
        if (entries.get(key) === value) entries.delete(key);
      });
    }
    return value;
  };
}
