import { useLocalSearchParams } from 'expo-router';
import { Info } from 'lucide-react-native';
import { Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CircleButton } from '@/components/Buttons';
import { SavingsView } from '@/components/SavingsView';
import { ScreenHeader } from '@/components/ScreenHeader';
import { CompareStatus, ErrorState, Loading } from '@/components/States';
import { isComparing, useReceipt } from '@/lib/api';
import { colors } from '@/theme';

const HOW_WE_CALCULATE =
  'Para cada item do cupom buscamos o mesmo produto e similares de outras marcas na Amazon e na Shopee. ' +
  'Comparamos o preço por unidade: um kit com 3 conta como 3 unidades e 1 kg no lugar de 500 g conta como 2. ' +
  'O frete entra quando a loja informa. A economia é (preço no mercado − preço online) × quantidade comprada. ' +
  'Quando um produto já foi pesquisado há pouco tempo, usamos o preço guardado dessa busca e mostramos a data dela.';

export default function ReceiptSavingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { data, isLoading, error, refetch } = useReceipt(id);

  if (isLoading) return <Loading />;
  if (error || !data) return <ErrorState message="Não conseguimos abrir essa nota." onRetry={refetch} />;

  const { receipt, items } = data;

  return (
    <SavingsView
      topInset={insets.top}
      items={items}
      spent={receipt.total_amount}
      itemsCount={receipt.items_count}
      scope="desta compra"
      header={
        <ScreenHeader
          title="Onde economizar"
          backLabel="Voltar para a nota"
          right={
            <CircleButton
              accessibilityLabel="Como calculamos"
              icon={<Info size={20} color={colors.ink} />}
              onPress={() => Alert.alert('Como calculamos', HOW_WE_CALCULATE)}
            />
          }
        />
      }
      notice={
        isComparing(receipt) ? (
          <CompareStatus state="comparing" message="Ainda comparando os preços desta nota. A lista atualiza sozinha." />
        ) : undefined
      }
    />
  );
}
