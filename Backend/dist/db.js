import mongoose from 'mongoose';
import { LectureModel } from './models/lectureModel.js';
let usingMongo = false;
const memoryStore = new Map();
export async function connectDatabase() {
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
    }
    catch (err) {
        usingMongo = false;
        console.warn(`[db] MongoDB unavailable (${err instanceof Error ? err.message : String(err)}). Using in-memory fallback store.`);
        return 'in-memory';
    }
}
export function getDbMode() {
    return usingMongo ? 'mongodb' : 'in-memory';
}
export async function saveLecture(lecture) {
    if (usingMongo) {
        await LectureModel.findOneAndUpdate({ id: lecture.id }, lecture, { upsert: true, new: true, lean: true });
        return lecture;
    }
    memoryStore.set(lecture.id, lecture);
    return lecture;
}
export async function listLectures() {
    const docs = usingMongo
        ? (await LectureModel.find().sort({ created_at: -1 }).lean())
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
export async function getLectureById(id) {
    if (usingMongo) {
        const doc = await LectureModel.findOne({ id }).lean();
        return doc ?? null;
    }
    return memoryStore.get(id) ?? null;
}
export async function appendLectureExport(lectureId, record) {
    const existing = await getLectureById(lectureId);
    if (!existing)
        return null;
    const exportsList = [...(existing.exports ?? [])];
    const alreadyPresent = exportsList.some((e) => e.file === record.file && e.source_render_doc_hash === record.source_render_doc_hash);
    if (!alreadyPresent) {
        exportsList.unshift(record);
    }
    const updated = { ...existing, exports: exportsList };
    return saveLecture(updated);
}
//# sourceMappingURL=db.js.map