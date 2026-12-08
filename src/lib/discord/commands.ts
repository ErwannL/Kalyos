// Définitions des commandes slash (partagées par l'enregistrement et les tests). Types d'option : 3 = chaîne.
const game = { name: "jeu", description: "Jeu concerné", type: 3, autocomplete: true } as const;

export const COMMANDS = [
  { name: "stats", description: "Statistiques d'un jeu (ou de tous)", type: 1, options: [{ ...game, required: false }] },
  { name: "release", description: "Dernière version publiée d'un jeu", type: 1, options: [{ ...game, required: false }] },
  {
    name: "bug",
    description: "Signaler un bug à l'équipe",
    type: 1,
    options: [
      { name: "titre", description: "Titre court", type: 3, required: true, max_length: 100 },
      { name: "description", description: "Que s'est-il passé ?", type: 3, required: true, max_length: 2000 },
      { ...game, required: true },
      { name: "version", description: "Version du jeu (facultatif)", type: 3, required: false, max_length: 50 },
    ],
  },
] as const;
