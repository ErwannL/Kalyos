/* Salle à états partagés entre amis : la seule brique réseau du jeu en direct.
   Chaque joueur publie un petit objet JSON ; tous les autres présents le reçoivent, champ par champ. Personne n'arbitre.
   Deux transports, choisis tout seuls : le serveur du jeu (WebSocket /ws), ou la page Claude (capacité « room », seulement sa présence).
   Reseau.rejoindre(code, { creer }) → { code, moi, pairs(), publier(patch), surChangement(fn), connecte(), quitter() }
   pairs() : [{ id, moi, etat, absent, vu }] ; vu : instant (performance.now) de la dernière nouvelle. etat vient des autres : ne jamais lui faire confiance. */
const Reseau = (() => {
  const LETTRES = 'ACDEFGHJKLMNPRTVWXY', LONG = 5, TAILLE = 3900;       // ni I, O, Q, U, B, S, Z : rien à confondre, à lire ou à dicter
  const serveur = typeof document !== 'undefined' && document.documentElement.dataset.server === '1';
  // Garde les lettres d'un code tapé ou collé, même au milieu d'un lien ou d'un message. Accents, casse, espaces et tirets ne comptent pas ;
  // I, 1 et | sont lus L, U est lu V : ces signes n'existent pas dans un code
  const plat = t => String(t ?? '').slice(0, 2000).normalize('NFKD').replace(/[\u0300-\u036f\u200b-\u200f\u2060\ufeff]/g, '').trim(), filtrer = t => t.toUpperCase().replace(/[I1|]/g, 'L').replace(/U/g, 'V').replace(new RegExp(`[^${LETTRES}]`, 'g'), '');
  const propre = t => {
    const s = plat(t), l = s.match(/[?&]salon=([a-z]{5})(?![a-z])/i), mot = l || s.length < 10 ? null : s.match(new RegExp(`(?:^|\\W)[Ss]alon\\W+([${LETTRES}]{5})(?!\\w)`)) || s.match(new RegExp(`\\b([${LETTRES}]{5})(?!\\w)`)) || s.match(new RegExp(`salon\\W+([${LETTRES}]{5})(?!\\w)`, "i"));
    return !l && !mot && s.length > 24 ? '' : filtrer(l ? l[1] : mot ? mot[1] : s).slice(0, LONG);
  };
  const tirage = () => { const u = crypto.getRandomValues(new Uint32Array(LONG)); return Array.from(u, n => LETTRES[n % LETTRES.length]).join(''); };
  const erreur = (code, msg) => Object.assign(new Error(msg), { code }), poids = o => new TextEncoder().encode(JSON.stringify(o)).length;
  const fusion = (e, p) => { const o = { ...e }; for (const k of Object.keys(p)) if (p[k] === null || p[k] === undefined) delete o[k]; else o[k] = p[k]; return o; };
  const objet = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {}, attendre = ms => new Promise(ok => setTimeout(ok, ms));

  /* La capacité « room » de la page Claude. Elle met parfois du temps à répondre, et répond null quand cette vue n'y a pas droit. */
  let salle = null; const demander = () => salle ||= (async () => { try { return typeof window !== 'undefined' && window.claude?.use ? await window.claude.use('room') : null; } catch { return null; } })();
  if (typeof window !== 'undefined' && !serveur) setTimeout(demander, 0);
  const SANS = 'Le jeu en direct n\'est pas disponible ici. Il faut ouvrir la page avec un compte Claude invité par son propriétaire, ou jouer sur le serveur du jeu.';
  const possible = async () => serveur || !!await Promise.race([demander(), attendre(12000)]);

  // Ce que les deux transports ont en commun
  function base(code) {
    const ecoute = new Set(), S = { code, moi: '', fini: null, ecoute, dire(e) { for (const f of [...ecoute]) try { f(e || {}); } catch (x) { console.warn('salon', x); } }, clore(raison) { if (S.fini) return; S.fini = raison || { code: 'quitte' }; S.dire({ fin: S.fini }); } };
    return S;
  }

  /* ---------- transport 1 : le serveur du jeu ---------- */
  const RETOUR = 150000;   // au-delà, on arrête de chercher ; le temps passé écran éteint ne compte pas
  function parServeur(code, o) {
    const S = base(code), pairs = new Map(), memoire = o.memoire || {}; let ws = null, ouvert = false, mien = {}, attente = null, minuterie = 0, coupeA = 0, essais = 0, chien = 0, resoudre, rejeter, entre = false, dernier = 0, parle = 0, tour = performance.now(), veille = setInterval(() => veiller(), 1500), relance = 0;
    const pret = new Promise((a, b) => { resoudre = a; rejeter = b; });
    const partir = () => { minuterie = 0; const p = attente; attente = null; if (p && ouvert && ws.readyState === 1) { ws.send(JSON.stringify({ t: 'e', p })); parle = performance.now(); } };
    function lier() {
      const w = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`); clearTimeout(chien); chien = setTimeout(() => { if (!ouvert && w === ws) w.close(); }, 8000);
      w.onopen = () => w.send(JSON.stringify({ t: 'entrer', code: S.code || undefined, creer: !entre && !!o.creer, refaire: entre || undefined, jeton: memoire.jeton }));
      w.onmessage = m => { if (w !== ws) return; let j; try { j = JSON.parse(m.data); } catch { return; } recevoir(j); };
      w.onclose = e => { if (w !== ws || S.fini) return; ouvert = false; clearTimeout(chien); if (e.code === 4001) return S.clore({ code: 'ailleurs', msg: 'Ce salon est ouvert dans une autre fenêtre.' }); if (!entre) { S.fini = { code: 'reseau' }; rejeter(erreur('reseau', 'Le serveur ne répond pas. Vérifie ta connexion.')); return; } coupure(); };
    }
    function coupure() {
      const t = performance.now(); if (!coupeA) { coupeA = t; essais = 0; S.dire({ connexion: false }); } if (t - coupeA > RETOUR) return S.clore({ code: 'perdu', msg: 'La connexion au salon est perdue.' });
      clearTimeout(relance); relance = setTimeout(() => { if (!S.fini && !ouvert) lier(); }, Math.min(4000, 250 * 1.7 ** essais++));
    }
    // Un tunnel ne ferme pas le lien : il se tait. Le serveur renvoie nos propres nouvelles, donc un long silence veut dire coupé
    const veiller = () => { if (S.fini) return clearInterval(veille); const t = performance.now(), trou = t - tour; tour = t; if (trou > 6000) return reveil(trou); if (ouvert && parle > dernier && t - dernier > 7000 && t - parle < 6000) { ouvert = false; const w = ws; ws = null; try { w.close(); } catch { /* déjà mort */ } coupure(); } };
    // Téléphone rallumé, réseau revenu : on n'attend pas la prochaine tentative, et on vérifie tout de suite qu'un lien resté « ouvert » répond encore
    let sonde = 0; function reveil(trou = 0) {
      if (S.fini || !entre) return; const t = performance.now(); trou = Math.max(trou, t - tour > 6000 ? t - tour : 0); tour = t; /* le réveil peut arriver avant la veille : le trou se mesure aussi ici */ if (coupeA) coupeA = Math.min(t, coupeA + trou);
      if (!ouvert) { if (ws && ws.readyState === 0 && !trou) return; essais = 0; clearTimeout(relance); lier(); return; }
      if (ws.readyState !== 1) { ouvert = false; coupure(); return; } if (t - dernier < 1500) return; api.publier({}); clearTimeout(sonde); const w = ws;
      sonde = setTimeout(() => { if (S.fini || w !== ws || !ouvert || dernier > t) return; ouvert = false; ws = null; try { w.close(); } catch { /* déjà mort */ } coupure(); }, 3000);
    }
    const revenu = () => { if (!document.hidden) reveil(); }, oreilles = [[document, 'visibilitychange'], [window, 'online'], [window, 'pageshow'], [window, 'focus']]; for (const [o, e] of oreilles) o.addEventListener(e, revenu);
    S.ecoute.add(e => { if (e.fin) for (const [o, n] of oreilles) o.removeEventListener(n, revenu); });
    function recevoir(j) {
      const t = dernier = performance.now(); if (!objet(j).t) return;
      if (j.t === 'ok') {
        if (!Array.isArray(j.pairs) || !j.id || !j.code) return; j.pairs = j.pairs.filter(p => objet(p).id);
        ouvert = true; clearTimeout(chien); S.code = j.code; S.moi = j.id; memoire.jeton = j.jeton; memoire.code = j.code; const ancien = objet(j.pairs?.find(p => p.id === j.id)?.etat); pairs.clear(); for (const p of j.pairs) pairs.set(p.id, { id: p.id, moi: p.id === j.id, etat: p.id === j.id ? mien : objet(p.etat), absent: !!p.absent, vu: t });
        if (!entre) mien = pairs.get(j.id).etat = { ...ancien, ...mien }; const tout = { ...mien }; for (const k in ancien) if (!(k in mien)) tout[k] = null; attente = Object.keys(tout).length ? tout : null; partir(); coupeA = 0; if (!entre) { entre = true; resoudre(api); } S.dire({ connexion: true, pairs: true });
      } else if (j.t === 'refus') { const e = erreur(j.code, j.msg || 'Entrée refusée.'); if (entre) S.clore(e); else { S.fini = e; rejeter(e); } }
      else if (j.t === 'm') { for (const id of Object.keys(objet(j.p))) { const p = pairs.get(id); if (!p || p.moi) continue; p.etat = fusion(p.etat, objet(j.p[id])); p.vu = t; } S.dire({ etat: true }); }
      else if (j.t === '+') { pairs.set(j.id, { id: j.id, moi: false, etat: {}, absent: false, vu: t }); S.dire({ pairs: true }); }
      else if (j.t === '-') { pairs.delete(j.id); S.dire({ pairs: true }); }
      else if (j.t === 'a') { const p = pairs.get(j.id); if (p && !p.moi) { p.absent = !!j.a; p.vu = t; } S.dire({ pairs: true }); }
    }
    const api = {
      get code() { return S.code; }, get moi() { return S.moi; }, get fini() { return S.fini; }, pairs: () => [...pairs.values()], connecte: () => ouvert,
      publier(p) { const n = fusion(mien, p); if (poids(n) > TAILLE) throw erreur('taille', 'État trop gros.'); mien = n; const m = pairs.get(S.moi); if (m) { m.etat = mien; m.vu = performance.now(); } attente = { ...attente, ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v === undefined ? null : v])) }; minuterie ||= setTimeout(partir, 0); },
      surChangement(f) { S.ecoute.add(f); return () => S.ecoute.delete(f); },
      quitter() { if (ws?.readyState === 1) { partir(); ws.send('{"t":"sortir"}'); } const w = ws; ws = null; w?.close(); ouvert = false; S.clore(); S.ecoute.clear(); },
      // pour les essais : coupe le lien sans prévenir, comme un tunnel
      couper() { ws?.close(); },
    };
    lier(); return pret;
  }

  /* ---------- transport 2 : la page Claude ---------- */
  async function parClaude(code, o) {
    const room = await Promise.race([demander(), attendre(20000)]); if (!room) throw erreur('sans', SANS); const S = base(code || tirage()), nom = 'g-' + S.code.toLowerCase(), pairs = new Map(); let r, mien = {}, lie = false, lieA = 0, arrets = [];
    const messages = { not_permitted: SANS, not_granted: SANS, limit_reached: 'Trop de salons ouverts en ce moment. Réessaie plus tard.' };
    const entrer = async () => { try { return await room.join(nom); } catch (e) { throw erreur(e.code || 'reseau', messages[e.code] || 'Le salon ne répond pas. Réessaie dans un instant.'); } };
    function voir(L) {
      const t = performance.now(), la = new Set(); let change = false;
      for (const p of L) { if (p.kind && p.kind !== 'viewer') continue; const moi = !!p.sameTab; if (moi) S.moi = p.peer; la.add(p.peer); const v = pairs.get(p.peer), brut = objet(p.presence); if (!v) { pairs.set(p.peer, { id: p.peer, moi, brut, etat: moi ? mien : brut, absent: false, vu: t }); change = true; } else if (moi) v.etat = mien; else if (v.brut !== brut) { v.brut = v.etat = brut; v.vu = t; } }
      // pendant une coupure la liste se vide : on garde alors les autres tels quels
      if (r.connected() && t - lieA > 2500) for (const id of [...pairs.keys()]) if (!la.has(id) && id !== S.moi) { pairs.delete(id); change = true; } S.dire(change ? { pairs: true } : { etat: true });
    }
    // Une salle peut être fermée par la plateforme : on y rentre tout seul, sauf si l'accès est retiré
    let tombe = false; const chute = async e => { if (tombe || S.fini) return; tombe = true; lie = false; S.dire({ connexion: false }); arrets.forEach(f => f()); arrets = []; if (['revoked', 'not_granted', 'not_permitted', 'capability_disabled', 'capability_removed'].includes(e?.code)) return S.clore({ code: 'perdu', msg: 'L\'accès au salon a été coupé.' }); for (let k = 0; k < 6 && !S.fini; k++) { await attendre(600 * 1.7 ** k); try { r = await entrer(); tombe = false; brancher(); await r.presence(mien); return; } catch { /* on réessaie */ } } S.clore({ code: 'perdu', msg: 'La connexion au salon est perdue.' }); };
    function brancher() { lie = r.connected(); lieA = performance.now() - (pairs.size ? 0 : 9999); arrets = [r.onPeers(c => voir(c.peers), chute), r.onConnection(c => { if (c === lie) return; lie = c; S.dire({ connexion: c }); if (c) { lieA = performance.now(); voir(r.peers()); setTimeout(() => { if (!S.fini && r.connected()) voir(r.peers()); }, 2700); } }, chute)]; voir(r.peers()); }
    r = await entrer(); brancher();
    const api = {
      get code() { return S.code; }, get moi() { return S.moi; }, get fini() { return S.fini; }, pairs: () => [...pairs.values()], connecte: () => lie && r.connected(),
      publier(p) { const n = fusion(mien, p); if (poids(n) > TAILLE) throw erreur('taille', 'État trop gros.'); mien = n; const m = pairs.get(S.moi); if (m) { m.etat = mien; m.vu = performance.now(); } r.presence(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v === undefined ? null : v])))?.catch?.(() => {}); },
      surChangement(f) { S.ecoute.add(f); return () => S.ecoute.delete(f); },
      quitter() { arrets.forEach(f => f()); arrets = []; S.ecoute.clear(); S.clore(); r.leave()?.catch?.(() => {}); }, couper() {},
    };
    // Ici, personne ne dit si le salon existe : on laisse aux autres le temps d'apparaître
    if (!o.creer) { const fin = performance.now() + 6000; while (performance.now() < fin && !api.pairs().some(p => !p.moi && p.etat.rg)) await attendre(100); if (!api.pairs().some(p => !p.moi && p.etat.rg)) { api.quitter(); throw erreur('inconnu', 'Aucun salon avec ce code. Vérifie les lettres, ou demande si le salon est encore ouvert.'); } if (api.pairs().filter(p => !p.moi && p.etat.rg).length >= 8) { api.quitter(); throw erreur('complet', 'Ce salon est complet : 8 pilotes au plus.'); } }
    return api;
  }

  // code vide avec { creer: true } : un nouveau salon. memoire : petit objet gardé par l'appelant, pour reprendre sa place après une coupure
  const rejoindre = async (code, o = {}) => { code = propre(code); if (!o.creer && code.length !== LONG) throw erreur('code', `Un code de salon a ${LONG} lettres.`); return serveur ? parServeur(code, o) : parClaude(code, o); };
  return { rejoindre, possible, propre, serveur, LETTRES, LONG, SANS };
})();
