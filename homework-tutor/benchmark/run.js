// Gives the 50-problem exam to an AI and grades it against answers.json.
//   ANTHROPIC_API_KEY=... node benchmark/run.js claude claude-opus-5-6
//   OPENAI_API_KEY=...    node benchmark/run.js openai <model>
//   GEMINI_API_KEY=...    node benchmark/run.js gemini <model>
//   node benchmark/run.js grade <file>     grades {"1": 9, "2": 3, ...}
// Running a model costs money on that account. Every provider gets the same
// prompt and no tools. Only the providers you run are compared.
import { readFileSync, writeFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';

const [, , provider, model] = process.argv;
const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url)));
const problems = read('./problems.json');
const answers = read('./answers.json');

const ASK = (q) => `${q}\n\nFollow any method or assumption the problem states. Work it out, then end with one line: ANSWER: <number only, no units>`;

async function post(url, headers, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
  return r.json();
}
const ask = {
  async claude(q) {
    const m = await new Anthropic().messages.stream({ model, max_tokens: 64000, output_config: { effort: 'high' }, messages: [{ role: 'user', content: ASK(q) }] }).finalMessage();
    return m.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  },
  async openai(q) {
    const r = await post('https://api.openai.com/v1/chat/completions', { authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, { model, messages: [{ role: 'user', content: ASK(q) }] });
    return r.choices[0].message.content;
  },
  async gemini(q) {
    const r = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': process.env.GEMINI_API_KEY }, { contents: [{ parts: [{ text: ASK(q) }] }] });
    return r.candidates[0].content.parts.map((p) => p.text ?? '').join('');
  },
};

const number = (text) => {
  const line = [...String(text).matchAll(/ANSWER:\s*(.+)/gi)].at(-1)?.[1] ?? '';
  const m = /[-−]?\d[\d,]*\.?\d*(e[-+]?\d+)?|[-−]?\.\d+/i.exec(line.replace(/[*$\\]/g, ''));
  return m ? Number(m[0].replace('−', '-').replaceAll(',', '')) : NaN;
};
function grade(given) {
  const wrong = problems.filter(({ id }) => {
    const { answer, tol } = answers[id];
    return !(Math.abs(Number(given[id]) - answer) <= Math.abs(answer) * tol + 1e-9);
  });
  console.log(`${problems.length - wrong.length} of ${problems.length} correct`);
  for (const p of wrong) console.log(`  ${p.id} ${p.field}: gave ${given[p.id]}, expected ${answers[p.id].answer}`);
}

if (provider === 'grade') grade(JSON.parse(readFileSync(model)));
else if (ask[provider] && model) {
  const given = {};
  const queue = [...problems];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let p; (p = queue.shift());) {
      try { given[p.id] = number(await ask[provider](p.question)); } catch (e) { given[p.id] = `error: ${e.message}`; }
      process.stdout.write('.');
    }
  }));
  console.log();
  writeFileSync(new URL(`./result-${provider}-${model.replace(/[^\w.-]/g, '_')}.json`, import.meta.url), JSON.stringify(given, null, 1));
  grade(given);
} else console.log('Usage: node benchmark/run.js claude|openai|gemini <model>, or grade <file>');
