// Reçu d'une mission terminée : récapitulatif à garder ou à partager.

import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { Share, Text, View } from 'react-native';

import { Button, Card, Loader, Notice, Row, Screen, Txt, Zellige } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import type { JobDetail } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useResource } from '@/lib/hooks';
import { useSession } from '@/lib/session';

function Line({ title, value }: { title: string; value: string }) {
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={12}>
      <Txt variant="small" color={Colors.textSecondary}>{title}</Txt>
      <View style={{ flex: 1, alignItems: 'flex-end' }}>
        <Txt variant="bodyBold" style={{ textAlign: 'right' }}>{value}</Txt>
      </View>
    </Row>
  );
}

export default function Receipt() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang, label } = useSession();
  const state = useResource<JobDetail>(`/jobs/${id}`);

  return (
    <Screen>
      <Loader state={state}>
        {(job) => {
          if (job.status !== 'completed') return <Notice tone="warn" text={t('receiptNotReady')} />;
          const number = `M-${String(job.id).padStart(6, '0')}`;
          const done = formatDateTime(job.completed_at ?? job.scheduled_at, lang);
          const artisan = job.provider_name ?? '';
          const lines = [
            `${t('receipt')} ${number}`,
            `${job.title} (${label({ fr: job.category_fr, ar: job.category_ar })})`,
            `${t('artisan')} : ${artisan}`,
            `${t('client')} : ${job.client_name}`,
            `${t('receiptDate')} : ${done}`,
            `${t('receiptTotal')} : ${t('priceDh', { n: job.price ?? 0 })}`,
          ];
          return (
            <>
              <Card style={{ padding: 0, overflow: 'hidden' }}>
                <View style={{ backgroundColor: Colors.primary, padding: Spacing.xl, alignItems: 'center', gap: 4 }}>
                  <Zellige />
                  <Ionicons name="checkmark-circle" size={44} color="#fff" />
                  <Text style={{ fontSize: 30, fontWeight: '800', color: '#fff' }}>{t('priceDh', { n: job.price ?? 0 })}</Text>
                  <Txt variant="small" color="#CFE7E1">{t('receiptPaidCash')}</Txt>
                </View>
                <View style={{ padding: Spacing.lg, gap: Spacing.md }}>
                  <Line title={t('receiptNumber')} value={number} />
                  <Line title={t('receiptService')} value={job.title} />
                  <Line title={t('artisan')} value={artisan} />
                  <Line title={t('client')} value={job.client_name} />
                  <Line title={t('receiptPlace')} value={[job.district, label({ fr: job.city_fr, ar: job.city_ar })].filter(Boolean).join(', ')} />
                  <Line title={t('receiptDate')} value={done} />
                  <View style={{ height: 1, backgroundColor: Colors.border, borderRadius: Radius.sm }} />
                  <Line title={t('receiptTotal')} value={t('priceDh', { n: job.price ?? 0 })} />
                </View>
              </Card>
              <Notice text={t('receiptDisclaimer')} />
              <Button title={t('shareReceipt')} icon="share-outline" onPress={() => void Share.share({ message: lines.join('\n') }).catch(() => undefined)} />
            </>
          );
        }}
      </Loader>
    </Screen>
  );
}
