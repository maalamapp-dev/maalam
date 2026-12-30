// Aide : questions fréquentes, puis un formulaire pour écrire à l'équipe.
// Les réponses de l'équipe s'affichent ici et déclenchent une alerte.

import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, Chips, ErrorText, Field, Notice, Row, Screen, Section, Txt } from '@/components/ui';
import { Colors, Radius } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useAction, useResource } from '@/lib/hooks';
import type { TKey } from '@/lib/i18n';
import { useSession } from '@/lib/session';

const TOPICS = ['account', 'job', 'payment', 'artisan', 'other'] as const;
type Topic = (typeof TOPICS)[number];

interface SupportMessage {
  id: number;
  topic: Topic;
  body: string;
  handled: boolean;
  answer: string | null;
  created_at: string;
}

export default function Help() {
  const { t, lang } = useSession();
  const faq = useResource<{ question: string; answer: string }[]>(`/faq?lang=${lang}`);
  const mine = useResource<SupportMessage[]>('/support');
  const action = useAction();
  const [open, setOpen] = useState<number | null>(null);
  const [topic, setTopic] = useState<Topic>('other');
  const [body, setBody] = useState('');
  const [sent, setSent] = useState(false);

  const send = () =>
    action.run(async () => {
      setSent(false);
      await api('POST', '/support', { topic, body: body.trim() });
      setBody('');
      setSent(true);
      mine.reload();
    });

  return (
    <Screen>
      <Section title={t('faq')} />
      {(faq.data ?? []).map((item, i) => (
        <Card key={i} onPress={() => setOpen(open === i ? null : i)}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Txt variant="bodyBold" style={{ flex: 1 }}>{item.question}</Txt>
            <Ionicons name={open === i ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.textSecondary} />
          </Row>
          {open === i ? <Txt color={Colors.textSecondary}>{item.answer}</Txt> : null}
        </Card>
      ))}
      <ErrorText error={faq.error} />

      <Section title={t('contactTeam')} />
      <Card>
        <Txt variant="small" color={Colors.textSecondary}>{t('contactTeamHint')}</Txt>
        <Txt variant="label">{t('supportTopic')}</Txt>
        <Chips value={topic} onChange={setTopic} options={TOPICS.map((v) => ({ value: v, label: t(`topic_${v}` as TKey) }))} />
        <Field accessibilityLabel={t('contactTeam')} value={body} onChangeText={setBody} placeholder={t('supportPlaceholder')} multiline maxLength={2000} />
        <ErrorText error={action.error} />
        {sent ? <Notice tone="success" text={t('supportSent')} /> : null}
        <Button title={t('supportSend')} icon="send" busy={action.busy} disabled={body.trim().length < 10} onPress={send} />
      </Card>

      {mine.data && mine.data.length > 0 ? (
        <>
          <Section title={t('myMessages')} />
          {mine.data.map((m) => (
            <Card key={m.id}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Txt variant="small" color={Colors.textSecondary}>{formatDateTime(m.created_at, lang)}</Txt>
                <Badge label={t(`topic_${m.topic}` as TKey)} />
              </Row>
              <Txt>{m.body}</Txt>
              {m.answer ? (
                <View style={{ backgroundColor: Colors.primarySoft, borderRadius: Radius.md, padding: 12, gap: 4 }}>
                  <Txt variant="smallBold" color={Colors.primaryDark}>{t('supportAnswer')}</Txt>
                  <Txt>{m.answer}</Txt>
                </View>
              ) : (
                <View>
                  <Txt variant="small" color={Colors.warning}>{t('supportWaiting')}</Txt>
                </View>
              )}
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
