import { type StoredLecture } from './models/lectureModel.js';
import type { ExportRecord } from './modules/renderer/types.js';
export declare function connectDatabase(): Promise<'mongodb' | 'in-memory'>;
export declare function getDbMode(): 'mongodb' | 'in-memory';
export declare function saveLecture(lecture: StoredLecture): Promise<StoredLecture>;
export declare function listLectures(): Promise<Array<Pick<StoredLecture, 'id' | 'video_id' | 'title' | 'course' | 'date' | 'duration_seconds' | 'timestamp_confidence' | 'transcript_source' | 'provider_mode' | 'created_at'> & {
    page_count: number;
    concept_count: number;
    correction_count: number;
    export_count: number;
}>>;
export declare function getLectureById(id: string): Promise<StoredLecture | null>;
export declare function appendLectureExport(lectureId: string, record: ExportRecord): Promise<StoredLecture | null>;
