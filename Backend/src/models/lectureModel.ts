import mongoose, { Schema } from 'mongoose';
import type { NoteTakerResult } from '../modules/note-taker/types.js';
import type { ExportRecord } from '../modules/renderer/types.js';

export interface StoredLecture extends NoteTakerResult {
  id: string;
  userId: string;
  transcript_source: 'youtube_captions' | 'faster_whisper_local' | 'uploaded_json' | 'sample';
  created_at: string;
  exports: ExportRecord[];
}

const LectureDocSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    video_id: { type: String, required: true, index: true },
    title: { type: String, required: true },
    course: { type: String, required: true },
    date: { type: String, required: true },
    transcript_source: { type: String, required: true },
    duration_seconds: { type: Number, required: true },
    timestamp_confidence: { type: String, required: true },
    timestamp_warnings: { type: [String], default: [] },
    provider_mode: { type: String, required: true },
    pages: { type: Schema.Types.Mixed, default: [] },
    boundary_logs: { type: Schema.Types.Mixed, default: [] },
    page_notes: { type: Schema.Types.Mixed, default: [] },
    concepts: { type: Schema.Types.Mixed, default: [] },
    corrections: { type: Schema.Types.Mixed, default: [] },
    stripped_citations: { type: Schema.Types.Mixed, default: [] },
    drift_reports: { type: Schema.Types.Mixed, default: [] },
    cost_summary: { type: Schema.Types.Mixed, required: true },
    render_document: { type: Schema.Types.Mixed, required: true },
    exports: { type: Schema.Types.Mixed, default: [] },
    created_at: { type: String, required: true },
  },
  { minimize: false, versionKey: false }
);

export const LectureModel =
  mongoose.models.Lecture || mongoose.model('Lecture', LectureDocSchema);
