// Carte d'un artisan dans une liste, et ses badges de confiance.

import Ionicons from '@expo/vector-icons/Ionicons';
import { Text, View } from 'react-native';

import { Avatar, Card, Rating, Row, Txt, text, type IconName } from '@/components/ui';
import { Colors, Radius } from '@/constants/theme';
import type { BadgeKind, Provider } from '@/lib/api';
import type { TKey } from '@/lib/i18n';
import { useSession } from '@/lib/session';

const BADGES: Record<BadgeKind, { icon: IconName; bg: string; fg: string }> = {
  verified: { icon: 'shield-checkmark', bg: Colors.successSoft, fg: Colors.success },
  top_rated: { icon: 'star', bg: Colors.accentSoft, fg: Colors.warning },
  responsive: { icon: 'flash', bg: Colors.blueSoft, fg: Colors.blue },
  experienced: { icon: 'ribbon', bg: Colors.plumSoft, fg: Colors.plum },
  premium: { icon: 'diamond', bg: Colors.terracottaSoft, fg: Colors.terracotta },
};

export function Badges({ badges }: { badges: BadgeKind[] }) {
  const { t, rtl } = useSession();
  if (!badges.length) return null;
  return (
    <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 6 }}>
      {badges.map((b) => (
        <View
          key={b}
          style={{
            flexDirection: rtl ? 'row-reverse' : 'row',
            alignItems: 'center',
            gap: 4,
            backgroundColor: BADGES[b].bg,
            borderRadius: Radius.pill,
            paddingHorizontal: 8,
            paddingVertical: 3,
          }}>
          <Ionicons name={BADGES[b].icon} size={12} color={BADGES[b].fg} />
          <Text style={[text.badge, { color: BADGES[b].fg }]}>{t(`badge_${b}` as TKey)}</Text>
        </View>
      ))}
    </View>
  );
}

/** Note d'un avis, en étoiles. */
export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 1 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Ionicons key={n} name={n <= Math.round(value) ? 'star' : 'star-outline'} size={size} color={Colors.accent} />
      ))}
    </View>
  );
}

/** Fourchette de prix indicative : « 100 – 400 DH » ou « dès 100 DH ». */
export function priceRange(p: { price_min: number | null; price_max: number | null }, t: ReturnType<typeof useSession>['t']) {
  if (p.price_min === null) return null;
  return p.price_max && p.price_max > p.price_min
    ? t('priceBetween', { min: p.price_min, max: p.price_max })
    : t('priceFrom', { n: p.price_min });
}

export function ProviderCard({ provider: p, onPress, width }: { provider: Provider; onPress: () => void; width?: number }) {
  const { t, label } = useSession();
  const price = priceRange(p, t);
  return (
    <Card onPress={onPress} style={width ? { width } : null}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <View>
          <Avatar fileId={p.photo} name={p.display_name} size={56} />
          {p.available ? (
            <View
              style={{
                position: 'absolute',
                bottom: 0,
                right: 0,
                width: 14,
                height: 14,
                borderRadius: 7,
                backgroundColor: Colors.success,
                borderWidth: 2,
                borderColor: Colors.card,
              }}
            />
          ) : null}
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Txt variant="bodyBold" numberOfLines={1}>{p.display_name}</Txt>
            </View>
            {p.is_favorite ? <Ionicons name="heart" size={16} color={Colors.terracotta} /> : null}
          </Row>
          <Row gap={10}>
            <Rating value={p.rating} count={p.rating_count} />
            <Txt variant="small" color={Colors.textSecondary} numberOfLines={1}>
              {label({ fr: p.city_fr, ar: p.city_ar })} · {t('yearsExp', { n: p.years_experience })}
            </Txt>
          </Row>
          {price ? <Txt variant="smallBold" color={Colors.primary}>{price}</Txt> : null}
        </View>
      </Row>
      {width ? null : <Txt variant="small" color={Colors.textSecondary} numberOfLines={2}>{p.bio}</Txt>}
      <Badges badges={p.badges} />
    </Card>
  );
}
