// Composants d'interface partagés par tous les écrans.

import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, PropsWithChildren, ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Image } from 'expo-image';
import { Colors, MaxContentWidth, Radius, Shadow, Spacing, tintOf } from '@/constants/theme';
import { fileUrl, type JobStatus } from '@/lib/api';
import type { TKey } from '@/lib/i18n';
import { useSession } from '@/lib/session';

export type IconName = ComponentProps<typeof Ionicons>['name'];

/** Texte aligné selon la langue : à droite en arabe, à gauche en français. */
export function Txt({
  variant = 'body',
  color,
  style,
  ...rest
}: TextProps & { variant?: keyof typeof text; color?: string }) {
  const { rtl } = useSession();
  return (
    <Text
      style={[
        text[variant],
        { textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' },
        color ? { color } : null,
        style,
      ]}
      {...rest}
    />
  );
}

/** Ligne horizontale qui s'inverse en arabe. */
export function Row({ style, children, gap = Spacing.sm }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; gap?: number }>) {
  const { rtl } = useSession();
  return <View style={[{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Screen({
  children,
  scroll = true,
  onRefresh,
  refreshing = false,
  footer,
  header,
}: PropsWithChildren<{ scroll?: boolean; onRefresh?: () => void; refreshing?: boolean; footer?: ReactNode; header?: ReactNode }>) {
  const body = <View style={styles.content}>{children}</View>;
  return (
    <View style={styles.screen}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined}>
          {header ? <View style={styles.headerSlot}>{header}</View> : null}
          {body}
        </ScrollView>
      ) : (
        <View style={[styles.scroll, { flex: 1 }]}>{body}</View>
      )}
      {footer ? <View style={styles.footer}><View style={styles.footerInner}>{footer}</View></View> : null}
    </View>
  );
}

export function Card({ children, style, onPress }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; onPress?: () => void }>) {
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed && { opacity: 0.75 }, style]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  busy,
  icon,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'accent';
  disabled?: boolean;
  busy?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = {
    primary: { bg: Colors.primary, fg: '#fff', border: Colors.primary },
    accent: { bg: Colors.terracotta, fg: '#fff', border: Colors.terracotta },
    secondary: { bg: Colors.primarySoft, fg: Colors.primaryDark, border: Colors.primarySoft },
    danger: { bg: Colors.dangerSoft, fg: Colors.danger, border: Colors.dangerSoft },
    ghost: { bg: 'transparent', fg: Colors.textSecondary, border: 'transparent' },
  }[variant];
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: palette.bg, borderColor: palette.border, opacity: off ? 0.5 : pressed ? 0.8 : 1 },
        style,
      ]}>
      {busy ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={18} color={palette.fg} /> : null}
          <Text style={[text.button, { color: palette.fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Field({
  label,
  hint,
  style,
  ...input
}: TextInputProps & { label?: string; hint?: string }) {
  const { rtl } = useSession();
  return (
    <View style={{ gap: Spacing.xs }}>
      {label ? <Txt variant="label">{label}</Txt> : null}
      <TextInput
        placeholderTextColor="#98A5A3"
        style={[
          styles.input,
          { textAlign: rtl ? 'right' : 'left' },
          input.multiline ? { minHeight: 96, textAlignVertical: 'top' } : null,
          style as StyleProp<TextStyle>,
        ]}
        {...input}
      />
      {hint ? <Txt variant="small" color={Colors.textSecondary}>{hint}</Txt> : null}
    </View>
  );
}

/** Choix parmi quelques valeurs, sous forme de pastilles. */
export function Chips<T extends string | number>({
  options,
  value,
  onChange,
  multiple,
}: {
  options: { value: T; label: string }[];
  value: T | T[] | null;
  onChange: (v: T) => void;
  multiple?: boolean;
}) {
  const { rtl } = useSession();
  const isOn = (v: T) => (multiple ? (value as T[]).includes(v) : value === v);
  return (
    <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
      {options.map((o) => (
        <Pressable
          key={String(o.value)}
          accessibilityRole={multiple ? 'checkbox' : 'radio'}
          accessibilityState={{ checked: isOn(o.value) }}
          onPress={() => onChange(o.value)}
          style={[styles.chip, isOn(o.value) && styles.chipOn]}>
          <Text style={[text.small, { color: isOn(o.value) ? '#fff' : Colors.text }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const STATUS_TONE: Record<JobStatus, 'neutral' | 'info' | 'success' | 'warn' | 'danger'> = {
  open: 'info',
  booked: 'info',
  on_the_way: 'info',
  in_progress: 'info',
  done_pending: 'warn',
  completed: 'success',
  cancelled: 'neutral',
  expired: 'neutral',
  disputed: 'danger',
};
const TONES = {
  neutral: { bg: '#F0EBE2', fg: Colors.textSecondary },
  info: { bg: Colors.primarySoft, fg: Colors.primaryDark },
  success: { bg: Colors.successSoft, fg: Colors.success },
  warn: { bg: Colors.warningSoft, fg: Colors.warning },
  danger: { bg: Colors.dangerSoft, fg: Colors.danger },
};

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: keyof typeof TONES }) {
  return (
    <View style={[styles.badge, { backgroundColor: TONES[tone].bg }]}>
      <Text style={[text.badge, { color: TONES[tone].fg }]}>{label}</Text>
    </View>
  );
}

export function StatusBadge({ status }: { status: JobStatus }) {
  const { t } = useSession();
  return <Badge label={t(`st_${status}` as TKey)} tone={STATUS_TONE[status]} />;
}

export function Rating({ value, count }: { value: number | null; count: number }) {
  const { t } = useSession();
  if (!count || value === null) return <Badge label={t('newProvider')} />;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Ionicons name="star" size={14} color={Colors.accent} />
      <Text style={text.smallBold}>{value.toFixed(1)}</Text>
      <Text style={[text.small, { color: Colors.textSecondary }]}>({count})</Text>
    </View>
  );
}

export function StarsInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${n}/5`} onPress={() => onChange(n)} hitSlop={6}>
          <Ionicons name={n <= value ? 'star' : 'star-outline'} size={34} color={Colors.accent} />
        </Pressable>
      ))}
    </View>
  );
}

export function Notice({ text: body, tone = 'info' }: { text: string; tone?: keyof typeof TONES }) {
  return (
    <View style={[styles.notice, { backgroundColor: TONES[tone].bg }]}>
      <Txt variant="small" color={TONES[tone].fg}>{body}</Txt>
    </View>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  const { errorText } = useSession();
  if (!error) return null;
  return <Notice tone="danger" text={errorText(error)} />;
}

export function Empty({ icon, title, hint }: { icon: IconName; title: string; hint?: string }) {
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={44} color={Colors.border} />
      <Text style={[text.bodyBold, { textAlign: 'center' }]}>{title}</Text>
      {hint ? <Text style={[text.small, { textAlign: 'center', color: Colors.textSecondary }]}>{hint}</Text> : null}
    </View>
  );
}

export function Loading() {
  return (
    <View style={styles.empty}>
      <ActivityIndicator color={Colors.primary} size="large" />
    </View>
  );
}

/** Écran de chargement, d'erreur avec bouton Réessayer, ou contenu. */
export function Loader<T>({
  state,
  children,
}: {
  state: { data: T | null; error: unknown; loading: boolean; reload: () => void };
  children: (data: T) => ReactNode;
}) {
  const { t } = useSession();
  if (state.data) return <>{children(state.data)}</>;
  if (state.loading) return <Loading />;
  return (
    <View style={[styles.empty, { gap: Spacing.lg }]}>
      <ErrorText error={state.error} />
      <Button title={t('retry')} variant="secondary" onPress={state.reload} />
    </View>
  );
}

/**
 * Motif de zellige : une frise d'étoiles à huit branches (deux carrés superposés,
 * l'un tourné de 45°). Décor discret des bandeaux.
 */
export function Zellige({ color = '#FFFFFF', opacity = 0.1, size = 44 }: { color?: string; opacity?: number; size?: number }) {
  const star = { position: 'absolute' as const, width: size, height: size, borderWidth: 2, borderColor: color };
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden', opacity }]}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: size * 0.6, padding: size * 0.3, width: '130%', marginLeft: -size * 0.6 }}>
        {Array.from({ length: 60 }, (_, i) => (
          <View key={i} style={{ width: size, height: size, marginTop: i % 2 ? size * 0.5 : 0 }}>
            <View style={star} />
            <View style={[star, { transform: [{ rotate: '45deg' }] }]} />
          </View>
        ))}
      </View>
    </View>
  );
}

/** Bandeau coloré en haut d'un écran, avec le motif de zellige. */
export function Hero({ children, color = Colors.primary, style }: PropsWithChildren<{ color?: string; style?: StyleProp<ViewStyle> }>) {
  return (
    <View style={[styles.hero, { backgroundColor: color }, style]}>
      <Zellige />
      <View style={styles.heroInner}>{children}</View>
    </View>
  );
}

/** Photo ronde d'une personne, ou ses initiales sur fond coloré. */
export function Avatar({ fileId, name, size = 48 }: { fileId?: string | null; name: string; size?: number }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (fileId) {
    return <Image source={{ uri: fileUrl(fileId) }} style={[box, { backgroundColor: Colors.border }]} contentFit="cover" accessibilityLabel={name} />;
  }
  return (
    <View style={[box, { backgroundColor: Colors.accentSoft, alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ fontSize: size * 0.38, fontWeight: '700', color: Colors.warning }}>{initials || '?'}</Text>
    </View>
  );
}

/** Image envoyée par un utilisateur, aux coins arrondis. */
export function Photo({ fileId, size = 96, onRemove }: { fileId: string; size?: number; onRemove?: () => void }) {
  return (
    <View style={{ width: size, height: size }}>
      <Image source={{ uri: fileUrl(fileId) }} style={{ width: size, height: size, borderRadius: Radius.md, backgroundColor: Colors.border }} contentFit="cover" />
      {onRemove ? (
        <Pressable onPress={onRemove} hitSlop={8} accessibilityRole="button" accessibilityLabel="×" style={styles.photoRemove}>
          <Ionicons name="close" size={14} color="#fff" />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Case « ajouter une photo », de la même taille que les photos. */
export function AddPhoto({ onPress, busy, size = 96, label }: { onPress: () => void; busy?: boolean; size?: number; label: string }) {
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel={label} style={[styles.addPhoto, { width: size, height: size }]}>
      {busy ? <ActivityIndicator color={Colors.primary} /> : <Ionicons name="camera-outline" size={26} color={Colors.primary} />}
      <Text style={[text.badge, { color: Colors.primary, textAlign: 'center' }]} numberOfLines={2}>{label}</Text>
    </Pressable>
  );
}

/** Icône dans une pastille colorée. */
export function IconCircle({ name, tint = 0, size = 44, bg, fg }: { name: IconName; tint?: number; size?: number; bg?: string; fg?: string }) {
  const c = tintOf(tint);
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.36, backgroundColor: bg ?? c.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={name} size={size * 0.5} color={fg ?? c.fg} />
    </View>
  );
}

/** Titre de section avec, à l'opposé, un lien optionnel (« Voir tout »). */
export function Section({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <Row style={{ justifyContent: 'space-between', marginTop: Spacing.xs }}>
      <Txt variant="heading">{title}</Txt>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="link">
          <Text style={[text.smallBold, { color: Colors.primary }]}>{action}</Text>
        </Pressable>
      ) : null}
    </Row>
  );
}

/** Chiffre clé d'un tableau de bord. */
export function Stat({ value, label, icon, tint = 0 }: { value: string | number; label: string; icon: IconName; tint?: number }) {
  return (
    <View style={styles.stat}>
      <IconCircle name={icon} tint={tint} size={36} />
      <Text style={[text.title, { fontSize: 22, lineHeight: 28 }]}>{value}</Text>
      <Txt variant="small" color={Colors.textSecondary}>{label}</Txt>
    </View>
  );
}

/** Ligne de menu : icône, libellé, chevron. */
export function MenuItem({ icon, title, hint, onPress, tint = 0, danger }: { icon: IconName; title: string; hint?: string; onPress: () => void; tint?: number; danger?: boolean }) {
  const { rtl } = useSession();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      <Row gap={12} style={{ paddingVertical: 6 }}>
        <IconCircle name={icon} size={38} tint={tint} bg={danger ? Colors.dangerSoft : undefined} fg={danger ? Colors.danger : undefined} />
        <View style={{ flex: 1 }}>
          <Txt variant="bodyBold" color={danger ? Colors.danger : Colors.text}>{title}</Txt>
          {hint ? <Txt variant="small" color={Colors.textSecondary}>{hint}</Txt> : null}
        </View>
        <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={18} color={Colors.textSecondary} />
      </Row>
    </Pressable>
  );
}

/** Demande de confirmation : boîte native sur téléphone, confirm() sur le web. */
export function confirmAction(message: string, yes: string, no: string, onYes: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(message)) onYes();
    return;
  }
  Alert.alert('', message, [
    { text: no, style: 'cancel' },
    { text: yes, onPress: onYes },
  ]);
}

export const text = StyleSheet.create({
  title: { fontSize: 26, lineHeight: 32, fontWeight: '800', color: Colors.text, letterSpacing: -0.3 },
  heading: { fontSize: 19, lineHeight: 25, fontWeight: '700', color: Colors.text },
  body: { fontSize: 16, lineHeight: 23, color: Colors.text },
  bodyBold: { fontSize: 16, lineHeight: 23, fontWeight: '600', color: Colors.text },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: Colors.text },
  small: { fontSize: 14, lineHeight: 20, color: Colors.text },
  smallBold: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: Colors.text },
  button: { fontSize: 16, fontWeight: '600' },
  badge: { fontSize: 12, fontWeight: '700' },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.lg, alignItems: 'center' },
  // Annule la marge de l'écran pour que le bandeau touche les bords.
  headerSlot: { alignSelf: 'stretch', marginHorizontal: -Spacing.lg, marginTop: -Spacing.lg, marginBottom: Spacing.lg },
  content: { width: '100%', maxWidth: MaxContentWidth, gap: Spacing.lg },
  footer: {
    padding: Spacing.lg,
    backgroundColor: Colors.card,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    alignItems: 'center',
  },
  footerInner: { width: '100%', maxWidth: MaxContentWidth, gap: Spacing.sm },
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    gap: Spacing.sm,
    ...Shadow,
  },
  button: {
    minHeight: 52,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
    paddingHorizontal: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  input: {
    minHeight: 50,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    fontSize: 16,
    color: Colors.text,
  },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  chipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  badge: { paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: Radius.pill, alignSelf: 'flex-start' },
  hero: { borderBottomLeftRadius: Radius.xl, borderBottomRightRadius: Radius.xl, overflow: 'hidden', alignItems: 'center' },
  heroInner: { width: '100%', maxWidth: MaxContentWidth, padding: Spacing.xl, gap: Spacing.md },
  photoRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPhoto: {
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.primary,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: 6,
  },
  stat: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    gap: 4,
    ...Shadow,
  },
  notice: { padding: Spacing.md, borderRadius: Radius.md },
  empty: { alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingVertical: Spacing.xxl * 1.5 },
});
