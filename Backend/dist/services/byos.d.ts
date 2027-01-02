import type { UserStorageSettings, UserSupabaseConfig } from '../models/userModel.js';
import { type ExportRecord, type TemplateId } from '../modules/renderer/index.js';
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
export declare function normalizeSupabaseUrl(url: string): string;
export declare function normalizeFolderPrefix(prefix?: string): string;
export declare function buildSupabaseObjectPath(filename: string, folderPrefix?: string): string;
export declare function encodeStoragePath(objectPath: string): string;
export declare function buildSupabasePublicUrl(projectUrl: string, bucket: string, objectPath: string): string;
/**
 * Test-first Supabase Storage verification:
 * uploads a tiny temporary probe file and immediately deletes it so we confirm
 * URL validity, API key auth, bucket existence, and write/delete permissions.
 */
export declare function testSupabaseStorage(input: SupabaseConnectionInput): Promise<SupabaseTestResult>;
export declare function uploadPdfToSupabase(params: {
    config: UserSupabaseConfig;
    filename: string;
    pdfBuffer: Buffer;
}): Promise<{
    objectPath: string;
    publicUrl?: string;
}>;
export declare function downloadPdfFromSupabase(params: {
    config: UserSupabaseConfig;
    objectPath: string;
}): Promise<Buffer | null>;
/**
 * Render & persist a lecture PDF according to the user's configured storage backend:
 *   - 'local'    -> filesystem `exports/` directory (default)
 *   - 'database' -> MongoDB `PdfAsset` collection (in-memory fallback when no DB)
 *   - 'supabase' -> user's Supabase Storage bucket (encrypted credentials)
 */
export declare function persistExportForUser(params: {
    userId: string;
    storageSettings?: UserStorageSettings | null;
    renderDocument: unknown;
    templateId?: TemplateId;
    exportsDir: string;
    skipCache?: boolean;
}): Promise<ExportRecord>;
