import { LogOut, User } from 'lucide-react-native';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/Buttons';
import { useConfirm } from '@/components/Confirm';
import { Txt } from '@/components/Txt';
import { useSession } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/theme';

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const user = session?.user;
  const name = typeof user?.user_metadata?.name === 'string' ? user.user_metadata.name : '';

  const confirm = useConfirm();

  const signOut = async () => {
    const ok = await confirm({
      tone: 'danger',
      icon: LogOut,
      title: 'Sair da conta?',
      message: 'Suas notas continuam salvas e voltam quando você entrar de novo.',
      confirmLabel: 'Sair',
    });
    if (ok) await supabase.auth.signOut();
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingTop: insets.top + 20, paddingHorizontal: 20, paddingBottom: 32, gap: 20 }}
    >
      <Txt size={28} lh={34} family="display" weight="bold" tracking={-0.02} accessibilityRole="header">
        Perfil
      </Txt>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          padding: 16,
          borderRadius: radius.xl,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
          <User size={22} color={colors.lime} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          {!!name && (
            <Txt size={16} lh={22} weight="bold">
              {name}
            </Txt>
          )}
          <Txt size={14} lh={20} color={colors.muted} numberOfLines={1}>
            {user?.email}
          </Txt>
        </View>
      </View>

      <View style={{ gap: 8, padding: 16, borderRadius: radius.xl, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.dashed }}>
        <Txt size={15} lh={20} weight="semibold">
          Como o Save Scan compara
        </Txt>
        <Txt size={13} lh={19} color={colors.muted}>
          Lemos os itens da NFC-e direto no portal da SEFAZ-PE. Os preços da Amazon e da Shopee vêm de buscas feitas na
          hora da comparação, com frete quando a loja informa. Itens a granel, como hortifrúti e carnes, não entram.
        </Txt>
      </View>

      <Button label="Sair da conta" variant="light" icon={<LogOut size={18} color={colors.ink} />} onPress={signOut} />
    </ScrollView>
  );
}
