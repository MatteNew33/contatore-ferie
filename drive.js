// Sincronizzazione con un file su Google Drive. L'app vede solo i file creati da lei (permesso drive.file).
'use strict';
const Drive = (() => {
  const CLIENT = '498818232785-cfphunkdph9fris5up3j9t6qq6vtumnv.apps.googleusercontent.com';
  const PERMESSO = 'https://www.googleapis.com/auth/drive.file', FILE = 'Contatore Ferie - dati.json';
  const M = localStorage; // l'accesso, valido circa un'ora, resta solo su questo dispositivo
  let cliente = null, carico = null, attesa = null;

  const entrato = () => !!M.getItem('cf_gettone') && Date.now() < +M.getItem('cf_scade');
  function dimentica() { M.removeItem('cf_gettone'); M.removeItem('cf_scade'); }

  function prepara() {
    return carico ??= new Promise((si, no) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.onerror = () => { carico = null; s.remove(); no(Error('Non raggiungo Google: controlla internet e riprova.')); };
      s.onload = () => {
        cliente = google.accounts.oauth2.initTokenClient({
          client_id: CLIENT, scope: PERMESSO,
          callback: r => {
            if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, PERMESSO)) return attesa?.no(Error('Google non ha dato il permesso di salvare su Drive.'));
            M.setItem('cf_gettone', r.access_token);
            M.setItem('cf_scade', Date.now() + (r.expires_in - 60) * 1000);
            attesa?.si();
          },
          error_callback: e => attesa?.no(Error(e.type === 'popup_failed_to_open' ? 'Il browser ha bloccato la finestra di Google: consenti i popup per questa pagina.' : 'Accesso a Google non completato.')),
        });
        si();
      };
      document.head.append(s);
    });
  }
  // Da chiamare solo dopo un tocco: può aprire la finestra di Google
  async function accedi() {
    if (entrato()) return;
    if (!cliente) await prepara();
    await new Promise((si, no) => { attesa = { si, no }; cliente.requestAccessToken({ prompt: '', login_hint: M.getItem('cf_account') || undefined }); });
  }

  async function chiedi(url, opzioni = {}) {
    let r;
    try {
      r = await fetch('https://www.googleapis.com/' + url, { ...opzioni, cache: 'no-store', signal: AbortSignal.timeout(25000), headers: { ...opzioni.headers, Authorization: 'Bearer ' + M.getItem('cf_gettone') } });
    } catch { throw Object.assign(Error('Google Drive non risponde: le modifiche restano qui, riprova più tardi.'), { rete: true }); }
    if (r.status === 401) { dimentica(); throw Object.assign(Error('Accesso a Google scaduto: premi «Sincronizza».'), { accesso: true }); }
    if (!r.ok) throw Error(`Google Drive ha risposto con un errore (${r.status}). Le modifiche restano qui, riprova più tardi.`);
    return r;
  }
  const json = async (u, o) => (await chiedi(u, o)).json();

  async function leggi() { // tutti i file con quel nome: se due dispositivi ne hanno creato uno a testa, si uniscono
    if (!M.getItem('cf_account')) M.setItem('cf_account', (await json('drive/v3/about?fields=user(emailAddress)')).user.emailAddress);
    const q = encodeURIComponent(`name='${FILE}' and trashed=false`);
    const { files } = await json(`drive/v3/files?q=${q}&orderBy=createdTime&fields=files(id)`);
    const contenuti = [];
    for (const f of files) {
      const testo = await (await chiedi(`drive/v3/files/${f.id}?alt=media`)).text();
      let d;
      try { d = JSON.parse(testo); } catch { throw Error('Il file su Google Drive non è leggibile: non lo modifico.'); }
      contenuti.push({ id: f.id, dati: Conti.controlla(d) });
    }
    return contenuti;
  }
  function salva(id, dati) {
    const corpo = JSON.stringify(dati), tipo = 'application/json; charset=UTF-8';
    if (id) return chiedi(`upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': tipo }, body: corpo });
    const b = 'contatore-ferie-' + Date.now(); // creazione in un colpo solo: mai un file vuoto a metà
    return chiedi('upload/drive/v3/files?uploadType=multipart', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b },
      body: `--${b}\r\nContent-Type: ${tipo}\r\n\r\n${JSON.stringify({ name: FILE, mimeType: 'application/json' })}\r\n--${b}\r\nContent-Type: ${tipo}\r\n\r\n${corpo}\r\n--${b}--` });
  }
  return { entrato, accedi, prepara, leggi, salva };
})();
