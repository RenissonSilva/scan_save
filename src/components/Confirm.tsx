import { Check, CircleHelp, type LucideIcon, TriangleAlert, X } from 'lucide-react-native';
import {
  createContext,
  type PropsWithChildren,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius } from '@/theme';
import { Button } from './Buttons';
import { Money, Txt } from './Txt';

export interface ConfirmOptions {
  title: string;
  message?: string;
  /** Ícone do quadrado no topo. Padrão: interrogação, ou alerta no tom `danger`. */
  icon?: LucideIcon;
  /** `danger` para o que não tem volta: apagar, sair, descartar. */
  tone?: 'default' | 'danger';
  /** Padrão: "Confirmar" */
  confirmLabel?: string;
  /** Padrão: "Cancelar" */
  cancelLabel?: string;
  /** Ícone do botão de confirmar. Padrão: check no tom `default`, nenhum no `danger`; `null` tira. */
  confirmIcon?: LucideIcon | null;
  /** Conteúdo entre o texto e os botões, como um <ConfirmSummary>. */
  content?: ReactNode;
  /** Com `false`, só os botões fecham (sem X, toque fora ou voltar do Android). Padrão: true */
  dismissible?: boolean;
}

type Confirm = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm | null>(null);

/**
 * Pede confirmação com o modal do app. Resolve `true` se a pessoa confirmou e `false` se cancelou ou fechou.
 *
 *   const confirm = useConfirm();
 *   if (await confirm({ title: 'Excluir nota?', tone: 'danger', confirmLabel: 'Excluir' })) remove();
 */
export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('useConfirm precisa estar dentro de <ConfirmProvider>.');
  return confirm;
}

interface Pending {
  resolve: (ok: boolean) => void;
  /** Resposta já dada, esperando o modal sumir para resolver. */
  answer?: boolean;
}

/** Fica na raiz do app e mostra uma confirmação por vez. */
export function ConfirmProvider({ children }: PropsWithChildren) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [visible, setVisible] = useState(false);
  const pending = useRef<Pending | null>(null);

  const settle = useCallback(() => {
    const p = pending.current;
    if (!p || p.answer === undefined) return;
    pending.current = null;
    p.resolve(p.answer);
  }, []);

  const confirm = useCallback<Confirm>(
    (next) =>
      new Promise((resolve) => {
        // Uma nova confirmação substitui a anterior, que conta como cancelada.
        const prev = pending.current;
        if (prev) prev.resolve(prev.answer ?? false);
        pending.current = { resolve };
        setOptions(next);
        setVisible(true);
      }),
    [],
  );

  const answer = useCallback(
    (ok: boolean) => {
      const p = pending.current;
      if (!p || p.answer !== undefined) return; // toque duplo
      p.answer = ok;
      setVisible(false);
      // No iOS só dá para abrir outra tela ou sheet (ex.: compartilhar) depois que o modal sai,
      // então a resposta espera o onDismiss. O timer cobre o caso de ele não vir.
      if (Platform.OS === 'ios') setTimeout(settle, 600);
      else settle();
    },
    [settle],
  );

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {options && (
        <ConfirmDialog
          {...options}
          visible={visible}
          onConfirm={() => answer(true)}
          onCancel={() => answer(false)}
          onDismiss={settle}
        />
      )}
    </ConfirmContext.Provider>
  );
}

interface DialogProps extends ConfirmOptions {
  visible: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onDismiss: () => void;
}

const useNativeDriver = Platform.OS !== 'web';

function ConfirmDialog({
  visible,
  onConfirm,
  onCancel,
  onDismiss,
  title,
  message,
  icon,
  tone = 'default',
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  confirmIcon,
  content,
  dismissible = true,
}: DialogProps) {
  const insets = useSafeAreaInsets();
  const [enter] = useState(() => new Animated.Value(0));
  const danger = tone === 'danger';
  const Icon = icon ?? (danger ? TriangleAlert : CircleHelp);
  const ButtonIcon = confirmIcon === undefined ? (danger ? null : Check) : confirmIcon;

  useEffect(() => {
    if (!visible) return;
    enter.setValue(0);
    Animated.spring(enter, { toValue: 1, damping: 18, stiffness: 260, mass: 0.8, useNativeDriver }).start();
  }, [visible, enter]);

  const cancelIfDismissible = dismissible ? onCancel : undefined;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={cancelIfDismissible ?? (() => {})}
      onDismiss={onDismiss}
    >
      <View
        style={[
          styles.backdrop,
          { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 },
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={cancelIfDismissible}
          accessible={false}
          importantForAccessibility="no"
        />
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.card,
            {
              transform: [
                { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) },
                { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
              ],
            },
          ]}
        >
          <ScrollView style={styles.body} contentContainerStyle={{ padding: 24, paddingBottom: 0 }} bounces={false}>
            <View style={[styles.iconTile, { backgroundColor: danger ? colors.dangerSoft : colors.ink }]}>
              <Icon size={26} color={danger ? colors.danger : colors.lime} strokeWidth={2} />
            </View>
            <Txt size={23} lh={30} family="display" weight="bold" tracking={-0.01} accessibilityRole="header" style={{ marginTop: 16 }}>
              {title}
            </Txt>
            {!!message && (
              <Txt size={15} lh={22} color={colors.muted} style={{ marginTop: 6 }}>
                {message}
              </Txt>
            )}
            {content != null && <View style={{ marginTop: 20 }}>{content}</View>}
          </ScrollView>

          <View style={styles.actions}>
            <Button
              label={confirmLabel}
              variant={danger ? 'danger' : 'dark'}
              height={52}
              icon={ButtonIcon ? <ButtonIcon size={20} color={danger ? colors.onDark : colors.lime} strokeWidth={2.5} /> : undefined}
              onPress={onConfirm}
            />
            <Button label={cancelLabel} variant="light" height={52} onPress={onCancel} />
          </View>

          {dismissible && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fechar"
              hitSlop={4}
              onPress={onCancel}
              style={({ pressed }) => [styles.close, pressed && { opacity: 0.6 }]}
            >
              <X size={20} color={colors.mutedStrong} strokeWidth={2} />
            </Pressable>
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

/** Quadro de valores dentro da confirmação. Monte com <SummaryRow> e <SummaryDivider>. */
export function ConfirmSummary({ children }: PropsWithChildren) {
  return <View style={styles.summary}>{children}</View>;
}

interface SummaryRowProps {
  label: string;
  /** Texto apagado depois do rótulo: "Amazon · 4 itens" */
  hint?: string;
  value: string;
  /** `total` em negrito; `highlight` em verde, com o valor no selo lima (economia). */
  tone?: 'default' | 'total' | 'highlight';
}

export function SummaryRow({ label, hint, value, tone = 'default' }: SummaryRowProps) {
  const labelColor = tone === 'highlight' ? colors.green : colors.ink;
  const strong = tone !== 'default';
  return (
    <View style={styles.row}>
      <Txt size={14} lh={20} weight={strong ? 'semibold' : 'regular'} color={labelColor} numberOfLines={1} style={{ flexShrink: 1 }}>
        {label}
        {!!hint && <Txt size={14} lh={20} color={colors.muted}>{` · ${hint}`}</Txt>}
      </Txt>
      {tone === 'highlight' ? (
        <View style={styles.chip}>
          <Money size={14} lh={18} weight="bold">
            {value}
          </Money>
        </View>
      ) : (
        <Money size={14} lh={20} weight={strong ? 'bold' : 'medium'}>
          {value}
        </Money>
      )}
    </View>
  );
}

export function SummaryDivider() {
  return <View style={styles.divider} />;
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    backgroundColor: 'rgba(22, 24, 26, 0.55)',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '100%',
    alignSelf: 'center',
    borderRadius: 28,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  body: {
    flexGrow: 0,
    flexShrink: 1,
  },
  iconTile: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  close: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    gap: 10,
    padding: 24,
    paddingTop: 20,
  },
  summary: {
    gap: 8,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 20,
  },
  divider: {
    height: 1,
    marginVertical: 1,
    backgroundColor: colors.border,
  },
  chip: {
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.lime,
  },
});
