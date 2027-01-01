// Talking and listening, using Chrome's built-in speech features.
export const LANGUAGES = { 'en-US': 'English', 'es-US': 'Spanish', 'fr-FR': 'French', 'pt-BR': 'Portuguese', 'de-DE': 'German', 'it-IT': 'Italian', 'zh-CN': 'Mandarin Chinese', 'hi-IN': 'Hindi', 'ar-SA': 'Arabic', 'vi-VN': 'Vietnamese', 'ko-KR': 'Korean', 'ja-JP': 'Japanese', 'fil-PH': 'Filipino' };
let language = 'en-US';
export function setLanguage(code) { if (LANGUAGES[code]) language = code; }

/** Removes what shouldn't be read aloud. */
export const speakable = (s) => s.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/(?<=[\w)])\*\*(?=[\w(])/g, ' to the power of ').replace(/[*_`#]/g, '').trim();

/** Collects streamed text and hands back whole sentences, keeping code blocks together. */
export function sentenceSplitter(emit) {
  let buffer = '';
  const flush = (all) => {
    for (;;) {
      if (buffer.trimStart().startsWith('```')) {
        const end = buffer.indexOf('```', buffer.indexOf('```') + 3);
        if (end < 0) break;
        buffer = buffer.slice(end + 3);
        continue;
      }
      const fence = buffer.indexOf('```');
      const m = /[.!?]["')]?\s+|[。！？।؟]\s*|\n+/.exec(buffer);
      const end = Math.min(fence < 0 ? Infinity : fence, m ? m.index + m[0].length : Infinity);
      if (end === Infinity) break;
      const s = speakable(buffer.slice(0, end));
      buffer = buffer.slice(end);
      if (s) emit(s);
    }
    if (all) {
      const s = speakable(buffer);
      buffer = '';
      if (s) emit(s);
    }
  };
  return { push(t) { buffer += t; flush(false); }, end() { flush(true); } };
}

export function createSpeaker({ onIdle, onLine }) {
  let pending = 0;
  let round = 0;
  return {
    get busy() { return pending > 0; },
    say(text) {
      const mine = round;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = language;
      u.rate = 1.05;
      const finish = () => { if (mine === round && --pending === 0) onIdle(); };
      u.onstart = () => { if (mine === round) onLine(text); };
      u.onend = finish;
      u.onerror = finish;
      pending++;
      speechSynthesis.speak(u);
    },
    stop() {
      round++;
      pending = 0;
      speechSynthesis.cancel();
    },
  };
}

/** Listens until stopped and reports each thing said once the student pauses. */
export function createListener({ onPartial, onSaid, onProblem, pause = 1300 }) {
  const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
  let on = false;
  let rec = null;
  let heard = '';
  let timer;

  function finish() {
    clearTimeout(timer);
    const text = heard.trim();
    heard = '';
    if (text) onSaid(text);
  }
  function begin() {
    const r = new Recognition();
    rec = r;
    r.lang = language;
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      if (rec !== r) return;
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) heard += `${t} `;
        else interim += t;
      }
      onPartial(heard + interim);
      clearTimeout(timer);
      if (!interim) timer = setTimeout(finish, pause);
    };
    r.onerror = (e) => {
      if (rec !== r || e.error === 'no-speech' || e.error === 'aborted') return;
      on = false;
      onProblem(e.error);
    };
    // Chrome ends recognition by itself now and then; carry on while it's wanted.
    r.onend = () => { if (rec === r && on) setTimeout(() => { if (rec === r && on) begin(); }, 250); };
    r.start();
  }
  return {
    supported: Boolean(Recognition),
    start() { if (!on && Recognition) { on = true; heard = ''; begin(); } },
    stop() {
      on = false;
      clearTimeout(timer);
      heard = '';
      const r = rec;
      rec = null;
      r?.abort();
    },
  };
}
