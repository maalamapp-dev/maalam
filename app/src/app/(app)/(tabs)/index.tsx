// Accueil. Client : décrire son besoin, choisir un métier, découvrir des artisans.
// Artisan : les demandes de sa ville.

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { JobCard } from '@/components/job-card';
import { ProviderCard } from '@/components/provider-card';
import {
  Badge, Card, Chips, Empty, Hero, IconCircle, Loader, Loading, Notice, Row, Screen, Section, Txt, text, type IconName,
} from '@/components/ui';
import { Colors, Radius, Shadow, Spacing, tintOf } from '@/constants/theme';
import { api, type Category, type JobSummary, type Provider } from '@/lib/api';
import { useResource } from '@/lib/hooks';
import type { TKey } from '@/lib/i18n';
import { useSession } from '@/lib/session';

interface Announcement {
  id: number;
  title_fr: string;
  title_ar: string;
  body_fr: string;
  body_ar: string;
}

export default function Home() {
  const { mode } = useSession();
  return mode === 'provider' ? <ProviderFeed /> : <ClientHome />;
}

/** Enlève accents et majuscules pour comparer des mots tapés librement. */
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Métiers dont le nom ou les mots-clés correspondent au texte saisi, les plus proches d'abord. */
function suggest(query: string, categories: Category[]): Category[] {
  const words = plain(query).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3);
  if (!words.length) return [];
  return categories
    .map((c) => {
      const hay = plain(`${c.name_fr} ${c.name_ar} ${c.keywords}`).split(/\s+/);
      const hits = words.filter((w) => hay.some((h) => h.startsWith(w) || w.startsWith(h))).length;
      return { c, hits };
    })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 4)
    .map((x) => x.c);
}

function Announcements({ mode }: { mode: 'client' | 'provider' }) {
  const { lang } = useSession();
  const list = useResource<Announcement[]>(`/announcements?mode=${mode}`);
  return (
    <>
      {(list.data ?? []).map((a) => (
        <View key={a.id} style={{ backgroundColor: Colors.accentSoft, borderRadius: Radius.lg, padding: Spacing.lg, gap: 4 }}>
          <Row gap={8}>
            <Ionicons name="megaphone" size={18} color={Colors.warning} />
            <View style={{ flex: 1 }}>
              <Txt variant="bodyBold" color={Colors.warning}>{(lang === 'ar' && a.title_ar) || a.title_fr}</Txt>
            </View>
          </Row>
          {a.body_fr ? <Txt variant="small">{(lang === 'ar' && a.body_ar) || a.body_fr}</Txt> : null}
        </View>
      ))}
    </>
  );
}

const ACTIVE = ['open', 'booked', 'on_the_way', 'in_progress', 'done_pending'];

/** Rappel des demandes en cours, pour y revenir d'un geste depuis l'accueil. */
function Ongoing() {
  const { t } = useSession();
  const jobs = useResource<JobSummary[]>('/jobs/mine', { pollMs: 30000 });
  const active = (jobs.data ?? []).filter((j) => ACTIVE.includes(j.status)).slice(0, 2);
  if (active.length === 0) return null;
  return (
    <>
      <Section title={t('ongoing')} action={t('seeAll')} onAction={() => router.push('/activity')} />
      {active.map((job) => (
        <JobCard
          key={job.id}
          job={job}
          onPress={() => router.push(`/job/${job.id}`)}
          footer={
            job.status === 'open' ? (
              <Txt variant="smallBold" color={job.offers_count ? Colors.terracotta : Colors.textSecondary}>
                {job.offers_count ? t('offersWaiting', { n: job.offers_count }) : t('noOfferYet')}
              </Txt>
            ) : undefined
          }
        />
      ))}
    </>
  );
}

function ClientHome() {
  const { t, user, catalog, label, rtl, refreshUser } = useSession();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [allCategories, setAllCategories] = useState(false);
  const [pickCity, setPickCity] = useState(false);
  const cityId = user!.city_id ?? catalog?.cities[0]?.id ?? null;
  const top = useResource<Provider[]>(cityId ? `/providers?cityId=${cityId}` : null);

  if (!catalog) return <Loading />;
  const city = catalog.cities.find((c) => c.id === cityId);
  const matches = suggest(query, catalog.categories);
  const shown = allCategories ? catalog.categories : catalog.categories.slice(0, 9);
  const openJob = (c: Category, extra: Record<string, string> = {}) =>
    router.push({ pathname: '/new-job', params: { categoryId: String(c.id), ...extra } });

  const header = (
    <Hero style={{ paddingTop: insets.top }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ fontSize: 22, fontWeight: '800', color: '#fff' }}>{t('appName')}</Text>
        <Pressable
          onPress={() => setPickCity(!pickCity)}
          accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: Radius.pill, paddingHorizontal: 12, paddingVertical: 6 }}>
          <Ionicons name="location" size={14} color="#fff" />
          <Text style={[text.smallBold, { color: '#fff' }]}>{city ? label(city) : t('city')}</Text>
          <Ionicons name={pickCity ? 'chevron-up' : 'chevron-down'} size={14} color="#fff" />
        </Pressable>
      </Row>
      {pickCity ? (
        <View style={{ backgroundColor: Colors.card, borderRadius: Radius.lg, padding: Spacing.md }}>
          <Chips
            value={cityId}
            onChange={async (id) => {
              setPickCity(false);
              await api('PATCH', '/me', { cityId: id });
              await refreshUser();
            }}
            options={catalog.cities.map((c) => ({ value: c.id, label: label(c) }))}
          />
        </View>
      ) : null}
      <View style={{ gap: 2 }}>
        <Txt variant="small" color="#CFE7E1">{t('helloName', { name: user!.name.split(' ')[0]! })}</Txt>
        <Txt variant="title" color="#fff">{t('whatNeed')}</Txt>
      </View>
      <View style={{ backgroundColor: Colors.card, borderRadius: Radius.lg, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', paddingHorizontal: Spacing.md, gap: 8, ...Shadow }}>
        <Ionicons name="search" size={20} color={Colors.textSecondary} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('describeProblem')}
          placeholderTextColor="#98A5A3"
          accessibilityLabel={t('describeProblem')}
          style={{ flex: 1, minHeight: 52, fontSize: 16, color: Colors.text, textAlign: rtl ? 'right' : 'left' }}
        />
      </View>
      {query.trim().length >= 3 ? (
        <View style={{ backgroundColor: Colors.card, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.sm }}>
          <Txt variant="small" color={Colors.textSecondary}>{matches.length ? t('suggestedTrades') : t('noSuggestion')}</Txt>
          {matches.map((c, i) => (
            <Pressable key={c.id} onPress={() => openJob(c, { q: query.trim() })} accessibilityRole="button">
              <Row gap={10}>
                <IconCircle name={`${c.icon}-outline` as IconName} tint={i} size={36} />
                <View style={{ flex: 1 }}>
                  <Txt variant="bodyBold">{label(c)}</Txt>
                </View>
                <Ionicons name={rtl ? 'arrow-back' : 'arrow-forward'} size={18} color={Colors.primary} />
              </Row>
            </Pressable>
          ))}
        </View>
      ) : null}
    </Hero>
  );

  return (
    <Screen header={header}>
      <Announcements mode="client" />
      <Ongoing />

      <Pressable
        onPress={() => router.push({ pathname: '/new-job', params: { urgent: '1' } })}
        accessibilityRole="button"
        style={({ pressed }) => ({ backgroundColor: Colors.terracotta, borderRadius: Radius.lg, padding: Spacing.lg, opacity: pressed ? 0.85 : 1, overflow: 'hidden' })}>
        <Row gap={12}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="flash" size={24} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Txt variant="bodyBold" color="#fff">{t('urgentTitle')}</Txt>
            <Txt variant="small" color="#FBE9E3">{t('urgentHint')}</Txt>
          </View>
          <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={20} color="#fff" />
        </Row>
      </Pressable>

      <Section
        title={t('allTrades')}
        action={allCategories ? t('showLess') : t('showAll')}
        onAction={() => setAllCategories(!allCategories)}
      />
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: Spacing.md }}>
        {shown.map((c, i) => (
          <Pressable
            key={c.id}
            accessibilityRole="button"
            accessibilityLabel={label(c)}
            onPress={() => openJob(c)}
            style={({ pressed }) => ({
              flexBasis: '30%',
              flexGrow: 1,
              backgroundColor: Colors.card,
              borderRadius: Radius.lg,
              borderWidth: 1,
              borderColor: Colors.border,
              paddingVertical: Spacing.lg,
              paddingHorizontal: 4,
              alignItems: 'center',
              gap: Spacing.sm,
              opacity: pressed ? 0.7 : 1,
              ...Shadow,
            })}>
            <IconCircle name={`${c.icon}-outline` as IconName} tint={i} size={50} bg={tintOf(i).bg} fg={tintOf(i).fg} />
            <Text style={[text.smallBold, { textAlign: 'center', fontSize: 12 }]} numberOfLines={2}>{label(c)}</Text>
          </Pressable>
        ))}
      </View>

      {top.data && top.data.length > 0 ? (
        <>
          <Section title={t('recommended')} action={t('showAll')} onAction={() => router.push('/explore')} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -Spacing.lg }} contentContainerStyle={{ gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingBottom: 6 }}>
            {top.data.slice(0, 8).map((p) => (
              <ProviderCard key={p.id} provider={p} width={280} onPress={() => router.push(`/pro/${p.id}`)} />
            ))}
          </ScrollView>
        </>
      ) : null}

      <Section title={t('howItWorks')} />
      <Card>
        {(['step1', 'step2', 'step3'] as const).map((k, i) => (
          <Row key={k} gap={12} style={{ alignItems: 'flex-start' }}>
            <IconCircle name={(['create-outline', 'pricetags-outline', 'checkmark-done-outline'] as const)[i]!} tint={i} size={38} />
            <View style={{ flex: 1, paddingTop: 6 }}>
              <Txt>{t(k)}</Txt>
            </View>
          </Row>
        ))}
      </Card>

      <Pressable onPress={() => router.push('/referral')} accessibilityRole="button" style={{ backgroundColor: Colors.primarySoft, borderRadius: Radius.lg, padding: Spacing.lg }}>
        <Row gap={12}>
          <IconCircle name="gift-outline" bg={Colors.card} size={44} />
          <View style={{ flex: 1 }}>
            <Txt variant="bodyBold" color={Colors.primaryDark}>{t('referralTitle')}</Txt>
            <Txt variant="small" color={Colors.textSecondary}>{t('referralTeaser')}</Txt>
          </View>
        </Row>
      </Pressable>
    </Screen>
  );
}

type FeedJob = JobSummary & {
  client_name: string;
  offers_count: number;
  photos_count: number;
  my_offer_id: number | null;
  my_offer_price: number | null;
  my_offer_status: string | null;
};

function ProviderFeed() {
  const { t, user } = useSession();
  const insets = useSafeAreaInsets();
  const feed = useResource<FeedJob[]>('/provider/feed', { pollMs: 30000 });
  const count = feed.data?.length ?? 0;

  const header = (
    <Hero style={{ paddingTop: insets.top }}>
      <Txt variant="small" color="#CFE7E1">{t('helloName', { name: user!.name.split(' ')[0]! })}</Txt>
      <Txt variant="title" color="#fff">{t('feedTitle')}</Txt>
      <Txt color="#CFE7E1">{t('feedCount', { n: count })}</Txt>
    </Hero>
  );

  return (
    <Screen onRefresh={feed.reload} header={header}>
      <Announcements mode="provider" />
      <Loader state={feed}>
        {(jobs) =>
          jobs.length === 0 ? (
            <Empty icon="search-outline" title={t('feedEmpty')} hint={t('feedEmptyHint')} />
          ) : (
            jobs.map((job) => (
              <JobCard
                key={job.id}
                job={{ ...job, status: 'open' }}
                showStatus={false}
                onPress={() => router.push(`/job/${job.id}`)}
                footer={
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Row gap={10}>
                      <Txt variant="small" color={Colors.textSecondary}>
                        {job.budget ? t('clientBudget', { n: job.budget }) : t('offersCount', { n: job.offers_count })}
                      </Txt>
                      {job.photos_count > 0 ? (
                        <Row gap={3}>
                          <Ionicons name="image-outline" size={14} color={Colors.textSecondary} />
                          <Txt variant="small" color={Colors.textSecondary}>{job.photos_count}</Txt>
                        </Row>
                      ) : null}
                    </Row>
                    {job.my_offer_status && job.my_offer_status !== 'withdrawn' ? (
                      <Badge
                        tone="info"
                        label={`${t(`of_${job.my_offer_status}` as TKey)} · ${t('priceDh', { n: job.my_offer_price! })}`}
                      />
                    ) : null}
                  </Row>
                }
              />
            ))
          )
        }
      </Loader>
      {feed.error ? null : <Notice text={t('feedTip')} />}
    </Screen>
  );
}
