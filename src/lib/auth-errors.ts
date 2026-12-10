import type { AuthError } from '@supabase/supabase-js';

/** Mensagens do Supabase Auth em português. */
export function authErrorMessage(error: AuthError): string {
  switch (error.code) {
    case 'invalid_credentials':
      return 'E-mail ou senha incorretos.';
    case 'email_not_confirmed':
      return 'Confirme seu e-mail pelo link que enviamos antes de entrar.';
    case 'user_already_exists':
    case 'email_exists':
      return 'Já existe uma conta com esse e-mail. Tente entrar.';
    case 'weak_password':
      return 'Senha fraca. Use pelo menos 8 caracteres, misturando letras e números.';
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return 'Muitas tentativas. Espere um pouco e tente de novo.';
    case 'validation_failed':
      return 'Confira o e-mail digitado.';
    default:
      return error.status === 0 || !error.status
        ? 'Sem conexão. Verifique a internet e tente de novo.'
        : 'Não foi possível continuar agora. Tente de novo.';
  }
}
