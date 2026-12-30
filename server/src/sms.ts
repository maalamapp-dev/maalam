// Envoi du code de connexion par SMS.
//
// Aucun fournisseur SMS n'est encore choisi. En développement, le code est
// affiché dans la console du serveur. En production, sendOtp refuse de
// fonctionner tant qu'un vrai fournisseur n'est pas branché ici : on ne veut
// pas d'un serveur en ligne où les codes ne partent nulle part.

import { config, isProd } from './config.ts';

export async function sendOtp(phone: string, code: string): Promise<void> {
  if (config.devOtp) {
    console.log(`[sms:dev] Code de connexion pour ${phone} : ${code}`);
    return;
  }
  if (isProd) {
    throw new Error("Aucun fournisseur SMS n'est configuré (voir server/src/sms.ts).");
  }
}
