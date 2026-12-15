// Pagina: la stessa sul PC (servita dal programma, con le buste paga) e sul telefono.
'use strict';
const SUL_PC = location.hostname === 'localhost';
const $ = s => document.querySelector(s), G = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];
const T = { mie: 'Ferie/permessi miei', servizio: 'Ferie di servizio', flex_usata: 'Flessibilità usata', flex_acc: 'Flessibilità accumulata', ferie: 'Ferie', rol: 'Permessi/ROL', ex: 'Ex festività' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const o = Conti.numero, nm = Conti.nomeMese, z = x => x ? o(x) : '<span class="et">–</span>', sal = x => `<span class="${x < 0 ? 'neg' : ''}">${o(x)}</span>`;
const virgola = x => String(x).replace('.', ',');
const gg = d => { const x = new Date(d + 'T12:00'); return G[(x.getDay() + 6) % 7] + ' ' + x.getDate() + ' ' + nm(d.slice(0, 7)).slice(0, 3); };
const oggi = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const nu = s => { s = String(s).trim().replace(',', '.'); if (!/^\d+(\.\d+)?$/.test(s)) throw Error('Scrivi le ore come numero, per esempio 7,5.'); return +s; };
let tm;
function msg(t, e) { const m = $('#msg'); m.textContent = t; m.className = e ? 'err' : ''; m.hidden = false; clearTimeout(tm); tm = setTimeout(() => m.hidden = true, e ? 9000 : 3500); }

// ---------- dove stanno i dati su questo dispositivo
async function api(p, corpo, grezzo) {
  let r;
  try { r = await fetch('api/' + p, corpo === undefined ? {} : { method: 'POST', headers: { 'X-Contatore': '1' }, body: grezzo ? corpo : JSON.stringify(corpo) }); }
  catch { throw Error('Il programma si è chiuso: riapri «Contatore Ferie» dal menu Start.'); }
  const j = await r.json();
  if (!r.ok && r.status !== 409) throw Error(j.errore);
  return { conflitto: r.status === 409, ...j };
}
const archivioPC = {
  impronta: null,
  async leggi() { const r = await api('dati'); this.impronta = r.impronta; return Conti.controlla(r.dati); },
  async salva(d) { // se un'altra finestra ha salvato nel frattempo, unisce e riprova
    for (let i = 0; i < 5; i++) {
      const r = await api('dati', { impronta: this.impronta, dati: d });
      this.impronta = r.impronta;
      if (!r.conflitto) return d;
      d = Conti.unisci(d, Conti.controlla(r.dati));
    }
    throw Error('Non riesco a salvare: ricarica la pagina.');
  },
};
const archivioWeb = {
  async leggi() { const t = localStorage.getItem('cf_dati'); return t ? Conti.controlla(JSON.parse(t)) : Conti.vuoto(); },
  async salva(d) { d = Conti.unisci(d, await this.leggi()); localStorage.setItem('cf_dati', JSON.stringify(d)); return d; },
};
const archivio = SUL_PC ? archivioPC : archivioWeb;

let D = Conti.vuoto(), S, avvisiPC = [], anno, modifica = null, coda = Promise.resolve();
const aperti = new Set(), pieno = d => Object.keys(d.buste).length > 0;
// Le scritture vanno in fila, una alla volta. Se il salvataggio fallisce i dati in pagina restano com'erano.
function cambia(f) {
  const p = coda.then(async () => {
    const n = Conti.copia(D);
    f(n);
    if (Conti.canonico(n) !== Conti.canonico(D)) D = await archivio.salva(n);
    disegna();
  });
  coda = p.catch(() => {});
  return p;
}
async function modificaDati(f, testo) {
  try { await cambia(f); if (testo) msg(testo); presto(); return true; } catch (e) { msg(e.message, 1); return false; }
}

// ---------- sincronizzazione
const M = localStorage;
function segno(d) { // impronta breve dei dati, per sapere se c'è qualcosa da inviare
  const t = Conti.canonico(d);
  let a = 5381, b = 52711;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; }
  return (a >>> 0) + '-' + (b >>> 0) + '-' + t.length;
}
const inAttesa = () => segno(D) !== M.getItem('cf_segno');
let inCorso = false, timer;
function statoSync(testo) {
  const s = $('#sync'), q = +M.getItem('cf_quando'), att = pieno(D) && q && inAttesa();
  const quando = q ? new Date(q).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  s.className = att && !testo ? 'attesa' : '';
  s.textContent = testo || (!q ? (pieno(D) ? 'Non ancora sincronizzato: i dati sono solo su questo dispositivo.' : '')
    : att ? (navigator.onLine ? 'Ci sono modifiche da sincronizzare.' : 'Senza internet: le modifiche sono salvate qui, sincronizza più tardi.')
    : 'Sincronizzato: ' + quando + (Drive.entrato() ? '' : '. Premi «Sincronizza» per vedere le novità.'));
}
function presto() { clearTimeout(timer); timer = setTimeout(() => sincronizza(false), 1500); }
async function sincronizza(daTocco) {
  if (!daTocco && (!Drive.entrato() || !navigator.onLine || !M.getItem('cf_quando'))) return statoSync();
  if (inCorso) { if (!daTocco) presto(); return; }
  try {
    if (!Drive.entrato()) { statoSync('Mi collego a Google…'); await Drive.accedi(); }
  } catch (e) { statoSync(); return msg(e.message, 1); }
  if (inCorso) return;
  inCorso = true; $('#sincro').disabled = true; statoSync('Sincronizzo…');
  try {
    const remoti = await Drive.leggi();
    if (!remoti.length && !pieno(D)) throw Error('Su Google Drive non ci sono ancora dati: premi prima «Sincronizza» nell’app sul PC.');
    await cambia(n => { for (const r of remoti) Object.assign(n, Conti.unisci(n, r.dati)); });
    const inviati = Conti.copia(D), testo = Conti.canonico(inviati);
    if (!remoti.length) await Drive.salva(null, inviati);
    else for (const r of remoti) if (Conti.canonico(r.dati) !== testo) await Drive.salva(r.id, inviati);
    M.setItem('cf_segno', segno(inviati)); M.setItem('cf_quando', Date.now());
    if (daTocco) msg('Sincronizzato');
    if (inAttesa()) presto(); // modifiche fatte mentre inviavo
  } catch (e) { if (daTocco || !(e.rete || e.accesso)) msg(e.message, 1); }
  inCorso = false; $('#sincro').disabled = false; statoSync();
}

// ---------- pagina
function disegna() {
  S = Conti.calcola(D, oggi());
  const anni = Object.keys(S.anni), ok = anni.length > 0;
  $('#app').hidden = $('#imp').hidden = $('#labanno').hidden = !ok; $('#benvenuto').hidden = ok;
  if (!inCorso) statoSync();
  const avvisi = [...avvisiPC, ...S.avvisi].map(a => `<div class="esito male">${esc(a)}</div>`).join('');
  if (!ok) {
    $('#benvenuto').innerHTML = SUL_PC ? avvisi + '<h2>Nessuna busta paga</h2><p>Carica la prima busta paga per iniziare.</p>'
      : '<h2>Benvenuto</h2><p>Premi <b>Sincronizza</b> e accedi con il tuo account Google per ricevere i dati dal PC.</p><p class="et">Le buste paga si caricano solo dal PC.</p>';
    return;
  }
  if (!anni.includes(anno)) { const [y, m] = oggi().split('-').map(Number); anno = String(m > 1 ? y : y - 1); if (!anni.includes(anno)) anno = anni[0]; }
  $('#anno').innerHTML = anni.map(a => `<option value="${a}" ${a === anno ? 'selected' : ''}>feb ${a} – gen ${+a + 1}</option>`).join('');
  const mat = S.maturato, a = S.anni[anno], fine = 'gennaio ' + (+anno + 1), r = [];
  $('#avvisi').innerHTML = avvisi + (mat.cambio_da ? `<div class="esito"><b>Nella busta di ${nm(mat.mese)} le ore maturate sono cambiate:</b> da ${o(mat.cambio_da)} a ${o(mat.totale)} al mese. Le previsioni dei mesi dopo usano già il valore nuovo.</div>` : '');
  r.push(a.saldo >= 0 ? `<p><b>A fine ${fine} il saldo torna:</b> restano ${o(a.saldo)} ore.</p>` : `<p><b>A fine ${fine} mancano ${o(-a.saldo)} ore</b> per tornare a zero, prima di altre ferie di servizio.</p>`);
  if (a.da_attribuire) {
    if (a.saldo > 0) r.push(`<p>Per non scendere sotto zero, il servizio può usare ancora al massimo ${o(a.saldo)} ore. Flessibilità disponibile: ${o(a.flex_saldo)} ore.</p>`);
    r.push(`<p class="et">${o(a.da_attribuire)} ore in busta non sono segnate né come tue né di servizio: il saldo è giusto, ma le due quote sono incomplete.</p>`);
  } else if (a.servizio_residuo) {
    const s = a.saldo - a.servizio_residuo;
    r.push(`<p>Se il servizio usa tutta la sua quota (altre ${o(a.servizio_residuo)} ore) ${s > -0.005 ? 'restano ' + o(s) : 'mancano ' + o(-s)} ore. Flessibilità disponibile: ${o(a.flex_saldo)} ore.</p>`);
  }
  $('#esito').innerHTML = `<div class="esito ${a.saldo < 0 ? 'male' : ''}">${r.join('')}</div>`;
  const q = (t, u, m, c) => `<div class="carta"><div class="et">${t}</div><div class="val">${o(u)} <span class="et">di ${o(m)} ore</span></div><div class="barra ${c} ${u > m ? 'oltre' : ''}"><i style="width:${Math.min(100, m ? u / m * 100 : 0)}%"></i></div><div class="et">${u > m ? 'oltre la quota di ' + o(u - m) : 'ne restano ' + o(m - u)}</div></div>`;
  $('#quadri').innerHTML = `<div class="carta"><div class="et">Saldo ferie e permessi a fine ${fine}</div><div class="val">${sal(a.saldo)} <span class="et">ore</span></div><div class="et">partenza ${o(a.inizio)}, maturate ${o(a.maturato)}<br>(${o(mat.totale)} al mese, busta di ${nm(mat.mese)})</div></div>`
    + q('Ferie mie, usate e previste', a.mie, a.quota_mie, '') + q('Ferie di servizio', a.servizio, a.quota_servizio, 'sv')
    + `<div class="carta"><div class="et">Saldo flessibilità a fine ${fine}</div><div class="val">${sal(a.flex_saldo)} <span class="et">ore</span></div></div>`;
  const c = (l, x, cl = '') => `<td class="${cl} ${x ? '' : 'zero'}" data-l="${l}">${z(x)}</td>`;
  $('#mesi').innerHTML = S.mesi.filter(m => m.anno == anno).map(m => {
    const ap = aperti.has(m.mese), b = m.fonte === 'busta';
    return `<tr class="${b ? '' : 'prev'}"><td class="nome"><button class="m" data-apri="${m.mese}" aria-expanded="${ap}">${ap ? '▾' : '▸'} ${nm(m.mese)}</button><span class="tag ${b ? '' : 'pv'}">${m.fonte}</span></td>`
      + c('Mie', m.mie) + c('Servizio', m.servizio) + `<td class="sal" data-l="Saldo ferie">${sal(m.saldo)}</td>`
      + c('Fless. accumulata', m.flex_acc, 'sep') + c('Fless. usata', m.flex_usata) + `<td class="sal" data-l="Saldo fless.">${sal(m.flex_saldo)}</td>`
      + `<td class="sal sep" data-l="Servizio rimaste">${sal(m.servizio_resto)}</td></tr>`
      + (ap ? `<tr><td class="det" colspan="8">${dettagli(m)}</td></tr>` : '');
  }).join('');
}
function dettagli(m) {
  let h = '';
  if (m.fonte === 'busta') {
    h += `<b>In busta</b> <span class="et">Saldi: ferie ${o(m.voci.ferie)} · permessi/ROL ${o(m.voci.rol)} · ex festività ${o(m.voci.ex)}</span>`;
    const senza = m.giorni.filter(g => 'chi' in g && !g.chi).map(g => esc(g.data));
    if (senza.length > 1) h += `<div class="voce">Segna tutte quelle senza indicazione come: <button class="s" data-chi="mie" data-date="${senza}">mie</button><button class="s" data-chi="servizio" data-date="${senza}">di servizio</button></div>`;
    const scelta = g => ['mie', 'servizio'].map(c => `<button class="s ${g.chi === c ? 'scelto ' + (c === 'servizio' ? 'sv' : '') : ''}" aria-pressed="${g.chi === c}" data-chi="${c}" data-date="${esc(g.data)}">${c === 'mie' ? 'mie' : 'di servizio'}</button>`).join('');
    h += m.giorni.map(g => `<div class="voce"><span class="d">${esc(gg(g.data))}</span><span class="o">${o(g.ore)} h</span><span>${T[g.tipo]}</span>${'chi' in g ? scelta(g) : ''}</div>`).join('') || '<p>Nessuna assenza.</p>';
  }
  if (m.movimenti.length || m.fonte !== 'busta') {
    const quando = v => v.dal ? gg(v.dal) + (v.al !== v.dal ? ' – ' + gg(v.al) : '') : v.da_collocare ? 'data da definire' : 'nel mese';
    h += `<div style="margin-top:8px"><b>${m.fonte === 'busta' ? 'Cosa avevi previsto' : 'Previsioni'}</b></div>`
      + (m.movimenti.map(v => `<div class="voce"><span class="d">${esc(quando(v))}</span><span class="o">${o(v.ore)} h</span><span>${T[v.tipo]}${v.nota ? ' · ' + esc(v.nota) : ''}</span><button class="s" data-mod="${esc(v.id)}">Modifica</button><button class="s" data-el="${esc(v.id)}">Elimina</button></div>`).join('')
        || '<p class="et">Ancora niente: usa «Aggiungi ore» qui sopra.</p>');
  }
  return h;
}

// ---------- modulo
const f = $('#f');
function campi() {
  const q = f.quando.value;
  f.querySelectorAll('[data-q]').forEach(l => l.hidden = l.dataset.q !== q);
  f.dal.required = q === 'giorni'; f.mese.required = q === 'mese';
  $('#aiuto').textContent = q === 'giorni' ? 'Le ore si calcolano dal tuo orario, saltando festivi e giorni liberi. Puoi correggerle (per esempio se prendi solo due ore, o se lavori in un giorno libero).'
    : q === 'mese' ? 'Le ore vanno nel mese che scegli; la data la metterai quando la sai.'
    : `Le ore contano nel totale dell'anno ferie ${anno} e restano su gennaio finché non dai una data.`;
}
function calcolaOre() {
  if (f.quando.value !== 'giorni' || !f.dal.value || f.tipo.value === 'flex_acc') return;
  if (!f.al.value || f.al.value < f.dal.value) f.al.value = f.dal.value;
  if ((new Date(f.al.value) - new Date(f.dal.value)) / 864e5 > 366) return;
  const t = Conti.orePeriodo(f.dal.value, f.al.value, Conti.orariDi(D)).reduce((t, p) => t + p.ore, 0);
  f.ore.value = t ? virgola(t) : '';
}
function pulisci() { modifica = null; f.reset(); $('#titf').textContent = 'Aggiungi ore'; $('#annulla').hidden = true; campi(); }
f.quando.onchange = () => { campi(); calcolaOre(); };
f.dal.onchange = f.al.onchange = f.tipo.onchange = calcolaOre;
$('#annulla').onclick = pulisci;
f.onsubmit = async e => {
  e.preventDefault();
  let righe;
  const id = modifica, c = { tipo: f.tipo.value, quando: f.quando.value, dal: f.dal.value, al: f.al.value, mese: f.mese.value, anno, nota: f.nota.value.trim() }, ore = f.ore.value;
  const fatto = await modificaDati(d => {
    righe = Conti.righe(d, { ...c, ore: nu(ore) });
    righe.forEach((r, i) => Conti.scrivi(d.movimenti, i === 0 && id ? id : crypto.randomUUID(), r)); // modificare riscrive la stessa riga
  }, 'Salvato');
  if (!fatto) return;
  const x = S.mesi.find(m => m.mese === righe[0].mese);
  if (x) anno = String(x.anno);
  aperti.add(righe[0].mese); pulisci(); disegna();
};
$('#mesi').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.apri) {
    aperti.has(d.apri) ? aperti.delete(d.apri) : aperti.add(d.apri);
    disegna(); $(`[data-apri="${d.apri}"]`).focus();
  } else if (d.chi) {
    const gia = b.classList.contains('scelto');
    modificaDati(n => { for (const g of d.date.split(',')) gia ? Conti.cancella(n.attribuzioni, g) : Conti.scrivi(n.attribuzioni, g, { chi: d.chi }); });
  } else if (d.el) {
    if (confirm('Eliminare questa riga?')) { if (modifica === d.el) pulisci(); modificaDati(n => Conti.cancella(n.movimenti, d.el), 'Eliminato'); }
  } else if (d.mod) {
    const v = D.movimenti[d.mod];
    modifica = d.mod;
    f.tipo.value = v.tipo; f.quando.value = v.dal ? 'giorni' : v.da_collocare ? 'collocare' : 'mese';
    f.dal.value = v.dal || ''; f.al.value = v.al || ''; f.mese.value = v.mese; f.ore.value = virgola(v.ore); f.nota.value = v.nota;
    $('#titf').textContent = 'Modifica'; $('#annulla').hidden = false; campi();
    f.scrollIntoView({ behavior: 'smooth', block: 'center' }); f.tipo.focus({ preventScroll: true });
  }
};
$('#anno').onchange = e => { anno = e.target.value; campi(); disegna(); };

// ---------- impostazioni
$('#imp').onclick = () => {
  const mat = S.maturato, anni = [...new Set([...Object.keys(S.anni), ...Object.keys(S.quote)])].sort();
  const rig = x => `<tr><td><input type="date" class="dal" value="${esc(x.dal)}" aria-label="Vale dal"></td>${x.ore.map((v, i) => `<td><input class="ore" style="width:58px" inputmode="decimal" aria-label="${G[i]}" value="${esc(virgola(v))}"></td>`).join('')}</tr>`;
  const quota = a => { const v = virgola(S.quote[a] ?? S.anni[a].quota_mie); return `<label>feb ${a} – gen ${+a + 1}<input class="ore qt" inputmode="decimal" data-a="${a}" data-v="${v}" value="${v}"></label>`; };
  $('#fi').innerHTML = `<p style="margin:0"><b>Ore maturate ogni mese: ${o(mat.totale)}</b> <span class="et">(ferie ${o(mat.ferie)} · permessi/ROL ${o(mat.rol)} · ex festività ${o(mat.ex)})</span><br><span class="et">Lette dalla busta di ${nm(mat.mese)}: si aggiornano da sole a ogni busta.</span></p>
  <h2 style="margin-top:18px">Ferie che decido io (ore all'anno)</h2><p class="et">Il resto è la quota del servizio: ore maturate nell'anno più il saldo di partenza, meno le tue.</p><div style="display:flex;gap:14px;flex-wrap:wrap">${anni.map(quota).join('')}</div>
  <h2 style="margin-top:18px">Orario di lavoro</h2><p class="et">Quando cambia, aggiungi una riga con la data da cui vale: i periodi precedenti restano come prima. Le righe senza data vengono tolte.</p><div class="scorri"><table><thead><tr><th>Vale dal</th>${G.map(g => `<th>${g}</th>`).join('')}</tr></thead><tbody id="or">${S.orari.map(rig).join('')}</tbody></table></div>
  <p><button type="button" id="piu">Aggiungi orario</button></p><div style="display:flex;gap:10px;justify-content:end"><button type="button" id="chiudi">Chiudi</button><button class="p">Salva</button></div>`;
  $('#piu').onclick = () => $('#or').insertAdjacentHTML('beforeend', rig({ dal: '', ore: S.orari.at(-1)?.ore || [0, 0, 0, 0, 0, 0, 0] }));
  $('#chiudi').onclick = () => $('#dlg').close();
  $('#dlg').showModal();
};
$('#fi').onsubmit = async e => {
  e.preventDefault();
  try {
    const quote = [...document.querySelectorAll('.qt')].filter(x => x.value.trim() !== x.dataset.v).map(x => [x.dataset.a, nu(x.value)]);
    const orari = [...document.querySelectorAll('#or tr')].filter(t => t.querySelector('.dal').value)
      .map(t => ({ dal: t.querySelector('.dal').value, ore: [...t.querySelectorAll('.ore')].map(x => nu(x.value)) })).sort((a, b) => a.dal < b.dal ? -1 : 1);
    if (!orari.length) throw Error('Serve almeno un orario con la data di inizio.');
    if (quote.some(([, q]) => q > 1000) || orari.some(x => x.ore.some(h => h > 24))) throw Error('C’è un numero troppo grande.');
    await cambia(d => {
      for (const [a, ore] of quote) Conti.scrivi(d.quote, a, { ore });
      if (Conti.canonico(orari) !== Conti.canonico(Conti.orariDi(d))) Conti.scrivi(d.orari, 'lista', { v: orari });
    });
    $('#dlg').close(); msg('Impostazioni salvate'); presto();
  } catch (x) { alert(x.message); }
};

// ---------- buste paga, solo sul PC
async function rileggiBuste() {
  const b = await api('buste');
  avvisiPC = b.avvisi;
  await cambia(d => Conti.allineaBuste(d, b.buste, !b.avvisi.length));
}
async function carica(file) {
  for (const x of file) try {
    const { mese } = await api('busta', x, 1);
    await rileggiBuste();
    anno = String(S.mesi.find(m => m.mese === mese)?.anno ?? anno); aperti.add(mese);
    disegna(); campi(); msg('Busta di ' + nm(mese) + ' letta'); presto();
  } catch (e) { return msg(e.message, 1); }
}

// ---------- avvio
$('#sincro').onclick = () => sincronizza(true);
if (SUL_PC) {
  $('#carica').hidden = false; $('#carica').onclick = () => $('#file').click();
  $('#file').onchange = async e => { await carica([...e.target.files]); e.target.value = ''; };
  document.ondragover = e => e.preventDefault();
  document.ondrop = e => { e.preventDefault(); carica([...e.dataTransfer.files]); };
  setInterval(() => fetch('api/vivo').catch(() => {}), 60000);
} else if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
async function rientro() { // tornando sulla pagina: un'altra finestra o l'altro dispositivo può aver cambiato qualcosa
  if (document.visibilityState !== 'visible') return;
  try { const l = await archivio.leggi(); await cambia(d => { Object.assign(d, Conti.unisci(d, l)); }); } catch (e) { return msg(e.message, 1); }
  sincronizza(false);
}
(async () => {
  try { D = await archivio.leggi(); if (SUL_PC) await rileggiBuste(); disegna(); campi(); } catch (e) {
    $('#benvenuto').hidden = false; $('#benvenuto').textContent = e.message; $('#sincro').disabled = true;
    return;
  }
  document.addEventListener('visibilitychange', rientro);
  addEventListener('online', () => { Drive.prepara().catch(() => {}); presto(); });
  addEventListener('offline', () => statoSync());
  Drive.prepara().catch(() => {}); // pronto prima del tocco, così il browser non blocca la finestra di Google
  sincronizza(false);
})();
