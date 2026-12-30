// Mes données : en recevoir une copie, ou supprimer son compte.

import { router } from 'expo-router';
import { useState } from 'react';
import { Share } from 'react-native';

import { Button, Card, ErrorText, Notice, Screen, Txt, confirmAction } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { useSession } from '@/lib/session';

export default function Privacy() {
  const { t, signOut } = useSession();
  const action = useAction();
  const [summary, setSummary] = useState<string | null>(null);

  const exportData = () =>
    action.run(async () => {
      const data = await api<Record<string, unknown[] | unknown>>('GET', '/me/export');
      const json = JSON.stringify(data, null, 2);
      setSummary(
        Object.entries(data)
          .map(([k, v]) => `${k} : ${Array.isArray(v) ? v.length : 1}`)
          .join(' · '),
      );
      await Share.share({ message: json }).catch(() => undefined);
    });

  const remove = () =>
    confirmAction(t('deleteConfirm'), t('yes'), t('no'), () =>
      void action.run(async () => {
        await api('DELETE', '/me');
        await signOut();
        router.replace('/sign-in');
      }),
    );

  return (
    <Screen>
      <Card>
        <Txt variant="heading">{t('exportTitle')}</Txt>
        <Txt variant="small" color={Colors.textSecondary}>{t('exportHint')}</Txt>
        <Button title={t('exportButton')} variant="secondary" icon="download-outline" busy={action.busy} onPress={exportData} />
        {summary ? <Notice tone="success" text={summary} /> : null}
      </Card>

      <Card>
        <Txt variant="heading">{t('deleteTitle')}</Txt>
        <Txt variant="small" color={Colors.textSecondary}>{t('deleteHint')}</Txt>
        <Button title={t('deleteButton')} variant="danger" icon="trash-outline" onPress={remove} />
      </Card>
      <ErrorText error={action.error} />
      <Button title={t('legalTitle')} variant="ghost" onPress={() => router.push('/legal')} />
    </Screen>
  );
}
