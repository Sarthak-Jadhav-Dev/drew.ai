import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { appendLectureExport, getDbMode, getLectureById, listLectures, saveLecture, } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { LectureInputSchema, runNoteTakerPipeline, } from '../modules/note-taker/index.js';
import { LayoutQAError, RenderValidationError, TEMPLATE_LIBRARY, TemplateIdSchema, listExportsForLecture, previewRenderedLecture, renderLectureToPdf, runStageASelectTemplate, } from '../modules/renderer/index.js';
import { fetchTranscriptViaPython, normalizeToLectureInput, } from '../services/transcriptClient.js';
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
            config: req.body?.config,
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
/**
 * Unified single-call full pipeline API:
 *   POST /api/pipeline/run
 * Accepts one of:
 *   - { youtubeUrl, title?, course?, template_id?, exportPdf? }
 *   - { useSample: true, template_id?, exportPdf? }
 *   - { video_id, title, transcript, template_id?, exportPdf? }
 * Executes Transcript-Pipeline (if YouTube URL) -> Module 1 (Stages 0–7) -> Module 2 preview/PDF.
 */
apiRouter.post('/pipeline/run', requireAuth, async (req, res) => {
    try {
        const userId = req.user.id;
        const exportPdf = Boolean(req.body?.exportPdf);
        const templateIdRaw = req.body?.template_id;
        const templateId = templateIdRaw ? TemplateIdSchema.parse(templateIdRaw) : undefined;
        let lectureInput;
        let transcriptSource = 'uploaded_json';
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
        const result = await runNoteTakerPipeline(lectureInput, {
            config: req.body?.config,
        });
        const lecture = {
            id: `lec_${crypto.randomBytes(6).toString('hex')}`,
            userId,
            transcript_source: transcriptSource,
            created_at: new Date().toISOString(),
            exports: [],
            ...result,
        };
        const preview = previewRenderedLecture(lecture.render_document, templateId);
        // Persist the notes before attempting the PDF, so a render failure (e.g. no Chrome,
        // Layout QA rejection) never throws away a completed transcription + note-taking run.
        await saveLecture(lecture);
        let pdfExport = null;
        let exportError = null;
        if (exportPdf) {
            try {
                const record = await renderLectureToPdf(lecture.render_document, {
                    templateId: preview.selection.template_id,
                    exportsDir: EXPORTS_DIR(),
                });
                await appendLectureExport(lecture.id, userId, record);
                lecture.exports.unshift(record);
                pdfExport = {
                    ...record,
                    download_url: `/api/exports/${encodeURIComponent(record.file)}`,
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
        res.status(500).json({
            error: err instanceof Error ? err.message : 'Unified pipeline failed.',
        });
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
        const record = await renderLectureToPdf(renderDoc, {
            templateId,
            exportsDir: EXPORTS_DIR(),
            skipCache,
        });
        if (lectureId) {
            await appendLectureExport(lectureId, req.user.id, record);
        }
        res.status(record.cached ? 200 : 201).json({
            ...record,
            download_url: `/api/exports/${encodeURIComponent(record.file)}`,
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
apiRouter.get('/exports', requireAuth, (req, res) => {
    const title = typeof req.query.title === 'string' ? req.query.title : undefined;
    const records = listExportsForLecture(EXPORTS_DIR(), title).map((r) => ({
        ...r,
        download_url: `/api/exports/${encodeURIComponent(r.file)}`,
    }));
    res.json({ exports: records });
});
apiRouter.get('/exports/:filename', requireAuth, (req, res) => {
    const filename = path.basename(String(req.params.filename));
    if (!filename.endsWith('.pdf')) {
        res.status(400).json({ error: 'Only PDF exports can be downloaded.' });
        return;
    }
    const filePath = path.join(EXPORTS_DIR(), filename);
    if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Export file not found.' });
        return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    fs.createReadStream(filePath).pipe(res);
});
//# sourceMappingURL=api.js.map