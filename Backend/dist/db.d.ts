import { type StoredLecture } from './models/lectureModel.js';
import { type PipelineJobRecord, type PipelineJobSummary } from './models/pipelineJobModel.js';
import { type StoredUser, type UserAiSettings } from './models/userModel.js';
import type { ExportRecord } from './modules/renderer/types.js';
export declare function connectDatabase(): Promise<'mongodb' | 'in-memory'>;
export declare function getDbMode(): 'mongodb' | 'in-memory';
export declare function createUser(user: StoredUser): Promise<StoredUser>;
export declare function findUserByEmail(email: string): Promise<StoredUser | null>;
export declare function findUserById(id: string): Promise<StoredUser | null>;
export declare function updateUserAiSettings(userId: string, aiSettings: UserAiSettings | null): Promise<StoredUser | null>;
export declare function saveLecture(lecture: StoredLecture): Promise<StoredLecture>;
export declare function listLectures(userId: string): Promise<Array<Pick<StoredLecture, 'id' | 'video_id' | 'title' | 'course' | 'date' | 'duration_seconds' | 'timestamp_confidence' | 'transcript_source' | 'provider_mode' | 'created_at'> & {
    page_count: number;
    concept_count: number;
    correction_count: number;
    export_count: number;
}>>;
export declare function getLectureById(id: string, userId?: string): Promise<StoredLecture | null>;
export declare function appendLectureExport(lectureId: string, userId: string, record: ExportRecord): Promise<StoredLecture | null>;
export declare function savePipelineJob(job: PipelineJobRecord): Promise<PipelineJobRecord>;
export declare function getPipelineJobById(jobId: string, userId?: string): Promise<PipelineJobRecord | null>;
export declare function findResumableJobByVideoId(userId: string, videoId: string): Promise<PipelineJobRecord | null>;
export declare function listPipelineJobs(userId: string): Promise<PipelineJobSummary[]>;
export declare function deletePipelineJob(jobId: string, userId: string): Promise<boolean>;
/** Utility for tests to clear in-memory state between runs. */
export declare function _clearInMemoryStoreForTests(): void;
