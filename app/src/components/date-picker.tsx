// Choix d'un jour (dix prochains jours) et d'une heure, sous forme de pastilles.

import { useMemo } from 'react';

import { Chips, Txt } from '@/components/ui';
import { formatDay } from '@/lib/format';
import { useSession } from '@/lib/session';

const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];

export interface Slot {
  dayOffset: number | null;
  hour: number | null;
}

/** Date correspondant au créneau choisi, ou null s'il est incomplet ou déjà passé. */
export function slotDate(slot: Slot): Date | null {
  if (slot.dayOffset === null || slot.hour === null) return null;
  const d = new Date();
  d.setDate(d.getDate() + slot.dayOffset);
  d.setHours(slot.hour, 0, 0, 0);
  return d.getTime() > Date.now() ? d : null;
}

export function DatePicker({ value, onChange }: { value: Slot; onChange: (s: Slot) => void }) {
  const { t, lang } = useSession();
  const days = useMemo(
    () =>
      Array.from({ length: 10 }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() + i);
        return { value: i, label: i === 0 ? t('today') : i === 1 ? t('tomorrow') : formatDay(d, lang) };
      }),
    [lang, t],
  );
  // Aujourd'hui, seules les heures à venir sont proposées.
  const nowHour = new Date().getHours();
  const hours = HOURS.filter((h) => value.dayOffset !== 0 || h > nowHour);

  return (
    <>
      <Txt variant="label">{t('whichDay')}</Txt>
      <Chips value={value.dayOffset} onChange={(dayOffset) => onChange({ ...value, dayOffset })} options={days} />
      {value.dayOffset !== null ? (
        <>
          <Txt variant="label">{t('whichTime')}</Txt>
          <Chips
            value={value.hour}
            onChange={(hour) => onChange({ ...value, hour })}
            options={hours.map((h) => ({ value: h, label: `${String(h).padStart(2, '0')}:00` }))}
          />
        </>
      ) : null}
    </>
  );
}
