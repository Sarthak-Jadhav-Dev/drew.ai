import mongoose from 'mongoose';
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
export interface StoredUser {
    id: string;
    name: string;
    email: string;
    passwordHash: string;
    role: UserRole;
    aiSettings?: UserAiSettings | null;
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
    created_at: string;
}
export declare function toPublicAiSettings(settings?: UserAiSettings | null): PublicAiSettings | null;
export declare function toPublicUser(user: StoredUser): PublicUser;
export declare const UserModel: mongoose.Model<any, {}, {}, {}, any, any>;
