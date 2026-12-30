// Client : recherche d'artisans avec filtres. Artisan : tableau de bord.

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { Badges, ProviderCard } from '@/components/provider-card';
import { Card, Empty, Loader, Loading, MenuItem, Notice, Row, Screen, Section, Stat, Txt, text } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import type { BadgeKind, Provider } from '@/lib/api';
import { useResource } from '@/lib/hooks';
import type { TKey } from '@/lib/i18n';
import { useSession } from '@/lib/session';

export default function Explore() {
  const { mode } = useSession();
  return mode === 'provider' ? <Dashboard /> : <Search />;
}

/** Pastille de filtre : pleine quand le filtre est actif. */
function Pill({ label, on, onPress, icon }: { label: string; on: boolean; onPress: () => void; icon?: 'star' | 'shield-checkmark' | 'heart' | 'time' }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: Radius.pill,
        borderWidth: 1,
        borderColor: on ? Colors.primary : Colors.border,
        backgroundColor: on ? Colors.primary : Colors.card,
      }}>
      {icon ? <Ionicons name={icon} size={14} color={on ? '#fff' : Colors.textSecondary} /> : null}
      <Text style={[text.small, { color: on ? '#fff' : Colors.text, fontWeight: on ? '700' : '400' }]}>{label}</Text>
    </Pressable>
  );
}

const Strip = ({ children }: { children: React.ReactNode }) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -Spacing.lg }} contentContainerStyle={{ gap: Spacing.sm, paddingHorizontal: Spacing.lg }}>
    {children}
  </ScrollView>
);

function Search() {
  const { t, catalog, label, user, rtl } = useSession();
  const [text_, setText] = useState('');
  const [q, setQ] = useState('');
  const [cityId, setCityId] = useState<number | null>(user!.city_id);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [verified, setVerified] = useState(false);
  const [available, setAvailable] = useState(false);
  const [topRated, setTopRated] = useState(false);
  const [favorites, setFavorites] = useState(false);
  const [sort, setSort] = useState<'score' | 'rating' | 'price'>('score');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // La recherche part une demi-seconde après la dernière frappe.
  const onType = (v: string) => {
    setText(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setQ(v.trim()), 500);
  };

  const params = new URLSearchParams({ sort });
  if (q) params.set('q', q);
  if (cityId) params.set('cityId', String(cityId));
  if (categoryId) params.set('categoryId', String(categoryId));
  if (verified) params.set('verified', '1');
  if (available) params.set('available', '1');
  if (topRated) params.set('minRating', '4');
  if (favorites) params.set('favorites', '1');
  const list = useResource<Provider[]>(`/providers?${params.toString()}`);

  if (!catalog) return <Loading />;
  return (
    <Screen onRefresh={list.reload}>
      <View style={{ backgroundColor: Colors.card, borderRadius: Radius.pill, borderWidth: 1, borderColor: Colors.border, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', paddingHorizontal: Spacing.lg, gap: 8 }}>
        <Ionicons name="search" size={20} color={Colors.textSecondary} />
        <TextInput
          value={text_}
          onChangeText={onType}
          placeholder={t('searchArtisan')}
          placeholderTextColor="#98A5A3"
          accessibilityLabel={t('searchArtisan')}
          style={{ flex: 1, minHeight: 50, fontSize: 16, color: Colors.text, textAlign: rtl ? 'right' : 'left' }}
        />
      </View>

      <Strip>
        <Pill label={t('allCities')} on={cityId === null} onPress={() => setCityId(null)} />
        {catalog.cities.map((c) => (
          <Pill key={c.id} label={label(c)} on={cityId === c.id} onPress={() => setCityId(c.id)} />
        ))}
      </Strip>
      <Strip>
        <Pill label={t('allTrades')} on={categoryId === null} onPress={() => setCategoryId(null)} />
        {catalog.categories.map((c) => (
          <Pill key={c.id} label={label(c)} on={categoryId === c.id} onPress={() => setCategoryId(c.id)} />
        ))}
      </Strip>
      <Strip>
        <Pill icon="shield-checkmark" label={t('badge_verified')} on={verified} onPress={() => setVerified(!verified)} />
        <Pill icon="time" label={t('availableNow')} on={available} onPress={() => setAvailable(!available)} />
        <Pill icon="star" label={t('fourStars')} on={topRated} onPress={() => setTopRated(!topRated)} />
        <Pill icon="heart" label={t('favorites')} on={favorites} onPress={() => setFavorites(!favorites)} />
      </Strip>
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        <Txt variant="small" color={Colors.textSecondary}>{t('sortBy')}</Txt>
        {(['score', 'rating', 'price'] as const).map((s) => (
          <Pressable key={s} onPress={() => setSort(s)} accessibilityRole="radio" accessibilityState={{ checked: sort === s }} hitSlop={6}>
            <Text style={[text.smallBold, { color: sort === s ? Colors.primary : Colors.textSecondary, textDecorationLine: sort === s ? 'underline' : 'none' }]}>
              {t(`sort_${s}` as TKey)}
            </Text>
          </Pressable>
        ))}
      </Row>

      <Loader state={list}>
        {(providers) =>
          providers.length === 0 ? (
            <Empty icon="people-outline" title={t('noArtisan')} hint={t('noArtisanHint')} />
          ) : (
            <>
              <Txt variant="small" color={Colors.textSecondary}>{t('artisansFound', { n: providers.length })}</Txt>
              {providers.map((p) => (
                <ProviderCard key={p.id} provider={p} onPress={() => router.push(`/pro/${p.id}`)} />
              ))}
            </>
          )
        }
      </Loader>
    </Screen>
  );
}

interface Stats {
  views: number;
  leads: number;
  offers: number;
  responseRate: number | null;
  acceptanceRate: number | null;
  responseMinutes: number | null;
  upcoming: number;
  completed: number;
  reviews: number;
  rating: number | null;
  earned: number;
  earnedMonth: number;
  balance: number;
  badges: BadgeKind[];
  isPremium: boolean;
  tips: string[];
}

const TIP_ROUTES: Record<string, '/pro-profile' | '/pro-docs'> = {
  photo: '/pro-profile',
  gallery: '/pro-profile',
  prices: '/pro-profile',
  hours: '/pro-profile',
  documents: '/pro-docs',
  respond_faster: '/pro-profile',
};

function Dashboard() {
  const { t } = useSession();
  const stats = useResource<Stats>('/provider/stats');
  const pct = (n: number | null) => (n === null ? '—' : `${n} %`);
  const delay = (m: number | null) => (m === null ? '—' : m < 60 ? t('minutesShort', { n: m }) : t('hoursShort', { n: Math.round(m / 60) }));

  return (
    <Screen onRefresh={stats.reload}>
      <Loader state={stats}>
        {(s) => (
          <>
            <View style={{ backgroundColor: Colors.primary, borderRadius: Radius.lg, padding: Spacing.xl, gap: 4 }}>
              <Txt variant="small" color="#CFE7E1">{t('earnedMonth')}</Txt>
              <Text style={{ fontSize: 34, fontWeight: '800', color: '#fff' }}>{t('priceDh', { n: s.earnedMonth })}</Text>
              <Txt variant="small" color="#CFE7E1">{t('earnedTotal', { n: s.earned })}</Txt>
            </View>

            {s.badges.length ? <Badges badges={s.badges} /> : null}

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md }}>
              <Stat icon="eye-outline" value={s.views} label={t('statViews')} tint={0} />
              <Stat icon="mail-unread-outline" value={s.leads} label={t('statLeads')} tint={1} />
              <Stat icon="chatbubbles-outline" value={pct(s.responseRate)} label={t('statResponseRate')} tint={3} />
              <Stat icon="timer-outline" value={delay(s.responseMinutes)} label={t('statResponseTime')} tint={2} />
              <Stat icon="thumbs-up-outline" value={pct(s.acceptanceRate)} label={t('statAcceptance')} tint={0} />
              <Stat icon="calendar-outline" value={s.upcoming} label={t('statUpcoming')} tint={3} />
              <Stat icon="checkmark-done-outline" value={s.completed} label={t('statCompleted')} tint={1} />
              <Stat icon="star-outline" value={s.rating === null ? '—' : `${s.rating.toFixed(1)} (${s.reviews})`} label={t('statRating')} tint={2} />
            </View>

            {s.tips.length > 0 ? (
              <>
                <Section title={t('tipsTitle')} />
                <Card>
                  {s.tips.map((tip, i) => (
                    <MenuItem key={tip} icon="bulb-outline" tint={i + 2} title={t(`tip_${tip}` as TKey)} onPress={() => router.push(TIP_ROUTES[tip] ?? '/pro-profile')} />
                  ))}
                </Card>
              </>
            ) : (
              <Notice tone="success" text={t('tipsDone')} />
            )}

            <Section title={t('myTools')} />
            <Card>
              <MenuItem icon="calendar-outline" tint={0} title={t('agenda')} hint={t('agendaHint')} onPress={() => router.push('/pro-agenda')} />
              <MenuItem icon="star-outline" tint={2} title={t('myReviews')} hint={t('myReviewsHint')} onPress={() => router.push('/pro-reviews')} />
              <MenuItem icon="shield-checkmark-outline" tint={3} title={t('documents')} hint={t('documentsHint')} onPress={() => router.push('/pro-docs')} />
              <MenuItem icon="wallet-outline" tint={1} title={t('wallet')} hint={t('priceDh', { n: s.balance })} onPress={() => router.push('/wallet')} />
            </Card>
            {s.isPremium ? null : <Notice text={t('premiumTeaser')} />}
          </>
        )}
      </Loader>
    </Screen>
  );
}
