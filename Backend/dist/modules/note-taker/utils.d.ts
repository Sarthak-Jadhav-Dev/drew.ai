/**
 * Deterministic text, timestamp, and vector math utilities shared across Module 1.
 */
export declare function formatTimestamp(seconds: number): string;
export declare function tokenize(text: string): string[];
export declare function stemLite(token: string): string;
export declare function stripFillerWords(text: string): string;
/**
 * True when a sentence (or every sentence inside a short string) is pure conversational
 * greeting, sign-off, channel promo, or transition chatter carrying zero instructional content.
 */
export declare function isFillerOrGreetingSentence(text: string): boolean;
/**
 * Strip leading greeting / transition fragments from a sentence while keeping substantive content intact.
 */
export declare function stripLeadingConversationalFiller(text: string): string;
/**
 * Check whether a proposed heading looks like a raw transcript opening / transition fragment.
 */
export declare function isTranscriptFragmentHeading(heading: string): boolean;
/**
 * Clean transcript text before sending to Stage 4 synthesis LLM:
 * strips verbal fillers and collapses immediate consecutive duplicate words ("the the" -> "the").
 * Original `raw_text` remains untouched on `LecturePage` for Stage 7 drift auditing.
 */
export declare function normalizeTranscriptForPrompt(text: string): string;
/**
 * Deterministic hashed bag-of-words + bigram dense embedding (no external API needed).
 * L2-normalized so dot product equals cosine similarity.
 */
export declare function computeDeterministicEmbedding(text: string, dim?: number): number[];
export declare function cosineSimilarity(a: number[], b: number[]): number;
export declare function averageVectors(vectors: number[][]): number[];
export declare function tokenOverlapRatio(claim: string, source: string): number;
export declare function extractKeywords(text: string, maxKeywords?: number): string[];
export declare function slugify(text: string): string;
