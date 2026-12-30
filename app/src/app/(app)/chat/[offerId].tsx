// Conversation entre le client et un artisan, à propos d'une offre :
// texte, photos, accusés de lecture et messages automatiques de suivi.

import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';

import { Button, Empty, ErrorText, Field, Loader, Notice, Txt } from '@/components/ui';
import { Colors, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { api, fileUrl } from '@/lib/api';
import { formatTime } from '@/lib/format';
import { useAction, useResource } from '@/lib/hooks';
import { hasKey, type TKey } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { pickAndUpload } from '@/lib/upload';

interface Message {
  id: number;
  sender_id: number;
  body: string;
  image: string | null;
  kind: 'text' | 'system';
  read: boolean;
  created_at: string;
}
interface Thread {
  title: string;
  otherName: string;
  booked: boolean;
  closed: boolean;
  messages: Message[];
}

export default function Chat() {
  const { offerId } = useLocalSearchParams<{ offerId: string }>();
  const { t, user, lang, rtl, mode } = useSession();
  const thread = useResource<Thread>(`/offers/${offerId}/messages`, { pollMs: 4000 });
  const action = useAction();
  const [draft, setDraft] = useState('');
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const count = thread.data?.messages.length ?? 0;
  useEffect(() => {
    scroll.current?.scrollToEnd({ animated: true });
  }, [count]);

  const send = () =>
    action.run(async () => {
      const body = draft.trim();
      if (!body) return;
      await api('POST', `/offers/${offerId}/messages`, { body });
      setDraft('');
      await thread.reload();
    });

  const sendPhoto = () =>
    action.run(async () => {
      const image = await pickAndUpload();
      if (!image) return;
      await api('POST', `/offers/${offerId}/messages`, { image });
      await thread.reload();
    });

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: Colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}>
      <Stack.Screen options={{ title: thread.data?.otherName ?? t('message') }} />
      <Loader state={thread}>
        {(data) => (
          <>
            <ScrollView ref={scroll} contentContainerStyle={{ padding: Spacing.lg, alignItems: 'center' }}>
              <View style={{ width: '100%', maxWidth: MaxContentWidth, gap: Spacing.sm }}>
                <Txt variant="small" color={Colors.textSecondary} style={{ textAlign: 'center' }}>
                  {data.title}
                </Txt>
                {!data.booked ? <Notice text={t('chatMaskHint')} /> : null}
                {data.messages.length === 0 ? <Empty icon="chatbubbles-outline" title={t('chatEmpty')} /> : null}
                {data.messages.map((m) => {
                  if (m.kind === 'system') {
                    return (
                      <View key={m.id} style={{ alignSelf: 'center', backgroundColor: Colors.accentSoft, borderRadius: Radius.pill, paddingHorizontal: Spacing.md, paddingVertical: 5 }}>
                        <Txt variant="small" color={Colors.warning} style={{ textAlign: 'center' }}>
                          {hasKey(m.body) ? t(m.body) : m.body} · {formatTime(m.created_at, lang)}
                        </Txt>
                      </View>
                    );
                  }
                  const mine = m.sender_id === user!.id;
                  // Mes messages en fin de ligne : à droite en français, à gauche en arabe.
                  const end = rtl ? 'flex-start' : 'flex-end';
                  const start = rtl ? 'flex-end' : 'flex-start';
                  return (
                    <View
                      key={m.id}
                      style={{
                        alignSelf: mine ? end : start,
                        maxWidth: '82%',
                        backgroundColor: mine ? Colors.primary : Colors.card,
                        borderWidth: mine ? 0 : 1,
                        borderColor: Colors.border,
                        borderRadius: Radius.lg,
                        paddingHorizontal: Spacing.md,
                        paddingVertical: Spacing.sm,
                        gap: 4,
                      }}>
                      {m.image ? (
                        <Image source={{ uri: fileUrl(m.image) }} style={{ width: 220, height: 220, borderRadius: Radius.md }} contentFit="cover" />
                      ) : null}
                      {m.body ? <Txt color={mine ? '#fff' : Colors.text}>{m.body}</Txt> : null}
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end' }}>
                        <Txt variant="small" color={mine ? '#CFE9E5' : Colors.textSecondary}>
                          {formatTime(m.created_at, lang)}
                        </Txt>
                        {mine ? (
                          <Ionicons
                            name={m.read ? 'checkmark-done' : 'checkmark'}
                            size={15}
                            color={m.read ? '#9BE8D8' : '#CFE9E5'}
                            accessibilityLabel={m.read ? t('read') : t('sent')}
                          />
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
            <View
              style={{
                padding: Spacing.md,
                borderTopWidth: 1,
                borderTopColor: Colors.border,
                backgroundColor: Colors.card,
                alignItems: 'center',
              }}>
              <View style={{ width: '100%', maxWidth: MaxContentWidth, gap: Spacing.sm }}>
                <ErrorText error={action.error} />
                {data.closed ? (
                  <Notice text={t('e_thread_closed')} />
                ) : (
                  <>
                  {!draft ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                      {([1, 2, 3] as const).map((n) => {
                        const quick = t(`quick${mode === 'provider' ? 'Pro' : 'Client'}${n}` as TKey);
                        return (
                          <Pressable
                            key={n}
                            onPress={() => setDraft(quick)}
                            accessibilityRole="button"
                            style={{ borderWidth: 1, borderColor: Colors.primary, borderRadius: Radius.pill, paddingHorizontal: 12, paddingVertical: 6 }}>
                            <Txt variant="small" color={Colors.primary}>{quick}</Txt>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  ) : null}
                  <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: Spacing.sm, alignItems: 'flex-end' }}>
                    <Pressable
                      onPress={sendPhoto}
                      disabled={action.busy}
                      accessibilityRole="button"
                      accessibilityLabel={t('addPhoto')}
                      style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: Colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                      {action.busy ? <ActivityIndicator color={Colors.primary} /> : <Ionicons name="camera-outline" size={24} color={Colors.primary} />}
                    </Pressable>
                    <View style={{ flex: 1 }}>
                      <Field
                        accessibilityLabel={t('chatPlaceholder')}
                        value={draft}
                        onChangeText={setDraft}
                        placeholder={t('chatPlaceholder')}
                        maxLength={2000}
                        onSubmitEditing={send}
                      />
                    </View>
                    <Button title={t('send')} icon="send" onPress={send} disabled={!draft.trim() || action.busy} />
                  </View>
                  </>
                )}
              </View>
            </View>
          </>
        )}
      </Loader>
    </KeyboardAvoidingView>
  );
}
