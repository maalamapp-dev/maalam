// Détail d'une mission. Le contenu dépend du rôle de la personne :
// client (offres, réservation, confirmation), candidat (proposer un prix),
// artisan retenu (étapes de la mission).

import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Linking, ScrollView, View } from 'react-native';

import { DatePicker, slotDate, type Slot } from '@/components/date-picker';
import {
  Avatar, Badge, Button, Card, Chips, ErrorText, Field, Loader, Notice, Photo, Rating, Row, Screen, StarsInput,
  StatusBadge, Txt, confirmAction,
} from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { api, type JobDetail, type Offer } from '@/lib/api';
import { formatDateTime, isPast } from '@/lib/format';
import { useAction, useResource } from '@/lib/hooks';
import type { TKey } from '@/lib/i18n';
import { useSession } from '@/lib/session';

type Run = (fn: () => Promise<unknown>) => void;

/** Numéro au format attendu par wa.me : chiffres seulement, indicatif compris. */
const whatsapp = (phone: string) => Linking.openURL(`https://wa.me/${phone.replace(/\D/g, '')}`);

export default function JobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, label } = useSession();
  const state = useResource<JobDetail>(`/jobs/${id}`, { pollMs: 15000 });
  const action = useAction();

  // Lance une action puis recharge la mission pour afficher son nouvel état.
  const run: Run = (fn) => void action.run(fn).then(() => state.reload());

  return (
    <Screen onRefresh={state.reload}>
      <Stack.Screen options={{ title: state.data ? label({ fr: state.data.category_fr, ar: state.data.category_ar }) : '' }} />
      <Loader state={state}>
        {(job) => (
          <>
            <Card style={job.urgent ? { borderColor: Colors.terracotta } : null}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}>
                  <Txt variant="heading">{job.title}</Txt>
                </View>
                <StatusBadge status={job.status} />
              </Row>
              {job.urgent || job.invite_only ? (
                <Row gap={6}>
                  {job.urgent ? <Badge tone="danger" label={t('urgent')} /> : null}
                  {job.invite_only ? <Badge tone="warn" label={t('directRequest')} /> : null}
                </Row>
              ) : null}
              <Row gap={6}>
                <Ionicons name="location-outline" size={16} color={Colors.textSecondary} />
                <Txt variant="small" color={Colors.textSecondary}>
                  {[job.district, label({ fr: job.city_fr, ar: job.city_ar })].filter(Boolean).join(', ')}
                </Txt>
              </Row>
              <Row gap={6}>
                <Ionicons name="calendar-outline" size={16} color={Colors.textSecondary} />
                <Txt variant="small" color={Colors.textSecondary}>
                  {formatDateTime(job.scheduled_at, lang)}
                  {job.duration_hours ? ` · ${t('hoursShort', { n: job.duration_hours })}` : ''}
                </Txt>
              </Row>
              {job.description ? <Txt>{job.description}</Txt> : null}
              {job.photos.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
                  {job.photos.map((p) => (
                    <Photo key={p} fileId={p} size={110} />
                  ))}
                </ScrollView>
              ) : null}
              {job.budget && job.status === 'open' ? (
                <Txt variant="small" color={Colors.textSecondary}>{t('clientBudget', { n: job.budget })}</Txt>
              ) : null}
            </Card>

            <Timeline job={job} />
            <ErrorText error={action.error} />

            {job.cancel_reason === 'client_absent' ? <Notice tone="warn" text={t('cancelClientAbsent')} /> : null}
            {job.role === 'client' && ['cancelled', 'expired'].includes(job.status) ? (
              <>
                <Button
                  title={t('republish')}
                  icon="refresh"
                  onPress={() =>
                    router.push({
                      pathname: '/new-job',
                      params: { categoryId: String(job.category_id ?? ''), q: job.title, desc: job.description, district: job.district },
                    })
                  }
                />
                <Txt variant="small" color={Colors.textSecondary}>{t('republishHint')}</Txt>
              </>
            ) : null}
            {job.dispute?.status === 'open' ? <Notice tone="danger" text={t('disputeOpen')} /> : null}
            {job.dispute?.status === 'resolved' ? (
              <Notice text={t('disputeResolved', { text: job.dispute.resolution ?? '' })} />
            ) : null}

            {job.role === 'client' ? <ClientView job={job} run={run} busy={action.busy} /> : null}
            {job.role === 'candidate' ? <CandidateView job={job} run={run} busy={action.busy} /> : null}
            {job.role === 'provider' ? <ProviderView job={job} run={run} busy={action.busy} /> : null}
          </>
        )}
      </Loader>
    </Screen>
  );
}

interface ViewProps {
  job: JobDetail;
  run: Run;
  busy: boolean;
}

// --- Suivi : les étapes d'une mission réservée ---------------------------------

const TRACK = ['booked', 'on_the_way', 'in_progress', 'done_pending', 'completed'] as const;

function Timeline({ job }: { job: JobDetail }) {
  const { t, rtl } = useSession();
  const at = TRACK.indexOf(job.status as (typeof TRACK)[number]);
  if (at < 0) return null;
  return (
    <Card>
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' }}>
        {TRACK.map((s, i) => (
          <View key={s} style={{ flex: i === 0 ? 0 : 1, flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center' }}>
            {i > 0 ? <View style={{ flex: 1, height: 3, backgroundColor: i <= at ? Colors.primary : Colors.border }} /> : null}
            <View
              style={{
                width: 26,
                height: 26,
                borderRadius: 13,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: i <= at ? Colors.primary : Colors.card,
                borderWidth: 2,
                borderColor: i <= at ? Colors.primary : Colors.border,
              }}>
              {i <= at ? <Ionicons name="checkmark" size={15} color="#fff" /> : null}
            </View>
          </View>
        ))}
      </View>
      <Txt variant="bodyBold" color={Colors.primary}>{t(`st_${job.status}` as TKey)}</Txt>
    </Card>
  );
}

// --- Report du rendez-vous et absence, communs aux deux rôles --------------------

function Appointment({ job, run, busy }: ViewProps) {
  const { t, lang, user } = useSession();
  const [open, setOpen] = useState(false);
  const [slot, setSlot] = useState<Slot>({ dayOffset: null, hour: null });
  const isClient = job.role === 'client';
  const late = isPast(job.scheduled_at);
  const canNoShow = late && (['booked', 'on_the_way'].includes(job.status) || (job.status === 'in_progress' && !isClient));
  const when = slotDate(slot);
  const answer = (accept: boolean) => run(() => api('POST', `/jobs/${job.id}/reschedule/answer`, { accept }));

  return (
    <>
      {job.proposed_at && job.status === 'booked' ? (
        <Card style={{ borderColor: Colors.accent }}>
          <Row gap={8}>
            <Ionicons name="time-outline" size={20} color={Colors.warning} />
            <View style={{ flex: 1 }}>
              <Txt variant="bodyBold">{t('rescheduleProposed', { date: formatDateTime(job.proposed_at, lang) })}</Txt>
            </View>
          </Row>
          {job.proposed_by === user!.id ? (
            <>
              <Txt variant="small" color={Colors.textSecondary}>{t('rescheduleWaiting')}</Txt>
              <Button title={t('rescheduleWithdraw')} variant="secondary" busy={busy} onPress={() => answer(false)} />
            </>
          ) : (
            <Row>
              <Button title={t('refuse')} variant="secondary" style={{ flex: 1 }} busy={busy} onPress={() => answer(false)} />
              <Button title={t('acceptDate')} style={{ flex: 1 }} busy={busy} onPress={() => answer(true)} />
            </Row>
          )}
        </Card>
      ) : null}

      {job.status === 'booked' && !job.proposed_at ? (
        open ? (
          <Card>
            <Txt variant="heading">{t('reschedule')}</Txt>
            <DatePicker value={slot} onChange={setSlot} />
            <Row>
              <Button title={t('cancel')} variant="secondary" style={{ flex: 1 }} onPress={() => setOpen(false)} />
              <Button
                title={t('propose')}
                style={{ flex: 1 }}
                disabled={!when}
                busy={busy}
                onPress={() =>
                  run(async () => {
                    await api('POST', `/jobs/${job.id}/reschedule`, { scheduledAt: when!.toISOString() });
                    setOpen(false);
                  })
                }
              />
            </Row>
          </Card>
        ) : (
          <Button title={t('reschedule')} variant="secondary" icon="calendar-outline" onPress={() => setOpen(true)} />
        )
      ) : null}

      {canNoShow ? (
        <Button
          title={isClient ? t('noShowProvider') : t('noShowClient')}
          variant="ghost"
          icon="person-remove-outline"
          onPress={() =>
            confirmAction(isClient ? t('noShowProviderConfirm') : t('noShowClientConfirm'), t('yes'), t('no'), () =>
              run(() => api('POST', `/jobs/${job.id}/no-show`)),
            )
          }
        />
      ) : null}
    </>
  );
}

/** Boutons pour joindre l'autre personne, une fois la mission réservée. */
function ContactButtons({ phone, offerId }: { phone: string | null; offerId?: number }) {
  const { t } = useSession();
  return (
    <>
      {phone ? (
        <Row>
          <Button title={t('call')} icon="call-outline" variant="secondary" style={{ flex: 1 }} onPress={() => Linking.openURL(`tel:${phone}`)} />
          <Button title="WhatsApp" icon="logo-whatsapp" variant="secondary" style={{ flex: 1 }} onPress={() => whatsapp(phone)} />
        </Row>
      ) : null}
      {offerId ? <Button title={t('message')} icon="chatbubble-outline" variant="secondary" onPress={() => router.push(`/chat/${offerId}`)} /> : null}
    </>
  );
}

// --- Vue du client -----------------------------------------------------------

function ClientView({ job, run, busy }: ViewProps) {
  const { t } = useSession();
  const accepted = job.offers.find((o) => o.status === 'accepted');
  const pending = job.offers.filter((o) => o.status === 'pending');
  const engaged = ['booked', 'on_the_way', 'in_progress', 'done_pending', 'completed', 'disputed'].includes(job.status);

  const cancel = () =>
    confirmAction(t('cancelConfirm'), t('yes'), t('no'), () => run(() => api('POST', `/jobs/${job.id}/cancel`)));

  return (
    <>
      {job.status === 'open' && (
        <>
          <Txt variant="heading">{t('offers')}</Txt>
          {pending.length === 0 ? <Notice text={job.invite_only ? t('waitingDirect') : t('waitingOffers')} /> : null}
          {pending.length > 1 ? <Txt variant="small" color={Colors.textSecondary}>{t('compareHint')}</Txt> : null}
          {pending.map((o) => (
            <OfferCard
              key={o.id}
              offer={o}
              best={pending.length > 1 && o.price === Math.min(...pending.map((x) => x.price))}
              actions={
                <>
                  <Button
                    title={`${t('accept')} · ${t('priceDh', { n: o.price })}`}
                    busy={busy}
                    onPress={() =>
                      confirmAction(t('acceptConfirm', { name: o.provider_name, price: o.price }), t('yes'), t('no'), () =>
                        run(() => api('POST', `/offers/${o.id}/accept`)),
                      )
                    }
                  />
                  <Row>
                    <Button title={t('message')} variant="secondary" icon="chatbubble-outline" style={{ flex: 1 }} onPress={() => router.push(`/chat/${o.id}`)} />
                    <Button title={t('viewProfile')} variant="secondary" style={{ flex: 1 }} onPress={() => router.push(`/pro/${o.provider_id}`)} />
                  </Row>
                  <Counter offer={o} run={run} busy={busy} />
                </>
              }
            />
          ))}
          <Button title={t('cancelJob')} variant="danger" onPress={cancel} />
        </>
      )}

      {engaged && accepted && (
        <Card>
          <Txt variant="label" color={Colors.textSecondary}>{t('artisan')}</Txt>
          <Row gap={12}>
            <Avatar fileId={accepted.provider_photo} name={accepted.provider_name} />
            <View style={{ flex: 1 }}>
              <Txt variant="bodyBold">{accepted.business_name || accepted.provider_name}</Txt>
              <Rating value={accepted.rating} count={accepted.rating_count} />
            </View>
            <Txt variant="title" color={Colors.primary}>{t('priceDh', { n: accepted.price })}</Txt>
          </Row>
          <Txt variant="small" color={Colors.textSecondary}>{t('payInCash')}</Txt>
          <ContactButtons phone={job.provider_phone} offerId={accepted.id} />
        </Card>
      )}

      <Appointment job={job} run={run} busy={busy} />

      {['in_progress', 'done_pending'].includes(job.status) && (
        <Card>
          <Txt variant="small" color={Colors.textSecondary}>{t('confirmDoneHint', { price: job.price ?? 0 })}</Txt>
          <Button title={t('confirmDone')} variant="accent" icon="checkmark-circle-outline" busy={busy} onPress={() => run(() => api('POST', `/jobs/${job.id}/confirm`))} />
        </Card>
      )}

      {job.status === 'completed' && !job.myReviewDone ? <ReviewForm job={job} run={run} busy={busy} title={t('leaveReview')} detailed /> : null}
      {job.status === 'completed' ? (
        <>
          <Button title={t('receipt')} variant="secondary" icon="receipt-outline" onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: String(job.id) } })} />
          {job.provider_id ? (
            <Button title={t('bookAgain')} variant="ghost" icon="repeat-outline" onPress={() => router.push(`/pro/${job.provider_id}`)} />
          ) : null}
        </>
      ) : null}
      {['booked', 'on_the_way'].includes(job.status) ? <Button title={t('cancelJob')} variant="danger" onPress={cancel} /> : null}
      <DisputeForm job={job} run={run} busy={busy} />
    </>
  );
}

/** Le client propose un prix plus bas ; l'artisan répond depuis sa propre vue. */
function Counter({ offer, run, busy }: { offer: Offer; run: Run; busy: boolean }) {
  const { t } = useSession();
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState('');
  const n = Number(price);
  if (offer.counter_price !== null) return <Notice tone="warn" text={t('counterWaiting', { price: offer.counter_price })} />;
  if (!open) return <Button title={t('counterOffer')} variant="ghost" icon="pricetags-outline" onPress={() => setOpen(true)} />;
  return (
    <Row style={{ alignItems: 'flex-end' }}>
      <View style={{ flex: 1 }}>
        <Field
          accessibilityLabel={t('counterPlaceholder')}
          placeholder={t('counterPlaceholder')}
          value={price}
          onChangeText={(v) => setPrice(v.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
        />
      </View>
      <Button
        title={t('counterSend')}
        busy={busy}
        disabled={n < 20 || n >= offer.price}
        onPress={() => run(() => api('POST', `/offers/${offer.id}/counter`, { price: n }))}
      />
    </Row>
  );
}

function OfferCard({ offer, actions, best }: { offer: Offer; actions: ReactNode; best: boolean }) {
  const { t } = useSession();
  return (
    <Card style={best ? { borderColor: Colors.primary, borderWidth: 1.5 } : null}>
      <Row gap={12}>
        <Avatar fileId={offer.provider_photo} name={offer.provider_name} />
        <View style={{ flex: 1, gap: 2 }}>
          <Row gap={6}>
            <Txt variant="bodyBold">{offer.business_name || offer.provider_name.split(' ')[0]}</Txt>
            {offer.verified ? <Ionicons name="shield-checkmark" size={16} color={Colors.success} /> : null}
          </Row>
          <Rating value={offer.rating} count={offer.rating_count} />
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Txt variant="heading" color={Colors.primary}>{t('priceDh', { n: offer.price })}</Txt>
          {best ? <Badge tone="success" label={t('bestPrice')} /> : null}
        </View>
      </Row>
      <Txt variant="small" color={Colors.textSecondary}>
        {t('yearsExp', { n: offer.years_experience })} · {t('jobsDone', { n: offer.jobs_done })}
      </Txt>
      {offer.message ? <Txt>{offer.message}</Txt> : null}
      {actions}
    </Card>
  );
}

// --- Vue d'un artisan qui n'est pas (encore) retenu ------------------------------

interface ProviderProfile {
  balance: number;
  freeJobsLeft: number;
  commissionPercent: number;
}

const DECLINE_REASONS = ['too_far', 'busy', 'not_my_trade', 'budget', 'other'] as const;

function CandidateView({ job, run, busy }: ViewProps) {
  const { t } = useSession();
  const mine = job.offers[0];
  const profile = useResource<{ profile: ProviderProfile | null }>('/provider/profile');
  const [price, setPrice] = useState(mine ? String(mine.price) : job.budget ? String(job.budget) : '');
  const [message, setMessage] = useState(mine?.message ?? '');
  const [editing, setEditing] = useState(!mine || mine.status === 'withdrawn');
  const [declining, setDeclining] = useState(false);

  if (job.status !== 'open') {
    return mine ? <Notice text={t(`of_${mine.status}` as TKey)} /> : null;
  }

  const p = profile.data?.profile;
  const n = Number(price);
  const commission = p ? Math.ceil((n * p.commissionPercent) / 100) : 0;

  return (
    <>
      <Card>
        <Txt variant="label" color={Colors.textSecondary}>{t('client')}</Txt>
        <Row gap={12}>
          <Avatar name={job.client_name} size={40} />
          <View style={{ flex: 1 }}>
            <Txt variant="bodyBold">{job.client_name}</Txt>
          </View>
          <Rating value={job.client_rating} count={job.client_rating_count} />
        </Row>
        <Txt variant="small" color={Colors.textSecondary}>{t(`prefers_${job.contact_pref}` as TKey)}</Txt>
      </Card>

      {mine && !editing ? (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <Badge tone="info" label={t(`of_${mine.status}` as TKey)} />
            <Txt variant="title" color={Colors.primary}>{t('priceDh', { n: mine.price })}</Txt>
          </Row>
          {mine.message ? <Txt>{mine.message}</Txt> : null}
          {mine.counter_price !== null && mine.status === 'pending' ? (
            <View style={{ backgroundColor: Colors.accentSoft, borderRadius: 14, padding: Spacing.md, gap: Spacing.sm }}>
              <Txt variant="bodyBold">{t('counterReceived', { price: mine.counter_price })}</Txt>
              <Txt variant="small" color={Colors.textSecondary}>{t('counterReceivedHint')}</Txt>
              <Button
                title={t('counterAccept', { price: mine.counter_price })}
                busy={busy}
                onPress={() => run(() => api('POST', `/offers/${mine.id}/counter/answer`, { accept: true }))}
              />
              <Button
                title={t('counterRefuse')}
                variant="secondary"
                busy={busy}
                onPress={() => run(() => api('POST', `/offers/${mine.id}/counter/answer`, { accept: false }))}
              />
            </View>
          ) : null}
          <Button title={t('message')} icon="chatbubble-outline" variant="secondary" onPress={() => router.push(`/chat/${mine.id}`)} />
          <Button title={t('updateOffer')} variant="secondary" onPress={() => setEditing(true)} />
          <Button title={t('withdrawOffer')} variant="danger" busy={busy} onPress={() => run(() => api('POST', `/offers/${mine.id}/withdraw`))} />
        </Card>
      ) : (
        <Card>
          <Txt variant="heading">{mine ? t('updateOffer') : t('makeOffer')}</Txt>
          <Field
            label={t('yourPrice')}
            value={price}
            onChangeText={(v) => setPrice(v.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
          />
          <Field
            label={t('offerMessage')}
            value={message}
            onChangeText={setMessage}
            placeholder={t('offerMessagePlaceholder')}
            multiline
            maxLength={1000}
          />
          {p && n >= 20 ? (
            <Notice
              text={p.freeJobsLeft > 0 ? t('commissionFree', { n: p.freeJobsLeft }) : t('commissionInfo', { n: commission })}
            />
          ) : null}
          <Button
            title={mine ? t('updateOffer') : t('makeOffer')}
            variant="accent"
            disabled={n < 20}
            busy={busy}
            onPress={() =>
              run(async () => {
                await api('POST', `/jobs/${job.id}/offers`, { price: n, message: message.trim() });
                setEditing(false);
              })
            }
          />
        </Card>
      )}

      {!mine || mine.status === 'withdrawn' ? (
        declining ? (
          <Card>
            <Txt variant="label">{t('declineWhy')}</Txt>
            <Chips
              value={null}
              onChange={(reason) =>
                run(async () => {
                  await api('POST', `/jobs/${job.id}/decline`, { reason });
                  router.back();
                })
              }
              options={DECLINE_REASONS.map((r) => ({ value: r, label: t(`decline_${r}` as TKey) }))}
            />
          </Card>
        ) : (
          <Button title={t('notInterested')} variant="ghost" icon="close-circle-outline" onPress={() => setDeclining(true)} />
        )
      ) : null}
    </>
  );
}

// --- Vue de l'artisan retenu -----------------------------------------------------

function ProviderView({ job, run, busy }: ViewProps) {
  const { t } = useSession();
  const offerId = job.offers[0]?.id;
  const step = (status: string) => run(() => api('POST', `/jobs/${job.id}/status`, { status }));

  return (
    <>
      <Card>
        <Txt variant="label" color={Colors.textSecondary}>{t('client')}</Txt>
        <Row gap={12}>
          <Avatar name={job.client_name} />
          <View style={{ flex: 1 }}>
            <Txt variant="bodyBold">{job.client_name}</Txt>
            <Rating value={job.client_rating} count={job.client_rating_count} />
          </View>
          <Txt variant="title" color={Colors.primary}>{t('priceDh', { n: job.price ?? 0 })}</Txt>
        </Row>
        {job.address ? (
          <Row gap={6} style={{ alignItems: 'flex-start' }}>
            <Ionicons name="home-outline" size={16} color={Colors.textSecondary} />
            <View style={{ flex: 1 }}>
              <Txt>{job.address}</Txt>
            </View>
          </Row>
        ) : null}
        <Txt variant="small" color={Colors.textSecondary}>{t(`prefers_${job.contact_pref}` as TKey)}</Txt>
        <ContactButtons phone={job.client_phone} offerId={offerId} />
      </Card>

      {job.status === 'booked' ? <Button title={t('startTrip')} icon="navigate-outline" busy={busy} onPress={() => step('on_the_way')} /> : null}
      {['booked', 'on_the_way'].includes(job.status) ? (
        <Button title={t('arrived')} icon="location-outline" variant={job.status === 'booked' ? 'secondary' : 'primary'} busy={busy} onPress={() => step('in_progress')} />
      ) : null}
      {job.status === 'in_progress' ? <Button title={t('finished')} variant="accent" icon="checkmark-done-outline" busy={busy} onPress={() => step('done_pending')} /> : null}
      {job.status === 'done_pending' ? <Notice tone="warn" text={t('waitingClientConfirm')} /> : null}
      {job.status === 'completed' && !job.myReviewDone ? <ReviewForm job={job} run={run} busy={busy} title={t('rateClient')} /> : null}
      {job.status === 'completed' ? (
        <Button title={t('receipt')} variant="secondary" icon="receipt-outline" onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: String(job.id) } })} />
      ) : null}

      <Appointment job={job} run={run} busy={busy} />

      {['booked', 'on_the_way'].includes(job.status) ? (
        <Button
          title={t('cancelMission')}
          variant="danger"
          onPress={() =>
            confirmAction(t('cancelConfirm'), t('yes'), t('no'), () =>
              run(async () => {
                await api('POST', `/jobs/${job.id}/cancel`);
                router.back();
              }),
            )
          }
        />
      ) : null}
      <DisputeForm job={job} run={run} busy={busy} />
    </>
  );
}

// --- Avis et litige, communs aux deux rôles ----------------------------------------

const CRITERIA = ['quality', 'punctuality', 'communication', 'value'] as const;

/** Le client note aussi quatre critères (`detailed`) ; l'artisan donne une note seule. */
function ReviewForm({ job, run, busy, title, detailed }: ViewProps & { title: string; detailed?: boolean }) {
  const { t } = useSession();
  const [rating, setRating] = useState(0);
  const [marks, setMarks] = useState<Record<string, number>>({});
  const [comment, setComment] = useState('');
  return (
    <Card>
      <Txt variant="heading">{title}</Txt>
      <StarsInput value={rating} onChange={setRating} />
      {detailed && rating > 0
        ? CRITERIA.map((c) => (
            <Row key={c} style={{ justifyContent: 'space-between' }}>
              <Txt variant="small">{t(`crit_${c}` as TKey)}</Txt>
              <Row gap={2}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Ionicons
                    key={n}
                    name={n <= (marks[c] ?? 0) ? 'star' : 'star-outline'}
                    size={22}
                    color={Colors.accent}
                    onPress={() => setMarks({ ...marks, [c]: n })}
                    accessibilityRole="button"
                    accessibilityLabel={`${t(`crit_${c}` as TKey)} ${n}/5`}
                  />
                ))}
              </Row>
            </Row>
          ))
        : null}
      <Field value={comment} onChangeText={setComment} placeholder={t('commentPlaceholder')} multiline maxLength={1000} />
      <Button
        title={t('send')}
        disabled={rating === 0}
        busy={busy}
        onPress={() => run(() => api('POST', `/jobs/${job.id}/review`, { rating, comment: comment.trim(), ...marks }))}
      />
    </Card>
  );
}

function DisputeForm({ job, run, busy }: ViewProps) {
  const { t } = useSession();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const allowed = ['booked', 'on_the_way', 'in_progress', 'done_pending', 'completed'].includes(job.status);
  if (!allowed || job.dispute) return null;
  if (!open) return <Button title={t('openDispute')} variant="ghost" icon="alert-circle-outline" onPress={() => setOpen(true)} />;
  return (
    <Card>
      <Field label={t('disputeReason')} value={reason} onChangeText={setReason} multiline maxLength={2000} />
      <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
        <Button title={t('cancel')} variant="secondary" style={{ flex: 1 }} onPress={() => setOpen(false)} />
        <Button
          title={t('send')}
          variant="danger"
          style={{ flex: 1 }}
          disabled={reason.trim().length < 10}
          busy={busy}
          onPress={() => run(() => api('POST', `/jobs/${job.id}/dispute`, { reason: reason.trim() }))}
        />
      </View>
    </Card>
  );
}
