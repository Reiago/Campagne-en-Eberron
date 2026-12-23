// Son et vibration à l'arrivée d'une demande de jet (demandes-jets.js), réglables
// par appareil dans les Paramètres.
// Les navigateurs n'autorisent ni l'un ni l'autre tant que le joueur n'a pas touché
// la page : sans geste de sa part, l'alerte reste muette. iPhone et iPad ne
// permettent pas la vibration aux sites web.

const CLE = 'eberron-alerte-jets';
const CLE_VOLUME = 'eberron-alerte-volume';
const VOLUME_DEFAUT = 70;
let audio = null;

export function alerteActive() {
  try { return localStorage.getItem(CLE) !== 'non'; } catch { return true; }
}

export function reglerAlerte(active) {
  try { localStorage.setItem(CLE, active ? 'oui' : 'non'); } catch { /* stockage bloqué */ }
}

// Volume du son, de 0 (vibration seule) à 100.
export function volumeAlerte() {
  let brut = null;
  try { brut = localStorage.getItem(CLE_VOLUME); } catch { /* stockage bloqué */ }
  const v = Number(brut);
  return brut !== null && v >= 0 && v <= 100 ? v : VOLUME_DEFAUT;
}

export function reglerVolumeAlerte(volume) {
  try { localStorage.setItem(CLE_VOLUME, String(volume)); } catch { /* stockage bloqué */ }
}

// Ouvre la sortie audio ; renvoie false si le navigateur la refuse encore.
async function reveillerAudio() {
  const Contexte = window.AudioContext || window.webkitAudioContext;
  if (!Contexte) return false;
  audio ??= new Contexte();
  if (audio.state !== 'running') {
    // Sans geste préalable, resume() peut ne jamais répondre
    await Promise.race([audio.resume(), new Promise(r => setTimeout(r, 300))]);
  }
  return audio.state === 'running';
}

// À appeler une fois par page : chaque geste débloque l'audio, ou le relance
// après une mise en veille du téléphone.
export function preparerAlerte() {
  ['pointerup', 'keydown'].forEach(type => document.addEventListener(type, () => {
    if (alerteActive() && audio?.state !== 'running') reveillerAudio().catch(() => {});
  }, { passive: true }));
}

// Trois gouttes d'eau, synthétisées (aucun fichier à charger) : la hauteur d'une
// goutte grimpe très vite pendant que le son s'éteint.
function jouerGouttes() {
  // Au carré : l'oreille perçoit alors une progression régulière du curseur
  const force = (volumeAlerte() / 100) ** 2;
  if (!force) return;
  [[520, 0, 1], [700, 0.17, 0.7], [450, 0.42, 0.85]].forEach(([frequence, retard, intensite]) => {
    const debut = audio.currentTime + 0.02 + retard;
    const goutte = audio.createOscillator();
    const volume = audio.createGain();
    goutte.type = 'sine';
    goutte.frequency.setValueAtTime(frequence, debut);
    goutte.frequency.exponentialRampToValueAtTime(frequence * 2.6, debut + 0.09);
    volume.gain.setValueAtTime(0, debut);
    volume.gain.linearRampToValueAtTime(0.9 * force * intensite, debut + 0.006);
    volume.gain.exponentialRampToValueAtTime(0.0001, debut + 0.16);
    goutte.connect(volume).connect(audio.destination);
    goutte.start(debut);
    goutte.stop(debut + 0.18);
  });
}

export async function alerter() {
  if (!alerteActive()) return;
  if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.([200, 100, 200]);
  try {
    if (await reveillerAudio()) jouerGouttes();
  } catch (err) {
    console.warn('[alerte] son indisponible', err);
  }
}
