import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LectureInput } from '../modules/note-taker/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface TranscriptPipelineOutput {
  video_id: string;
  source: 'youtube_captions' | 'faster_whisper_local';
  language: string;
  duration_seconds: number;
  segments: Array<{
    start: number;
    end: number;
    text: string;
  }>;
}

/**
 * Bridge Backend -> Python Transcript-Pipeline (Transcript-PRD).
 * Spawns main.py with `--output -` and parses the standardized JSON from stdout.
 */
export async function fetchTranscriptViaPython(
  youtubeUrl: string,
  options: { model?: string; forceFallback?: boolean } = {}
): Promise<TranscriptPipelineOutput> {
  const pythonBin = process.env.PYTHON_BIN?.trim() || 'python';
  const pipelineDir = path.resolve(
    process.env.TRANSCRIPT_PIPELINE_DIR?.trim() || path.resolve(__dirname, '../../../Transcript-Pipeline')
  );
  const mainScript = path.join(pipelineDir, 'main.py');

  const args = [mainScript, youtubeUrl, '--output', '-'];
  if (options.model) {
    args.push('--model', options.model);
  }
  if (options.forceFallback) {
    args.push('--force-fallback');
  }

  return new Promise<TranscriptPipelineOutput>((resolve, reject) => {
    const child = spawn(pythonBin, args, {
      cwd: pipelineDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf-8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf-8');
    });

    child.on('error', (err) => {
      reject(new Error(`Failed to launch Python Transcript-Pipeline (${pythonBin}): ${err.message}`));
    });

    child.on('close', (code) => {
      if (code !== 0) {
        reject(
          new Error(
            stderr.trim() || `Transcript-Pipeline exited with code ${code}.`
          )
        );
        return;
      }

      try {
        const parsed = JSON.parse(stdout) as TranscriptPipelineOutput;
        resolve(parsed);
      } catch (err) {
        reject(
          new Error(`Failed to parse Transcript-Pipeline JSON output: ${String(err)}. Raw: ${stdout.slice(0, 300)}`)
        );
      }
    });
  });
}

export interface CaptionCheckResult {
  has_captions: boolean;
  video_id: string;
  language?: string;
  segment_count?: number;
  duration_seconds?: number;
  reason?: string;
}

/**
 * Fast caption-availability probe (zero audio download, zero Whisper ASR).
 */
export async function checkCaptionsViaPython(youtubeUrl: string): Promise<CaptionCheckResult> {
  const pythonBin = process.env.PYTHON_BIN?.trim() || 'python';
  const pipelineDir = path.resolve(
    process.env.TRANSCRIPT_PIPELINE_DIR?.trim() || path.resolve(__dirname, '../../../Transcript-Pipeline')
  );
  const mainScript = path.join(pipelineDir, 'main.py');

  return new Promise<CaptionCheckResult>((resolve, reject) => {
    const child = spawn(pythonBin, [mainScript, youtubeUrl, '--check-captions-only'], {
      cwd: pipelineDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf-8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf-8');
    });

    child.on('error', (err) => {
      reject(new Error(`Failed to launch Python caption check (${pythonBin}): ${err.message}`));
    });

    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(stderr.trim() || `Caption check exited with code ${code}.`));
        return;
      }
      try {
        resolve(JSON.parse(stdout) as CaptionCheckResult);
      } catch (err) {
        reject(new Error(`Failed to parse caption check output: ${String(err)}`));
      }
    });
  });
}

/**
 * Convert Transcript-PRD output schema (`start`, `end`, `text`)
 * to Module 1 input contract (`start`, `duration`, `text`).
 */
export function normalizeToLectureInput(
  transcript: TranscriptPipelineOutput,
  title?: string,
  course?: string
): LectureInput {
  return {
    video_id: transcript.video_id,
    title: title?.trim() || `Lecture (${transcript.video_id})`,
    course: course?.trim() || 'General Lecture',
    date: new Date().toISOString().slice(0, 10),
    transcript: transcript.segments.map((seg) => ({
      start: seg.start,
      duration: Math.max(0.1, Number((seg.end - seg.start).toFixed(3))),
      text: seg.text,
    })),
  };
}
