import mongoose, { Schema } from 'mongoose';
export function toPublicStorageSettings(settings) {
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
export function toPublicAiSettings(settings) {
    if (!settings)
        return null;
    return {
        provider: settings.provider,
        model: settings.model,
        isCustomModel: settings.isCustomModel,
        keyPreview: settings.keyPreview,
        updated_at: settings.updated_at,
    };
}
export function toPublicUser(user) {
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
const UserDocSchema = new Schema({
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    aiSettings: { type: Schema.Types.Mixed, default: null },
    storageSettings: { type: Schema.Types.Mixed, default: null },
    created_at: { type: String, required: true },
    updated_at: { type: String, required: true },
}, { versionKey: false });
export const UserModel = mongoose.models.User || mongoose.model('User', UserDocSchema);
//# sourceMappingURL=userModel.js.map