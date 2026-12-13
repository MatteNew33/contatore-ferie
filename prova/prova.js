// Prova: un file JSON su Google Drive, visto solo da questa app (permesso drive.file).
const CLIENT = '498818232785-cfphunkdph9fris5up3j9t6qq6vtumnv.apps.googleusercontent.com';
const PERMESSO = 'https://www.googleapis.com/auth/drive.file';
const FILE = 'Contatore Ferie - prova.json';
const $ = id => document.getElementById(id);
let cliente, gettone = null, scade = 0, attesa = null;

function stato(testo, errore) { $('stato').textContent = testo; $('stato').className = errore ? 'err' : ''; }

function pronto() {
  cliente = google.accounts.oauth2.initTokenClient({
    client_id: CLIENT, scope: PERMESSO,
    callback: r => {
      if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, PERMESSO))
        return attesa.no(Error('Google non ha dato il permesso: ' + (r.error_description || r.error || 'permesso per Drive non concesso')));
      gettone = r.access_token; scade = Date.now() + (r.expires_in - 60) * 1000;
      $('info').textContent = 'Accesso valido fino alle ' + new Date(scade).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
      attesa.si();
    },
    error_callback: e => attesa.no(Error(e.type === 'popup_closed' ? 'Finestra di Google chiusa prima di finire.'
      : e.type === 'popup_failed_to_open' ? 'Il browser ha bloccato la finestra di Google: consenti i popup per questa pagina.' : 'Errore di Google: ' + e.type)),
  });
  $('scrivi').disabled = $('leggi').disabled = false;
  stato('Pronto.');
}

const accedi = () => gettone && Date.now() < scade ? Promise.resolve()
  : new Promise((si, no) => { attesa = { si, no }; cliente.requestAccessToken({ prompt: '' }); });

async function drive(url, opzioni = {}) {
  const r = await fetch('https://www.googleapis.com/' + url, { ...opzioni, headers: { ...opzioni.headers, Authorization: 'Bearer ' + gettone } });
  if (!r.ok) {
    if (r.status === 401) gettone = null;
    const e = await r.json().catch(() => ({}));
    throw Error(`Google Drive risponde ${r.status}: ${e.error?.message || 'errore'}`);
  }
  return r.json();
}

async function trova() {
  const q = encodeURIComponent(`name='${FILE}' and trashed=false`);
  return (await drive(`drive/v3/files?q=${q}&orderBy=createdTime&fields=files(id)`)).files[0]?.id;
}

function mostra(righe) {
  $('righe').replaceChildren(...righe.map(r => Object.assign(document.createElement('li'), { textContent: `${r.da}, ${r.quando}` })));
}

async function esegui(scrivi) {
  $('scrivi').disabled = $('leggi').disabled = true;
  try {
    stato('Mi collego…');
    await accedi();
    let id = await trova();
    const righe = id ? await drive(`drive/v3/files/${id}?alt=media`) : [];
    if (scrivi) {
      righe.push({ da: /Android|iPhone/.test(navigator.userAgent) ? 'Telefono' : 'PC', quando: new Date().toLocaleString('it-IT') });
      if (!id) id = (await drive('drive/v3/files', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FILE, mimeType: 'application/json' }) })).id;
      await drive(`upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(righe) });
    }
    mostra(righe);
    stato(scrivi ? 'Riga scritta su Google Drive.' : righe.length ? 'Ecco le righe trovate.' : 'Ancora nessuna riga.');
  } catch (e) { stato(e.message, 1); }
  $('scrivi').disabled = $('leggi').disabled = false;
}
$('scrivi').onclick = () => esegui(true);
$('leggi').onclick = () => esegui(false);
