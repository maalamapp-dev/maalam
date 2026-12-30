// Profil public d'un artisan : présentation, badges, réalisations, tarifs, avis.

import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Share, View } from 'react-native';

import { Badges, Stars, priceRange } from '@/components/provider-card';
import { Avatar, Button, Card, Chips, ErrorText, Field, Hero, Loader, Notice, Photo, Row, Screen, Section, Txt, type IconName } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { API_URL, api, type ProviderDetail, type Review } from '@/lib/api';
import { useAction, useResource } from '@/lib/hooks';
import type { TKey } from '@/lib/i18n';
import { useSession } from '@/lib/session';

/** Ligne d'information : icône, intitulé, valeur. */
function Info({ icon, title, value }: { icon: IconName; title: string; value: string }) {
  return (
    <Row gap={10} style={{ alignItems: 'flex-start' }}>
      <Ionicons name={icon} size={18} color={Colors.primary} style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}>
        <Txt variant="small" color={Colors.textSecondary}>{title}</Txt>
        <Txt>{value}</Txt>
      </View>
    </Row>
  );
}

const REASONS = ['fake', 'behavior', 'off_platform', 'other'] as const;

/** Signalement discret en bas du profil : il part à l'équipe, l'artisan n'en est pas informé. */
function ReportProfile({ id }: { id: number }) {
  const { t, user } = useSession();
  const action = useAction();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [reason, setReason] = useState<(typeof REASONS)[number]>('other');
  const [detail, setDetail] = useState('');
  if (user?.id === id) return null;
  if (sent) return <Notice tone="success" text={t('profileReported')} />;
  if (!open) return <Button title={t('reportProfile')} variant="ghost" icon="flag-outline" onPress={() => setOpen(true)} />;
  return (
    <Card>
      <Txt variant="heading">{t('reportProfile')}</Txt>
      <Txt variant="label">{t('reportReason')}</Txt>
      <Chips value={reason} onChange={setReason} options={REASONS.map((r) => ({ value: r, label: t(`report_${r}` as TKey) }))} />
      <Field accessibilityLabel={t('reportDetail')} placeholder={t('reportDetail')} value={detail} onChangeText={setDetail} multiline maxLength={1000} />
      <ErrorText error={action.error} />
      <Row>
        <Button title={t('cancel')} variant="secondary" style={{ flex: 1 }} onPress={() => setOpen(false)} />
        <Button
          title={t('reportSend')}
          variant="danger"
          style={{ flex: 1 }}
          busy={action.busy}
          onPress={() => void action.run(async () => {
            await api('POST', `/providers/${id}/report`, { reason, detail: detail.trim() });
            setSent(true);
          })}
        />
      </Row>
    </Card>
  );
}

const CRITERIA = ['quality', 'punctuality', 'communication', 'value'] as const;

/** Moyenne par critère, calculée sur les avis qui l'ont renseigné. */
function Averages({ reviews }: { reviews: Review[] }) {
  const { t } = useSession();
  const rows = CRITERIA.map((c) => {
    const marks = reviews.map((r) => r[`rating_${c}`]).filter((n): n is number => n !== null);
    return { c, avg: marks.length ? marks.reduce((a, b) => a + b, 0) / marks.length : null };
  }).filter((r) => r.avg !== null);
  if (!rows.length) return null;
  return (
    <Card>
      {rows.map(({ c, avg }) => (
        <Row key={c} gap={10}>
          <View style={{ width: 120 }}>
            <Txt variant="small">{t(`crit_${c}` as TKey)}</Txt>
          </View>
          <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: Colors.border }}>
            <View style={{ width: `${(avg! / 5) * 100}%`, height: 8, borderRadius: 4, backgroundColor: Colors.accent }} />
          </View>
          <Txt variant="smallBold">{avg!.toFixed(1)}</Txt>
        </Row>
      ))}
    </Card>
  );
}

export default function ProviderPublic() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, label, user, lang } = useSession();
  const state = useResource<ProviderDetail>(`/providers/${id}`);
  const action = useAction();

  const toggleFavorite = (p: ProviderDetail) =>
    action.run(async () => {
      state.setData({ ...p, is_favorite: !p.is_favorite });
      await api('PUT', `/favorites/${p.id}`, { on: !p.is_favorite });
    });

  const header = (p: ProviderDetail) => (
    <Hero>
      <Row gap={14} style={{ alignItems: 'flex-start' }}>
        <View style={{ borderWidth: 3, borderColor: '#fff', borderRadius: 44 }}>
          <Avatar fileId={p.photo} name={p.display_name} size={78} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Txt variant="title" color="#fff">{p.display_name}</Txt>
          <Txt variant="small" color="#CFE7E1">
            {label({ fr: p.city_fr, ar: p.city_ar })} · {t('yearsExp', { n: p.years_experience })}
          </Txt>
          <Row gap={6}>
            {p.rating !== null && p.rating_count > 0 ? (
              <>
                <Ionicons name="star" size={16} color={Colors.accent} />
                <Txt variant="bodyBold" color="#fff">{p.rating.toFixed(1)}</Txt>
                <Txt variant="small" color="#CFE7E1">({p.rating_count})</Txt>
              </>
            ) : (
              <Txt variant="small" color="#CFE7E1">{t('newProvider')}</Txt>
            )}
            <Txt variant="small" color="#CFE7E1">· {t('jobsDone', { n: p.jobs_done })}</Txt>
          </Row>
        </View>
        <Pressable
          onPress={() => toggleFavorite(p)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('favorites')}
          style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={p.is_favorite ? 'heart' : 'heart-outline'} size={24} color={p.is_favorite ? '#FFB4A3' : '#fff'} />
        </Pressable>
      </Row>
      <View style={{ flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: Radius.pill, paddingHorizontal: 12, paddingVertical: 5 }}>
        <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: p.available ? '#7CF0A6' : '#F5B7A8' }} />
        <Txt variant="small" color="#fff">{p.available ? t('availableNow') : t('unavailableNow')}</Txt>
      </View>
    </Hero>
  );

  const p = state.data;
  const self = p?.id === user!.id;

  return (
    <Screen
      onRefresh={state.reload}
      header={p ? header(p) : undefined}
      footer={
        p && !self ? (
          <Button
            title={t('askQuote')}
            variant="accent"
            icon="document-text-outline"
            onPress={() =>
              router.push({
                pathname: '/new-job',
                params: {
                  providerId: String(p.id),
                  providerName: p.display_name,
                  cats: p.categories.map((c) => c.id).join(','),
                  ...(p.categories.length === 1 ? { categoryId: String(p.categories[0]!.id) } : {}),
                },
              })
            }
          />
        ) : undefined
      }>
      <Stack.Screen options={{ title: p?.display_name ?? t('artisan') }} />
      <Loader state={state}>
        {(p) => {
          const price = priceRange(p, t);
          return (
            <>
              <Badges badges={p.badges} />
              <Card>
                <Txt>{p.bio}</Txt>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {p.categories.map((c) => (
                    <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Colors.primarySoft, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 5 }}>
                      <Ionicons name={`${c.icon}-outline` as IconName} size={14} color={Colors.primary} />
                      <Txt variant="small" color={Colors.primaryDark}>{label(c)}</Txt>
                    </View>
                  ))}
                </View>
              </Card>

              {p.photos.length > 0 ? (
                <>
                  <Section title={t('gallery')} />
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -Spacing.lg }} contentContainerStyle={{ gap: Spacing.sm, paddingHorizontal: Spacing.lg }}>
                    {p.photos.map((ph) => (
                      <Photo key={ph.id} fileId={ph.file_id} size={150} />
                    ))}
                  </ScrollView>
                </>
              ) : null}

              {p.prices.length > 0 ? (
                <>
                  <Section title={t('priceList')} />
                  <Card>
                    {p.prices.map((x, i) => (
                      <Row key={i} style={{ justifyContent: 'space-between', borderTopWidth: i ? 1 : 0, borderTopColor: Colors.border, paddingTop: i ? 10 : 0 }}>
                        <Txt style={{ flex: 1 }}>{x.label}</Txt>
                        <Txt variant="bodyBold" color={Colors.primary}>{t('priceDh', { n: x.price })}</Txt>
                      </Row>
                    ))}
                    <Txt variant="small" color={Colors.textSecondary}>{t('pricesNote')}</Txt>
                  </Card>
                </>
              ) : null}

              <Section title={t('practicalInfo')} />
              <Card>
                {price ? <Info icon="pricetag-outline" title={t('priceIndicative')} value={price} /> : null}
                {p.hours ? <Info icon="time-outline" title={t('hours')} value={p.hours} /> : null}
                {p.areas ? <Info icon="map-outline" title={t('areasServed')} value={p.areas} /> : null}
                <Info
                  icon="language-outline"
                  title={t('languages')}
                  value={p.languages.split(',').filter(Boolean).map((l) => t(`lang_${l}` as TKey)).join(' · ')}
                />
                {p.certifications ? <Info icon="school-outline" title={t('certifications')} value={p.certifications} /> : null}
                {p.response_minutes !== null ? (
                  <Info
                    icon="flash-outline"
                    title={t('statResponseTime')}
                    value={p.response_minutes < 60 ? t('minutesShort', { n: p.response_minutes }) : t('hoursShort', { n: Math.round(p.response_minutes / 60) })}
                  />
                ) : null}
              </Card>
              {price ? <Notice text={t('priceDisclaimer')} /> : null}

              <Section title={`${t('reviews')} (${p.rating_count})`} />
              <Averages reviews={p.reviews} />
              {p.reviews.length === 0 ? <Txt color={Colors.textSecondary}>{t('noReviews')}</Txt> : null}
              {p.reviews.map((r) => (
                <Card key={r.id}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Row gap={8}>
                      <Avatar name={r.author} size={32} />
                      <View>
                        <Txt variant="bodyBold">{r.author}</Txt>
                        <Txt variant="small" color={Colors.textSecondary}>
                          {new Date(r.created_at).toLocaleDateString(lang === 'ar' ? 'ar-MA' : 'fr-FR', { month: 'long', year: 'numeric' })}
                        </Txt>
                      </View>
                    </Row>
                    <Stars value={r.rating} />
                  </Row>
                  <Txt variant="small" color={Colors.textSecondary}>{r.job_title}</Txt>
                  {r.comment ? <Txt>{r.comment}</Txt> : null}
                  {r.reply ? (
                    <View style={{ backgroundColor: Colors.primarySoft, borderRadius: Radius.md, padding: Spacing.md, gap: 2 }}>
                      <Txt variant="smallBold" color={Colors.primaryDark}>{t('artisanReply')}</Txt>
                      <Txt variant="small">{r.reply}</Txt>
                    </View>
                  ) : null}
                </Card>
              ))}

              <Button
                title={t('shareProfile')}
                variant="ghost"
                icon="share-social-outline"
                onPress={() => void Share.share({ message: `${t('shareProfileText', { name: p.display_name })}\n${API_URL}/artisan/${p.id}` }).catch(() => undefined)}
              />
              <ReportProfile id={p.id} />
            </>
          );
        }}
      </Loader>
    </Screen>
  );
}
