// Compte : identité, langue, mode client ou artisan, outils, données personnelles.

import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar, Badge, Button, Card, Chips, ErrorText, Field, MenuItem, Notice, Row, Screen, Section, Txt } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { pickAndUpload } from '@/lib/upload';

export default function Account() {
  const { t, user, lang, setLang, mode, setMode, signOut, refreshUser } = useSession();
  const action = useAction();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user!.name);
  const [email, setEmail] = useState(user!.email ?? '');
  const approved = user!.provider_status === 'approved';

  const save = () =>
    action.run(async () => {
      await api('PATCH', '/me', { name: name.trim(), email: email.trim() });
      await refreshUser();
      setEditing(false);
    });

  const changePhoto = () =>
    action.run(async () => {
      const photo = await pickAndUpload();
      if (!photo) return;
      await api('PATCH', '/me', { photo });
      await refreshUser();
    });

  return (
    <Screen>
      <Card>
        <Row gap={14}>
          <Pressable onPress={changePhoto} accessibilityRole="button" accessibilityLabel={t('changePhoto')}>
            <Avatar fileId={user!.photo} name={user!.name} size={68} />
          </Pressable>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt variant="heading">{user!.name}</Txt>
            <Txt variant="small" color={Colors.textSecondary}>{user!.phone}</Txt>
            {user!.email ? <Txt variant="small" color={Colors.textSecondary}>{user!.email}</Txt> : null}
            <Badge tone={mode === 'provider' ? 'success' : 'info'} label={mode === 'provider' ? t('modeProvider') : t('modeClient')} />
          </View>
        </Row>
        {editing ? (
          <>
            <Field label={t('name')} value={name} onChangeText={setName} maxLength={60} autoComplete="name" />
            <Field label={t('email')} value={email} onChangeText={setEmail} maxLength={120} keyboardType="email-address" autoCapitalize="none" autoComplete="email" hint={t('emailHint')} />
            <Row>
              <Button title={t('cancel')} variant="secondary" style={{ flex: 1 }} onPress={() => setEditing(false)} />
              <Button title={t('save')} style={{ flex: 1 }} busy={action.busy} disabled={name.trim().length < 2} onPress={save} />
            </Row>
          </>
        ) : (
          <Button title={t('editAccount')} variant="secondary" icon="create-outline" onPress={() => setEditing(true)} />
        )}
        <ErrorText error={action.error} />
      </Card>

      {approved ? (
        <Button
          title={mode === 'provider' ? t('switchToClient') : t('switchToProvider')}
          variant="accent"
          icon="swap-horizontal"
          onPress={() => {
            void setMode(mode === 'provider' ? 'client' : 'provider');
            router.replace('/');
          }}
        />
      ) : null}
      {user!.provider_status === 'pending' ? <Notice tone="warn" text={t('statusPending')} /> : null}
      {user!.provider_status === 'rejected' ? <Notice tone="danger" text={t('statusRejected', { reason: user!.reject_reason ?? '' })} /> : null}

      <Section title={t('artisanSpace')} />
      <Card>
        {user!.provider_status ? (
          <>
            <MenuItem icon="construct-outline" tint={0} title={t('providerProfile')} onPress={() => router.push('/pro-profile')} />
            <MenuItem icon="shield-checkmark-outline" tint={3} title={t('documents')} hint={t('documentsHint')} onPress={() => router.push('/pro-docs')} />
            {approved ? (
              <>
                <MenuItem icon="calendar-outline" tint={2} title={t('agenda')} onPress={() => router.push('/pro-agenda')} />
                <MenuItem icon="star-outline" tint={4} title={t('myReviews')} onPress={() => router.push('/pro-reviews')} />
                <MenuItem icon="wallet-outline" tint={1} title={t('wallet')} onPress={() => router.push('/wallet')} />
              </>
            ) : null}
          </>
        ) : (
          <MenuItem icon="construct-outline" tint={1} title={t('becomeProvider')} hint={t('becomeProviderHint')} onPress={() => router.push('/pro-profile')} />
        )}
      </Card>

      <Section title={t('more')} />
      <Card>
        <MenuItem icon="gift-outline" tint={2} title={t('referralTitle')} hint={t('referralTeaser')} onPress={() => router.push('/referral')} />
        <MenuItem icon="help-buoy-outline" tint={0} title={t('help')} hint={t('helpHint')} onPress={() => router.push('/help')} />
        <MenuItem icon="document-text-outline" tint={3} title={t('legalTitle')} onPress={() => router.push('/legal')} />
        <MenuItem icon="lock-closed-outline" tint={4} title={t('myData')} hint={t('myDataHint')} onPress={() => router.push('/privacy')} />
      </Card>

      <Txt variant="label">{t('language')}</Txt>
      <Chips
        value={lang}
        onChange={(l) => {
          setLang(l);
          void api('PATCH', '/me', { lang: l }).catch(() => undefined);
        }}
        options={[
          { value: 'fr' as const, label: 'Français' },
          { value: 'ar' as const, label: 'العربية' },
        ]}
      />

      <Button title={t('signOut')} variant="ghost" icon="log-out-outline" onPress={() => void signOut()} />
    </Screen>
  );
}
