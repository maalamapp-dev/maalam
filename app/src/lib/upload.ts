import * as ImagePicker from 'expo-image-picker';

import { api, ApiError } from './api';

/**
 * Ouvre la galerie du téléphone, envoie la photo choisie au serveur et renvoie
 * son identifiant. Renvoie null si la personne annule.
 * `isPrivate` : justificatif visible seulement par son propriétaire et l'équipe.
 */
export async function pickAndUpload(isPrivate = false): Promise<string | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.5, base64: true });
  const asset = picked.canceled ? null : picked.assets[0];
  if (!asset) return null;
  // Sur le web, l'image arrive sous forme d'adresse « data: » ; sur téléphone, dans `base64`.
  const data = asset.base64 ?? (asset.uri.startsWith('data:') ? asset.uri : null);
  if (!data) throw new ApiError(0, 'file_type', 'Image illisible.');
  const { id } = await api<{ id: string }>('POST', '/uploads', { data, private: isPrivate });
  return id;
}
