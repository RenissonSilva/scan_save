import { Link } from 'expo-router';
import { useRef, useState } from 'react';
import { type TextInputInstance, View } from 'react-native';
import { AuthScreen, Field, FormError, PasswordField } from '@/components/AuthForm';
import { Button } from '@/components/Buttons';
import { Txt } from '@/components/Txt';
import { authErrorMessage } from '@/lib/auth-errors';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/theme';

export default function SignUpScreen() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const passwordConfirmRef = useRef<TextInputInstance>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmSent, setConfirmSent] = useState(false);

  const signUp = async () => {
    setError(null);
    if (password.length < 8) {
      setError('A senha precisa ter pelo menos 8 caracteres.');
      return;
    }
    if (password !== passwordConfirm) {
      setError('As senhas não coincidem.');
      return;
    }
    setLoading(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { name: name.trim() } },
    });
    setLoading(false);
    if (error) setError(authErrorMessage(error));
    // Sem sessão = o projeto exige confirmar o e-mail antes de entrar.
    else if (!data.session) setConfirmSent(true);
  };

  if (confirmSent) {
    return (
      <AuthScreen title="Confirme seu e-mail" subtitle={`Enviamos um link para ${email.trim()}. Toque nele para confirmar (se o navegador mostrar uma página de erro, tudo bem: a conta já fica confirmada) e depois volte aqui e entre.`}>
        <View style={{ padding: 14, borderRadius: radius.lg, backgroundColor: colors.limeSoft }}>
          <Txt size={14} lh={20} color={colors.mutedStrong}>
            Não chegou? Confira a caixa de spam.
          </Txt>
        </View>
        <Link href="/entrar" replace asChild>
          <Button label="Ir para o login" variant="light" />
        </Link>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen title="Crie sua conta" subtitle="Escaneie o cupom do mercado e veja quanto daria para economizar online.">
      <Field label="Nome" value={name} onChangeText={setName} autoComplete="name" textContentType="name" />
      <Field
        label="E-mail"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        placeholder="voce@email.com"
      />
      <PasswordField
        label="Senha (mínimo 8 caracteres)"
        value={password}
        onChangeText={setPassword}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordConfirmRef.current?.focus()}
      />
      <PasswordField
        ref={passwordConfirmRef}
        label="Confirme a senha"
        value={passwordConfirm}
        onChangeText={setPasswordConfirm}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={signUp}
      />
      <FormError message={error} />
      <Button label="Criar conta" onPress={signUp} loading={loading} disabled={!email || !password || !passwordConfirm} />
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, paddingTop: 4 }}>
        <Txt size={14} color={colors.muted}>
          Já tem conta?
        </Txt>
        <Link href="/entrar" replace>
          <Txt size={14} weight="semibold" color={colors.green}>
            Entrar
          </Txt>
        </Link>
      </View>
    </AuthScreen>
  );
}
