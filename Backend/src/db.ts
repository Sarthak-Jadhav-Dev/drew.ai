import mongoose from 'mongoose';
import { LectureModel, type StoredLecture } from './models/lectureModel.js';
import { PdfAssetModel, type StoredPdfAsset } from './models/pdfAssetModel.js';
import {
  PipelineJobModel,
  type PipelineJobRecord,
  type PipelineJobSummary,
} from './models/pipelineJobModel.js';
import {
  UserModel,
  type StoredUser,
  type UserAiSettings,
  type UserStorageSettings,
} from './models/userModel.js';
import type { ExportRecord } from './modules/renderer/types.js';

let usingMongo = false;
const memoryLectures = new Map<string, StoredLecture>();
const memoryUsers = new Map<string, StoredUser>();
const memoryJobs = new Map<string, PipelineJobRecord>();
const memoryPdfAssets = new Map<string, StoredPdfAsset>();

export async function connectDatabase(): Promise<'mongodb' | 'in-memory'> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    usingMongo = false;
    return 'in-memory';
  }

  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 2500 });
    usingMongo = true;
    console.log(`[db] Connected to MongoDB at ${uri}`);
    return 'mongodb';
  } catch (err) {
    usingMongo = false;
    console.warn(
      `[db] MongoDB unavailable (${err instanceof Error ? err.message : String(err)}). Using in-memory fallback store.`
    );
    return 'in-memory';
  }
}

export function getDbMode(): 'mongodb' | 'in-memory' {
  return usingMongo ? 'mongodb' : 'in-memory';
}

/* ===========================
 * Users (MongoDB + fallback)
 * =========================== */

export async function createUser(user: StoredUser): Promise<StoredUser> {
  const normalized: StoredUser = { ...user, email: user.email.toLowerCase().trim() };
  if (usingMongo) {
    await UserModel.create(normalized);
    return normalized;
  }
  for (const existing of memoryUsers.values()) {
    if (existing.email === normalized.email) {
      throw new Error('DUPLICATE_EMAIL');
    }
  }
  memoryUsers.set(normalized.id, normalized);
  return normalized;
}

export async function findUserByEmail(email: string): Promise<StoredUser | null> {
  const normalized = email.toLowerCase().trim();
  if (usingMongo) {
    const doc = await UserModel.findOne({ email: normalized }).lean();
    return (doc as unknown as StoredUser) ?? null;
  }
  for (const user of memoryUsers.values()) {
    if (user.email === normalized) return user;
  }
  return null;
}

export async function findUserById(id: string): Promise<StoredUser | null> {
  if (usingMongo) {
    const doc = await UserModel.findOne({ id }).lean();
    return (doc as unknown as StoredUser) ?? null;
  }
  return memoryUsers.get(id) ?? null;
}

export async function updateUserAiSettings(
  userId: string,
  aiSettings: UserAiSettings | null
): Promise<StoredUser | null> {
  const updated_at = new Date().toISOString();
  if (usingMongo) {
    const doc = await UserModel.findOneAndUpdate(
      { id: userId },
      { $set: { aiSettings, updated_at } },
      { new: true, lean: true }
    );
    return (doc as unknown as StoredUser) ?? null;
  }
  const existing = memoryUsers.get(userId);
  if (!existing) return null;
  const next: StoredUser = { ...existing, aiSettings, updated_at };
  memoryUsers.set(userId, next);
  return next;
}

export async function updateUserStorageSettings(
  userId: string,
  storageSettings: UserStorageSettings | null
): Promise<StoredUser | null> {
  const updated_at = new Date().toISOString();
  if (usingMongo) {
    const doc = await UserModel.findOneAndUpdate(
      { id: userId },
      { $set: { storageSettings, updated_at } },
      { new: true, lean: true }
    );
    return (doc as unknown as StoredUser) ?? null;
  }
  const existing = memoryUsers.get(userId);
  if (!existing) return null;
  const next: StoredUser = { ...existing, storageSettings, updated_at };
  memoryUsers.set(userId, next);
  return next;
}

/* ======================================
 * PDF Assets (MongoDB + memory fallback)
 * ====================================== */

export async function savePdfAsset(asset: StoredPdfAsset): Promise<StoredPdfAsset> {
  if (usingMongo) {
    await PdfAssetModel.findOneAndUpdate(
      { userId: asset.userId, file: asset.file },
      asset,
      { upsert: true, new: true, lean: true }
    );
    return asset;
  }
  memoryPdfAssets.set(`${asset.userId}::${asset.file}`, asset);
  return asset;
}

export async function getPdfAssetByFile(
  userId: string,
  file: string
): Promise<StoredPdfAsset | null> {
  if (usingMongo) {
    const doc = await PdfAssetModel.findOne({ userId, file }).lean();
    return (doc as unknown as StoredPdfAsset) ?? null;
  }
  return memoryPdfAssets.get(`${userId}::${file}`) ?? null;
}

export async function findCachedDbPdfAsset(
  userId: string,
  lectureSlug: string,
  sourceHash: string,
  templateId: string
): Promise<StoredPdfAsset | null> {
  if (usingMongo) {
    const doc = await PdfAssetModel.findOne({
      userId,
      lecture_slug: lectureSlug,
      source_render_doc_hash: sourceHash,
      template_id: templateId,
    })
      .sort({ version: -1 })
      .lean();
    return (doc as unknown as StoredPdfAsset) ?? null;
  }
  const matches = [...memoryPdfAssets.values()]
    .filter(
      (a) =>
        a.userId === userId &&
        a.lecture_slug === lectureSlug &&
        a.source_render_doc_hash === sourceHash &&
        a.template_id === templateId
    )
    .sort((a, b) => b.version - a.version);
  return matches[0] ?? null;
}

export async function getNextDbPdfVersion(userId: string, lectureSlug: string): Promise<number> {
  if (usingMongo) {
    const doc = await PdfAssetModel.findOne({ userId, lecture_slug: lectureSlug })
      .sort({ version: -1 })
      .select({ version: 1 })
      .lean();
    return ((doc as unknown as { version?: number } | null)?.version ?? 0) + 1;
  }
  let maxVersion = 0;
  for (const asset of memoryPdfAssets.values()) {
    if (asset.userId === userId && asset.lecture_slug === lectureSlug) {
      maxVersion = Math.max(maxVersion, asset.version);
    }
  }
  return maxVersion + 1;
}

export async function listPdfAssetsByUser(
  userId: string,
  lectureSlug?: string
): Promise<ExportRecord[]> {
  if (usingMongo) {
    const filter: Record<string, unknown> = { userId };
    if (lectureSlug) filter.lecture_slug = lectureSlug;
    const docs = await PdfAssetModel.find(filter)
      .sort({ created_at: -1 })
      .select({ record: 1 })
      .lean();
    return (docs as unknown as Array<{ record: ExportRecord }>).map((d) => d.record);
  }
  return [...memoryPdfAssets.values()]
    .filter((a) => a.userId === userId && (!lectureSlug || a.lecture_slug === lectureSlug))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((a) => a.record);
}

/* ==============================
 * Lectures (scoped by userId)
 * ============================== */

export async function saveLecture(lecture: StoredLecture): Promise<StoredLecture> {
  if (usingMongo) {
    await LectureModel.findOneAndUpdate(
      { id: lecture.id, userId: lecture.userId },
      lecture,
      { upsert: true, new: true, lean: true }
    );
    return lecture;
  }
  memoryLectures.set(lecture.id, lecture);
  return lecture;
}

export async function listLectures(userId: string): Promise<Array<Pick<
  StoredLecture,
  'id' | 'video_id' | 'title' | 'course' | 'date' | 'duration_seconds' | 'timestamp_confidence' | 'transcript_source' | 'provider_mode' | 'created_at'
> & { page_count: number; concept_count: number; correction_count: number; export_count: number }>> {
  const docs: StoredLecture[] = usingMongo
    ? ((await LectureModel.find({ userId }).sort({ created_at: -1 }).lean()) as unknown as StoredLecture[])
    : [...memoryLectures.values()]
        .filter((d) => d.userId === userId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));

  return docs.map((d) => ({
    id: d.id,
    video_id: d.video_id,
    title: d.title,
    course: d.course,
    date: d.date,
    duration_seconds: d.duration_seconds,
    timestamp_confidence: d.timestamp_confidence,
    transcript_source: d.transcript_source,
    provider_mode: d.provider_mode,
    created_at: d.created_at,
    page_count: d.page_notes.length,
    concept_count: d.concepts.length,
    correction_count: d.corrections.length,
    export_count: d.exports?.length ?? 0,
  }));
}

export async function getLectureById(id: string, userId?: string): Promise<StoredLecture | null> {
  if (usingMongo) {
    const filter = userId ? { id, userId } : { id };
    const doc = await LectureModel.findOne(filter).lean();
    return (doc as unknown as StoredLecture) ?? null;
  }
  const found = memoryLectures.get(id) ?? null;
  if (!found) return null;
  if (userId && found.userId !== userId) return null;
  return found;
}

export async function appendLectureExport(
  lectureId: string,
  userId: string,
  record: ExportRecord
): Promise<StoredLecture | null> {
  const existing = await getLectureById(lectureId, userId);
  if (!existing) return null;

  const exportsList = [...(existing.exports ?? [])];
  const alreadyPresent = exportsList.some(
    (e) => e.file === record.file && e.source_render_doc_hash === record.source_render_doc_hash
  );
  if (!alreadyPresent) {
    exportsList.unshift(record);
  }

  const updated: StoredLecture = { ...existing, exports: exportsList };
  return saveLecture(updated);
}

/* ======================================
 * Pipeline Jobs (resumable checkpoints)
 * ====================================== */

export async function savePipelineJob(job: PipelineJobRecord): Promise<PipelineJobRecord> {
  const updated: PipelineJobRecord = {
    ...job,
    updated_at: new Date().toISOString(),
  };
  if (usingMongo) {
    await PipelineJobModel.findOneAndUpdate(
      { job_id: updated.job_id, userId: updated.userId },
      updated,
      { upsert: true, new: true, lean: true }
    );
    return updated;
  }
  memoryJobs.set(updated.job_id, structuredClone(updated));
  return updated;
}

export async function getPipelineJobById(
  jobId: string,
  userId?: string
): Promise<PipelineJobRecord | null> {
  if (usingMongo) {
    const filter = userId ? { job_id: jobId, userId } : { job_id: jobId };
    const doc = await PipelineJobModel.findOne(filter).lean();
    return (doc as unknown as PipelineJobRecord) ?? null;
  }
  const found = memoryJobs.get(jobId) ?? null;
  if (!found) return null;
  if (userId && found.userId !== userId) return null;
  return structuredClone(found);
}

export async function findResumableJobByVideoId(
  userId: string,
  videoId: string
): Promise<PipelineJobRecord | null> {
  if (usingMongo) {
    const doc = await PipelineJobModel.findOne({
      userId,
      video_id: videoId,
      status: { $in: ['paused', 'failed'] },
      total_pages: { $gt: 0 },
    })
      .sort({ updated_at: -1 })
      .lean();
    return (doc as unknown as PipelineJobRecord) ?? null;
  }
  const matches = [...memoryJobs.values()]
    .filter(
      (j) =>
        j.userId === userId &&
        j.video_id === videoId &&
        (j.status === 'paused' || j.status === 'failed') &&
        j.pages.length > 0
    )
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return matches[0] ? structuredClone(matches[0]) : null;
}

export async function listPipelineJobs(userId: string): Promise<PipelineJobSummary[]> {
  const docs: PipelineJobRecord[] = usingMongo
    ? ((await PipelineJobModel.find({ userId }).sort({ updated_at: -1 }).lean()) as unknown as PipelineJobRecord[])
    : [...memoryJobs.values()]
        .filter((j) => j.userId === userId)
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  return docs.map((j) => ({
    job_id: j.job_id,
    video_id: j.video_id,
    title: j.title,
    course: j.course,
    status: j.status,
    total_pages: j.total_pages,
    last_committed_page: j.last_committed_page,
    transcript_source: j.transcript_source,
    lecture_id: j.lecture_id,
    last_error: j.last_error,
    created_at: j.created_at,
    updated_at: j.updated_at,
  }));
}

export async function deletePipelineJob(jobId: string, userId: string): Promise<boolean> {
  if (usingMongo) {
    const res = await PipelineJobModel.deleteOne({ job_id: jobId, userId });
    return (res.deletedCount ?? 0) > 0;
  }
  const found = memoryJobs.get(jobId);
  if (!found || found.userId !== userId) return false;
  return memoryJobs.delete(jobId);
}

/** Utility for tests to clear in-memory state between runs. */
export function _clearInMemoryStoreForTests(): void {
  memoryLectures.clear();
  memoryUsers.clear();
  memoryJobs.clear();
  memoryPdfAssets.clear();
}
