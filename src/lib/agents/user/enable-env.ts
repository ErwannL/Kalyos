/**
 * L'assistant du site est public : il n'est en ligne que si cette variable d'environnement vaut « 1 », en plus de la clé d'API.
 * La clé peut exister pour un autre usage (Localize lit la même) : sans cette variable, ni widget, ni appel au modèle.
 * Module sans dépendance, pour être importé par la définition de l'agent comme par le layout.
 */
export const USER_AGENT_ENABLE_ENV = "AGENT_USER_ENABLED";
