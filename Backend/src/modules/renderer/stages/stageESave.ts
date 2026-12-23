import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { slugify } from '../../note-taker/utils.js';
import type { ExportRecord, LayoutQAReport, RenderDocument, TemplateId } from '../types.js';

/**
 * Deterministic canonical JSON stringify so key order never affects hash caching.
 */
function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(obj[k])}`).join(',')}}`;
}

export function computeRenderDocHash(document: RenderDocument, templateId: TemplateId): string {
  const digest = crypto
    .createHash('sha256')
    .update(`${templateId}::${canonicalize(document)}`)
    .digest('hex');
  return `sha256:${digest}`;
}

export function findCachedExport(
  exportsDir: string,
  lectureSlug: string,
  sourceHash: string,
  templateId: TemplateId
): ExportRecord | null {
  if (!fs.existsSync(exportsDir)) return null;
  const metaFiles = fs
    .readdirSync(exportsDir)
    .filter((f) => f.startsWith(`${lectureSlug}_v`) && f.endsWith('.meta.json'))
    .sort()
    .reverse();

  for (const metaFile of metaFiles) {
    try {
      const fullMetaPath = path.join(exportsDir, metaFile);
      const record = JSON.parse(fs.readFileSync(fullMetaPath, 'utf-8')) as ExportRecord;
      if (
        record.source_render_doc_hash === sourceHash &&
        record.template_id === templateId &&
        fs.existsSync(record.file_path)
      ) {
        return { ...record, cached: true };
      }
    } catch {
      continue;
    }
  }
  return null;
}

export function getNextVersion(exportsDir: string, lectureSlug: string): number {
  if (!fs.existsSync(exportsDir)) return 1;
  const re = new RegExp(`^${lectureSlug}_v(\\d+)\\.pdf$`);
  let maxVersion = 0;
  for (const name of fs.readdirSync(exportsDir)) {
    const match = re.exec(name);
    if (match?.[1]) {
      maxVersion = Math.max(maxVersion, Number(match[1]));
    }
  }
  return maxVersion + 1;
}

/**
 * Stage E — Save / Versioned Export.
 * Atomic write-to-temp-then-rename guarantees zero partial/corrupt PDFs on failure
 * and never silently overwrites a prior version.
 */
export function runStageESaveVersionedExport(params: {
  exportsDir: string;
  title: string;
  templateId: TemplateId;
  heuristicTemplateId: TemplateId;
  sourceHash: string;
  pdfBuffer: Buffer;
  qaReport: LayoutQAReport;
}): ExportRecord {
  const exportsDir = path.resolve(params.exportsDir);
  fs.mkdirSync(exportsDir, { recursive: true });

  const lectureSlug = slugify(params.title);
  const version = getNextVersion(exportsDir, lectureSlug);
  const file = `${lectureSlug}_v${version}.pdf`;
  const metaFile = `${lectureSlug}_v${version}.meta.json`;
  const filePath = path.join(exportsDir, file);
  const metaPath = path.join(exportsDir, metaFile);

  const tmpSuffix = `${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const tmpPdfPath = path.join(exportsDir, `.tmp-${tmpSuffix}.pdf`);
  const tmpMetaPath = path.join(exportsDir, `.tmp-${tmpSuffix}.meta.json`);

  const record: ExportRecord = {
    lecture_slug: lectureSlug,
    version,
    file,
    file_path: filePath,
    meta_file: metaFile,
    template_id: params.templateId,
    heuristic_template_id: params.heuristicTemplateId,
    source_render_doc_hash: params.sourceHash,
    size_bytes: params.pdfBuffer.byteLength,
    page_count_rendered: params.qaReport.page_count_rendered,
    exported_at: new Date().toISOString(),
    cached: false,
    qa_report: params.qaReport,
  };

  try {
    fs.writeFileSync(tmpPdfPath, params.pdfBuffer);
    fs.writeFileSync(tmpMetaPath, JSON.stringify(record, null, 2) + '\n', 'utf-8');
    fs.renameSync(tmpPdfPath, filePath);
    fs.renameSync(tmpMetaPath, metaPath);
    return record;
  } catch (err) {
    // Cleanup temp artifacts so zero partial files linger
    for (const p of [tmpPdfPath, tmpMetaPath]) {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // ignore cleanup error
      }
    }
    throw err;
  }
}

export function listExportsForLecture(exportsDir: string, title?: string): ExportRecord[] {
  const dir = path.resolve(exportsDir);
  if (!fs.existsSync(dir)) return [];
  const prefix = title ? `${slugify(title)}_v` : null;

  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.meta.json') && (!prefix || f.startsWith(prefix)))
    .map((f) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8')) as ExportRecord;
      } catch {
        return null;
      }
    })
    .filter((r): r is ExportRecord => r !== null)
    .sort((a, b) => b.exported_at.localeCompare(a.exported_at));
}
