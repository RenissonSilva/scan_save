import { Link } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AuthScreen, Field, FormError } from '@/components/AuthForm';
import { Button } from '@/components/Buttons';
import { Txt } from '@/components/Txt';
import { authErrorMessage } from '@/lib/auth-errors';
import { supabase } from '@/lib/supabase';
import { colors } from '@/theme';

export default function SignInScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signIn = async () => {
    setError(null);
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setLoading(false);
    if (error) setError(authErrorMessage(error));
    // Com sucesso, o guard do layout leva para o Início.
  };

  return (
    <AuthScreen title="Entre para guardar suas notas" subtitle="Seu histórico de compras e economia fica salvo na sua conta.">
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
      <Field
        label="Senha"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={signIn}
      />
      <FormError message={error} />
      <Button label="Entrar" onPress={signIn} loading={loading} disabled={!email || !password} />
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, paddingTop: 4 }}>
        <Txt size={14} color={colors.muted}>
          Ainda não tem conta?
        </Txt>
        <Link href="/criar-conta" replace>
          <Txt size={14} weight="semibold" color={colors.green}>
            Criar conta
          </Txt>
        </Link>
      </View>
    </AuthScreen>
  );
}
