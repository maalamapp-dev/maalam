// Solde de l'artisan et historique des commissions.

import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chips, ErrorText, Loader, Notice, Row, Screen, Txt } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { formatDateTime } from '@/lib/format';
import { api } from '@/lib/api';
import { useAction, useResource } from '@/lib/hooks';
import type { TKey } from '@/lib/i18n';
import { useSession } from '@/lib/session';

interface Wallet {
  balance: number;
  freeJobsLeft: number;
  commissionPercent: number;
  transactions: { id: number; amount: number; kind: string; created_at: string; job_title: string | null }[];
}

const AMOUNTS = [100, 200, 500, 1000];

/** L'artisan annonce un versement ; l'équipe crédite le solde une fois l'argent reçu. */
function TopupRequest() {
  const { t } = useSession();
  const list = useResource<{ id: number; amount: number; status: string }[]>('/provider/topup-requests');
  const action = useAction();
  const [amount, setAmount] = useState(200);
  const [method, setMethod] = useState<'cash' | 'transfer'>('cash');
  const pending = list.data?.find((r) => r.status === 'pending');
  if (pending) return <Notice tone="warn" text={t('topupPendingNote', { amount: pending.amount })} />;
  return (
    <Card>
      <Txt variant="heading">{t('topupRequest')}</Txt>
      <Txt variant="small" color={Colors.textSecondary}>{t('topupRequestHint')}</Txt>
      <Txt variant="label">{t('topupAmount')}</Txt>
      <Chips value={amount} onChange={setAmount} options={AMOUNTS.map((n) => ({ value: n, label: t('priceDh', { n }) }))} />
      <Txt variant="label">{t('topupMethod')}</Txt>
      <Chips
        value={method}
        onChange={setMethod}
        options={[
          { value: 'cash' as const, label: t('method_cash') },
          { value: 'transfer' as const, label: t('method_transfer') },
        ]}
      />
      <ErrorText error={action.error} />
      <Button
        title={t('topupSend')}
        icon="send"
        busy={action.busy}
        onPress={() => void action.run(async () => {
          await api('POST', '/provider/topup-requests', { amount, method });
          list.reload();
        })}
      />
    </Card>
  );
}

export default function WalletScreen() {
  const { t, lang } = useSession();
  const state = useResource<Wallet>('/provider/wallet');
  return (
    <Screen onRefresh={state.reload}>
      <Loader state={state}>
        {(w) => (
          <>
            <Card>
              <Txt variant="label" color={Colors.textSecondary}>{t('balance')}</Txt>
              <Txt variant="title" color={w.balance < 0 ? Colors.danger : Colors.primary}>
                {t('priceDh', { n: w.balance })}
              </Txt>
              <Txt variant="small" color={Colors.textSecondary}>{t('walletHint', { p: w.commissionPercent })}</Txt>
            </Card>
            {w.freeJobsLeft > 0 ? <Notice tone="success" text={t('freeLeft', { n: w.freeJobsLeft })} /> : null}
            <TopupRequest />

            <Txt variant="heading">{t('history')}</Txt>
            {w.transactions.length === 0 ? <Txt color={Colors.textSecondary}>{t('noTransactions')}</Txt> : null}
            {w.transactions.map((tx) => (
              <Card key={tx.id}>
                <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <View style={{ flex: 1 }}>
                    <Txt variant="bodyBold">{t(`tx_${tx.kind}` as TKey)}</Txt>
                    {tx.job_title ? <Txt variant="small" color={Colors.textSecondary}>{tx.job_title}</Txt> : null}
                    <Txt variant="small" color={Colors.textSecondary}>{formatDateTime(tx.created_at, lang)}</Txt>
                  </View>
                  <Txt
                    variant="bodyBold"
                    color={tx.amount > 0 ? Colors.success : tx.amount < 0 ? Colors.danger : Colors.textSecondary}>
                    {tx.amount > 0 ? '+' : ''}
                    {t('priceDh', { n: tx.amount })}
                  </Txt>
                </Row>
              </Card>
            ))}
          </>
        )}
      </Loader>
    </Screen>
  );
}
