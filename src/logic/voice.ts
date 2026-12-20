/**
 * Coachröst: vilka klipp som finns och hur ett stegs namn sägs.
 * Rena funktioner utan beroende av data, så att både timerplanen och genereringsskriptet kan använda dem.
 */
export type VoiceLang = 'sv' | 'en';
export interface Clip {
  id: string;
  text: string;
  lang: VoiceLang;
}

const clip = (id: string, text: string, lang: VoiceLang = 'sv'): Clip => ({ id, text, lang });

export const FIXED_CLIPS: Clip[] = [
  clip('ready', 'Gör dig redo.'),
  clip('first', 'Först:'),
  clip('next', 'Nästa:'),
  clip('five', 'Fem sekunder.'),
  clip('half', 'Halvvägs.'),
  clip('nice', 'Bra jobbat.'),
  clip('hold', 'Håll i.'),
  clip('strong', 'Starkt.'),
  clip('done', 'Bra jobbat. Passet är klart.'),
  clip('side-left', 'Vänster sida.'),
  clip('side-right', 'Höger sida.'),
  clip('switch-side', 'Byt sida.'),
];

/** Uppmuntran mitt i ett steg, i tur och ordning. Det första steget i en rad får alltid "Halvvägs". */
export const MIDWAY = ['half', 'nice', 'hold', 'strong'];

/**
 * Hur ett övningsnamn uttalas när det inte räcker att läsa texten rakt av.
 * Engelska namn sägs på engelska, med engelskt uttal.
 */
export const SPOKEN: Record<string, { text: string; lang?: VoiceLang }> = {
  'Liggande dead bug': { text: 'Dead bug', lang: 'en' },
  'Sleeper stretch': { text: 'Sleeper stretch', lang: 'en' },
  'Katt–ko': { text: 'Katt, ko' },
  '90/90 höftrotation': { text: 'Nittio nittio höftrotation' },
  'Duva (liggande)': { text: 'Duva, liggande' },
};

const NUM = ['noll', 'ett', 'två', 'tre', 'fyra', 'fem', 'sex', 'sju', 'åtta', 'nio', 'tio'];

export function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/å|ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/é|è/g, 'e')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Klippen som säger ett plansteg, t.ex. "Duva (liggande) · vänster" eller "Plankan · set 1 av 2" */
export function clipsForTitle(title: string): Clip[] {
  const [base, suffix] = title.split(' · ');
  const sp = SPOKEN[base] ?? { text: base.replace(/\s*\(([^)]*)\)/, ', $1') };
  const lang = sp.lang ?? 'sv';
  const out: Clip[] = [clip(`n-${slug(sp.text)}${lang === 'en' ? '-en' : ''}`, sp.text + '.', lang)];
  if (suffix === 'vänster') out.push(clip('side-left', 'Vänster sida.'));
  else if (suffix === 'höger') out.push(clip('side-right', 'Höger sida.'));
  else {
    const m = /^set (\d+) av (\d+)$/.exec(suffix ?? '');
    if (m) out.push(clip(`set-${m[1]}-${m[2]}`, `Set ${NUM[+m[1]] ?? m[1]} av ${NUM[+m[2]] ?? m[2]}.`));
  }
  return out;
}

export const clipIds = (title: string): string[] => clipsForTitle(title).map((c) => c.id);
