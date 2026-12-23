import type { NextFunction, Request, Response } from 'express';
import type { PublicUser, UserRole } from '../models/userModel.js';
export interface AuthTokenPayload {
    sub: string;
    email: string;
    role: UserRole;
}
export interface AuthenticatedRequest extends Request {
    user?: PublicUser;
}
export declare function signAuthToken(user: {
    id: string;
    email: string;
    role: UserRole;
}): string;
export declare function verifyAuthToken(token: string): AuthTokenPayload;
export declare function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void>;
