import { useState } from 'react';
import { ToolShell } from '../components/ToolShell';
import { baseName } from '../lib/files';
import { tr } from '../lib/i18n';

export function ProtectTool() {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [printing, setPrinting] = useState(true);
  const [copying, setCopying] = useState(false);
  const [modifying, setModifying] = useState(false);
  const mismatch = pw2.length > 0 && pw !== pw2;
  return (
    <ToolShell
      title={tr('Protéger par mot de passe', 'Password-protect a PDF')}
      lead={tr('Verrouillez un document confidentiel (contrat, bulletin, dossier médical…) : il faudra le mot de passe pour l’ouvrir.', 'Lock a confidential document (contract, payslip, medical file…): the password will be needed to open it.')}
      actionLabel={tr('Protéger le PDF', 'Protect PDF')}
      busyLabel={tr('Chiffrement…', 'Encrypting…')}
      options={() => (
        <>
          <div className="row">
            <label className="field grow">
              {tr('Mot de passe', 'Password')}
              <input type={show ? 'text' : 'password'} value={pw} autoComplete="new-password" onChange={(e) => setPw(e.target.value)} />
            </label>
            <label className="field grow">
              {tr('Confirmer le mot de passe', 'Confirm password')}
              <input type={show ? 'text' : 'password'} value={pw2} autoComplete="new-password" onChange={(e) => setPw2(e.target.value)} />
            </label>
          </div>
          <label className="check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> {tr('Afficher le mot de passe', 'Show password')}</label>
          {mismatch && <p className="error">{tr('Les deux mots de passe ne sont pas identiques.', 'The two passwords do not match.')}</p>}
          {pw.length > 0 && pw.length < 6 && <p className="muted small">{tr('Conseil : au moins 6 caractères.', 'Tip: at least 6 characters.')}</p>}
          <div className="field">
            {tr('Une fois le document ouvert, autoriser :', 'Once the document is open, allow:')}
            <label className="check"><input type="checkbox" checked={printing} onChange={(e) => setPrinting(e.target.checked)} /> {tr("L'impression", 'Printing')}</label>
            <label className="check"><input type="checkbox" checked={copying} onChange={(e) => setCopying(e.target.checked)} /> {tr('La copie du texte', 'Copying text')}</label>
            <label className="check"><input type="checkbox" checked={modifying} onChange={(e) => setModifying(e.target.checked)} /> {tr('Les modifications', 'Changes')}</label>
          </div>
        </>
      )}
      run={async (file) => {
        if (!pw) throw new Error(tr('Choisissez un mot de passe.', 'Choose a password.'));
        if (pw !== pw2) throw new Error(tr('Les deux mots de passe ne sont pas identiques.', 'The two passwords do not match.'));
        const bytes = new Uint8Array(await file.arrayBuffer());
        const [{ loadEditable }, { encryptPdf }] = await Promise.all([import('../lib/stamp'), import('../lib/protect')]);
        await loadEditable(bytes); // refuse un fichier invalide ou déjà protégé
        const out = await encryptPdf(bytes, pw, { printing, copying, modifying });
        return { blob: new Blob([out as BlobPart], { type: 'application/pdf' }), name: `${baseName(file.name)}-protege.pdf`, summary: tr('PDF protégé par mot de passe.', 'PDF password-protected.') };
      }}
      note={
        <p>
          {tr(
            'Le document est chiffré en AES-256, le niveau le plus sûr prévu par le format PDF. Il s’ouvre dans tous les lecteurs récents (Adobe, Edge, Chrome, Aperçu…). Notez bien le mot de passe : sans lui, personne ne peut ouvrir le fichier, pas même nous.',
            'The document is encrypted with AES-256, the strongest level the PDF format offers. It opens in all recent readers (Adobe, Edge, Chrome, Preview…). Keep the password safe: without it, nobody can open the file, not even us.',
          )}
        </p>
      }
    />
  );
}
