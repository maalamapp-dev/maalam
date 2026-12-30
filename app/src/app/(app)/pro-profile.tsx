// Création et modification du profil artisan. Une première demande est
// vérifiée par l'équipe avant que l'artisan reçoive des missions.

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AddPhoto, Avatar, Button, Card, Chips, ErrorText, Field, Loader, MenuItem, Notice, Photo, Row, Screen, Section, Txt } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAction, useResource } from '@/lib/hooks';
import type { TKey } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { pickAndUpload } from '@/lib/upload';

interface Profile {
  bio: string;
  city_id: number;
  years_experience: number;
  status: 'pending' | 'approved' | 'rejected';
  reject_reason: string | null;
  categoryIds: number[];
  business_name: string;
  photo: string | null;
  price_min: number | null;
  price_max: number | null;
  languages: string[];
  hours: string;
  areas: string;
  certifications: string;
  available: boolean;
  photos: { id: number; file_id: string }[];
  prices: { label: string; price: number }[];
}

const LANGUAGES = ['ar', 'darija', 'amazigh', 'fr', 'en', 'es'] as const;
const MAX_GALLERY = 12;
const MAX_PRICES = 15;

export default function ProProfile() {
  const state = useResource<{ profile: Profile | null }>('/provider/profile');
  return (
    <Screen>
      <Loader state={state}>{({ profile }) => <ProfileForm profile={profile} reload={state.reload} />}</Loader>
    </Screen>
  );
}

function ProfileForm({ profile, reload }: { profile: Profile | null; reload: () => void }) {
  const { t, catalog, label, refreshUser, user } = useSession();
  const action = useAction();
  const upload = useAction();
  const [saved, setSaved] = useState(false);
  const [businessName, setBusinessName] = useState(profile?.business_name ?? '');
  const [photo, setPhoto] = useState(profile?.photo ?? null);
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [years, setYears] = useState(profile ? String(profile.years_experience) : '');
  const [cityId, setCityId] = useState<number | null>(profile?.city_id ?? user!.city_id);
  const [categoryIds, setCategoryIds] = useState<number[]>(profile?.categoryIds ?? []);
  const [priceMin, setPriceMin] = useState(profile?.price_min != null ? String(profile.price_min) : '');
  const [priceMax, setPriceMax] = useState(profile?.price_max != null ? String(profile.price_max) : '');
  const [languages, setLanguages] = useState<string[]>(profile?.languages ?? ['ar', 'fr']);
  const [hours, setHours] = useState(profile?.hours ?? '');
  const [areas, setAreas] = useState(profile?.areas ?? '');
  const [certifications, setCertifications] = useState(profile?.certifications ?? '');
  const [available, setAvailable] = useState(profile?.available ?? true);
  const [prices, setPrices] = useState(() => (profile?.prices ?? []).map((p) => ({ label: p.label, price: String(p.price) })));
  const setPrice = (i: number, patch: { label?: string; price?: string }) =>
    setPrices(prices.map((p, n) => (n === i ? { ...p, ...patch } : p)));

  if (!catalog) return null;
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6);
  const valid = bio.trim().length >= 20 && years !== '' && cityId !== null && categoryIds.length > 0;

  const save = () =>
    action.run(async () => {
      setSaved(false);
      await api('PUT', '/provider/profile', {
        bio: bio.trim(),
        cityId,
        yearsExperience: Number(years),
        categoryIds,
        businessName: businessName.trim(),
        photo,
        priceMin: priceMin ? Number(priceMin) : null,
        priceMax: priceMax ? Number(priceMax) : null,
        languages,
        hours: hours.trim(),
        areas: areas.trim(),
        certifications: certifications.trim(),
        available,
      });
      // Les lignes incomplètes sont ignorées plutôt que de bloquer l'enregistrement.
      await api('PUT', '/provider/prices', {
        items: prices
          .map((p) => ({ label: p.label.trim(), price: Number(p.price) }))
          .filter((p) => p.label.length >= 2 && p.price > 0),
      });
      await refreshUser();
      reload();
      setSaved(true);
    });

  const changePhoto = () =>
    upload.run(async () => {
      const id = await pickAndUpload();
      if (id) setPhoto(id);
    });

  const addToGallery = () =>
    upload.run(async () => {
      const fileId = await pickAndUpload();
      if (!fileId) return;
      await api('POST', '/provider/photos', { fileId });
      reload();
    });

  return (
    <>
      {profile?.status === 'pending' ? <Notice tone="warn" text={t('statusPending')} /> : null}
      {profile?.status === 'rejected' ? <Notice tone="danger" text={t('statusRejected', { reason: profile.reject_reason ?? '' })} /> : null}
      {profile?.status === 'approved' ? <Notice tone="success" text={t('statusApproved')} /> : null}
      {!profile ? <Notice text={t('becomeProviderHint')} /> : null}

      <Card>
        <Row gap={14}>
          <Pressable onPress={changePhoto} accessibilityRole="button" accessibilityLabel={t('changePhoto')}>
            <Avatar fileId={photo} name={businessName || user!.name} size={76} />
          </Pressable>
          <View style={{ flex: 1, gap: 4 }}>
            <Txt variant="bodyBold">{t('profilePhoto')}</Txt>
            <Txt variant="small" color={Colors.textSecondary}>{t('profilePhotoHint')}</Txt>
            <Button title={t('changePhoto')} variant="secondary" icon="camera-outline" busy={upload.busy} onPress={changePhoto} />
          </View>
        </Row>
      </Card>

      <Field label={t('businessName')} value={businessName} onChangeText={setBusinessName} placeholder={t('businessNamePlaceholder')} maxLength={60} hint={t('businessNameHint')} />
      <Field label={t('bio')} value={bio} onChangeText={setBio} placeholder={t('bioPlaceholder')} multiline maxLength={1000} />
      <Field label={t('yearsExperience')} value={years} onChangeText={(v) => setYears(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" />

      <Txt variant="label">{t('city')}</Txt>
      <Chips value={cityId} onChange={setCityId} options={catalog.cities.map((c) => ({ value: c.id, label: label(c) }))} />
      <Field label={t('areasServed')} value={areas} onChangeText={setAreas} placeholder={t('areasPlaceholder')} maxLength={300} />

      <Txt variant="label">{t('yourServices')}</Txt>
      <Chips multiple value={categoryIds} onChange={(id) => setCategoryIds(toggle(categoryIds, id))} options={catalog.categories.map((c) => ({ value: c.id, label: label(c) }))} />

      <Txt variant="label">{t('priceIndicative')}</Txt>
      <Row>
        <View style={{ flex: 1 }}>
          <Field accessibilityLabel={t('priceMin')} placeholder={t('priceMin')} value={priceMin} onChangeText={(v) => setPriceMin(digits(v))} keyboardType="number-pad" />
        </View>
        <View style={{ flex: 1 }}>
          <Field accessibilityLabel={t('priceMax')} placeholder={t('priceMax')} value={priceMax} onChangeText={(v) => setPriceMax(digits(v))} keyboardType="number-pad" />
        </View>
      </Row>

      <Txt variant="label">{t('priceList')}</Txt>
      <Txt variant="small" color={Colors.textSecondary}>{t('priceListHint')}</Txt>
      {prices.map((p, i) => (
        <Row key={i} style={{ alignItems: 'flex-end' }}>
          <View style={{ flex: 2 }}>
            <Field accessibilityLabel={t('priceLabel')} placeholder={t('priceLabelPlaceholder')} value={p.label} onChangeText={(v) => setPrice(i, { label: v })} maxLength={80} />
          </View>
          <View style={{ flex: 1 }}>
            <Field accessibilityLabel={t('priceAmount')} placeholder={t('priceAmount')} value={p.price} onChangeText={(v) => setPrice(i, { price: digits(v) })} keyboardType="number-pad" />
          </View>
          <Pressable
            onPress={() => setPrices(prices.filter((_, n) => n !== i))}
            accessibilityRole="button"
            accessibilityLabel={t('removePrice')}
            hitSlop={8}
            style={{ height: 50, justifyContent: 'center' }}>
            <Ionicons name="close-circle" size={26} color={Colors.textSecondary} />
          </Pressable>
        </Row>
      ))}
      {prices.length < MAX_PRICES ? (
        <Button title={t('addPrice')} variant="secondary" icon="add" onPress={() => setPrices([...prices, { label: '', price: '' }])} />
      ) : null}

      <Txt variant="label">{t('languages')}</Txt>
      <Chips multiple value={languages} onChange={(l) => setLanguages(toggle(languages, l))} options={LANGUAGES.map((l) => ({ value: l as string, label: t(`lang_${l}` as TKey) }))} />

      <Field label={t('hours')} value={hours} onChangeText={setHours} placeholder={t('hoursPlaceholder')} maxLength={200} />
      <Field label={t('certifications')} value={certifications} onChangeText={setCertifications} placeholder={t('certificationsPlaceholder')} maxLength={300} />

      <Txt variant="label">{t('availability')}</Txt>
      <Chips
        value={available ? 1 : 0}
        onChange={(v) => setAvailable(v === 1)}
        options={[
          { value: 1, label: t('availableNow') },
          { value: 0, label: t('unavailableNow') },
        ]}
      />

      <ErrorText error={action.error} />
      {saved ? <Notice tone="success" text={t('saved')} /> : null}
      <Button title={profile ? t('save') : t('submitForReview')} onPress={save} busy={action.busy} disabled={!valid} />

      {profile ? (
        <>
          <Section title={t('gallery')} />
          <Txt variant="small" color={Colors.textSecondary}>{t('galleryHint')}</Txt>
          <Row gap={12} style={{ flexWrap: 'wrap', paddingTop: 6 }}>
            {profile.photos.map((ph) => (
              <Photo
                key={ph.id}
                fileId={ph.file_id}
                onRemove={() => void upload.run(() => api('DELETE', `/provider/photos/${ph.id}`)).then(reload)}
              />
            ))}
            {profile.photos.length < MAX_GALLERY ? <AddPhoto label={t('addPhoto')} busy={upload.busy} onPress={addToGallery} /> : null}
          </Row>
          <ErrorText error={upload.error} />

          <Card style={{ marginTop: Spacing.sm }}>
            <MenuItem icon="shield-checkmark-outline" tint={3} title={t('documents')} hint={t('documentsHint')} onPress={() => router.push('/pro-docs')} />
            {profile.status === 'approved' ? (
              <>
                <MenuItem icon="calendar-outline" tint={0} title={t('agenda')} hint={t('agendaHint')} onPress={() => router.push('/pro-agenda')} />
                <MenuItem icon="eye-outline" tint={4} title={t('seePublicProfile')} onPress={() => router.push(`/pro/${user!.id}`)} />
              </>
            ) : null}
          </Card>
        </>
      ) : null}
    </>
  );
}
