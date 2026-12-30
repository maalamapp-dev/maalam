// Agenda de l'artisan : rendez-vous à venir et jours où il ne travaille pas.

import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { Card, Chips, ErrorText, Loader, Notice, Row, Screen, Section, StatusBadge, Txt, text } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { api, type JobStatus } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useAction, useResource } from '@/lib/hooks';
import { useSession } from '@/lib/session';

interface Agenda {
  available: boolean;
  unavailable: string[];
  bookings: { id: number; title: string; district: string; scheduled_at: string; status: JobStatus; price: number; client_name: string }[];
}

/** Date locale au format AAAA-MM-JJ (toISOString donnerait le jour en temps universel). */
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function ProAgenda() {
  const { t, lang } = useSession();
  const state = useResource<Agenda>('/provider/agenda');
  const action = useAction();

  const save = (next: Pick<Agenda, 'available' | 'unavailable'>) => {
    state.setData({ ...state.data!, ...next });
    void action.run(() => api('PUT', '/provider/agenda', next));
  };

  // Les quatre prochaines semaines, en partant d'aujourd'hui.
  const days = Array.from({ length: 28 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return d;
  });
  const locale = lang === 'ar' ? 'ar-MA' : 'fr-FR';

  return (
    <Screen onRefresh={state.reload}>
      <Loader state={state}>
        {(a) => {
          const busy = new Set(a.bookings.map((b) => key(new Date(b.scheduled_at))));
          return (
            <>
              <Txt variant="label">{t('availability')}</Txt>
              <Chips
                value={a.available ? 1 : 0}
                onChange={(v) => save({ available: v === 1, unavailable: a.unavailable })}
                options={[
                  { value: 1, label: t('availableNow') },
                  { value: 0, label: t('unavailableNow') },
                ]}
              />
              {a.available ? null : <Notice tone="warn" text={t('unavailableHint')} />}

              <Section title={t('daysOff')} />
              <Txt variant="small" color={Colors.textSecondary}>{t('daysOffHint')}</Txt>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
                {days.map((d) => {
                  const k = key(d);
                  const off = a.unavailable.includes(k);
                  const booked = busy.has(k);
                  return (
                    <Pressable
                      key={k}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: off }}
                      accessibilityLabel={d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
                      onPress={() =>
                        save({ available: a.available, unavailable: off ? a.unavailable.filter((x) => x !== k) : [...a.unavailable, k] })
                      }
                      style={{
                        width: 62,
                        paddingVertical: 8,
                        borderRadius: Radius.md,
                        alignItems: 'center',
                        borderWidth: 1.5,
                        borderColor: off ? Colors.terracotta : booked ? Colors.primary : Colors.border,
                        backgroundColor: off ? Colors.terracottaSoft : Colors.card,
                      }}>
                      <Text style={[text.badge, { color: Colors.textSecondary }]}>{d.toLocaleDateString(locale, { weekday: 'short' })}</Text>
                      <Text style={[text.heading, { color: off ? Colors.terracotta : Colors.text, textDecorationLine: off ? 'line-through' : 'none' }]}>
                        {d.getDate()}
                      </Text>
                      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: booked ? Colors.primary : 'transparent' }} />
                    </Pressable>
                  );
                })}
              </View>
              <Row gap={14}>
                <Row gap={5}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.primary }} />
                  <Txt variant="small" color={Colors.textSecondary}>{t('legendBooked')}</Txt>
                </Row>
                <Row gap={5}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.terracotta }} />
                  <Txt variant="small" color={Colors.textSecondary}>{t('legendOff')}</Txt>
                </Row>
              </Row>
              <ErrorText error={action.error} />

              <Section title={t('upcomingBookings')} />
              {a.bookings.length === 0 ? <Txt color={Colors.textSecondary}>{t('noBookings')}</Txt> : null}
              {a.bookings.map((b) => (
                <Card key={b.id} onPress={() => router.push(`/job/${b.id}`)}>
                  <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Txt variant="bodyBold">{formatDateTime(b.scheduled_at, lang)}</Txt>
                      <Txt>{b.title}</Txt>
                      <Txt variant="small" color={Colors.textSecondary}>
                        {b.client_name.split(' ')[0]} · {b.district} · {t('priceDh', { n: b.price })}
                      </Txt>
                    </View>
                    <StatusBadge status={b.status} />
                  </Row>
                </Card>
              ))}
            </>
          );
        }}
      </Loader>
    </Screen>
  );
}
