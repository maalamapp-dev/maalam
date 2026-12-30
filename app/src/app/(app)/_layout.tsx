import { Stack } from 'expo-router';

import { Colors } from '@/constants/theme';
import { useSession } from '@/lib/session';

export default function AppLayout() {
  const { t } = useSession();
  return (
    <Stack
      screenOptions={{
        headerTintColor: Colors.primary,
        headerTitleStyle: { color: Colors.text, fontWeight: '700' },
        headerStyle: { backgroundColor: Colors.background },
        headerShadowVisible: false,
        headerBackTitle: t('back'),
        contentStyle: { backgroundColor: Colors.background },
      }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="new-job" options={{ title: t('newJob') }} />
      <Stack.Screen name="job/[id]" options={{ title: '' }} />
      <Stack.Screen name="receipt/[id]" options={{ title: t('receipt') }} />
      <Stack.Screen name="chat/[offerId]" options={{ title: t('message') }} />
      <Stack.Screen name="pro/[id]" options={{ title: t('artisan') }} />
      <Stack.Screen name="pro-profile" options={{ title: t('providerProfile') }} />
      <Stack.Screen name="pro-docs" options={{ title: t('documents') }} />
      <Stack.Screen name="pro-agenda" options={{ title: t('agenda') }} />
      <Stack.Screen name="pro-reviews" options={{ title: t('myReviews') }} />
      <Stack.Screen name="wallet" options={{ title: t('wallet') }} />
      <Stack.Screen name="referral" options={{ title: t('referralTitle') }} />
      <Stack.Screen name="help" options={{ title: t('help') }} />
      <Stack.Screen name="legal" options={{ title: t('legalTitle') }} />
      <Stack.Screen name="privacy" options={{ title: t('myData') }} />
    </Stack>
  );
}
