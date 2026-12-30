// Alertes : nouvelles demandes, offres, messages, changements de statut.

import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';

import { Card, Empty, Loader, Row, Screen, Txt, type IconName } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useResource } from '@/lib/hooks';
import { hasKey } from '@/lib/i18n';
import { useSession } from '@/lib/session';

interface Alert {
  id: number;
  kind: string;
  job_id: number | null;
  job_title: string | null;
  data: Record<string, string | number>;
  read_at: string | null;
  created_at: string;
}

const ICONS: Record<string, IconName> = {
  new_job: 'megaphone-outline',
  new_offer: 'pricetag-outline',
  new_message: 'chatbubble-outline',
  new_review: 'star-outline',
  review_request: 'star-outline',
  wallet_topup: 'wallet-outline',
  provider_approved: 'shield-checkmark-outline',
  provider_rejected: 'alert-circle-outline',
  job_invite: 'document-text-outline',
  reminder: 'alarm-outline',
  reschedule_proposed: 'calendar-outline',
  reschedule_accepted: 'calendar-outline',
  reschedule_refused: 'calendar-outline',
  no_show_client: 'person-remove-outline',
  no_show_provider: 'person-remove-outline',
  document_approved: 'shield-checkmark-outline',
  document_rejected: 'alert-circle-outline',
  premium_on: 'diamond-outline',
  referral_joined: 'gift-outline',
  referral_reward: 'gift-outline',
  referral_first_job: 'gift-outline',
  support_answer: 'help-buoy-outline',
  counter_offer: 'pricetags-outline',
  counter_accepted: 'pricetags-outline',
  counter_refused: 'pricetags-outline',
  topup_refused: 'wallet-outline',
};

export default function Alerts() {
  const { t, lang } = useSession();
  const alerts = useResource<{ items: Alert[] }>('/notifications', { pollMs: 20000 });

  // Ouvrir l'onglet marque tout comme lu.
  useFocusEffect(
    useCallback(() => {
      api('POST', '/notifications/read').catch(() => {});
    }, []),
  );

  const open = (a: Alert) => {
    if (a.kind === 'new_message' && a.data.offerId) router.push(`/chat/${a.data.offerId}`);
    else if (a.job_id) router.push(`/job/${a.job_id}`);
    else if (a.kind === 'wallet_topup' || a.kind === 'topup_refused') router.push('/wallet');
    else if (a.kind.startsWith('provider_') || a.kind === 'premium_on') router.push('/pro-profile');
    else if (a.kind.startsWith('document_')) router.push('/pro-docs');
    else if (a.kind.startsWith('referral_')) router.push('/referral');
    else if (a.kind === 'support_answer') router.push('/help');
  };

  return (
    <Screen onRefresh={alerts.reload}>
      <Loader state={alerts}>
        {({ items }) =>
          items.length === 0 ? (
            <Empty icon="notifications-outline" title={t('noAlerts')} />
          ) : (
            items.map((a) => {
              const key = `n_${a.kind}`;
              return (
                <Card key={a.id} onPress={() => open(a)} style={!a.read_at ? { borderColor: Colors.primary } : null}>
                  <Row gap={12} style={{ alignItems: 'flex-start' }}>
                    <Ionicons name={ICONS[a.kind] ?? 'notifications-outline'} size={22} color={Colors.primary} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Txt variant={a.read_at ? 'body' : 'bodyBold'}>{hasKey(key) ? t(key, a.data) : a.kind}</Txt>
                      {a.job_title ? <Txt variant="small" color={Colors.textSecondary}>{a.job_title}</Txt> : null}
                      <Txt variant="small" color={Colors.textSecondary}>{formatDateTime(a.created_at, lang)}</Txt>
                    </View>
                  </Row>
                </Card>
              );
            })
          )
        }
      </Loader>
    </Screen>
  );
}
