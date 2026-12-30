// Mes demandes (client) ou mes missions (artisan).

import { router } from 'expo-router';

import { JobCard } from '@/components/job-card';
import { Badge, Empty, Loader, Row, Screen, Txt } from '@/components/ui';
import { Colors } from '@/constants/theme';
import type { JobSummary } from '@/lib/api';
import { useResource } from '@/lib/hooks';
import type { TKey } from '@/lib/i18n';
import { useSession } from '@/lib/session';

type MyJob = JobSummary & { offers_count: number; provider_name: string | null };
type Mission = JobSummary & {
  provider_id: number | null;
  offer_id: number;
  offer_price: number;
  offer_status: 'pending' | 'accepted' | 'rejected' | 'withdrawn';
};

export default function Activity() {
  const { mode } = useSession();
  return mode === 'provider' ? <Missions /> : <Requests />;
}

function Requests() {
  const { t } = useSession();
  const jobs = useResource<MyJob[]>('/jobs/mine', { pollMs: 30000 });
  return (
    <Screen onRefresh={jobs.reload}>
      <Loader state={jobs}>
        {(list) =>
          list.length === 0 ? (
            <Empty icon="clipboard-outline" title={t('noRequests')} hint={t('noRequestsHint')} />
          ) : (
            list.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                onPress={() => router.push(`/job/${job.id}`)}
                footer={
                  job.status === 'open' ? (
                    <Txt variant="small" color={job.offers_count ? Colors.primary : Colors.textSecondary}>
                      {job.offers_count ? t('offersCount', { n: job.offers_count }) : t('noOffersYet')}
                    </Txt>
                  ) : job.provider_name && job.price ? (
                    <Txt variant="small" color={Colors.textSecondary}>
                      {job.provider_name} · {t('priceDh', { n: job.price })}
                    </Txt>
                  ) : null
                }
              />
            ))
          )
        }
      </Loader>
    </Screen>
  );
}

function Missions() {
  const { t, user } = useSession();
  const missions = useResource<Mission[]>('/provider/missions', { pollMs: 30000 });
  return (
    <Screen onRefresh={missions.reload}>
      <Loader state={missions}>
        {(list) =>
          list.length === 0 ? (
            <Empty icon="briefcase-outline" title={t('noMissions')} hint={t('feedEmptyHint')} />
          ) : (
            list.map((m) => {
              // Le statut de la mission ne concerne l'artisan que s'il est celui qui a été retenu.
              const mine = m.offer_status === 'accepted' && m.provider_id === user!.id;
              return (
                <JobCard
                  key={m.offer_id}
                  job={m}
                  showStatus={mine}
                  onPress={() => router.push(`/job/${m.id}`)}
                  footer={
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Txt variant="smallBold">{t('priceDh', { n: m.offer_price })}</Txt>
                      {!mine ? (
                        <Badge
                          label={t(`of_${m.offer_status}` as TKey)}
                          tone={m.offer_status === 'pending' ? 'info' : 'neutral'}
                        />
                      ) : null}
                    </Row>
                  }
                />
              );
            })
          )
        }
      </Loader>
    </Screen>
  );
}
