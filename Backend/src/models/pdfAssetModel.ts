import mongoose, { Schema } from 'mongoose';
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

const PdfAssetSchema = new Schema(
  {
    file: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    lecture_slug: { type: String, required: true, index: true },
    version: { type: Number, required: true },
    template_id: { type: String, required: true },
    source_render_doc_hash: { type: String, required: true, index: true },
    content_type: { type: String, default: 'application/pdf' },
    size_bytes: { type: Number, required: true },
    data_base64: { type: String, required: true },
    record: { type: Schema.Types.Mixed, required: true },
    created_at: { type: String, required: true },
  },
  { minimize: false, versionKey: false }
);

PdfAssetSchema.index({ userId: 1, file: 1 }, { unique: true });

export const PdfAssetModel =
  mongoose.models.PdfAsset || mongoose.model('PdfAsset', PdfAssetSchema);
