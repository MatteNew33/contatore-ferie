// Regole, calcoli e unione dei dati. Nessun accesso a pagina, rete o disco: si può provare da solo.
// Un solo monte ore (ferie + permessi/ROL + ex festività) e la flessibilità a parte.
// L'anno ferie va da febbraio a gennaio e deve chiudere a zero o sopra.
'use strict';
const Conti = (() => {
  const VERSIONE = 1, POOL = ['ferie', 'rol', 'ex'], TIPI = ['mie', 'servizio', 'flex_usata', 'flex_acc'];
  // Ogni tabella è un insieme di voci {mod: momento dell'ultima modifica, del: cancellata?, ...}
  const TABELLE = ['movimenti', 'attribuzioni', 'quote', 'orari', 'buste'];
  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const r2 = x => Math.round((x + Math.sign(x) * 1e-9) * 100) / 100 || 0;
  const somma = (l, f) => l.reduce((t, x) => t + f(x), 0);
  const nomeMese = m => MESI[+m.slice(5) - 1] + ' ' + m.slice(0, 4);
  const numero = x => r2(x).toLocaleString('it-IT', { maximumFractionDigits: 2 }).replace('-', '−');

  // ---------- dati e unione tra dispositivi
  const vuoto = () => ({ versione: VERSIONE, movimenti: {}, attribuzioni: {}, quote: {}, orari: {}, buste: {} });
  const copia = x => JSON.parse(JSON.stringify(x));
  const canonico = x => Array.isArray(x) ? '[' + x.map(canonico).join() + ']'
    : x && typeof x === 'object' ? '{' + Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canonico(x[k])).join() + '}'
    : JSON.stringify(x);

  function controlla(d) {
    const oggetto = x => x && typeof x === 'object' && !Array.isArray(x);
    if (!oggetto(d) || !Number.isInteger(d.versione)) throw Error('I dati salvati non sono leggibili: non li modifico.');
    if (d.versione > VERSIONE) throw Error('I dati sono stati scritti da una versione più nuova: ricarica la pagina per aggiornarla.');
    for (const t of TABELLE) {
      if (!oggetto(d[t])) throw Error('I dati salvati sono incompleti: non li modifico.');
      for (const v of Object.values(d[t])) if (!oggetto(v) || !Number.isFinite(v.mod)) throw Error('I dati salvati sono rovinati: non li modifico.');
    }
    return d;
  }

  // Per ogni voce vince la modifica più recente; a parità, una scelta fissa uguale su tutti i dispositivi.
  // L'ordine in cui si unisce non conta e unire due volte non cambia nulla.
  function unisci(a, b) {
    const u = vuoto();
    for (const t of TABELLE) {
      Object.assign(u[t], a[t]);
      for (const [k, v] of Object.entries(b[t])) {
        const w = Object.hasOwn(u[t], k) ? u[t][k] : null;
        if (!w || v.mod > w.mod || (v.mod === w.mod && canonico(v) > canonico(w))) u[t][k] = v;
      }
    }
    return copia(u);
  }
  // Una modifica fatta dopo averne vista un'altra vince sempre, anche se gli orologi non sono allineati.
  const scrivi = (tab, k, v) => { tab[k] = { ...v, mod: Math.max(Date.now(), (tab[k]?.mod || 0) + 1) }; };
  const cancella = (tab, k) => { if (tab[k] && !tab[k].del) scrivi(tab, k, { del: true }); };
  const vive = tab => Object.entries(tab).filter(([, v]) => !v.del);

  // Le buste nella cartella del PC sono la fonte: aggiorna solo quelle nuove o cambiate.
  function allineaBuste(d, lette, completo) {
    for (const [m, b] of Object.entries(lette)) {
      const nuova = { ratei: b.ratei, giorni: b.giorni }, v = d.buste[m];
      if (!v || v.del || canonico({ ratei: v.ratei, giorni: v.giorni }) !== canonico(nuova)) scrivi(d.buste, m, nuova);
    }
    // toglie quelle sparite solo se la cartella è stata letta tutta senza errori
    if (completo && Object.keys(lette).length) for (const [m] of vive(d.buste)) if (!lette[m]) cancella(d.buste, m);
  }

  // ---------- calendario
  const giorno = iso => new Date(iso + 'T12:00:00Z'), iso = d => d.toISOString().slice(0, 10);
  const piu = (s, n) => { const d = giorno(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const fineMese = s => iso(new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7), 0, 12)));
  const annoFerie = m => +m.slice(5) >= 2 ? +m.slice(0, 4) : +m.slice(0, 4) - 1;
  const dopo = m => +m.slice(5) === 12 ? `${+m.slice(0, 4) + 1}-01` : `${m.slice(0, 5)}${String(+m.slice(5) + 1).padStart(2, '0')}`;
  const prima = m => `${m.slice(0, 5)}${String(+m.slice(5) - 1).padStart(2, '0')}`;

  function pasquetta(a) {
    const b = Math.floor(a / 100), c = a % 100, f = Math.floor;
    const d = (19 * (a % 19) + b - f(b / 4) - f((b - f((b + 8) / 25) + 1) / 3) + 15) % 30;
    const e = (32 + 2 * (b % 4) + 2 * f(c / 4) - d - c % 4) % 7;
    const g = d + e - 7 * f((a % 19 + 11 * d + 22 * e) / 451) + 114;
    return piu(`${a}-${String(f(g / 31)).padStart(2, '0')}-${String(g % 31 + 1).padStart(2, '0')}`, 1);
  }
  const FISSE = ['01-01', '01-06', '04-25', '05-01', '06-02', '08-15', '10-04', '11-01', '12-08', '12-25', '12-26'];
  const festivo = s => FISSE.includes(s.slice(5)) || s === pasquetta(+s.slice(0, 4));

  function oreGiorno(s, orari) {
    if (festivo(s)) return 0;
    const o = orari.filter(o => o.dal <= s).sort((x, y) => x.dal < y.dal ? -1 : 1).pop();
    return o ? o.ore[(giorno(s).getUTCDay() + 6) % 7] : 0;
  }
  // Divide un periodo per mese, perché i conti sono mensili: [{dal, al, ore}]
  function orePeriodo(dal, al, orari) {
    const pezzi = [];
    for (let g = dal; g <= al;) {
      const fine = fineMese(g) < al ? fineMese(g) : al;
      let ore = 0;
      for (let x = g; x <= fine; x = piu(x, 1)) ore += oreGiorno(x, orari);
      pezzi.push({ dal: g, al: fine, ore: r2(ore) });
      g = piu(fine, 1);
    }
    return pezzi;
  }
  const orariDi = d => d.orari.lista && !d.orari.lista.del ? d.orari.lista.v : [];

  // ---------- inserimento
  // c = {tipo, quando: giorni|mese|collocare, dal, al, mese, anno, ore, nota}; restituisce le righe da salvare
  function righe(d, c) {
    if (!TIPI.includes(c.tipo)) throw Error('Scegli che cosa aggiungere.');
    if (!(c.ore > 0 && c.ore < 1000)) throw Error('Le ore devono essere più di zero.');
    const base = { tipo: c.tipo, nota: String(c.nota || '').slice(0, 200) };
    if (c.quando === 'giorni') {
      const ok = s => /^20\d\d-\d\d-\d\d$/.test(s), al = c.al || c.dal;
      if (!ok(c.dal) || !ok(al)) throw Error('Scegli le date.');
      if (al < c.dal) throw Error('La data finale viene prima di quella iniziale.');
      if (al > piu(c.dal, 366)) throw Error('Il periodo è troppo lungo.');
      const pezzi = orePeriodo(c.dal, al, orariDi(d));
      if (Math.abs(somma(pezzi, p => p.ore) - c.ore) > 0.001) { // ore corrette a mano
        if (pezzi.length > 1) throw Error('Se cambi le ore a mano, inserisci un mese alla volta.');
        pezzi[0].ore = c.ore;
      }
      return pezzi.filter(p => p.ore).map(p => ({ ...base, ...p, mese: p.dal.slice(0, 7), da_collocare: false }));
    }
    const collocare = c.quando === 'collocare', mese = collocare ? `${+c.anno + 1}-01` : c.mese;
    if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(mese)) throw Error('Scegli il mese.');
    return [{ ...base, mese, dal: null, al: null, ore: c.ore, da_collocare: collocare }];
  }

  // ---------- calcoli
  // I valori in busta sono progressivi da gennaio: il mese è la differenza con il precedente; se manca, la media.
  function maturatoBusta(buste, mese) {
    const m = +mese.slice(5), t = buste[mese].ratei, p = m > 1 && buste[prima(mese)], v = {};
    for (const n of POOL) v[n] = r2(p ? t[n].mat - p.ratei[n].mat : t[n].mat / m);
    return v;
  }

  function calcola(d, oggi) {
    const buste = Object.fromEntries(vive(d.buste)), orari = orariDi(d), avvisi = [];
    const tutti = vive(d.movimenti).map(([id, v]) => ({ id, ...v })).sort((a, b) => (a.dal || '') < (b.dal || '') ? -1 : (a.dal || '') > (b.dal || '') ? 1 : a.id < b.id ? -1 : 1);
    const chi = g => d.attribuzioni[g] && !d.attribuzioni[g].del ? d.attribuzioni[g].chi : null;
    const quote = Object.fromEntries(vive(d.quote).map(([a, q]) => [a, q.ore]));
    const chiavi = Object.keys(buste).sort();
    if (!chiavi.length) return { mesi: [], anni: {}, avvisi, maturato: null, quote, orari };
    const ultimo = Math.max(annoFerie(oggi.slice(0, 7)) + 1, annoFerie(chiavi.at(-1)), ...tutti.map(m => annoFerie(m.mese)));
    const mesi = [];
    let prec = null, maturato = null;
    for (let mese = chiavi[0]; annoFerie(mese) <= ultimo; mese = dopo(mese)) {
      const movimenti = tutti.filter(m => m.mese === mese), r = { mese, anno: annoFerie(mese), movimenti, giorni: [] }, b = buste[mese];
      if (b) {
        const t = b.ratei, gennaio = mese.endsWith('-01'), pb = gennaio ? null : buste[prima(mese)], isolata = !gennaio && !pb;
        const delMese = (n, col) => gennaio ? t[n][col] : t[n][col] - pb.ratei[n][col];
        const voci = Object.values(b.giorni).flat(), giorni = (...tipi) => somma(voci.filter(v => tipi.includes(v.tipo)), v => v.ore);
        const goduto = isolata ? giorni(...POOL) : somma(POOL, n => delMese(n, 'god'));
        const mat = maturatoBusta(buste, mese);
        r.fonte = 'busta';
        r.maturato = r2(somma(POOL, n => mat[n]));
        if (r.maturato > 0 || !maturato) {
          const cambiato = maturato && Math.abs(maturato.totale - r.maturato) > 0.025; // oltre gli arrotondamenti
          maturato = { mese, totale: r.maturato, ...mat, cambio_da: cambiato ? maturato.totale : null };
        }
        r.flex_usata = isolata ? giorni('flex_usata') : delMese('flex', 'god');
        r.flex_acc = isolata ? giorni('flex_acc') : delMese('flex', 'mat');
        r.saldo = somma(POOL, n => t[n].res);
        r.flex_saldo = t.flex.res;
        r.voci = Object.fromEntries(POOL.map(n => [n, t[n].res]));
        for (const data of Object.keys(b.giorni).sort()) for (const v of b.giorni[data]) {
          const g = { data, ...v };
          if (POOL.includes(v.tipo)) g.chi = chi(data) || movimenti.find(m => ['mie', 'servizio'].includes(m.tipo) && m.dal && m.dal <= data && data <= m.al)?.tipo || null;
          r.giorni.push(g);
        }
        for (const c of ['mie', 'servizio']) r[c] = somma(r.giorni.filter(g => g.chi === c), g => g.ore);
        r.da_attribuire = goduto - r.mie - r.servizio;
        const nome = 'Busta di ' + nomeMese(mese);
        if (Math.abs(goduto - giorni(...POOL)) > 0.011) avvisi.push(`${nome}: il totale delle ore godute (${numero(goduto)}) non coincide con i singoli giorni (${numero(giorni(...POOL))}).`);
        for (const [k, n] of [['flex_usata', 'flessibilità usata'], ['flex_acc', 'flessibilità accumulata']])
          if (Math.abs(r[k] - giorni(k)) > 0.011) avvisi.push(`${nome}: ${n} ${numero(r[k])} in totale, ${numero(giorni(k))} nei singoli giorni.`);
        for (const m of movimenti) if (m.dal) { // previsto con una data, ma in busta non risulta
          const tipi = ['mie', 'servizio'].includes(m.tipo) ? POOL : [m.tipo];
          const trovate = somma(r.giorni.filter(g => m.dal <= g.data && g.data <= m.al && tipi.includes(g.tipo)), g => g.ore);
          if (Math.abs(trovate - m.ore) > 0.011) avvisi.push(`${nome}: «${m.nota || { mie: 'ferie mie', servizio: 'ferie di servizio', flex_usata: 'flessibilità usata', flex_acc: 'flessibilità accumulata' }[m.tipo]}» del ${m.dal.split('-').reverse().join('/')}: previste ${numero(m.ore)} ore, in busta ${numero(trovate)}.`);
        }
      } else {
        for (const t of TIPI) r[t] = somma(movimenti.filter(m => m.tipo === t), m => m.ore);
        r.fonte = 'previsione';
        r.maturato = maturato.totale; // dall'ultima busta letta
        r.da_attribuire = 0;
        r.saldo = prec.saldo + r.maturato - r.mie - r.servizio;
        r.flex_saldo = prec.flex_saldo + r.flex_acc - r.flex_usata;
      }
      for (const k of ['maturato', 'mie', 'servizio', 'da_attribuire', 'saldo', 'flex_acc', 'flex_usata', 'flex_saldo']) r[k] = r2(r[k]);
      mesi.push(prec = r);
    }
    const anni = {};
    for (const a of new Set(mesi.map(m => m.anno))) {
      const mm = mesi.filter(m => m.anno === a), s = k => r2(somma(mm, m => m[k]));
      if (mm.length < 12) continue;
      const x = { anno: a, inizio: mesi[mesi.indexOf(mm[0]) - 1]?.saldo ?? 0, maturato: s('maturato'), mie: s('mie'), servizio: s('servizio'), da_attribuire: s('da_attribuire'), saldo: mm[11].saldo, flex_saldo: mm[11].flex_saldo };
      // senza una quota per quell'anno vale l'ultima precedente
      const ak = Object.keys(quote).sort(), k = ak.filter(q => +q <= a).pop() ?? ak[0];
      x.quota_mie = r2(k === undefined ? x.maturato / 2 : quote[k]);
      // ciò che non decido io è del servizio, compreso l'avanzo (o il debito) dell'anno prima
      x.quota_servizio = r2(Math.max(0, x.inizio + x.maturato - x.quota_mie));
      x.servizio_residuo = r2(Math.max(0, x.quota_servizio - x.servizio));
      // ferie di servizio rimaste alla fine di ogni mese (sotto zero = oltre la quota)
      let usate = 0;
      for (const m of mm) { usate += m.servizio; m.servizio_resto = r2(x.quota_servizio - usate); }
      anni[a] = x;
    }
    return { mesi, anni, avvisi, maturato, quote, orari };
  }
  return { VERSIONE, vuoto, copia, canonico, controlla, unisci, scrivi, cancella, vive, allineaBuste, orePeriodo, orariDi, righe, calcola, nomeMese, numero, festivo, pasquetta };
})();
