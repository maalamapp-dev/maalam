import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Badge, Card, IconCircle, Row, StatusBadge, Txt, type IconName } from '@/components/ui';
import { Colors } from '@/constants/theme';
import type { JobSummary } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';

/** Carte d'une mission dans une liste : métier, titre, lieu, date, statut. */
export function JobCard({
  job,
  onPress,
  showStatus = true,
  footer,
}: {
  job: JobSummary;
  onPress: () => void;
  showStatus?: boolean;
  footer?: ReactNode;
}) {
  const { t, lang, label } = useSession();
  const place = [job.district, label({ fr: job.city_fr, ar: job.city_ar })].filter(Boolean).join(', ');
  return (
    <Card onPress={onPress} style={job.urgent ? { borderColor: Colors.terracotta } : null}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <IconCircle name={`${job.category_icon}-outline` as IconName} tint={job.urgent ? 1 : 0} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt variant="bodyBold" numberOfLines={2}>{job.title}</Txt>
          <Txt variant="small" color={Colors.textSecondary}>
            {label({ fr: job.category_fr, ar: job.category_ar })} · {place}
          </Txt>
          <Txt variant="small" color={Colors.textSecondary}>{formatDateTime(job.scheduled_at, lang)}</Txt>
        </View>
        <View style={{ gap: 4, alignItems: 'flex-end' }}>
          {showStatus ? <StatusBadge status={job.status} /> : null}
          {job.urgent ? <Badge tone="danger" label={t('urgent')} /> : null}
          {job.invite_only ? <Badge tone="warn" label={t('directRequest')} /> : null}
        </View>
      </Row>
      {footer}
    </Card>
  );
}
