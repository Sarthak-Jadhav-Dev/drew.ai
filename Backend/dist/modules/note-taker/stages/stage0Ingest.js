const DEFAULT_WORDS_PER_SECOND = 2.4; // ~144 wpm typical lecture cadence
/**
 * Stage 0 — Ingest.
 * Normalizes raw caption chunks into sentence-level units with reliable start/end timestamps.
 * Degrades gracefully when timestamps are missing or noisy by interpolating synthetically
 * and flagging `timestamp_confidence: 'low'`.
 */
export function runStage0Ingest(input) {
    const warnings = [];
    let timestampConfidence = 'high';
    const nonEmptySegments = input.transcript
        .map((seg) => ({
        ...seg,
        text: seg.text.replace(/\s+/g, ' ').trim(),
    }))
        .filter((seg) => seg.text.length > 0);
    if (nonEmptySegments.length === 0) {
        throw new Error('Transcript contains no non-empty text segments.');
    }
    // Validate timestamps and interpolate missing/non-monotonic entries
    let missingCount = 0;
    let nonMonotonicCount = 0;
    let cursor = 0;
    const normalizedChunks = nonEmptySegments.map((seg) => {
        const wordCount = seg.text.split(/\s+/).filter(Boolean).length;
        const estDuration = Math.max(0.8, wordCount / DEFAULT_WORDS_PER_SECOND);
        let start = seg.start;
        let duration = seg.duration;
        if (typeof start !== 'number' || !Number.isFinite(start) || start < 0) {
            missingCount += 1;
            start = cursor;
        }
        else if (start < cursor - 0.5) {
            nonMonotonicCount += 1;
            start = cursor;
        }
        if (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0) {
            if (seg.duration === undefined)
                missingCount += 1;
            duration = estDuration;
        }
        const end = start + duration;
        cursor = Math.max(cursor, start + Math.min(duration, estDuration * 2.5));
        return { text: seg.text, start_ts: Number(start.toFixed(3)), end_ts: Number(end.toFixed(3)) };
    });
    if (missingCount > 0) {
        timestampConfidence = 'low';
        warnings.push(`Interpolated synthetic timestamps for ${missingCount} missing/invalid caption field(s).`);
    }
    if (nonMonotonicCount > 0) {
        timestampConfidence = 'low';
        warnings.push(`Corrected ${nonMonotonicCount} non-monotonic caption timestamp(s).`);
    }
    // Re-segment caption chunks into sentence-level units using punctuation & pause heuristics
    const sentences = [];
    let bufferParts = [];
    let bufferStart = normalizedChunks[0].start_ts;
    let bufferEnd = normalizedChunks[0].end_ts;
    const flushSentence = (textOverride, startOverride, endOverride) => {
        const text = (textOverride ?? bufferParts.join(' ')).replace(/\s+/g, ' ').trim();
        if (!text)
            return;
        sentences.push({
            index: sentences.length,
            text,
            start_ts: Number((startOverride ?? bufferStart).toFixed(3)),
            end_ts: Number(Math.max(startOverride ?? bufferStart, endOverride ?? bufferEnd).toFixed(3)),
        });
        bufferParts = [];
    };
    for (let i = 0; i < normalizedChunks.length; i++) {
        const chunk = normalizedChunks[i];
        const nextChunk = normalizedChunks[i + 1];
        // Split chunk if it already holds multiple complete sentences
        const parts = chunk.text.split(/(?<=[.?!])\s+/).filter(Boolean);
        const totalWords = Math.max(1, chunk.text.split(/\s+/).length);
        const chunkDur = Math.max(0.2, chunk.end_ts - chunk.start_ts);
        let localCursor = chunk.start_ts;
        for (let p = 0; p < parts.length; p++) {
            const part = parts[p];
            const partWords = Math.max(1, part.split(/\s+/).length);
            const partDur = chunkDur * (partWords / totalWords);
            const partStart = localCursor;
            const partEnd = p === parts.length - 1 ? chunk.end_ts : localCursor + partDur;
            localCursor = partEnd;
            if (bufferParts.length === 0) {
                bufferStart = partStart;
            }
            bufferParts.push(part);
            bufferEnd = partEnd;
            const endsSentence = /[.?!]["')\]]*$/.test(part);
            const pauseToNext = p === parts.length - 1 && nextChunk ? nextChunk.start_ts - chunk.end_ts : 0;
            const tooLongWithoutPunctuation = bufferParts.join(' ').split(/\s+/).length >= 34;
            if (endsSentence || pauseToNext >= 1.8 || tooLongWithoutPunctuation) {
                flushSentence();
            }
        }
    }
    flushSentence();
    const durationSeconds = sentences.length > 0 ? sentences[sentences.length - 1].end_ts : 0;
    return {
        video_id: input.video_id,
        title: input.title,
        course: input.course,
        date: input.date,
        sentences,
        duration_seconds: Number(durationSeconds.toFixed(3)),
        timestamp_confidence: timestampConfidence,
        timestamp_warnings: warnings,
    };
}
//# sourceMappingURL=stage0Ingest.js.map