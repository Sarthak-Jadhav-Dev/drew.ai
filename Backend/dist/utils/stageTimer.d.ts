export declare function track<T>(stageName: string, fn: () => T | Promise<T>, meta?: Record<string, string | number>): Promise<T>;
export declare function summary(): void;
