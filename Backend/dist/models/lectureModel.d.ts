import mongoose from 'mongoose';
import type { NoteTakerResult } from '../modules/note-taker/types.js';
import type { ExportRecord } from '../modules/renderer/types.js';
export interface StoredLecture extends NoteTakerResult {
    id: string;
    userId: string;
    transcript_source: 'youtube_captions' | 'faster_whisper_local' | 'uploaded_json' | 'sample';
    created_at: string;
    exports: ExportRecord[];
}
export declare const LectureModel: mongoose.Model<any, {}, {}, {}, any, any>;
