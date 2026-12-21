import type { ModelRequest } from '../src/context/client';
import type { Meta } from '../src/context/contracts';

export const endpoint: 'https://api.deepseek.com/chat/completions';
export class Failure extends Error { status: number }
export function infer(
  config: { url: typeof endpoint; model: string; key: string },
  data: ModelRequest,
  signal: AbortSignal,
): Promise<{ result: unknown; meta: Meta }>;
