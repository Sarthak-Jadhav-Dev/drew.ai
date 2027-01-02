import crypto from 'node:crypto';
import {
  findCachedDbPdfAsset,
  getNextDbPdfVersion,
  savePdfAsset,
} from '../db.js';
import type { StorageMode, UserStorageSettings, UserSupabaseConfig } from '../models/userModel.js';
import {
  renderLectureToPdf,
  renderLectureToPdfBuffer,
  type ExportRecord,
  type TemplateId,
} from '../modules/renderer/index.js';
import { decryptApiKey } from './byok.js';

export interface SupabaseConnectionInput {
  projectUrl: string;
  apiKey: string;
  bucket: string;
  folderPrefix?: string;
  isPublic?: boolean;
}

export interface SupabaseTestResult {
  ok: boolean;
  projectUrl: string;
  bucket: string;
  latency_ms: number;
  status_code?: number;
  error?: string;
}

export function normalizeSupabaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function normalizeFolderPrefix(prefix?: string): string {
  const cleaned = (prefix ?? '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/\.\./g, '')
    .replace(/\/{2,}/g, '/')
    .replace(/^\/+|\/+$/g, '');
  return cleaned;
}

export function buildSupabaseObjectPath(filename: string, folderPrefix?: string): string {
  const safeFile = filename.replace(/^\/+/, '').replace(/\.\./g, '');
  const prefix = normalizeFolderPrefix(folderPrefix);
  return prefix ? `${prefix}/${safeFile}` : safeFile;
}

export function encodeStoragePath(objectPath: string): string {
  return objectPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

export function buildSupabasePublicUrl(
  projectUrl: string,
  bucket: string,
  objectPath: string
): string {
  const base = normalizeSupabaseUrl(projectUrl);
  return `${base}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodeStoragePath(objectPath)}`;
}

function supabaseHeaders(apiKey: string, extra?: Record<string, string>): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey.trim()}`,
    apikey: apiKey.trim(),
    ...(extra ?? {}),
  };
}

/**
 * Test-first Supabase Storage verification:
 * uploads a tiny temporary probe file and immediately deletes it so we confirm
 * URL validity, API key auth, bucket existence, and write/delete permissions.
 */
export async function testSupabaseStorage(
  input: SupabaseConnectionInput
): Promise<SupabaseTestResult> {
  const projectUrl = normalizeSupabaseUrl(input.projectUrl);
  const bucket = input.bucket.trim();
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  const probeName = `.drew-probe-${crypto.randomBytes(4).toString('hex')}.txt`;
  const probePath = buildSupabaseObjectPath(probeName, input.folderPrefix);
  const objectUrl = `${projectUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeStoragePath(probePath)}`;

  try {
    const uploadRes = await fetch(objectUrl, {
      method: 'POST',
      headers: supabaseHeaders(input.apiKey, {
        'Content-Type': 'text/plain',
        'x-upsert': 'true',
      }),
      body: 'drew.ai storage connectivity probe',
      signal: controller.signal,
    });

    const latency_ms = Date.now() - started;

    if (!uploadRes.ok) {
      const text = await uploadRes.text().catch(() => '');
      let hint = text.slice(0, 220);
      try {
        const parsed = JSON.parse(text) as { message?: string; error?: string };
        hint = parsed.message || parsed.error || hint;
      } catch {
        // keep snippet
      }
      return {
        ok: false,
        projectUrl,
        bucket,
        latency_ms,
        status_code: uploadRes.status,
        error:
          uploadRes.status === 401 || uploadRes.status === 403
            ? `Permission denied (${uploadRes.status}). Verify your Service Role key or bucket RLS policies: ${hint}`
            : uploadRes.status === 404
              ? `Bucket "${bucket}" not found at ${projectUrl}: ${hint}`
              : `Supabase Storage returned HTTP ${uploadRes.status}: ${hint}`,
      };
    }

    // Best-effort cleanup of probe object (don't fail verification if DELETE policy is restricted)
    fetch(objectUrl, {
      method: 'DELETE',
      headers: supabaseHeaders(input.apiKey),
    }).catch(() => {});

    return {
      ok: true,
      projectUrl,
      bucket,
      latency_ms,
      status_code: uploadRes.status,
    };
  } catch (err) {
    return {
      ok: false,
      projectUrl,
      bucket,
      latency_ms: Date.now() - started,
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'Connection timed out after 15 seconds.'
          : err instanceof Error
            ? err.message
            : 'Could not reach Supabase Storage API.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function uploadPdfToSupabase(params: {
  config: UserSupabaseConfig;
  filename: string;
  pdfBuffer: Buffer;
}): Promise<{ objectPath: string; publicUrl?: string }> {
  const apiKey = decryptApiKey(params.config.encryptedApiKey);
  const projectUrl = normalizeSupabaseUrl(params.config.projectUrl);
  const bucket = params.config.bucket.trim();
  const objectPath = buildSupabaseObjectPath(params.filename, params.config.folderPrefix);
  const uploadUrl = `${projectUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeStoragePath(objectPath)}`;

  const res = await fetch(uploadUrl, {
    method: 'POST',
    headers: supabaseHeaders(apiKey, {
      'Content-Type': 'application/pdf',
      'x-upsert': 'true',
    }),
    body: new Uint8Array(params.pdfBuffer),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Supabase PDF upload failed (${res.status}): ${text.slice(0, 220)}`);
  }

  return {
    objectPath,
    publicUrl: params.config.isPublic
      ? buildSupabasePublicUrl(projectUrl, bucket, objectPath)
      : undefined,
  };
}

export async function downloadPdfFromSupabase(params: {
  config: UserSupabaseConfig;
  objectPath: string;
}): Promise<Buffer | null> {
  const apiKey = decryptApiKey(params.config.encryptedApiKey);
  const projectUrl = normalizeSupabaseUrl(params.config.projectUrl);
  const bucket = params.config.bucket.trim();
  const url = `${projectUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeStoragePath(params.objectPath)}`;

  const res = await fetch(url, {
    method: 'GET',
    headers: supabaseHeaders(apiKey),
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Supabase PDF download failed (${res.status}).`);
  }
  const arr = await res.arrayBuffer();
  return Buffer.from(arr);
}

/**
 * Render & persist a lecture PDF according to the user's configured storage backend:
 *   - 'local'    -> filesystem `exports/` directory (default)
 *   - 'database' -> MongoDB `PdfAsset` collection (in-memory fallback when no DB)
 *   - 'supabase' -> user's Supabase Storage bucket (encrypted credentials)
 */
export async function persistExportForUser(params: {
  userId: string;
  storageSettings?: UserStorageSettings | null;
  renderDocument: unknown;
  templateId?: TemplateId;
  exportsDir: string;
  skipCache?: boolean;
}): Promise<ExportRecord> {
  const mode: StorageMode = params.storageSettings?.mode ?? 'local';

  // 1. Local server filesystem storage (existing atomic versioned export)
  if (mode === 'local') {
    const record = await renderLectureToPdf(params.renderDocument, {
      templateId: params.templateId,
      exportsDir: params.exportsDir,
      skipCache: params.skipCache,
    });
    return { ...record, storage_mode: 'local' };
  }

  // 2. Database storage (MongoDB PdfAsset buffer — zero Render disk usage)
  if (mode === 'database') {
    const rendered = await renderLectureToPdfBuffer(params.renderDocument, {
      templateId: params.templateId,
    });

    if (!params.skipCache) {
      const cached = await findCachedDbPdfAsset(
        params.userId,
        rendered.lectureSlug,
        rendered.sourceHash,
        rendered.selection.template_id
      );
      if (cached) {
        return { ...cached.record, cached: true, storage_mode: 'database' };
      }
    }

    const version = await getNextDbPdfVersion(params.userId, rendered.lectureSlug);
    const file = `${rendered.lectureSlug}_v${version}.pdf`;
    const record: ExportRecord = {
      lecture_slug: rendered.lectureSlug,
      version,
      file,
      file_path: `mongodb://pdfassets/${file}`,
      meta_file: `${rendered.lectureSlug}_v${version}.meta.json`,
      template_id: rendered.selection.template_id,
      heuristic_template_id: rendered.selection.heuristic_template_id,
      source_render_doc_hash: rendered.sourceHash,
      size_bytes: rendered.pdfBuffer.byteLength,
      page_count_rendered: rendered.qaReport.page_count_rendered,
      exported_at: new Date().toISOString(),
      cached: false,
      storage_mode: 'database',
      storage_path: file,
      qa_report: rendered.qaReport,
    };

    await savePdfAsset({
      file,
      userId: params.userId,
      lecture_slug: rendered.lectureSlug,
      version,
      template_id: record.template_id,
      source_render_doc_hash: rendered.sourceHash,
      content_type: 'application/pdf',
      size_bytes: rendered.pdfBuffer.byteLength,
      data_base64: rendered.pdfBuffer.toString('base64'),
      record,
      created_at: record.exported_at,
    });

    return record;
  }

  // 3. Bring Your Own Storage: Supabase Storage
  const sbConfig = params.storageSettings?.supabase;
  if (!sbConfig?.encryptedApiKey || !sbConfig.projectUrl || !sbConfig.bucket) {
    throw new Error(
      'Supabase Storage is selected, but credentials are missing. Configure your Supabase URL, bucket, and API key in Storage Settings.'
    );
  }

  const rendered = await renderLectureToPdfBuffer(params.renderDocument, {
    templateId: params.templateId,
  });
  const shortHash = crypto
    .createHash('sha256')
    .update(rendered.sourceHash)
    .digest('hex')
    .slice(0, 6);
  const file = `${rendered.lectureSlug}_${rendered.selection.template_id}_${shortHash}.pdf`;

  const uploaded = await uploadPdfToSupabase({
    config: sbConfig,
    filename: file,
    pdfBuffer: rendered.pdfBuffer,
  });

  const record: ExportRecord = {
    lecture_slug: rendered.lectureSlug,
    version: 1,
    file,
    file_path: `supabase://${sbConfig.bucket}/${uploaded.objectPath}`,
    meta_file: `${rendered.lectureSlug}_${shortHash}.meta.json`,
    template_id: rendered.selection.template_id,
    heuristic_template_id: rendered.selection.heuristic_template_id,
    source_render_doc_hash: rendered.sourceHash,
    size_bytes: rendered.pdfBuffer.byteLength,
    page_count_rendered: rendered.qaReport.page_count_rendered,
    exported_at: new Date().toISOString(),
    cached: false,
    storage_mode: 'supabase',
    storage_path: uploaded.objectPath,
    storage_url: uploaded.publicUrl,
    qa_report: rendered.qaReport,
  };

  return record;
}
