import mongoose from 'mongoose';
import { LectureModel } from './models/lectureModel.js';
import { UserModel } from './models/userModel.js';
let usingMongo = false;
const memoryLectures = new Map();
const memoryUsers = new Map();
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
/* ===========================
 * Users (MongoDB + fallback)
 * =========================== */
export async function createUser(user) {
    const normalized = { ...user, email: user.email.toLowerCase().trim() };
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
export async function findUserByEmail(email) {
    const normalized = email.toLowerCase().trim();
    if (usingMongo) {
        const doc = await UserModel.findOne({ email: normalized }).lean();
        return doc ?? null;
    }
    for (const user of memoryUsers.values()) {
        if (user.email === normalized)
            return user;
    }
    return null;
}
export async function findUserById(id) {
    if (usingMongo) {
        const doc = await UserModel.findOne({ id }).lean();
        return doc ?? null;
    }
    return memoryUsers.get(id) ?? null;
}
/* ==============================
 * Lectures (scoped by userId)
 * ============================== */
export async function saveLecture(lecture) {
    if (usingMongo) {
        await LectureModel.findOneAndUpdate({ id: lecture.id, userId: lecture.userId }, lecture, { upsert: true, new: true, lean: true });
        return lecture;
    }
    memoryLectures.set(lecture.id, lecture);
    return lecture;
}
export async function listLectures(userId) {
    const docs = usingMongo
        ? (await LectureModel.find({ userId }).sort({ created_at: -1 }).lean())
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
export async function getLectureById(id, userId) {
    if (usingMongo) {
        const filter = userId ? { id, userId } : { id };
        const doc = await LectureModel.findOne(filter).lean();
        return doc ?? null;
    }
    const found = memoryLectures.get(id) ?? null;
    if (!found)
        return null;
    if (userId && found.userId !== userId)
        return null;
    return found;
}
export async function appendLectureExport(lectureId, userId, record) {
    const existing = await getLectureById(lectureId, userId);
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
/** Utility for tests to clear in-memory state between runs. */
export function _clearInMemoryStoreForTests() {
    memoryLectures.clear();
    memoryUsers.clear();
}
//# sourceMappingURL=db.js.map