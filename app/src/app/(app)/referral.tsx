// Parrainage : partager son code, ou saisir celui d'un proche.

import { useState } from 'react';
import { Share, Text, View } from 'react-native';

import { Button, Card, ErrorText, Field, Hero, IconCircle, Notice, Row, Screen, Txt } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { useSession } from '@/lib/session';

export default function Referral() {
  const { t, user, refreshUser } = useSession();
  const action = useAction();
  const [code, setCode] = useState('');
  const mine = user!.referral_code ?? '';

  const apply = () =>
    action.run(async () => {
      await api('POST', '/me/referral', { code: code.trim() });
      await refreshUser();
    });

  return (
    <Screen
      header={
        <Hero color={Colors.terracotta}>
          <Txt variant="title" color="#fff">{t('referralTitle')}</Txt>
          <Txt color="#FBE9E3">{t('referralIntro')}</Txt>
          <View style={{ backgroundColor: '#fff', borderRadius: Radius.lg, padding: Spacing.lg, alignItems: 'center', gap: 4 }}>
            <Txt variant="small" color={Colors.textSecondary}>{t('yourCode')}</Txt>
            <Text selectable style={{ fontSize: 32, fontWeight: '800', letterSpacing: 4, color: Colors.terracotta }}>{mine}</Text>
          </View>
        </Hero>
      }>
      <Button
        title={t('shareCode')}
        variant="accent"
        icon="share-social-outline"
        onPress={() => void Share.share({ message: t('shareCodeText', { code: mine }) }).catch(() => undefined)}
      />

      <Card>
        <Row gap={12}>
          <IconCircle name="people-outline" tint={0} />
          <View style={{ flex: 1 }}>
            <Txt variant="title">{user!.referrals}</Txt>
            <Txt variant="small" color={Colors.textSecondary}>{t('referralsCount')}</Txt>
          </View>
        </Row>
      </Card>

      <Card>
        {(['referralStep1', 'referralStep2', 'referralStep3'] as const).map((k, i) => (
          <Row key={k} gap={12} style={{ alignItems: 'flex-start' }}>
            <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: Colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <Txt variant="smallBold" color={Colors.primary}>{i + 1}</Txt>
            </View>
            <View style={{ flex: 1 }}>
              <Txt>{t(k)}</Txt>
            </View>
          </Row>
        ))}
      </Card>

      {user!.has_referrer ? (
        <Notice tone="success" text={t('referrerSet')} />
      ) : (
        <Card>
          <Field
            label={t('enterCode')}
            value={code}
            onChangeText={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))}
            autoCapitalize="characters"
            placeholder="M1A2B3C"
          />
          <ErrorText error={action.error} />
          <Button title={t('verify')} variant="secondary" busy={action.busy} disabled={code.length < 4} onPress={apply} />
        </Card>
      )}
    </Screen>
  );
}
