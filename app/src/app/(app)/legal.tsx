// Conditions d'utilisation et confidentialité. Textes provisoires :
// à faire valider par un juriste avant toute mise en ligne.

import { Card, Notice, Screen, Txt } from '@/components/ui';
import type { TKey } from '@/lib/i18n';
import { useSession } from '@/lib/session';

const SECTIONS = ['Role', 'Cash', 'Commission', 'Reviews', 'Data', 'Rights'] as const;

export default function Legal() {
  const { t } = useSession();
  return (
    <Screen>
      <Notice tone="warn" text={t('legalDraft')} />
      {SECTIONS.map((s) => (
        <Card key={s}>
          <Txt variant="heading">{t(`legal${s}Title` as TKey)}</Txt>
          <Txt>{t(`legal${s}Body` as TKey)}</Txt>
        </Card>
      ))}
    </Screen>
  );
}
