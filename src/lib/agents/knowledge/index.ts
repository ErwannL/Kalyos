export { searchKnowledge, getIndex, buildIndex, searchIndex, contentFingerprint, MIN_SCORE, MIN_COVERAGE, MAX_EXCERPT_CHARS } from "./search";
export type { KnowledgePassage, KnowledgeIndex, SearchOptions } from "./search";
export { loadDocuments, chunkDocument, gamePath, GAMES_PATH } from "./documents";
export { isContactToComplete } from "@/lib/content/press";
export type { KnowledgeDoc, KnowledgeKind } from "./documents";
export { helpEntries } from "./help";
export { tokenize, foldText, markdownToPlain, truncateText, stripGithubUrls } from "./text";
