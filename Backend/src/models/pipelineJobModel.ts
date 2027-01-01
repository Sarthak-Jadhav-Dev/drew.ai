import mongoose, { Schema } from 'mongoose';
import type {
  BoundaryEvaluationLog,
  ConceptIndexEntry,
  CorrectionRecord,
  DriftReport,
  LecturePage,
  PageNote,
  PageVectorEntry,
  StageCostLog,
  StrippedCitationLog,
  TimestampConfidence,
} from '../modules/note-taker/types.js';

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

const PipelineJobSchema = new Schema(
  {
    job_id: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    video_id: { type: String, required: true, index: true },
    title: { type: String, required: true },
    course: { type: String, required: true },
    date: { type: String, required: true },
    transcript_source: { type: String, required: true },
    config_hash: { type: String, required: true },
    status: {
      type: String,
      enum: ['queued', 'running', 'paused', 'failed', 'completed'],
      required: true,
      index: true,
    },
    total_pages: { type: Number, default: 0 },
    last_committed_page: { type: Number, default: 0 },
    ingested_duration_seconds: { type: Number, default: 0 },
    timestamp_confidence: { type: String, default: 'high' },
    timestamp_warnings: { type: [String], default: [] },
    pages: { type: Schema.Types.Mixed, default: [] },
    boundary_logs: { type: Schema.Types.Mixed, default: [] },
    store: { type: Schema.Types.Mixed, default: { concepts: [], pageVectors: [], committedPages: [] } },
    corrections: { type: Schema.Types.Mixed, default: [] },
    stripped_citations: { type: Schema.Types.Mixed, default: [] },
    drift_reports: { type: Schema.Types.Mixed, default: [] },
    cost_summary: { type: Schema.Types.Mixed, default: [] },
    concept_counter: { type: Number, default: 0 },
    worker_outputs: { type: Schema.Types.Mixed, default: [] },
    lecture_id: { type: String, default: null },
    last_error: { type: Schema.Types.Mixed, default: null },
    created_at: { type: String, required: true },
    updated_at: { type: String, required: true },
  },
  { minimize: false, versionKey: false }
);

export const PipelineJobModel =
  mongoose.models.PipelineJob || mongoose.model('PipelineJob', PipelineJobSchema);
