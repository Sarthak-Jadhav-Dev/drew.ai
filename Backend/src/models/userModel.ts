import mongoose, { Schema } from 'mongoose';

import type { ByokProviderId } from '../services/byok.js';

export type UserRole = 'user' | 'admin';

export interface UserAiSettings {
  provider: ByokProviderId;
  model: string;
  isCustomModel: boolean;
  encryptedApiKey: string;
  keyPreview: string;
  updated_at: string;
}

export interface PublicAiSettings {
  provider: ByokProviderId;
  model: string;
  isCustomModel: boolean;
  keyPreview: string;
  updated_at: string;
}

export type StorageMode = 'local' | 'database' | 'supabase';

export interface UserSupabaseConfig {
  projectUrl: string;
  bucket: string;
  folderPrefix?: string;
  isPublic?: boolean;
  encryptedApiKey: string;
  keyPreview: string;
}

export interface UserStorageSettings {
  mode: StorageMode;
  supabase?: UserSupabaseConfig | null;
  updated_at: string;
}

export interface PublicStorageSettings {
  mode: StorageMode;
  supabase: {
    projectUrl: string;
    bucket: string;
    folderPrefix: string;
    isPublic: boolean;
    keyPreview: string;
  } | null;
  updated_at: string;
}

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  aiSettings?: UserAiSettings | null;
  storageSettings?: UserStorageSettings | null;
  created_at: string;
  updated_at: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  has_server_key: boolean;
  ai_settings: PublicAiSettings | null;
  storage_settings: PublicStorageSettings;
  created_at: string;
}

export function toPublicStorageSettings(
  settings?: UserStorageSettings | null
): PublicStorageSettings {
  if (!settings) {
    return {
      mode: 'local',
      supabase: null,
      updated_at: new Date(0).toISOString(),
    };
  }
  return {
    mode: settings.mode,
    supabase: settings.supabase
      ? {
          projectUrl: settings.supabase.projectUrl,
          bucket: settings.supabase.bucket,
          folderPrefix: settings.supabase.folderPrefix ?? '',
          isPublic: Boolean(settings.supabase.isPublic),
          keyPreview: settings.supabase.keyPreview,
        }
      : null,
    updated_at: settings.updated_at,
  };
}

export function toPublicAiSettings(settings?: UserAiSettings | null): PublicAiSettings | null {
  if (!settings) return null;
  return {
    provider: settings.provider,
    model: settings.model,
    isCustomModel: settings.isCustomModel,
    keyPreview: settings.keyPreview,
    updated_at: settings.updated_at,
  };
}

export function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    has_server_key: Boolean(user.aiSettings?.encryptedApiKey),
    ai_settings: toPublicAiSettings(user.aiSettings),
    storage_settings: toPublicStorageSettings(user.storageSettings),
    created_at: user.created_at,
  };
}

const UserDocSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    aiSettings: { type: Schema.Types.Mixed, default: null },
    storageSettings: { type: Schema.Types.Mixed, default: null },
    created_at: { type: String, required: true },
    updated_at: { type: String, required: true },
  },
  { versionKey: false }
);

export const UserModel =
  mongoose.models.User || mongoose.model('User', UserDocSchema);
