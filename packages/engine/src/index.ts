// Distill engine: pure functions shared by the web app, the extension and Handrail. No Firebase import here; the
// apps own the SDK and pass prompts through `route()` decisions.
export * from "./types.js";
export { extractPage, type ExtractOptions } from "./page.js";
export { extractForm, readErrors, readValues, writeValues, FORM_READER } from "./form.js";
export { sameAnswer } from "./fill.js";
export { account, hasAnswer, type AccountOptions, type AccountRow, type AccountStatus } from "./account.js";
export { isInvalid, looksLikeError, shownNow } from "./errors.js";
export { validateAndRepair } from "./repair.js";
export { parseWizard, readWizard, type WizardRead } from "./wizard.js";
export { route } from "./route.js";
export { prompts } from "./prompts.js";
export { schemas } from "./schemas.js";
export { fingerprint } from "./fingerprint.js";
export {
  parseGuide, parseLibrary, guideTextDigest, matchGuide, guideWizard, guideLang, guideSignedFor, guideStructure, mergeWizards, narrowStructure, formAddress, sameLabel,
  isHttps, isIsoDate, GUIDE_LANGS, GUIDE_MIN_OVERLAP, type GuideCheck, type GuideLang, type GuideMatchResult, type GuideSteps,
} from "./guides.js";
export {
  pageToken, parseSimplified, agentCanDo, agentDoor, extractActions, AGENT_TASKS, MAX_ACTIONS,
  type AgentTask, type AgentVerdict, type DoorContext, type PageAction, type PageActionKind, type Simplified,
} from "./agent.js";
export { findClutter, findEmptySpace, clutterSummary, CLUTTER_LABELS, EMPTY_SPACE_MIN, EMPTY_SPACE_MAX, type ClutterItem, type ClutterKind, type ClutterOptions, type EmptySpaceOptions } from "./clutter.js";
export { boilerKind, cssLabel, inFigure, isCredit, type BoilerKind } from "./boiler.js";
export { detectLang, type DetectedLang } from "./lang.js";
export { findContacts, type ContactKind, type ContactOptions, type FoundContact } from "./contact.js";
export { parseTranslation, MAX_GROWTH, type TranslateBlock, type Translation } from "./translate.js";
export { parseColor, composite, contrastRatio, luminance, readableOn, cssColor, type Rgba } from "./contrast.js";
export { READING, columnWidth, dominantSize, headingLeading, headingLeadingOff, headingSpace, isLargeText, leadingFor, lineHeightFor, measureFor, numericColumns, numericText, paragraphGap, sizeScale } from "./reading.js";
// Spark universal-core round 2.
export { findClaimCandidates, parseClaims, splitSentences, topClaims, quoteEnds, wholeQuotes, claimWhy, CLAIM_WHY, MAX_CLAIMS, type Claim, type ClaimPick, type ClaimWhy } from "./claims.js";
export { parseCheck, CLAIM_VERDICTS, REASON_MAX, SOURCES_MAX, type CheckResult, type CheckSource, type ClaimCheck, type ClaimVerdict } from "./check.js";
export { verifyQuotes, QUOTE_CONTEXT_MAX, type QuoteVerdict } from "./quotes.js";
export { parseGist, findSentence, GIST_POINTS, GIST_POINT_MAX, type Gist, type GistPoint } from "./gist.js";
export { keepsFacts, missingFacts, parsePlain, type Fact, type FactKind, type PlainResult } from "./plain.js";
export { describeLink, readableHost, registrableDomain, PROGRAM_FILE_TYPES, TRACKING_PARAMS, type LinkNote } from "./links.js";
// Spark universal-core round 3 (contract; each module is filled by its card's builder).
export { readByline, bylineLine, ago as bylineAgo, dayOf as bylineDay, type Byline } from "./byline.js";
export { findActions, ACTION_KINDS, type ActionKind, type FoundAction } from "./actions.js";
export { findPrices, convert, formatMoney, parseEcbRates, parseAmount, currencyOfLocale, READER_CURRENCIES, type FoundPrice, type Rates } from "./money.js";
export { findDates, formatDate, type FoundDate } from "./dates.js";
// Spark universal-core round 4 (contract; each module is filled by its card's builder).
export { readChapters, chapterAt, chapterEnd, formatTime as chapterTime, isSponsor, type Chapter } from "./chapters.js";
export { readProduct, PRODUCT_FACTS, type ProductFact, type ProductFactKind, type ProductFacts, type ReadProductOptions } from "./product.js";
export { spelledOut, parseExplanation, cleanTerm, isAbbreviation, TERM_MAX, EXPLANATION_MAX, type ExplainResult } from "./explain.js";
export { parseAnswer, cleanQuestion, capAnswer, QUESTION_MAX, ANSWER_MAX, ANSWER_SENTENCES, type PageAnswer, type AnswerResult } from "./ask.js";
// Tiger 2026-11-25 (Wayfill): the script check (S3), papers by label (L1), and when "Put into Czech" is offered (L2).
export { checkScript, formTakesLatin, LATIN_FORM_LANGS, type ScriptProblem } from "./script.js";
export {
  conceptOf, conceptsOf, labelConcept, namesAnotherParty, canonicalPaper, formatPaper, papersFrom, proposeFromPapers, isPaperConcept,
  PAPER_CONCEPTS, type PaperConcept, type Papers,
} from "./papers.js";
export { canOfferTranslation } from "./answerLang.js";
// Spark hackathon-eligibility 2026-11-29 (contract; each module is filled by its package's builder).
export { parseLetter, LETTER_IMAGE_TYPES, LETTER_IMAGE_MAX_SIDE, type LetterImageType, type LetterRead } from "./letter.js";
export { partialJsonString } from "./partial.js";
