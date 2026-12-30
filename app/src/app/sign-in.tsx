// Connexion en trois étapes : téléphone, code SMS, puis nom à la première visite.

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, ErrorText, Field, Hero, Notice, Row, Screen, Txt } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { api, type Me } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { useSession } from '@/lib/session';

export default function SignIn() {
  const { t, lang, setLang, signIn, signOut, user, refreshUser } = useSession();
  const insets = useSafeAreaInsets();
  const action = useAction();
  const [phone, setPhone] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');

  // Connecté mais sans nom : il ne reste que la dernière étape.
  const step = user ? 'name' : sentTo ? 'code' : 'phone';

  const requestCode = () =>
    action.run(async () => {
      const res = await api<{ phone: string; devCode?: string }>('POST', '/auth/request-code', { phone });
      setSentTo(res.phone);
      setDevCode(res.devCode ?? null);
      setCode('');
    });

  const verify = () =>
    action.run(async () => {
      const res = await api<{ token: string; user: Me }>('POST', '/auth/verify', { phone: sentTo, code });
      await signIn(res.token, res.user);
    });

  const saveName = () =>
    action.run(async () => {
      await api('PATCH', '/me', { name, lang });
      await refreshUser();
    });

  const header = (
    <Hero style={{ paddingTop: insets.top + Spacing.lg, paddingBottom: Spacing.xl }}>
      <Row style={{ justifyContent: 'flex-end' }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setLang(lang === 'fr' ? 'ar' : 'fr')}
          style={{ backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: Radius.pill, paddingHorizontal: 14, paddingVertical: 6 }}>
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>{lang === 'fr' ? 'العربية' : 'Français'}</Text>
        </Pressable>
      </Row>
      <View style={{ alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.lg }}>
        <View style={{ width: 72, height: 72, borderRadius: 22, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '45deg' }] }}>
          <Ionicons name="hammer" size={34} color="#fff" style={{ transform: [{ rotate: '-45deg' }] }} />
        </View>
        <Text style={{ fontSize: 42, fontWeight: '800', color: '#fff', marginTop: Spacing.md }}>{t('appName')}</Text>
        <Text style={{ fontSize: 16, color: '#CFE7E1', textAlign: 'center' }}>{t('tagline')}</Text>
      </View>
    </Hero>
  );

  return (
    <Screen header={header}>
      <Card>
        {step === 'phone' && (
          <>
            <Txt variant="heading">{t('phoneTitle')}</Txt>
            <Field
              accessibilityLabel={t('phoneTitle')}
              value={phone}
              onChangeText={setPhone}
              placeholder={t('phonePlaceholder')}
              keyboardType="phone-pad"
              autoComplete="tel"
              hint={t('phoneHint')}
              onSubmitEditing={requestCode}
            />
            <ErrorText error={action.error} />
            <Button title={t('continue')} onPress={requestCode} busy={action.busy} disabled={phone.trim().length < 9} />
          </>
        )}

        {step === 'code' && (
          <>
            <Txt variant="heading">{t('codeTitle')}</Txt>
            <Txt color={Colors.textSecondary}>{t('codeHint', { phone: sentTo! })}</Txt>
            {devCode ? <Notice tone="warn" text={t('devCode', { code: devCode })} /> : null}
            <Field
              accessibilityLabel={t('codeTitle')}
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••••"
              keyboardType="number-pad"
              autoComplete="one-time-code"
              maxLength={6}
              onSubmitEditing={verify}
            />
            <ErrorText error={action.error} />
            <Button title={t('verify')} onPress={verify} busy={action.busy} disabled={code.length !== 6} />
            <Button
              title={t('changePhone')}
              variant="ghost"
              onPress={() => {
                setSentTo(null);
                action.clearError();
              }}
            />
          </>
        )}

        {step === 'name' && (
          <>
            <Txt variant="heading">{t('nameTitle')}</Txt>
            <Field
              accessibilityLabel={t('nameTitle')}
              value={name}
              onChangeText={setName}
              placeholder={t('namePlaceholder')}
              autoComplete="name"
              hint={t('nameHint')}
              onSubmitEditing={saveName}
            />
            <ErrorText error={action.error} />
            <Button title={t('continue')} onPress={saveName} busy={action.busy} disabled={name.trim().length < 2} />
            <Button
              title={t('changePhone')}
              variant="ghost"
              onPress={() => {
                setSentTo(null);
                void signOut();
              }}
            />
          </>
        )}
      </Card>

      <View style={{ gap: Spacing.md, paddingVertical: Spacing.md }}>
        {(
          [
            ['shield-checkmark', 'trustVerified'],
            ['cash', 'trustCash'],
            ['star', 'trustReviews'],
          ] as const
        ).map(([icon, key]) => (
          <Row key={key} gap={12}>
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={icon} size={18} color={Colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Txt>{t(key)}</Txt>
            </View>
          </Row>
        ))}
      </View>
    </Screen>
  );
}
