/** Erro com mensagem pronta para o usuário (pt-BR) e status HTTP. */
export class AppError extends Error {
  constructor(
    readonly code: string,
    readonly userMessage: string,
    readonly status = 400,
  ) {
    super(`${code}: ${userMessage}`);
    this.name = 'AppError';
  }
}
