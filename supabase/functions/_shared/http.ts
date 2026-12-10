import { AppError } from './errors.ts';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

/** Trata CORS, método e erros; o handler devolve o corpo JSON de sucesso. */
export function handler(fn: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') return json({ error: 'method_not_allowed', message: 'Use POST.' }, 405);
    try {
      return await fn(req);
    } catch (err) {
      if (err instanceof AppError) {
        return json({ error: err.code, message: err.userMessage }, err.status);
      }
      console.error(err);
      return json({ error: 'internal', message: 'Algo deu errado do nosso lado. Tente de novo.' }, 500);
    }
  };
}

export async function readJson<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new AppError('bad_request', 'Corpo da requisição inválido.', 400);
  }
}
