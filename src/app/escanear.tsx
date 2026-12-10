import { type BarcodeScanningResult, CameraView, scanFromURLAsync, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { Check, CircleAlert, ClipboardPaste, Image as ImageIcon, X, Zap, ZapOff } from 'lucide-react-native';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, CircleButton } from '@/components/Buttons';
import { Txt } from '@/components/Txt';
import { type ImportResult, useImportReceipt } from '@/lib/api';
import { looksLikeNfceLink } from '@/lib/nfce-link';
import { colors, fonts, radius } from '@/theme';

type Phase =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'found'; result: ImportResult }
  | { kind: 'error'; message: string };

const FRAME = 240;
const NOT_NFCE = 'Esse QR Code não é de uma nota fiscal eletrônica (NFC-e).';

export default function ScanScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [pasteOpen, setPasteOpen] = useState(false);
  const importReceipt = useImportReceipt();
  const busy = useRef(false);

  const submit = (text: string) => {
    if (busy.current) return;
    if (!looksLikeNfceLink(text)) {
      setPhase({ kind: 'error', message: NOT_NFCE });
      return;
    }
    busy.current = true;
    setPhase({ kind: 'loading' });
    importReceipt.mutate(text.trim(), {
      onSuccess: (result) => setPhase({ kind: 'found', result }),
      onError: (err) => setPhase({ kind: 'error', message: err.message }),
      onSettled: () => {
        busy.current = false;
      },
    });
  };

  const onScanned = ({ data }: BarcodeScanningResult) => submit(data);

  const pickFromGallery = async () => {
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (picked.canceled || !picked.assets[0]) return;
    try {
      const codes = await scanFromURLAsync(picked.assets[0].uri, ['qr']);
      if (codes[0]) submit(codes[0].data);
      else setPhase({ kind: 'error', message: 'Não achamos um QR Code nessa foto. Tente uma foto mais de perto.' });
    } catch {
      setPhase({ kind: 'error', message: 'Não conseguimos ler essa foto.' });
    }
  };

  const openReceipt = (id: string) => router.replace({ pathname: '/nota/[id]', params: { id } });

  // Posição da moldura: um pouco acima do centro, como no design
  const frameTop = Math.max(insets.top + 96, height * 0.4 - FRAME / 2);
  const frameLeft = (width - FRAME) / 2;

  if (!permission) return <View style={{ flex: 1, backgroundColor: colors.scannerBg }} />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.scannerBg }}>
      {permission.granted ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={phase.kind === 'idle' ? onScanned : undefined}
        />
      ) : (
        <PermissionPrompt
          top={frameTop}
          canAskAgain={permission.canAskAgain}
          onRequest={requestPermission}
        />
      )}

      {permission.granted && <ScanFrame top={frameTop} left={frameLeft} active={phase.kind === 'idle'} />}

      <View style={[styles.header, { top: insets.top + 16 }]}>
        <CircleButton
          variant="glass"
          accessibilityLabel="Fechar câmera"
          icon={<X size={20} color={colors.onDark} />}
          onPress={() => router.back()}
        />
        <Txt size={17} lh={22} family="display" weight="bold" color={colors.onDark} accessibilityRole="header">
          Escanear NFC-e
        </Txt>
        <CircleButton
          variant="glass"
          accessibilityLabel={torch ? 'Desligar lanterna' : 'Ligar lanterna'}
          icon={torch ? <ZapOff size={20} color={colors.lime} /> : <Zap size={20} color={colors.onDark} />}
          onPress={() => setTorch((t) => !t)}
          disabled={!permission.granted}
        />
      </View>

      {permission.granted && (
        <View style={{ position: 'absolute', left: 24, right: 24, top: frameTop + FRAME + 32, alignItems: 'center', gap: 6 }}>
          <Txt size={19} lh={24} family="display" weight="bold" color={colors.onDark} align="center">
            Aponte para o QR Code do cupom
          </Txt>
          <Txt size={14} lh={20} color="#C9CCD1" align="center">
            A gente abre a nota eletrônica na SEFAZ e lê todos os itens automaticamente.
          </Txt>
        </View>
      )}

      <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 28, gap: 12 }}>
        {phase.kind !== 'idle' && (
          <ResultCard
            phase={phase}
            onOpen={openReceipt}
            onRetry={() => setPhase({ kind: 'idle' })}
          />
        )}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <GlassButton label="Colar link" icon={<ClipboardPaste size={18} color={colors.onDark} />} onPress={() => setPasteOpen(true)} />
          <GlassButton label="Da galeria" icon={<ImageIcon size={18} color={colors.onDark} />} onPress={pickFromGallery} />
        </View>
      </View>

      <PasteLinkModal
        visible={pasteOpen}
        onClose={() => setPasteOpen(false)}
        onSubmit={(text) => {
          setPasteOpen(false);
          submit(text);
        }}
      />
    </View>
  );
}

function ScanFrame({ top, left, active }: { top: number; left: number; active: boolean }) {
  const [sweep] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!active) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(sweep, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(sweep, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, sweep]);

  const shade = 'rgba(10, 11, 12, 0.64)';
  const corner = { position: 'absolute' as const, width: 30, height: 30, borderColor: colors.lime };

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} aria-hidden>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: top, backgroundColor: shade }} />
      <View style={{ position: 'absolute', left: 0, right: 0, top: top + FRAME, bottom: 0, backgroundColor: shade }} />
      <View style={{ position: 'absolute', left: 0, width: left, top, height: FRAME, backgroundColor: shade }} />
      <View style={{ position: 'absolute', right: 0, width: left, top, height: FRAME, backgroundColor: shade }} />

      <View style={{ position: 'absolute', left, top, width: FRAME, height: FRAME }}>
        <View style={[corner, { left: -3, top: -3, borderLeftWidth: 4, borderTopWidth: 4, borderTopLeftRadius: 20 }]} />
        <View style={[corner, { right: -3, top: -3, borderRightWidth: 4, borderTopWidth: 4, borderTopRightRadius: 20 }]} />
        <View style={[corner, { left: -3, bottom: -3, borderLeftWidth: 4, borderBottomWidth: 4, borderBottomLeftRadius: 20 }]} />
        <View style={[corner, { right: -3, bottom: -3, borderRightWidth: 4, borderBottomWidth: 4, borderBottomRightRadius: 20 }]} />
        {active && (
          <Animated.View
            style={{
              position: 'absolute',
              left: 12,
              right: 12,
              top: 12,
              height: 2,
              borderRadius: 1,
              backgroundColor: colors.lime,
              shadowColor: colors.lime,
              shadowOpacity: 0.8,
              shadowRadius: 7,
              transform: [{ translateY: sweep.interpolate({ inputRange: [0, 1], outputRange: [0, FRAME - 26] }) }],
            }}
          />
        )}
      </View>
    </View>
  );
}

function ResultCard({ phase, onOpen, onRetry }: { phase: Exclude<Phase, { kind: 'idle' }>; onOpen: (id: string) => void; onRetry: () => void }) {
  return (
    <View accessibilityLiveRegion="polite" style={styles.card}>
      {phase.kind === 'loading' && (
        <>
          <View style={[styles.badge, { backgroundColor: 'rgba(255,255,255,0.1)' }]}>
            <ActivityIndicator color={colors.lime} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt size={15} lh={20} weight="semibold" color={colors.onDark}>
              Consultando a SEFAZ-PE…
            </Txt>
            <Txt size={13} lh={18} color={colors.onDarkMuted}>
              Lendo os itens da nota
            </Txt>
          </View>
        </>
      )}

      {phase.kind === 'found' && (
        <>
          <View style={[styles.badge, { backgroundColor: colors.lime }]}>
            <Check size={20} color={colors.ink} strokeWidth={2.5} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Txt size={15} lh={20} weight="semibold" color={colors.onDark}>
              {phase.result.existing ? 'Nota já escaneada' : 'Nota encontrada'}
            </Txt>
            <Txt size={13} lh={18} color={colors.onDarkMuted} numberOfLines={1}>
              {phase.result.store_name} · {phase.result.items_count} {phase.result.items_count === 1 ? 'item' : 'itens'}
            </Txt>
          </View>
          <Button label="Abrir" variant="lime" height={44} onPress={() => onOpen(phase.result.receipt_id)} style={{ paddingHorizontal: 18 }} />
        </>
      )}

      {phase.kind === 'error' && (
        <>
          <View style={[styles.badge, { backgroundColor: 'rgba(255,255,255,0.1)' }]}>
            <CircleAlert size={20} color="#FF9C9C" />
          </View>
          <Txt size={14} lh={19} color={colors.onDark} style={{ flex: 1 }}>
            {phase.message}
          </Txt>
          <Button label="De novo" variant="lime" height={44} onPress={onRetry} style={{ paddingHorizontal: 14 }} />
        </>
      )}
    </View>
  );
}

function GlassButton({ label, icon, onPress }: { label: string; icon: ReactNode; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        height: 48,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.18)',
        backgroundColor: pressed ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.08)',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
      })}
    >
      {icon}
      <Txt size={14} weight="semibold" color={colors.onDark}>
        {label}
      </Txt>
    </Pressable>
  );
}

function PermissionPrompt({ top, canAskAgain, onRequest }: { top: number; canAskAgain: boolean; onRequest: () => void }) {
  return (
    <View style={{ position: 'absolute', left: 24, right: 24, top, gap: 12, alignItems: 'center' }}>
      <Txt size={19} lh={24} family="display" weight="bold" color={colors.onDark} align="center">
        Precisamos da câmera para ler o QR Code
      </Txt>
      <Txt size={14} lh={20} color="#C9CCD1" align="center">
        A câmera só é usada para ler o QR Code do cupom. Nenhuma foto é guardada.
      </Txt>
      <Button
        label={canAskAgain ? 'Permitir câmera' : 'Abrir configurações'}
        variant="lime"
        height={48}
        onPress={canAskAgain ? onRequest : () => Linking.openSettings()}
        style={{ marginTop: 8, alignSelf: 'stretch' }}
      />
    </View>
  );
}

function PasteLinkModal({ visible, onClose, onSubmit }: { visible: boolean; onClose: () => void; onSubmit: (text: string) => void }) {
  const [text, setText] = useState('');
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' }}>
        <View
          style={{
            backgroundColor: colors.bg,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            padding: 20,
            paddingBottom: insets.bottom + 20,
            gap: 14,
          }}
        >
          <Txt size={19} lh={24} family="display" weight="bold" accessibilityRole="header">
            Colar link da nota
          </Txt>
          <Txt size={14} lh={20} color={colors.muted}>
            Cole o link do QR Code (começa com http://nfce.sefaz.pe.gov.br). A consulta só pela chave de acesso exige
            captcha no site da SEFAZ, então ela não funciona aqui.
          </Txt>
          <TextInput
            value={text}
            onChangeText={setText}
            accessibilityLabel="Link do QR Code da nota"
            placeholder="http://nfce.sefaz.pe.gov.br/nfce/consulta?p=…"
            placeholderTextColor="#8A8D93"
            autoCapitalize="none"
            autoCorrect={false}
            multiline
            style={{
              minHeight: 88,
              borderRadius: radius.md + 2,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              padding: 14,
              fontFamily: fonts.mono,
              fontSize: 13,
              color: colors.ink,
              textAlignVertical: 'top',
            }}
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label="Cancelar" variant="light" height={48} onPress={onClose} style={{ flex: 1 }} />
            <Button
              label="Ler nota"
              height={48}
              disabled={!text.trim()}
              onPress={() => {
                onSubmit(text);
                setText('');
              }}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: {
    position: 'absolute',
    left: 16,
    right: 16,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.xl,
    backgroundColor: colors.scannerCard,
    borderWidth: 1,
    borderColor: colors.scannerCardBorder,
  },
  badge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
