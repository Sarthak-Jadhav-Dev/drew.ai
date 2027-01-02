import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { appendLectureExport, deletePipelineJob, findResumableJobByVideoId, findUserById, getDbMode, getLectureById, getPdfAssetByFile, getPipelineJobById, listLectures, listPdfAssetsByUser, listPipelineJobs, saveLecture, savePipelineJob, } from '../db.js';
import { buildProviderFromByok, decryptApiKey, } from '../services/byok.js';
import { downloadPdfFromSupabase, persistExportForUser, } from '../services/byos.js';
import { slugify } from '../modules/note-taker/utils.js';
import { DEFAULT_NOTE_TAKER_CONFIG } from '../modules/note-taker/types.js';
import { requireAuth } from '../middleware/auth.js';
import { LectureInputSchema, RetryableLLMError, runNoteTakerPipeline, } from '../modules/note-taker/index.js';
import { LayoutQAError, RenderValidationError, TEMPLATE_LIBRARY, TemplateIdSchema, listExportsForLecture, previewRenderedLecture, runStageASelectTemplate, } from '../modules/renderer/index.js';
import { checkCaptionsViaPython, fetchTranscriptViaPython, normalizeToLectureInput, } from '../services/transcriptClient.js';
import { summary, track } from '../utils/stageTimer.js';
export const apiRouter = Router();
const EXPORTS_DIR = () => path.resolve(process.env.EXPORTS_DIR?.trim() || './exports');
/** Built-in rich Calculus lecture sample so users can explore Stages 0–7 & Stages A–E immediately. */
const SAMPLE_LECTURE_INPUT = {
    video_id: 'calc4chRule',
    title: 'Lecture 4: The Chain Rule',
    course: 'Calculus I',
    date: '2026-03-04',
    transcript: [
        { start: 0, duration: 24, text: 'Today we are going to derive and practice the Chain Rule for differentiating composite functions.' },
        { start: 25, duration: 32, text: 'The Chain Rule is defined as: if y equals f of g of x, then the derivative dy/dx equals f prime evaluated at g of x, multiplied by g prime of x.' },
        { start: 58, duration: 28, text: 'Remember this carefully, this formula will definitely be on the midterm exam. Students often forget to multiply by the inner derivative g prime of x.' },
        { start: 87, duration: 25, text: 'For clarity, write it in Leibniz notation as well: dy/dx = (dy/du) * (du/dx), where u = g(x) is the inner function.' },
        { start: 114, duration: 28, text: 'Now let us move on to a worked example. Consider differentiating h(x) = (3x^2 + 1)^5 step by step.' },
        { start: 143, duration: 26, text: 'Step 1: Identify the outer function f(u) = u^5 and the inner function u = g(x) = 3x^2 + 1.' },
        { start: 170, duration: 28, text: 'Step 2: Differentiate the outer function with respect to u to get f prime of u = 5u^4.' },
        { start: 199, duration: 26, text: 'Step 3: Differentiate the inner function to get g prime of x = 6x.' },
        { start: 226, duration: 29, text: 'Step 4: Multiply them together and substitute back: h prime of x = 5(3x^2 + 1)^4 * 6x = 30x(3x^2 + 1)^4.' },
        { start: 257, duration: 32, text: 'Wait no, let me rephrase the differentiability condition I mentioned earlier: the Chain Rule strictly requires g to be differentiable at x AND f to be differentiable at g(x), not just everywhere.' },
        { start: 290, duration: 28, text: 'Now let us work through a second worked example involving trigonometry: evaluate d/dx of sin(x^3 + 2x).' },
        { start: 319, duration: 26, text: 'Step 1: The outer function is sin(u) and the inner function is u = x^3 + 2x.' },
        { start: 346, duration: 27, text: 'Step 2: The outer derivative is cos(u), and the inner derivative is 3x^2 + 2.' },
        { start: 374, duration: 26, text: 'Step 3: Combining both gives cos(x^3 + 2x) * (3x^2 + 2). Always keep parentheses around the entire inner derivative.' },
        { start: 402, duration: 25, text: 'Key takeaway: peel composite functions from the outside in, like layers of an onion, and stop only when you reach x.' },
    ],
};
/* ===========================
 * Public metadata endpoints
 * =========================== */
apiRouter.get('/health', (_req, res) => {
    res.json({
        ok: true,
        database: getDbMode(),
        auth: 'jwt_mongodb',
        llm_mode: process.env.OPENROUTER_API_KEY?.trim()
            ? (process.env.LLM_MODEL?.trim() || 'openrouter/free').includes('/free')
                ? 'openrouter_free'
                : 'openrouter'
            : 'deterministic_local',
        templates: TEMPLATE_LIBRARY.map((t) => t.id),
    });
});
apiRouter.get('/templates', (_req, res) => {
    res.json({ templates: TEMPLATE_LIBRARY });
});
apiRouter.get('/sample-lecture', (_req, res) => {
    res.json(SAMPLE_LECTURE_INPUT);
});
/* ===================================================
 * Protected endpoints (require valid Bearer JWT)
 * =================================================== */
apiRouter.get('/lectures', requireAuth, async (req, res) => {
    const lectures = await listLectures(req.user.id);
    res.json({ lectures });
});
apiRouter.get('/lectures/:id', requireAuth, async (req, res) => {
    const lecture = await getLectureById(String(req.params.id), req.user.id);
    if (!lecture) {
        res.status(404).json({ error: 'Lecture not found.' });
        return;
    }
    res.json(lecture);
});
const TranscribeBodySchema = z.object({
    url: z.string().url('A valid YouTube URL is required.'),
    title: z.string().optional(),
    course: z.string().optional(),
    model: z.string().optional(),
    forceFallback: z.boolean().optional(),
    runNoteTaker: z.boolean().optional().default(true),
});
/**
 * Fast caption check before running the full pipeline (avoids silent audio download).
 */
apiRouter.post('/transcripts/check', requireAuth, async (req, res) => {
    const parsed = z.object({ url: z.string().url('A valid YouTube URL is required.') }).safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'A valid YouTube URL is required.' });
        return;
    }
    try {
        const result = await checkCaptionsViaPython(parsed.data.url);
        res.json(result);
    }
    catch (err) {
        res.status(502).json({
            error: err instanceof Error ? err.message : 'Caption check failed.',
        });
    }
});
/**
 * Step 1 (Transcript-PRD via Python) -> optionally immediately run Module 1 Note-Taker.
 */
apiRouter.post('/transcripts/youtube', requireAuth, async (req, res) => {
    const parsed = TranscribeBodySchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Invalid request body', details: parsed.error.issues });
        return;
    }
    try {
        const transcript = await fetchTranscriptViaPython(parsed.data.url, {
            model: parsed.data.model,
            forceFallback: parsed.data.forceFallback,
        });
        if (!parsed.data.runNoteTaker) {
            res.json({ transcript });
            return;
        }
        const lectureInput = normalizeToLectureInput(transcript, parsed.data.title, parsed.data.course);
        const result = await runNoteTakerPipeline(lectureInput);
        const stored = {
            id: `lec_${crypto.randomBytes(6).toString('hex')}`,
            userId: req.user.id,
            transcript_source: transcript.source,
            created_at: new Date().toISOString(),
            exports: [],
            ...result,
        };
        await saveLecture(stored);
        res.status(201).json(stored);
    }
    catch (err) {
        res.status(502).json({
            error: err instanceof Error ? err.message : 'Transcription pipeline failed.',
        });
    }
});
/**
 * Run Module 1 Note-Taker (Stages 0–7) from uploaded/pasted transcript JSON or sample lecture.
 */
apiRouter.post('/note-taker/run', requireAuth, async (req, res) => {
    const body = req.body?.useSample ? SAMPLE_LECTURE_INPUT : req.body;
    const parsed = LectureInputSchema.safeParse(body);
    if (!parsed.success) {
        res.status(400).json({
            error: 'Invalid Lecture Input JSON (expected { video_id, title, transcript: [{ start, duration, text }] }).',
            details: parsed.error.issues,
        });
        return;
    }
    try {
        const result = await runNoteTakerPipeline(parsed.data, {
            config: {
                ...(req.body?.config ?? {}),
                ...(typeof req.body?.enableEnrichment === 'boolean'
                    ? { enableEnrichment: req.body.enableEnrichment }
                    : {}),
            },
        });
        const stored = {
            id: `lec_${crypto.randomBytes(6).toString('hex')}`,
            userId: req.user.id,
            transcript_source: req.body?.useSample ? 'sample' : 'uploaded_json',
            created_at: new Date().toISOString(),
            exports: [],
            ...result,
        };
        await saveLecture(stored);
        res.status(201).json(stored);
    }
    catch (err) {
        res.status(500).json({
            error: err instanceof Error ? err.message : 'Note-Taker pipeline failed.',
        });
    }
});
async function resolveRequestLLMProvider(req, userId, strictCheckpoint, maxLlmCalls) {
    const cap = maxLlmCalls ?? DEFAULT_NOTE_TAKER_CONFIG.maxLlmCalls;
    // 1. Browser-stored BYOK sent inline with this request (never persisted on server)
    const inline = req.body?.byok;
    if (inline &&
        typeof inline.apiKey === 'string' &&
        inline.apiKey.trim().length >= 8 &&
        typeof inline.model === 'string' &&
        inline.model.trim().length > 0 &&
        (inline.provider === 'openrouter' || inline.provider === 'gemini' || inline.provider === 'openai')) {
        return buildProviderFromByok({
            provider: inline.provider,
            apiKey: inline.apiKey.trim(),
            model: inline.model.trim(),
            maxLlmCalls: cap,
            strictCheckpoint,
        });
    }
    // 2. Server-saved (AES-256-GCM encrypted) BYOK stored in MongoDB on user profile
    const user = await findUserById(userId);
    if (user?.aiSettings?.encryptedApiKey) {
        try {
            const plainKey = decryptApiKey(user.aiSettings.encryptedApiKey);
            return buildProviderFromByok({
                provider: user.aiSettings.provider,
                apiKey: plainKey,
                model: user.aiSettings.model,
                maxLlmCalls: cap,
                strictCheckpoint,
            });
        }
        catch (err) {
            console.warn('[byok] Failed to decrypt saved server key:', err instanceof Error ? err.message : err);
        }
    }
    // 3. Fall back to server .env / DeterministicLocalProvider
    return undefined;
}
function extractYouTubeVideoId(url) {
    const m = url.trim().match(/(?:v=|youtu\.be\/|shorts\/|live\/|embed\/)([\w-]{11})/);
    return m ? m[1] : null;
}
async function fetchYouTubeTitle(videoId) {
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`, { signal: controller.signal });
        clearTimeout(timer);
        if (!res.ok)
            return null;
        const data = (await res.json());
        return typeof data.title === 'string' && data.title.trim() ? data.title.trim() : null;
    }
    catch {
        return null;
    }
}
/**
 * Unified single-call full pipeline API:
 *   POST /api/pipeline/run
 * Automatically checkpoints every committed page into `PipelineJob` (MongoDB / memory fallback)
 * and auto-resumes from `last_committed_page` if a prior paused/failed job exists for the same video_id.
 */
apiRouter.post('/pipeline/run', requireAuth, async (req, res) => {
    const userId = req.user.id;
    const exportPdf = Boolean(req.body?.exportPdf);
    const forceFresh = Boolean(req.body?.forceFresh);
    const templateIdRaw = req.body?.template_id;
    let activeJob = null;
    try {
        const templateId = templateIdRaw ? TemplateIdSchema.parse(templateIdRaw) : undefined;
        // Identify video_id up front so we can resume without re-fetching YouTube or re-running Stage 0/1
        let candidateVideoId = null;
        if (req.body?.useSample) {
            candidateVideoId = SAMPLE_LECTURE_INPUT.video_id;
        }
        else if (typeof req.body?.youtubeUrl === 'string' && req.body.youtubeUrl.trim()) {
            candidateVideoId = extractYouTubeVideoId(req.body.youtubeUrl);
        }
        else if (typeof req.body?.video_id === 'string' && req.body.video_id.trim()) {
            candidateVideoId = req.body.video_id.trim();
        }
        const resumableJob = !forceFresh && candidateVideoId
            ? await findResumableJobByVideoId(userId, candidateVideoId)
            : null;
        let result;
        let transcriptSource = 'uploaded_json';
        let resumedFromPage = 0;
        if (resumableJob) {
            activeJob = resumableJob;
            transcriptSource = resumableJob.transcript_source;
            resumedFromPage = resumableJob.last_committed_page;
            activeJob.status = 'running';
            activeJob.last_error = null;
            await savePipelineJob(activeJob);
            const resumeState = {
                video_id: activeJob.video_id,
                title: activeJob.title,
                course: activeJob.course,
                date: activeJob.date,
                duration_seconds: activeJob.ingested_duration_seconds,
                timestamp_confidence: activeJob.timestamp_confidence,
                timestamp_warnings: activeJob.timestamp_warnings,
                pages: activeJob.pages,
                boundary_logs: activeJob.boundary_logs,
                last_committed_page: activeJob.last_committed_page,
                store: activeJob.store,
                corrections: activeJob.corrections,
                stripped_citations: activeJob.stripped_citations,
                drift_reports: activeJob.drift_reports,
                cost_summary: activeJob.cost_summary,
                concept_counter: activeJob.concept_counter,
                worker_outputs: activeJob.worker_outputs ?? [],
            };
            const strict = req.body?.strictCheckpoint !== false;
            const resolvedProvider = await resolveRequestLLMProvider(req, userId, strict, req.body?.config?.maxLlmCalls);
            const mergedConfig = {
                ...(req.body?.config ?? {}),
                ...(typeof req.body?.enableEnrichment === 'boolean'
                    ? { enableEnrichment: req.body.enableEnrichment }
                    : {}),
            };
            result = await runNoteTakerPipeline(null, {
                config: mergedConfig,
                provider: resolvedProvider,
                strictCheckpoint: strict,
                resumeFrom: resumeState,
                onCheckpoint: async (state) => {
                    if (activeJob)
                        await applyCheckpointToJob(activeJob, state);
                },
            });
        }
        else {
            let lectureInput;
            if (req.body?.useSample) {
                lectureInput = LectureInputSchema.parse(SAMPLE_LECTURE_INPUT);
                transcriptSource = 'sample';
            }
            else if (typeof req.body?.youtubeUrl === 'string' && req.body.youtubeUrl.trim()) {
                const ytUrl = req.body.youtubeUrl.trim();
                const ytId = candidateVideoId ?? extractYouTubeVideoId(ytUrl) ?? 'unknown';
                const resolvedTitle = (typeof req.body?.title === 'string' && req.body.title.trim()) ||
                    (await fetchYouTubeTitle(ytId)) ||
                    `Lecture (${ytId})`;
                // Create & persist the job immediately with the YouTube video title so it appears
                // in Recent Executions right away while the user can start another video.
                const now = new Date().toISOString();
                activeJob = {
                    job_id: `job_${crypto.randomBytes(6).toString('hex')}`,
                    userId,
                    video_id: ytId,
                    title: resolvedTitle,
                    course: (typeof req.body?.course === 'string' && req.body.course.trim()) || 'General Lecture',
                    date: now.slice(0, 10),
                    transcript_source: 'youtube_captions',
                    config_hash: computeConfigHash(req.body?.config),
                    status: 'running',
                    total_pages: 0,
                    last_committed_page: 0,
                    ingested_duration_seconds: 0,
                    timestamp_confidence: 'high',
                    timestamp_warnings: [],
                    pages: [],
                    boundary_logs: [],
                    store: { concepts: [], pageVectors: [], committedPages: [] },
                    corrections: [],
                    stripped_citations: [],
                    drift_reports: [],
                    cost_summary: [],
                    concept_counter: 0,
                    lecture_id: null,
                    last_error: null,
                    created_at: now,
                    updated_at: now,
                };
                await savePipelineJob(activeJob);
                const transcript = await track('transcript_extraction', () => fetchTranscriptViaPython(ytUrl, {
                    model: req.body?.model,
                    forceFallback: Boolean(req.body?.forceFallback),
                }));
                lectureInput = normalizeToLectureInput(transcript, resolvedTitle, req.body?.course);
                transcriptSource = transcript.source;
                activeJob.video_id = lectureInput.video_id;
                activeJob.transcript_source = transcriptSource;
                await savePipelineJob(activeJob);
            }
            else {
                const parsed = LectureInputSchema.safeParse(req.body);
                if (!parsed.success) {
                    res.status(400).json({
                        error: 'Provide youtubeUrl, useSample: true, or valid LectureInput JSON.',
                        details: parsed.error.issues,
                    });
                    return;
                }
                lectureInput = parsed.data;
            }
            if (!activeJob) {
                const now = new Date().toISOString();
                activeJob = {
                    job_id: `job_${crypto.randomBytes(6).toString('hex')}`,
                    userId,
                    video_id: lectureInput.video_id,
                    title: lectureInput.title,
                    course: lectureInput.course || 'General Lecture',
                    date: lectureInput.date || now.slice(0, 10),
                    transcript_source: transcriptSource,
                    config_hash: computeConfigHash(req.body?.config),
                    status: 'running',
                    total_pages: 0,
                    last_committed_page: 0,
                    ingested_duration_seconds: 0,
                    timestamp_confidence: 'high',
                    timestamp_warnings: [],
                    pages: [],
                    boundary_logs: [],
                    store: { concepts: [], pageVectors: [], committedPages: [] },
                    corrections: [],
                    stripped_citations: [],
                    drift_reports: [],
                    cost_summary: [],
                    concept_counter: 0,
                    lecture_id: null,
                    last_error: null,
                    created_at: now,
                    updated_at: now,
                };
                await savePipelineJob(activeJob);
            }
            const strict = req.body?.strictCheckpoint !== false;
            const resolvedProvider = await resolveRequestLLMProvider(req, userId, strict, req.body?.config?.maxLlmCalls);
            const mergedConfig = {
                ...(req.body?.config ?? {}),
                ...(typeof req.body?.enableEnrichment === 'boolean'
                    ? { enableEnrichment: req.body.enableEnrichment }
                    : {}),
            };
            result = await runNoteTakerPipeline(lectureInput, {
                config: mergedConfig,
                provider: resolvedProvider,
                strictCheckpoint: strict,
                onCheckpoint: async (state) => {
                    if (activeJob)
                        await applyCheckpointToJob(activeJob, state);
                },
            });
        }
        const lecture = {
            id: `lec_${crypto.randomBytes(6).toString('hex')}`,
            userId,
            transcript_source: transcriptSource,
            created_at: new Date().toISOString(),
            exports: [],
            ...result,
        };
        const preview = previewRenderedLecture(lecture.render_document, templateId);
        // Persist the notes before attempting the PDF, so a render failure never throws away progress.
        await saveLecture(lecture);
        if (activeJob) {
            activeJob.status = 'completed';
            activeJob.lecture_id = lecture.id;
            activeJob.last_error = null;
            await savePipelineJob(activeJob);
        }
        let pdfExport = null;
        let exportError = null;
        if (exportPdf) {
            try {
                const user = await findUserById(userId);
                const record = await track('pdf_rendering', () => persistExportForUser({
                    userId,
                    storageSettings: user?.storageSettings,
                    renderDocument: lecture.render_document,
                    templateId: preview.selection.template_id,
                    exportsDir: EXPORTS_DIR(),
                }));
                await appendLectureExport(lecture.id, userId, record);
                lecture.exports.unshift(record);
                const downloadUrl = record.storage_url ||
                    `/api/exports/${encodeURIComponent(record.file)}${record.storage_mode && record.storage_mode !== 'local' ? `?storage=${record.storage_mode}` : ''}`;
                pdfExport = {
                    ...record,
                    download_url: downloadUrl,
                };
            }
            catch (err) {
                exportError = err instanceof Error ? err.message : 'PDF export failed.';
            }
        }
        res.status(201).json({
            lecture,
            preview: {
                selection: preview.selection,
                stats: preview.context.stats,
            },
            export: pdfExport,
            export_error: exportError,
            resumed_from_page: resumedFromPage,
            job_id: activeJob?.job_id ?? null,
        });
    }
    catch (err) {
        if (activeJob) {
            const isRetryable = err instanceof RetryableLLMError;
            activeJob.status = isRetryable ? 'paused' : 'failed';
            activeJob.last_error = {
                page: activeJob.last_committed_page + 1,
                stage: isRetryable ? err.stage : 'pipeline',
                code: isRetryable ? err.statusCode : undefined,
                message: err instanceof Error ? err.message : String(err),
                at: new Date().toISOString(),
            };
            await savePipelineJob(activeJob);
        }
        if (err instanceof RenderValidationError) {
            res.status(400).json({ error: err.message, issues: err.issues });
            return;
        }
        if (err instanceof LayoutQAError) {
            res.status(422).json({ error: err.message, qa_report: err.report });
            return;
        }
        res.status(500).json({
            error: err instanceof Error ? err.message : 'Unified pipeline failed.',
            job_id: activeJob?.job_id ?? null,
            resumable: Boolean(activeJob && activeJob.pages.length > 0),
            last_committed_page: activeJob?.last_committed_page ?? 0,
            total_pages: activeJob?.total_pages ?? 0,
        });
    }
    finally {
        summary();
    }
});
/**
 * Module 2 Stage A: Inspect deterministic template heuristic recommendation.
 */
apiRouter.post('/renderer/recommend', requireAuth, (req, res) => {
    try {
        const renderDoc = req.body?.render_document ?? req.body;
        const selection = runStageASelectTemplate(renderDoc);
        res.json({
            heuristic_template_id: selection.heuristic_template_id,
            heuristic_reason: selection.heuristic_reason,
            type_counts: selection.type_counts,
            templates: TEMPLATE_LIBRARY,
        });
    }
    catch (err) {
        if (err instanceof RenderValidationError) {
            res.status(400).json({ error: err.message, issues: err.issues });
            return;
        }
        res.status(500).json({ error: err instanceof Error ? err.message : 'Recommendation failed.' });
    }
});
/**
 * Module 2 Stage A -> B -> HTML Preview (zero LLM calls, instant template switching).
 */
apiRouter.post('/renderer/preview', requireAuth, async (req, res) => {
    try {
        let renderDoc = req.body?.render_document;
        if (!renderDoc && req.body?.lectureId) {
            const lecture = await getLectureById(String(req.body.lectureId), req.user.id);
            if (!lecture) {
                res.status(404).json({ error: 'Lecture not found.' });
                return;
            }
            renderDoc = lecture.render_document;
        }
        const templateIdRaw = req.body?.template_id;
        const templateId = templateIdRaw ? TemplateIdSchema.parse(templateIdRaw) : undefined;
        const preview = previewRenderedLecture(renderDoc, templateId);
        res.json({
            selection: {
                template_id: preview.selection.template_id,
                heuristic_template_id: preview.selection.heuristic_template_id,
                heuristic_reason: preview.selection.heuristic_reason,
                overridden_by_user: preview.selection.overridden_by_user,
                type_counts: preview.selection.type_counts,
            },
            stats: preview.context.stats,
            html: preview.html,
        });
    }
    catch (err) {
        if (err instanceof RenderValidationError) {
            res.status(400).json({ error: err.message, issues: err.issues });
            return;
        }
        res.status(400).json({ error: err instanceof Error ? err.message : 'Preview failed.' });
    }
});
/**
 * Module 2 Stages A–E: Render, run Layout QA, and save versioned PDF atomically.
 */
apiRouter.post('/renderer/export', requireAuth, async (req, res) => {
    try {
        const lectureId = req.body?.lectureId ? String(req.body.lectureId) : null;
        let renderDoc = req.body?.render_document;
        if (!renderDoc && lectureId) {
            const lecture = await getLectureById(lectureId, req.user.id);
            if (!lecture) {
                res.status(404).json({ error: 'Lecture not found.' });
                return;
            }
            renderDoc = lecture.render_document;
        }
        const templateIdRaw = req.body?.template_id;
        const templateId = templateIdRaw ? TemplateIdSchema.parse(templateIdRaw) : undefined;
        const skipCache = Boolean(req.body?.skip_cache);
        const user = await findUserById(req.user.id);
        const record = await persistExportForUser({
            userId: req.user.id,
            storageSettings: user?.storageSettings,
            renderDocument: renderDoc,
            templateId,
            exportsDir: EXPORTS_DIR(),
            skipCache,
        });
        if (lectureId) {
            await appendLectureExport(lectureId, req.user.id, record);
        }
        const downloadUrl = record.storage_url ||
            `/api/exports/${encodeURIComponent(record.file)}${record.storage_mode && record.storage_mode !== 'local' ? `?storage=${record.storage_mode}` : ''}`;
        res.status(record.cached ? 200 : 201).json({
            ...record,
            download_url: downloadUrl,
        });
    }
    catch (err) {
        if (err instanceof RenderValidationError) {
            res.status(400).json({ error: err.message, issues: err.issues });
            return;
        }
        if (err instanceof LayoutQAError) {
            res.status(422).json({ error: err.message, qa_report: err.report });
            return;
        }
        res.status(500).json({ error: err instanceof Error ? err.message : 'PDF export failed.' });
    }
});
apiRouter.get('/exports', requireAuth, async (req, res) => {
    const title = typeof req.query.title === 'string' ? req.query.title : undefined;
    const slug = title ? slugify(title) : undefined;
    const localRecords = listExportsForLecture(EXPORTS_DIR(), title).map((r) => ({
        ...r,
        storage_mode: r.storage_mode ?? 'local',
        download_url: `/api/exports/${encodeURIComponent(r.file)}`,
    }));
    const dbRecords = (await listPdfAssetsByUser(req.user.id, slug)).map((r) => ({
        ...r,
        download_url: `/api/exports/${encodeURIComponent(r.file)}?storage=database`,
    }));
    res.json({ exports: [...dbRecords, ...localRecords] });
});
apiRouter.get('/exports/:filename', requireAuth, async (req, res) => {
    const filename = path.basename(String(req.params.filename));
    if (!filename.endsWith('.pdf')) {
        res.status(400).json({ error: 'Only PDF exports can be downloaded.' });
        return;
    }
    const storageHint = typeof req.query.storage === 'string' ? req.query.storage : '';
    // 1. Database-stored PDF (MongoDB / memory fallback)
    if (storageHint === 'database' || !storageHint) {
        const dbAsset = await getPdfAssetByFile(req.user.id, filename);
        if (dbAsset) {
            const pdfBuf = Buffer.from(dbAsset.data_base64, 'base64');
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
            res.send(pdfBuf);
            return;
        }
    }
    // 2. Supabase BYOS-stored PDF (proxied securely with user's encrypted key)
    if (storageHint === 'supabase') {
        try {
            const user = await findUserById(req.user.id);
            const sbConfig = user?.storageSettings?.supabase;
            if (!sbConfig) {
                res.status(404).json({ error: 'Supabase storage is not configured for this account.' });
                return;
            }
            const prefix = sbConfig.folderPrefix ? `${sbConfig.folderPrefix}/` : '';
            const objectPath = `${prefix}${filename}`;
            const pdfBuf = await downloadPdfFromSupabase({ config: sbConfig, objectPath });
            if (!pdfBuf) {
                res.status(404).json({ error: 'PDF file not found in Supabase bucket.' });
                return;
            }
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
            res.send(pdfBuf);
            return;
        }
        catch (err) {
            res.status(502).json({
                error: err instanceof Error ? err.message : 'Failed to fetch PDF from Supabase Storage.',
            });
            return;
        }
    }
    // 3. Local server filesystem fallback
    const filePath = path.join(EXPORTS_DIR(), filename);
    if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Export file not found.' });
        return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    fs.createReadStream(filePath).pipe(res);
});
/* ===========================================================
 * Checkpointed & Resumable Pipeline Jobs (/api/pipeline/jobs)
 * =========================================================== */
function computeConfigHash(config) {
    return `sha256:${crypto
        .createHash('sha256')
        .update(JSON.stringify(config ?? {}))
        .digest('hex')
        .slice(0, 16)}`;
}
async function applyCheckpointToJob(job, state) {
    job.total_pages = state.pages.length;
    job.last_committed_page = state.last_committed_page;
    job.ingested_duration_seconds = state.duration_seconds;
    job.timestamp_confidence = state.timestamp_confidence;
    job.timestamp_warnings = state.timestamp_warnings;
    job.pages = state.pages;
    job.boundary_logs = state.boundary_logs;
    job.store = state.store;
    job.corrections = state.corrections;
    job.stripped_citations = state.stripped_citations;
    job.drift_reports = state.drift_reports;
    job.cost_summary = state.cost_summary;
    job.concept_counter = state.concept_counter;
    job.worker_outputs = state.worker_outputs ?? [];
    job.status = 'running';
    return savePipelineJob(job);
}
apiRouter.post('/pipeline/jobs', requireAuth, async (req, res) => {
    const userId = req.user.id;
    let lectureInput;
    let transcriptSource = 'uploaded_json';
    try {
        if (req.body?.useSample) {
            lectureInput = LectureInputSchema.parse(SAMPLE_LECTURE_INPUT);
            transcriptSource = 'sample';
        }
        else if (typeof req.body?.youtubeUrl === 'string' && req.body.youtubeUrl.trim()) {
            const transcript = await fetchTranscriptViaPython(req.body.youtubeUrl.trim(), {
                model: req.body?.model,
                forceFallback: Boolean(req.body?.forceFallback),
            });
            lectureInput = normalizeToLectureInput(transcript, req.body?.title, req.body?.course);
            transcriptSource = transcript.source;
        }
        else {
            const parsed = LectureInputSchema.safeParse(req.body);
            if (!parsed.success) {
                res.status(400).json({
                    error: 'Provide youtubeUrl, useSample: true, or valid LectureInput JSON.',
                    details: parsed.error.issues,
                });
                return;
            }
            lectureInput = parsed.data;
        }
    }
    catch (err) {
        res.status(502).json({
            error: err instanceof Error ? err.message : 'Failed to prepare transcript input.',
        });
        return;
    }
    const now = new Date().toISOString();
    const job = {
        job_id: `job_${crypto.randomBytes(6).toString('hex')}`,
        userId,
        video_id: lectureInput.video_id,
        title: lectureInput.title,
        course: lectureInput.course || 'General Lecture',
        date: lectureInput.date || now.slice(0, 10),
        transcript_source: transcriptSource,
        config_hash: computeConfigHash(req.body?.config),
        status: 'running',
        total_pages: 0,
        last_committed_page: 0,
        ingested_duration_seconds: 0,
        timestamp_confidence: 'high',
        timestamp_warnings: [],
        pages: [],
        boundary_logs: [],
        store: { concepts: [], pageVectors: [], committedPages: [] },
        corrections: [],
        stripped_citations: [],
        drift_reports: [],
        cost_summary: [],
        concept_counter: 0,
        lecture_id: null,
        last_error: null,
        created_at: now,
        updated_at: now,
    };
    await savePipelineJob(job);
    try {
        const strict = req.body?.strictCheckpoint !== false;
        const resolvedProvider = await resolveRequestLLMProvider(req, userId, strict, req.body?.config?.maxLlmCalls);
        const result = await runNoteTakerPipeline(lectureInput, {
            config: req.body?.config,
            provider: resolvedProvider,
            strictCheckpoint: strict,
            onCheckpoint: async (state) => {
                await applyCheckpointToJob(job, state);
            },
        });
        const lecture = {
            id: `lec_${crypto.randomBytes(6).toString('hex')}`,
            userId,
            transcript_source: transcriptSource,
            created_at: new Date().toISOString(),
            exports: [],
            ...result,
        };
        await saveLecture(lecture);
        job.status = 'completed';
        job.lecture_id = lecture.id;
        job.last_error = null;
        await savePipelineJob(job);
        res.status(201).json({ job, lecture });
    }
    catch (err) {
        const isRetryable = err instanceof RetryableLLMError;
        job.status = isRetryable ? 'paused' : 'failed';
        job.last_error = {
            page: job.last_committed_page + 1,
            stage: isRetryable ? err.stage : 'pipeline',
            code: isRetryable ? err.statusCode : undefined,
            message: err instanceof Error ? err.message : String(err),
            at: new Date().toISOString(),
        };
        await savePipelineJob(job);
        res.status(isRetryable ? 202 : 500).json({
            error: job.last_error.message,
            resumable: isRetryable,
            job,
        });
    }
});
apiRouter.get('/pipeline/jobs', requireAuth, async (req, res) => {
    const jobs = await listPipelineJobs(req.user.id);
    res.json({ jobs });
});
apiRouter.get('/pipeline/jobs/:jobId', requireAuth, async (req, res) => {
    const job = await getPipelineJobById(String(req.params.jobId), req.user.id);
    if (!job) {
        res.status(404).json({ error: 'Pipeline job not found.' });
        return;
    }
    res.json(job);
});
apiRouter.post('/pipeline/jobs/:jobId/resume', requireAuth, async (req, res) => {
    const job = await getPipelineJobById(String(req.params.jobId), req.user.id);
    if (!job) {
        res.status(404).json({ error: 'Pipeline job not found.' });
        return;
    }
    if (job.status === 'completed' && job.lecture_id) {
        const existingLecture = await getLectureById(job.lecture_id, req.user.id);
        res.json({ job, lecture: existingLecture, already_completed: true });
        return;
    }
    if (job.pages.length === 0) {
        res.status(409).json({ error: 'Job has no Stage 1 pages checkpoint to resume from.' });
        return;
    }
    job.status = 'running';
    job.last_error = null;
    await savePipelineJob(job);
    const resumeState = {
        video_id: job.video_id,
        title: job.title,
        course: job.course,
        date: job.date,
        duration_seconds: job.ingested_duration_seconds,
        timestamp_confidence: job.timestamp_confidence,
        timestamp_warnings: job.timestamp_warnings,
        pages: job.pages,
        boundary_logs: job.boundary_logs,
        last_committed_page: job.last_committed_page,
        store: job.store,
        corrections: job.corrections,
        stripped_citations: job.stripped_citations,
        drift_reports: job.drift_reports,
        cost_summary: job.cost_summary,
        concept_counter: job.concept_counter,
        worker_outputs: job.worker_outputs ?? [],
    };
    try {
        const strict = req.body?.strictCheckpoint !== false;
        const resolvedProvider = await resolveRequestLLMProvider(req, req.user.id, strict, req.body?.config?.maxLlmCalls);
        const result = await runNoteTakerPipeline(null, {
            config: req.body?.config,
            provider: resolvedProvider,
            strictCheckpoint: strict,
            resumeFrom: resumeState,
            onCheckpoint: async (state) => {
                await applyCheckpointToJob(job, state);
            },
        });
        const lecture = {
            id: `lec_${crypto.randomBytes(6).toString('hex')}`,
            userId: req.user.id,
            transcript_source: job.transcript_source,
            created_at: new Date().toISOString(),
            exports: [],
            ...result,
        };
        await saveLecture(lecture);
        job.status = 'completed';
        job.lecture_id = lecture.id;
        job.last_error = null;
        await savePipelineJob(job);
        res.json({ job, lecture });
    }
    catch (err) {
        const isRetryable = err instanceof RetryableLLMError;
        job.status = isRetryable ? 'paused' : 'failed';
        job.last_error = {
            page: job.last_committed_page + 1,
            stage: isRetryable ? err.stage : 'pipeline',
            code: isRetryable ? err.statusCode : undefined,
            message: err instanceof Error ? err.message : String(err),
            at: new Date().toISOString(),
        };
        await savePipelineJob(job);
        res.status(isRetryable ? 202 : 500).json({
            error: job.last_error.message,
            resumable: isRetryable,
            job,
        });
    }
});
apiRouter.delete('/pipeline/jobs/:jobId', requireAuth, async (req, res) => {
    const deleted = await deletePipelineJob(String(req.params.jobId), req.user.id);
    if (!deleted) {
        res.status(404).json({ error: 'Pipeline job not found.' });
        return;
    }
    res.json({ ok: true });
});
//# sourceMappingURL=api.js.map