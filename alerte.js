// Son et vibration à l'arrivée d'une demande de jet (demandes-jets.js), réglables
// par appareil dans les Paramètres.
// Les navigateurs n'autorisent ni l'un ni l'autre tant que le joueur n'a pas touché
// la page : sans geste de sa part, l'alerte reste muette. iPhone et iPad ne
// permettent pas la vibration aux sites web.

const CLE = 'eberron-alerte-jets';
let audio = null;

export function alerteActive() {
  try { return localStorage.getItem(CLE) !== 'non'; } catch { return true; }
}

export function reglerAlerte(active) {
  try { localStorage.setItem(CLE, active ? 'oui' : 'non'); } catch { /* stockage bloqué */ }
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

// Deux notes de cloche, synthétisées : aucun fichier à charger.
function jouerCloche() {
  [[659.25, 0], [987.77, 0.16]].forEach(([frequence, retard]) => {
    const debut = audio.currentTime + 0.02 + retard;
    const note = audio.createOscillator();
    const volume = audio.createGain();
    note.type = 'triangle';
    note.frequency.value = frequence;
    volume.gain.setValueAtTime(0.0001, debut);
    volume.gain.exponentialRampToValueAtTime(0.25, debut + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, debut + 0.9);
    note.connect(volume).connect(audio.destination);
    note.start(debut);
    note.stop(debut + 1);
  });
}

export async function alerter() {
  if (!alerteActive()) return;
  if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.([200, 100, 200]);
  try {
    if (await reveillerAudio()) jouerCloche();
  } catch (err) {
    console.warn('[alerte] son indisponible', err);
  }
}
