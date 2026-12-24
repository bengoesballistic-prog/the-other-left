// Stand-in voices from the browser, for when the recorded clips are missing or will not load. Nobody would call it
// acting, but a navigator without a voice is no navigator.
const CAST = {
  nav: { lang: 'en-GB', like: /male|daniel|george|ryan|arthur/i, pitch: 1.0 },
  driver: { lang: 'en-US', like: /male|alex|guy|david|fred/i, pitch: 0.85 },
};

export function createRobot() {
  const synth = globalThis.speechSynthesis;
  /** @type {Record<string, SpeechSynthesisVoice | null>} */
  const cast = {};
  const pick = (who) => {
    if (cast[who]) return cast[who];
    const all = synth.getVoices().filter((v) => v.lang.startsWith('en')), { lang, like } = CAST[who];
    return (cast[who] = all.find((v) => v.lang === lang && like.test(v.name)) || all.find((v) => v.lang === lang) || all[0] || null);
  };
  return {
    /** @param {import('../types').Utterance} u @param {number} volume 0..1 */
    speak(u, volume) {
      if (!synth || volume <= 0 || !CAST[u.who]) return;
      try {
        const line = new SpeechSynthesisUtterance(u.text.toLowerCase());
        line.voice = pick(u.who); line.lang = CAST[u.who].lang;
        line.rate = 1.2 + 0.35 * u.heat; line.pitch = CAST[u.who].pitch + 0.45 * u.heat; line.volume = Math.min(1, volume);         // it is quiet enough as it is
        // what matters now beats what mattered a second ago
        synth.cancel();
        synth.speak(line);
      } catch { /* no voices here: subtitles will have to do */ }
    },
    stop() { try { synth?.cancel(); } catch { /* fine */ } },
  };
}
