import mongoose from 'mongoose';
import { LectureModel, type StoredLecture } from './models/lectureModel.js';
import type { ExportRecord } from './modules/renderer/types.js';

let usingMongo = false;
const memoryStore = new Map<string, StoredLecture>();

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

export async function saveLecture(lecture: StoredLecture): Promise<StoredLecture> {
  if (usingMongo) {
    await LectureModel.findOneAndUpdate(
      { id: lecture.id },
      lecture,
      { upsert: true, new: true, lean: true }
    );
    return lecture;
  }
  memoryStore.set(lecture.id, lecture);
  return lecture;
}

export async function listLectures(): Promise<Array<Pick<
  StoredLecture,
  'id' | 'video_id' | 'title' | 'course' | 'date' | 'duration_seconds' | 'timestamp_confidence' | 'transcript_source' | 'provider_mode' | 'created_at'
> & { page_count: number; concept_count: number; correction_count: number; export_count: number }>> {
  const docs: StoredLecture[] = usingMongo
    ? ((await LectureModel.find().sort({ created_at: -1 }).lean()) as unknown as StoredLecture[])
    : [...memoryStore.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));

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

export async function getLectureById(id: string): Promise<StoredLecture | null> {
  if (usingMongo) {
    const doc = await LectureModel.findOne({ id }).lean();
    return (doc as unknown as StoredLecture) ?? null;
  }
  return memoryStore.get(id) ?? null;
}

export async function appendLectureExport(
  lectureId: string,
  record: ExportRecord
): Promise<StoredLecture | null> {
  const existing = await getLectureById(lectureId);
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
