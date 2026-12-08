import { PDFDocument } from '@cantoo/pdf-lib';

export interface ProtectOptions {
  printing?: boolean;
  copying?: boolean;
  modifying?: boolean;
}

function randomPassword() {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/**
 * Chiffre un PDF en AES-256 : il faut le mot de passe pour l'ouvrir.
 * Un second mot de passe « propriétaire », aléatoire, verrouille les droits.
 */
export async function encryptPdf(bytes: Uint8Array, password: string, o: ProtectOptions = {}) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  doc.encrypt({
    userPassword: password,
    ownerPassword: randomPassword(),
    algorithm: 'AES-256',
    permissions: {
      printing: o.printing === false ? false : 'highResolution',
      copying: o.copying !== false,
      modifying: !!o.modifying,
      annotating: !!o.modifying,
      fillingForms: true,
      contentAccessibility: true,
      documentAssembly: !!o.modifying,
    },
  });
  return doc.save();
}
