import mongoose from 'mongoose';
import type { ExportRecord } from '../modules/renderer/types.js';
export interface StoredPdfAsset {
    file: string;
    userId: string;
    lecture_slug: string;
    version: number;
    template_id: string;
    source_render_doc_hash: string;
    content_type: string;
    size_bytes: number;
    data_base64: string;
    record: ExportRecord;
    created_at: string;
}
export declare const PdfAssetModel: mongoose.Model<any, {}, {}, {}, any, any>;
