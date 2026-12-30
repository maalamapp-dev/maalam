// Justificatifs de l'artisan (carte d'identité, registre, patente…).
// Un justificatif validé par l'équipe donne le badge « vérifié ».

import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, Chips, ErrorText, IconCircle, Loader, Notice, Row, Screen, Section, Txt } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatDay } from '@/lib/format';
import { useAction, useResource } from '@/lib/hooks';
import type { TKey } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { pickAndUpload } from '@/lib/upload';

type DocType = 'cin' | 'registre' | 'patente' | 'autre';
interface Doc {
  id: number;
  doc_type: DocType;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}
const TYPES: DocType[] = ['cin', 'registre', 'patente', 'autre'];
const TONE = { pending: 'warn', approved: 'success', rejected: 'danger' } as const;

export default function ProDocs() {
  const { t, lang } = useSession();
  const state = useResource<{ profile: { documents: Doc[] } | null }>('/provider/profile');
  const action = useAction();
  const [docType, setDocType] = useState<DocType>('cin');

  const send = () =>
    action.run(async () => {
      const fileId = await pickAndUpload(true);
      if (!fileId) return;
      await api('POST', '/provider/documents', { docType, fileId });
      await state.reload();
    });

  return (
    <Screen onRefresh={state.reload}>
      <Loader state={state}>
        {({ profile }) =>
          !profile ? (
            <Notice tone="warn" text={t('docsNeedProfile')} />
          ) : (
            <>
              <Card>
                <Row gap={12} style={{ alignItems: 'flex-start' }}>
                  <IconCircle name="shield-checkmark" tint={0} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Txt variant="bodyBold">{t('docsTitle')}</Txt>
                    <Txt variant="small" color={Colors.textSecondary}>{t('docsIntro')}</Txt>
                  </View>
                </Row>
              </Card>

              <Txt variant="label">{t('docType')}</Txt>
              <Chips value={docType} onChange={setDocType} options={TYPES.map((d) => ({ value: d, label: t(`doc_${d}` as TKey) }))} />
              <ErrorText error={action.error} />
              <Button title={t('sendDocument')} icon="cloud-upload-outline" busy={action.busy} onPress={send} />
              <Notice text={t('docsPrivacy')} />

              <Section title={t('docsSent')} />
              {profile.documents.length === 0 ? <Txt color={Colors.textSecondary}>{t('docsNone')}</Txt> : null}
              {profile.documents.map((d) => (
                <Card key={d.id}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <View style={{ flex: 1 }}>
                      <Txt variant="bodyBold">{t(`doc_${d.doc_type}` as TKey)}</Txt>
                      <Txt variant="small" color={Colors.textSecondary}>{formatDay(new Date(d.created_at), lang)}</Txt>
                    </View>
                    <Badge tone={TONE[d.status]} label={t(`docst_${d.status}` as TKey)} />
                  </Row>
                </Card>
              ))}
            </>
          )
        }
      </Loader>
    </Screen>
  );
}
