// Publication d'une demande, une question à la fois : service, détails et photos,
// lieu, puis date. Peut être adressée à un seul artisan (demande de devis).

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { DatePicker, slotDate, type Slot } from '@/components/date-picker';
import {
  AddPhoto, Button, Chips, ErrorText, Field, IconCircle, Loading, Notice, Photo, Row, Screen, Txt, type IconName,
} from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAction, useResource } from '@/lib/hooks';
import type { TKey } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { pickAndUpload } from '@/lib/upload';

const DURATIONS = [1, 2, 3, 4, 6, 8];
const STEPS = 4;
const MAX_PHOTOS = 6;

export default function NewJob() {
  const { t, catalog, label, user, rtl } = useSession();
  // q : texte tapé sur l'accueil ; providerId/providerName/cats : demande de devis à un artisan.
  const params = useLocalSearchParams<{
    categoryId?: string; q?: string; urgent?: string; providerId?: string; providerName?: string; cats?: string; desc?: string; district?: string;
  }>();
  const action = useAction();
  const upload = useAction();

  const [step, setStep] = useState(1);
  const [categoryId, setCategoryId] = useState<number | null>(params.categoryId ? Number(params.categoryId) : null);
  const [serviceId, setServiceId] = useState<number | null>(null);
  const [title, setTitle] = useState(params.q ?? '');
  const [description, setDescription] = useState(params.desc ?? '');
  const [photos, setPhotos] = useState<string[]>([]);
  const [duration, setDuration] = useState<number | null>(null);
  const [budget, setBudget] = useState('');
  const [cityId, setCityId] = useState<number | null>(user!.city_id);
  const [district, setDistrict] = useState(params.district ?? '');
  const [address, setAddress] = useState('');
  const [slot, setSlot] = useState<Slot>({ dayOffset: params.urgent ? 0 : null, hour: null });
  const [urgent, setUrgent] = useState(params.urgent === '1');
  const saved = useResource<{ id: number; label: string; city_id: number; district: string; address: string }[]>('/me/addresses');
  const [saveAs, setSaveAs] = useState<string | null>(null);
  const [contactPref, setContactPref] = useState<'chat' | 'call' | 'whatsapp'>('chat');

  if (!catalog) return <Loading />;
  const allowed = params.cats ? params.cats.split(',').map(Number) : null;
  const categories = catalog.categories.filter((c) => !allowed || allowed.includes(c.id));
  const category = categories.find((c) => c.id === categoryId) ?? null;
  const city = catalog.cities.find((c) => c.id === cityId) ?? catalog.cities[0]!;
  const when = slotDate(slot);

  const canNext =
    step === 1
      ? category !== null && serviceId !== null
      : step === 2
        ? title.trim().length >= 4
        : step === 3
          ? district.trim().length >= 2
          : when !== null;

  const chooseService = (id: number) => {
    setServiceId(id);
    // Le nom du service sert de titre par défaut, modifiable à l'étape suivante.
    const names = category!.services.map((s) => label(s));
    const svc = category!.services.find((s) => s.id === id);
    if (svc && (!title || names.includes(title))) setTitle(label(svc));
    if (id === 0 && names.includes(title)) setTitle('');
  };

  const addPhoto = () =>
    upload.run(async () => {
      const id = await pickAndUpload();
      if (id) setPhotos((list) => [...list, id]);
    });

  const publish = () =>
    action.run(async () => {
      const res = await api<{ id: number }>('POST', '/jobs', {
        categoryId: category!.id,
        serviceId: serviceId || null,
        title: title.trim(),
        description: description.trim(),
        cityId: city.id,
        district: district.trim(),
        address: address.trim(),
        scheduledAt: when!.toISOString(),
        durationHours: duration,
        budget: budget ? Number(budget) : null,
        urgent,
        contactPref,
        photoIds: photos,
        providerIds: params.providerId ? [Number(params.providerId)] : [],
      });
      // L'adresse à retenir est enregistrée à part : un échec ici ne doit pas faire perdre la demande.
      if (saveAs?.trim() && address.trim().length >= 3) {
        await api('POST', '/me/addresses', { label: saveAs.trim(), cityId: city.id, district: district.trim(), address: address.trim() }).catch(() => undefined);
      }
      router.replace(`/job/${res.id}`);
    });

  return (
    <Screen
      footer={
        <>
          <ErrorText error={action.error} />
          <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
            {step > 1 ? (
              <Button title={t('back')} variant="secondary" onPress={() => setStep(step - 1)} style={{ flex: 1 }} />
            ) : null}
            <Button
              title={step === STEPS ? (params.providerId ? t('sendRequest') : t('publish')) : t('continue')}
              variant={step === STEPS ? 'accent' : 'primary'}
              disabled={!canNext}
              busy={action.busy}
              onPress={() => (step === STEPS ? publish() : setStep(step + 1))}
              style={{ flex: 2 }}
            />
          </View>
        </>
      }>
      <View style={{ gap: Spacing.sm }}>
        <Row gap={6}>
          {Array.from({ length: STEPS }, (_, i) => (
            <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i < step ? Colors.primary : Colors.border }} />
          ))}
        </Row>
        <Txt variant="small" color={Colors.primary}>
          {t(`jobStep${step}` as TKey)} · {step}/{STEPS}
        </Txt>
      </View>

      {params.providerName ? <Notice text={t('directRequestTo', { name: params.providerName })} /> : null}

      {step === 1 && (
        <>
          {category && params.categoryId ? null : (
            <>
              <Txt variant="title">{t('chooseTrade')}</Txt>
              <Chips
                value={categoryId}
                onChange={(id) => {
                  setCategoryId(id);
                  setServiceId(null);
                }}
                options={categories.map((c) => ({ value: c.id, label: label(c) }))}
              />
            </>
          )}
          {category ? (
            <>
              <Row gap={12}>
                <IconCircle name={`${category.icon}-outline` as IconName} size={48} />
                <View style={{ flex: 1 }}>
                  <Txt variant="small" color={Colors.textSecondary}>{label(category)}</Txt>
                  <Txt variant="heading">{t('chooseService')}</Txt>
                </View>
              </Row>
              <View style={{ gap: Spacing.sm }}>
                {[...category.services.map((s) => ({ id: s.id, name: label(s) })), { id: 0, name: t('otherService') }].map((s) => {
                  const on = serviceId === s.id;
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => chooseService(s.id)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      style={{
                        flexDirection: rtl ? 'row-reverse' : 'row',
                        alignItems: 'center',
                        gap: 12,
                        padding: Spacing.lg,
                        borderRadius: Radius.md,
                        borderWidth: 1.5,
                        borderColor: on ? Colors.primary : Colors.border,
                        backgroundColor: on ? Colors.primarySoft : Colors.card,
                      }}>
                      <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: on ? Colors.primary : Colors.border, alignItems: 'center', justifyContent: 'center' }}>
                        {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.primary }} /> : null}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Txt variant={on ? 'bodyBold' : 'body'}>{s.name}</Txt>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}
        </>
      )}

      {step === 2 && (
        <>
          <Field label={t('jobTitle')} value={title} onChangeText={setTitle} placeholder={t('jobTitlePlaceholder')} maxLength={120} />
          <Field
            label={t('jobDescription')}
            value={description}
            onChangeText={setDescription}
            placeholder={t('jobDescriptionPlaceholder')}
            multiline
            maxLength={2000}
          />
          <Txt variant="label">{t('photos')}</Txt>
          <Txt variant="small" color={Colors.textSecondary}>{t('photosHint')}</Txt>
          <Row gap={12} style={{ flexWrap: 'wrap', paddingTop: 6 }}>
            {photos.map((id) => (
              <Photo key={id} fileId={id} size={88} onRemove={() => setPhotos(photos.filter((p) => p !== id))} />
            ))}
            {photos.length < MAX_PHOTOS ? <AddPhoto size={88} label={t('addPhoto')} busy={upload.busy} onPress={addPhoto} /> : null}
          </Row>
          <ErrorText error={upload.error} />
          <Txt variant="label">{t('duration')}</Txt>
          <Chips
            value={duration}
            onChange={(v) => setDuration(v === duration ? null : v)}
            options={DURATIONS.map((n) => ({ value: n, label: t('hoursShort', { n }) }))}
          />
          <Field
            label={t('budget')}
            value={budget}
            onChangeText={(v) => setBudget(v.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            hint={t('budgetHint')}
          />
        </>
      )}

      {step === 3 && (
        <>
          {saved.data && saved.data.length > 0 ? (
            <>
              <Txt variant="label">{t('savedAddresses')}</Txt>
              <Chips
                value={saved.data.find((a) => a.address === address && a.city_id === city.id)?.id ?? null}
                onChange={(id) => {
                  const a = saved.data!.find((x) => x.id === id)!;
                  setCityId(a.city_id);
                  setDistrict(a.district);
                  setAddress(a.address);
                  setSaveAs(null);
                }}
                options={saved.data.map((a) => ({ value: a.id, label: a.label }))}
              />
            </>
          ) : null}
          <Txt variant="label">{t('city')}</Txt>
          <Chips
            value={city.id}
            onChange={(id) => {
              setCityId(id);
              setDistrict('');
            }}
            options={catalog.cities.map((c) => ({ value: c.id, label: label(c) }))}
          />
          <Field label={t('district')} value={district} onChangeText={setDistrict} placeholder={t('districtPlaceholder')} maxLength={80} />
          {city.areas.length > 0 ? (
            <Chips
              value={city.areas.find((a) => a.name_fr === district || a.name_ar === district)?.id ?? null}
              onChange={(id) => setDistrict(label(city.areas.find((a) => a.id === id)!))}
              options={city.areas.map((a) => ({ value: a.id, label: label(a) }))}
            />
          ) : null}
          <Field label={t('address')} value={address} onChangeText={setAddress} hint={t('addressHint')} maxLength={200} />
          {address.trim().length >= 3 && !saved.data?.some((a) => a.address === address.trim()) ? (
            saveAs === null ? (
              <Button title={t('saveAddress')} variant="ghost" icon="bookmark-outline" onPress={() => setSaveAs('')} />
            ) : (
              <Field label={t('addressName')} value={saveAs} onChangeText={setSaveAs} placeholder={t('addressLabelPlaceholder')} maxLength={30} />
            )
          ) : null}
        </>
      )}

      {step === 4 && (
        <>
          <Pressable
            onPress={() => setUrgent(!urgent)}
            accessibilityRole="switch"
            accessibilityState={{ checked: urgent }}
            style={{
              borderRadius: Radius.lg,
              borderWidth: 1.5,
              borderColor: urgent ? Colors.terracotta : Colors.border,
              backgroundColor: urgent ? Colors.terracottaSoft : Colors.card,
              padding: Spacing.lg,
            }}>
            <Row gap={12}>
              <IconCircle name="flash" tint={1} size={40} />
              <View style={{ flex: 1 }}>
                <Txt variant="bodyBold">{t('urgentToggle')}</Txt>
                <Txt variant="small" color={Colors.textSecondary}>{t('urgentToggleHint')}</Txt>
              </View>
              <View style={{ width: 46, height: 28, borderRadius: 14, backgroundColor: urgent ? Colors.terracotta : Colors.border, padding: 3, alignItems: urgent ? 'flex-end' : 'flex-start' }}>
                <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' }} />
              </View>
            </Row>
          </Pressable>
          <DatePicker value={slot} onChange={setSlot} />
          <Txt variant="label">{t('contactPref')}</Txt>
          <Chips
            value={contactPref}
            onChange={setContactPref}
            options={[
              { value: 'chat' as const, label: t('contact_chat') },
              { value: 'call' as const, label: t('contact_call') },
              { value: 'whatsapp' as const, label: 'WhatsApp' },
            ]}
          />
          <Notice text={t('payInCash')} />
        </>
      )}
    </Screen>
  );
}
