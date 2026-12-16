// services, features, and other libraries
// The production instance owns the protocol now; these names stay for the state
// tests and callers that have not moved to the instance root yet (Step 9g)
export { applySolutionsLanguage, endPuzzle, forfeitRun, publishGameData, publishSecretWord, requestNextWord } from "@/state/production";
