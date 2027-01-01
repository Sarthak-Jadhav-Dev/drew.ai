import { type LLMProvider } from '../modules/note-taker/llmProvider.js';
export type ByokProviderId = 'openrouter' | 'gemini' | 'openai';
export interface ByokModelOption {
    id: string;
    label: string;
    note?: string;
}
export interface ByokProviderPreset {
    id: ByokProviderId;
    name: string;
    baseUrl: string;
    keyPrefixHint: string;
    docsUrl: string;
    models: ByokModelOption[];
}
export declare const BYOK_PROVIDERS: ByokProviderPreset[];
export declare function getProviderPreset(providerId: ByokProviderId): ByokProviderPreset;
export declare function isPresetModel(providerId: ByokProviderId, modelId: string): boolean;
export declare function encryptApiKey(plainKey: string): string;
export declare function decryptApiKey(payload: string): string;
export declare function maskApiKey(raw: string): string;
export interface ByokTestResult {
    ok: boolean;
    provider: ByokProviderId;
    model: string;
    latency_ms: number;
    status_code?: number;
    error?: string;
}
export declare function testByokConnection(params: {
    provider: ByokProviderId;
    apiKey: string;
    model: string;
}): Promise<ByokTestResult>;
export declare function buildProviderFromByok(params: {
    provider: ByokProviderId;
    apiKey: string;
    model: string;
    maxLlmCalls: number;
    strictCheckpoint?: boolean;
}): LLMProvider;
