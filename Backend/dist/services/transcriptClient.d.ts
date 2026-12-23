import type { LectureInput } from '../modules/note-taker/types.js';
export interface TranscriptPipelineOutput {
    video_id: string;
    source: 'youtube_captions' | 'faster_whisper_local';
    language: string;
    duration_seconds: number;
    segments: Array<{
        start: number;
        end: number;
        text: string;
    }>;
}
/**
 * Bridge Backend -> Python Transcript-Pipeline (Transcript-PRD).
 * Spawns main.py with `--output -` and parses the standardized JSON from stdout.
 */
export declare function fetchTranscriptViaPython(youtubeUrl: string, options?: {
    model?: string;
    forceFallback?: boolean;
}): Promise<TranscriptPipelineOutput>;
/**
 * Convert Transcript-PRD output schema (`start`, `end`, `text`)
 * to Module 1 input contract (`start`, `duration`, `text`).
 */
export declare function normalizeToLectureInput(transcript: TranscriptPipelineOutput, title?: string, course?: string): LectureInput;
