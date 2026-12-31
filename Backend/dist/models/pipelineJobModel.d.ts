import mongoose from 'mongoose';
import type { BoundaryEvaluationLog, ConceptIndexEntry, CorrectionRecord, DriftReport, LecturePage, PageNote, PageVectorEntry, StageCostLog, StrippedCitationLog, TimestampConfidence } from '../modules/note-taker/types.js';
import type { WorkerPageOutput } from '../modules/note-taker/workerTypes.js';
export type PipelineJobStatus = 'queued' | 'running' | 'paused' | 'failed' | 'completed';
export interface PipelineJobError {
    page: number;
    stage: string;
    code?: number;
    message: string;
    at: string;
}
export interface PipelineJobRecord {
    job_id: string;
    userId: string;
    video_id: string;
    title: string;
    course: string;
    date: string;
    transcript_source: 'youtube_captions' | 'faster_whisper_local' | 'uploaded_json' | 'sample';
    config_hash: string;
    status: PipelineJobStatus;
    total_pages: number;
    last_committed_page: number;
    ingested_duration_seconds: number;
    timestamp_confidence: TimestampConfidence;
    timestamp_warnings: string[];
    pages: LecturePage[];
    boundary_logs: BoundaryEvaluationLog[];
    store: {
        concepts: ConceptIndexEntry[];
        pageVectors: PageVectorEntry[];
        committedPages: PageNote[];
    };
    corrections: CorrectionRecord[];
    stripped_citations: StrippedCitationLog[];
    drift_reports: DriftReport[];
    cost_summary: StageCostLog[];
    concept_counter: number;
    worker_outputs?: WorkerPageOutput[];
    lecture_id: string | null;
    last_error: PipelineJobError | null;
    created_at: string;
    updated_at: string;
}
export interface PipelineJobSummary {
    job_id: string;
    video_id: string;
    title: string;
    course: string;
    status: PipelineJobStatus;
    total_pages: number;
    last_committed_page: number;
    transcript_source: PipelineJobRecord['transcript_source'];
    lecture_id: string | null;
    last_error: PipelineJobError | null;
    created_at: string;
    updated_at: string;
}
export declare const PipelineJobModel: mongoose.Model<any, {}, {}, {}, any, any>;
