#!/usr/bin/env node
/**
 * Genererar coachrösten hos ElevenLabs. Fristående: kräver bara Node 18+ och filen voice-manifest.json
 * bredvid skriptet. Inga paket att installera.
 *
 *   node gen-voice.mjs --list-voices        visar dina röster med id
 *   node gen-voice.mjs --voice <id>         genererar alla klipp till mappen ./voice
 *
 * Valfria flaggor: --out <mapp>  --model <modell>  --force (gör om redan skapade klipp)
 * API-nyckeln läses från miljövariabeln ELEVENLABS_API_KEY, eller från filen ~/.elevenlabs-key.
 * Skriver också index.json i utmappen, som appen använder för att veta vilka klipp som finns.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://api.elevenlabs.io/v1';
const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (n) => {
  const i = args.indexOf(n);
  return i >= 0 ? args[i + 1] : undefined;
};

function apiKey() {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY.trim();
  const f = join(homedir(), '.elevenlabs-key');
  if (existsSync(f)) return readFileSync(f, 'utf8').trim();
  throw new Error('Ingen API-nyckel. Sätt ELEVENLABS_API_KEY eller lägg nyckeln i filen ~/.elevenlabs-key');
}

async function listVoices(key) {
  const r = await fetch(`${API}/voices`, { headers: { 'xi-api-key': key } });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  const j = await r.json();
  for (const v of j.voices) console.log(`${v.voice_id}  ${v.name}  ${Object.values(v.labels ?? {}).join(', ')}`);
}

function writeIndex(out) {
  const ids = readdirSync(out)
    .filter((n) => n.endsWith('.mp3'))
    .map((n) => n.slice(0, -4))
    .sort();
  writeFileSync(join(out, 'index.json'), JSON.stringify(ids) + '\n');
}

async function main() {
  const key = apiKey();
  if (args.includes('--list-voices')) return listVoices(key);
  const voice = flag('--voice') ?? process.env.ELEVENLABS_VOICE_ID;
  if (!voice) throw new Error('Ange röst med --voice <id> (se --list-voices)');
  const model = flag('--model') ?? process.env.ELEVENLABS_MODEL ?? 'eleven_multilingual_v2';
  const out = resolve(flag('--out') ?? 'voice');
  const force = args.includes('--force');
  const clips = JSON.parse(readFileSync(join(here, 'voice-manifest.json'), 'utf8'));
  mkdirSync(out, { recursive: true });
  let made = 0;
  for (const c of clips) {
    const file = join(out, `${c.id}.mp3`);
    if (!force && existsSync(file)) continue;
    const r = await fetch(`${API}/text-to-speech/${voice}?output_format=mp3_44100_64`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({
        text: c.text,
        model_id: model,
        voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true },
      }),
    });
    if (!r.ok) throw new Error(`${c.id}: ${r.status} ${await r.text()}`);
    writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    made++;
    console.log(`${c.lang}  ${c.id}  "${c.text}"`);
    await new Promise((res) => setTimeout(res, 250));
  }
  writeIndex(out);
  console.log(`Klart: ${made} nya klipp, ${clips.length} totalt, i ${out}`);
}

main().catch((e) => {
  console.error(String(e instanceof Error ? e.message : e));
  process.exit(1);
});
