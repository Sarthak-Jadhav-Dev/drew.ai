import mongoose from 'mongoose';
export type UserRole = 'user' | 'admin';
export interface StoredUser {
    id: string;
    name: string;
    email: string;
    passwordHash: string;
    role: UserRole;
    created_at: string;
    updated_at: string;
}
export interface PublicUser {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    created_at: string;
}
export declare function toPublicUser(user: StoredUser): PublicUser;
export declare const UserModel: mongoose.Model<any, {}, {}, {}, any, any>;
