/**
 * Browser Web Worker + G2P inference for Nara Mini v1 (YeeNyunn/nara-mini-v1).
 * Uses Nara Mini v1 by Nara contributors, a Kokoro-based Burmese and English
 * speech model: https://naraaudio.app — https://huggingface.co/YeeNyunn/nara-mini-v1
 * Licensed under Apache-2.0.
 */

const HF_BASE = 'https://huggingface.co/YeeNyunn/nara-mini-v1/resolve/main';
const NARA_SPACE_API = 'https://hugging-apps-nara-mini-v1-tts.hf.space/gradio_api';
const CACHE_NAME = 'nara-mini-v1-cache-v1';
const ORT_CDN = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort.wasm.min.mjs';
const ORT_WASM_DIR = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
const PHONEMIZER_CDN = 'https://cdn.jsdelivr.net/npm/phonemizer@1.2.1/+esm';

export const NARA_SAMPLE_RATE = 24000;
export const NARA_VOICES = [
  { id: 'shoon', label: 'Shoon — မိန်းကလေး (မြန်မာ + English)' },
  { id: 'thazin', label: 'Thazin — မိန်းကလေး (မြန်မာ + English)' },
  { id: 'ko-banyar', label: 'Ko Banyar — ယောက်ျားလေး (မြန်မာ + English)' },
  { id: 'htet-myat', label: 'Htet Myat — ယောက်ျားလေး (မြန်မာ + English)' },
];

export const NARA_MODES = {
  review: {
    id: 'review',
    speechDur: 0.86,
    commaDur: 0.48,
    endDur: 0.85,
    midDotFrames: 5,
    midHookFrames: 9,
    minSpaceSyls: 6,
    expressiveBlend: 0.85,
    prosodyGain: 1.05,
    packSentences: true,
    maxChars: 230,
    gapNormal: 0.11,
    gapHook: 0.22,
    gapPara: 0.26,
    questionLift: true,
  },
  hype: {
    id: 'hype',
    speechDur: 0.80,
    commaDur: 0.40,
    endDur: 0.80,
    midDotFrames: 4,
    midHookFrames: 7,
    minSpaceSyls: 8,
    expressiveBlend: 1.0,
    prosodyGain: 1.08,
    packSentences: true,
    maxChars: 240,
    gapNormal: 0.08,
    gapHook: 0.18,
    gapPara: 0.20,
    questionLift: true,
  },
  recap: {
    id: 'recap',
    speechDur: 0.91,
    commaDur: 0.60,
    endDur: 0.92,
    midDotFrames: 6,
    midHookFrames: 10,
    minSpaceSyls: 5,
    expressiveBlend: 0.65,
    prosodyGain: 1.03,
    packSentences: true,
    maxChars: 230,
    gapNormal: 0.14,
    gapHook: 0.24,
    gapPara: 0.30,
    questionLift: true,
  },
  suspense: {
    id: 'suspense',
    speechDur: 0.95,
    commaDur: 0.76,
    endDur: 1.10,
    midDotFrames: 8,
    midHookFrames: 14,
    minSpaceSyls: 4,
    expressiveBlend: 0.70,
    prosodyGain: 1.06,
    packSentences: true,
    maxChars: 210,
    gapNormal: 0.20,
    gapHook: 0.34,
    gapPara: 0.40,
    questionLift: true,
  },
  reading: {
    id: 'reading',
    speechDur: 1.00,
    commaDur: 1.00,
    endDur: 1.00,
    midDotFrames: 9,
    midHookFrames: 10,
    minSpaceSyls: 1,
    expressiveBlend: 0.0,
    prosodyGain: 1.00,
    packSentences: true,
    maxChars: 200,
    gapNormal: 0.20,
    gapHook: 0.20,
    gapPara: 0.25,
    questionLift: false,
  },
};

export function getNaraMode(mode) {
  return NARA_MODES[mode] || NARA_MODES.review;
}

// ---------- 1. Low-memory cached fetch with throttled progress ----------
async function fetchCached(url, onBytes) {
  const hasCache = typeof caches !== 'undefined';
  if (hasCache) {
    try {
      const cache = await caches.open(CACHE_NAME);
      const hit = await cache.match(url);
      if (hit) return new Uint8Array(await hit.arrayBuffer());
    } catch {}
  }

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status}): ${url}`);

  const contentType = res.headers.get('Content-Type') || 'application/octet-stream';
  const total = Number(res.headers.get('content-length') || 0);

  let out;
  if (!res.body) {
    out = new Uint8Array(await res.arrayBuffer());
  } else if (total > 0) {
    // Single upfront allocation: avoids 3x peak memory copy on 111 MB decoder.onnx
    out = new Uint8Array(total);
    const reader = res.body.getReader();
    let loaded = 0, lastReport = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (loaded + value.byteLength > out.length) {
        const grown = new Uint8Array(Math.max(out.length * 2, loaded + value.byteLength));
        grown.set(out.subarray(0, loaded));
        out = grown;
      }
      out.set(value, loaded);
      loaded += value.byteLength;
      const now = performance.now();
      if (onBytes && now - lastReport >= 150) {
        lastReport = now;
        onBytes(loaded, total);
      }
    }
    if (loaded < out.length) out = out.subarray(0, loaded);
    onBytes?.(loaded, total);
  } else {
    const reader = res.body.getReader();
    const chunks = [];
    let loaded = 0, lastReport = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.byteLength;
      const now = performance.now();
      if (onBytes && now - lastReport >= 150) {
        lastReport = now;
        onBytes(loaded, 0);
      }
    }
    out = new Uint8Array(loaded);
    let off = 0;
    for (let i = 0; i < chunks.length; i++) {
      out.set(chunks[i], off);
      off += chunks[i].byteLength;
      chunks[i] = null;
    }
    onBytes?.(loaded, loaded);
  }

  if (hasCache) {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(url, new Response(out, { headers: { 'Content-Type': contentType } }));
    } catch {}
  }
  return out;
}

async function fetchCachedText(url) {
  const bytes = await fetchCached(url);
  return new TextDecoder('utf-8').decode(bytes);
}

// ---------- 2. Burmese number normalization (my_numbers.py) ----------
const DIGITS = ['သုည', 'တစ်', 'နှစ်', 'သုံး', 'လေး', 'ငါး', 'ခြောက်', 'ခုနစ်', 'ရှစ်', 'ကိုး'];
const PLACES = { 1: 'ဆယ်', 2: 'ရာ', 3: 'ထောင်', 4: 'သောင်း' };
const CREAKY = { 'ဆယ်': 'ဆယ့်', 'ရာ': 'ရာ့', 'ထောင်': 'ထောင့်' };
const MY2ASCII = { '၀':'0','၁':'1','၂':'2','၃':'3','၄':'4','၅':'5','၆':'6','၇':'7','၈':'8','၉':'9' };
const toAsciiDigits = s => s.replace(/[၀-၉]/g, ch => MY2ASCII[ch] || ch);
const WA_RUN = /(?:[၀-၉]|ဝ(?![ါ-ှ]))+/g;
const HAS_DIGIT = /[0-9၀-၉]/;
const NUM_RE = /([0-9၀-၉]{1,3}(?:,[0-9၀-၉]{3})+|[0-9၀-၉]+)(?:\.([0-9၀-၉]+))?([kK](?![A-Za-z]))?(\s?%)?(\s?(?:Ks|KS|ks|MMK|mmk|Kyats?|kyats?)\b)?/g;

function belowLakh(n) {
  const s = String(n);
  const parts = [];
  for (let i = 0; i < s.length; i++) {
    const d = Number(s[i]), place = s.length - 1 - i;
    if (d) parts.push([d, place]);
  }
  const words = [];
  for (let j = 0; j < parts.length; j++) {
    const [d, place] = parts[j];
    if (place === 0) { words.push(DIGITS[d]); continue; }
    let unit = PLACES[place];
    if (j < parts.length - 1) unit = CREAKY[unit] || unit;
    const lead = (d === 1 && place === 1 && j === 0) ? '' : DIGITS[d];
    words.push(lead + unit);
  }
  return words.join('');
}

function numberWords(n) {
  if (n === 0) return DIGITS[0];
  if (n < 100000) return belowLakh(n);
  const lakhs = Math.floor(n / 100000), rest = n % 100000;
  return numberWords(lakhs) + 'သိန်း' + (rest ? belowLakh(rest) : '');
}

const digitByDigit = s => [...s].map(c => DIGITS[Number(c)]).join(' ');

export function verbalizeNumbers(text) {
  if (!HAS_DIGIT.test(text)) return text;
  text = text.replace(WA_RUN, m => /[၀-၉]/.test(m) ? m.replace(/ဝ/g, '၀') : m);
  text = text.replace(NUM_RE, (_, intPart, frac, k, pct, cur) => {
    const raw = toAsciiDigits(intPart).replace(/,/g, '');
    let out;
    if ((raw.length > 1 && raw[0] === '0' && !frac) || raw.length > 10) {
      out = digitByDigit(raw);
    } else {
      let n = Number(raw);
      if (k) n *= 1000;
      out = numberWords(n);
      if (frac) out += ' ဒသမ ' + digitByDigit(toAsciiDigits(frac));
    }
    if (pct) out += ' ရာခိုင်နှုန်း';
    if (cur) out += ' ကျပ်';
    return ` ${out} `;
  });
  return text.replace(/[ \t]{2,}/g, ' ').replace(/ (?=[!?.,။၊])/g, '').trim();
}

// ---------- 3. Name pronunciation map (nara_names.py) ----------
const NAME_MAP = {
  ma:'ma→', daw:'dɔ→', ko:'ko→', u:'ʔu↗', tin:'tiɴ→', shwe:'ʃwe→', aung:'ʔaʊɴ→',
  kyaw:'ʧɔ→', zaw:'zɔ→', hla:'ʰla→', htet:'tʰɛʔ', naing:'naɪɴ→', thu:'θu→',
  moe:'mo↗', myat:'mjaʔ', min:'miɴ→', nyunt:'ɲʊɴ↓', khin:'kʰiɴ→', mya:'mja↗',
  hnin:'ʰniɴ→', su:'su→', phyo:'pʰjo↗', htun:'tʰʊɴ→', tun:'tʊɴ→', oo:'ʔu↗',
  zin:'ziɴ→', thet:'θɛʔ', nay:'ne→', lin:'liɴ→', kaung:'kaʊɴ→', shein:'ʃeɪɴ→',
  hein:'heɪɴ→', myo:'mjo↗', thant:'θaɴ↓', san:'saɴ↗', win:'wɪɴ→', may:'me→',
  soe:'so↗', ye:'jɛ↗', wai:'we→', thida:'θi→ də ɡa→',
};
const AMBIG_NAMES = new Set(['win', 'may', 'san', 'u', 'so', 'soe', 'ye', 'tin', 'ma']);

function replaceNames(text) {
  const re = /\b[A-Z][a-z]+\b|\bU\b/g;
  const words = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    words.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  }
  const keep = new Set();
  for (let i = 0; i < words.length; i++) {
    const w = words[i].text.toLowerCase();
    if (!(w in NAME_MAP)) continue;
    if (AMBIG_NAMES.has(w)) {
      const prevOk = i > 0 && (words[i - 1].text.toLowerCase() in NAME_MAP) && text.slice(words[i - 1].end, words[i].start).trim() === '';
      const nxtOk = i + 1 < words.length && (words[i + 1].text.toLowerCase() in NAME_MAP) && text.slice(words[i].end, words[i + 1].start).trim() === '';
      if (!prevOk && !nxtOk) continue;
    }
    keep.add(i);
  }
  let out = '', last = 0;
  for (let i = 0; i < words.length; i++) {
    if (keep.has(i)) {
      out += text.slice(last, words[i].start) + NAME_MAP[words[i].text.toLowerCase()];
      last = words[i].end;
    }
  }
  return out + text.slice(last);
}

// ---------- 4. Burmese G2P + char_map (g2p_my.py, char_map.py) ----------
const CHAR_MAP = {
  k:'k', g:'ɡ', 'ŋ':'ŋ', s:'s', z:'z', 'ɲ':'ɲ', t:'t', d:'d', n:'n', p:'p', b:'b', m:'m',
  j:'j', r:'r', l:'l', w:'w', 'θ':'θ', 'ð':'ð', h:'h', 'ʔ':'ʔ', 'ʃ':'ʃ', f:'f',
  'kʰ':'kʰ', 'sʰ':'sʰ', 'tʰ':'tʰ', 'pʰ':'pʰ', 'tɕ':'ʧ', 'tɕʰ':'ʧʰ', 'dʑ':'ʤ',
  'm̥':'ʰm', 'n̥':'ʰn', 'ɲ̥':'ʰɲ', 'ŋ̊':'ʰŋ', 'l̥':'ʰl', 'w̥':'w',
  a:'a', i:'i', u:'u', e:'e', 'ɛ':'ɛ', 'ɔ':'ɔ', o:'o', 'ə':'ə', 'ɴ':'ɴ', 'ʔfin':'ʔ',
  'eɪ':'A', 'oʊ':'O', 'aɪ':'I', 'aʊ':'W', '˧':'→', '˥':'↗', 'ˀ':'↓',
};
const RHYME_SPLIT = {
  'ɪɴ':['i','ɴ'], 'aɴ':['a','ɴ'], 'eɪɴ':['A','ɴ'], 'oʊɴ':['O','ɴ'], 'ʊɴ':['u','ɴ'],
  'aɪɴ':['I','ɴ'], 'aʊɴ':['W','ɴ'], 'ɪʔ':['i','ʔ'], 'ʊʔ':['u','ʔ'], 'aʔ':['a','ʔ'],
  'ɛʔ':['ɛ','ʔ'], 'eɪʔ':['A','ʔ'], 'oʊʔ':['O','ʔ'], 'aɪʔ':['I','ʔ'], 'aʊʔ':['W','ʔ'],
  a:['a'], i:['i'], u:['u'], e:['e'], 'ɛ':['ɛ'], 'ɔ':['ɔ'], o:['o'], 'ə':['ə'],
};

function sylToChars(syl) {
  const parts = syl.split('-');
  const last = parts[parts.length - 1];
  const tone = (last === '˧' || last === '˥' || last === 'ˀ') ? last : null;
  const core = tone ? parts.slice(0, -1) : parts;
  const onset = core[0], meds = core.slice(1, -1), rhyme = core[core.length - 1];
  if (!(onset in CHAR_MAP) || !(rhyme in RHYME_SPLIT)) return null;
  let out = CHAR_MAP[onset];
  for (const med of meds) {
    if (!(med in CHAR_MAP)) return null;
    out += CHAR_MAP[med];
  }
  for (const c of RHYME_SPLIT[rhyme]) out += (c in CHAR_MAP ? CHAR_MAP[c] : c);
  if (tone) out += CHAR_MAP[tone];
  return out;
}

const INDEP_TO_A = [['ဣ','အိ'],['ဤ','အီ'],['ဥ','အု'],['ဦ','အူ'],['ဧ','အေ'],['ဩ','အော'],['ဪ','အော်']];
const STACK_RE = /([\u1000-\u1021])\u1039/g;
function normalizeBurmese(text) {
  text = text.replace(/\u200b|\ufeff/g, '').replace(/့်/g, '့်').replace(/သြော်/g, 'ဪ').replace(/သြ/g, 'ဩ');
  for (const [a, b] of INDEP_TO_A) text = text.split(a).join(b);
  return text.replace(/င်္/g, 'င်').replace(STACK_RE, '$1်').replace(/ဿ/g, 'သ်သ')
    .replace(/၎င်း/g, 'လည်းကောင်း').replace(/၌/g, 'နှိုက်').replace(/၍/g, 'ရွေ့').replace(/၏/g, 'အိ');
}

const CONS = 'က-အ';
const INDEP = 'ဣ-ဧဩဪ';
const CONS_OR_INDEP = new RegExp(`^[${CONS}${INDEP}]$`);
const HAS_CONS_OR_INDEP = new RegExp(`[${CONS}${INDEP}]`);
const LATIN_RUN_RE = /[A-Za-z][A-Za-z']*/y;
const SYL_MARKS = new Set('ါာိီုူေဲံ့း်ျြွှ\ue001');

function splitSyllables(text) {
  const out = [];
  let cur = '', i = 0, n = text.length;
  while (i < n) {
    const ch = text[i];
    if (CONS_OR_INDEP.test(ch)) {
      const isFinal = i + 1 < n && text[i + 1] === '်';
      if (cur && !isFinal) { out.push(cur); cur = ch; }
      else cur += ch;
      i++;
    } else if (SYL_MARKS.has(ch)) {
      cur += ch; i++;
    } else {
      if (cur) { out.push(cur); cur = ''; }
      LATIN_RUN_RE.lastIndex = i;
      const m = LATIN_RUN_RE.exec(text);
      if (m) { out.push(m[0]); i = LATIN_RUN_RE.lastIndex; continue; }
      out.push(ch); i++;
    }
  }
  if (cur) out.push(cur);
  return out;
}

const ONSET = {
  'က':'k','ခ':'kʰ','ဂ':'g','ဃ':'g','င':'ŋ','စ':'s','ဆ':'sʰ','ဇ':'z','ဈ':'z','ည':'ɲ','ဉ':'ɲ',
  'ဋ':'t','ဌ':'tʰ','ဍ':'d','ဎ':'d','ဏ':'n','တ':'t','ထ':'tʰ','ဒ':'d','ဓ':'d','န':'n',
  'ပ':'p','ဖ':'pʰ','ဗ':'b','ဘ':'b','မ':'m','ယ':'j','ရ':'j','လ':'l','ဝ':'w','သ':'θ','ဟ':'h','ဠ':'l','အ':'ʔ'
};
const VELAR_PAL = { k:'tɕ', 'kʰ':'tɕʰ', g:'dʑ' };
const ASPIRATE = { m:'m̥', n:'n̥', 'ɲ':'ɲ̥', 'ŋ':'ŋ̊', l:'l̥', j:'ʃ', w:'w̥' };
const INDEP_SYL = {
  'ဣ':'ʔ-i-ˀ','ဤ':'ʔ-i-˧','ဥ':'ʔ-u-ˀ','ဦ':'ʔ-u-˧','ဧ':'ʔ-e-˧','ဩ':'ʔ-ɔ-˥','ဪ':'ʔ-ɔ-˧'
};
const VOWELS = {
  '':['a','ˀ'],'ာ':['a','˧'],'ိ':['i','ˀ'],'ီ':['i','˧'],'ု':['u','ˀ'],
  'ူ':['u','˧'],'ေ':['e','˧'],'ဲ':['ɛ','˥'],'ော':['ɔ','˥'],'ို':['o','˧']
};
const RHYME_CLOSED = {
  '|F_K':'ɛʔ','|F_S':'ɪʔ','|F_T':'aʔ','ိ|F_T':'eɪʔ','ု|F_T':'oʊʔ','ွ|F_T':'ʊʔ',
  'ို|F_K':'aɪʔ','ော|F_K':'aʊʔ','ွ|F_S':'ɪʔ','ိ|F_S':'ɪʔ','ု|F_S':'ʊʔ',
  '|F_NG':'ɪɴ','|F_NY':'ɪɴ','|F_N':'aɴ','ာ|F_T':'aʔ','ာ|F_N':'aɴ','ေ|F_T':'ɪʔ',
  'ု|F_K':'oʊʔ','ာ|F_NY':'ɪɴ','ိ|F_K':'eɪʔ','ိ|F_NG':'eɪɴ','ို|F_N':'aɪɴ',
  'ိ|F_N':'eɪɴ','ု|F_N':'oʊɴ','ွ|F_N':'ʊɴ','ို|F_NG':'aɪɴ','ော|F_NG':'aʊɴ'
};
function finalClass(c) {
  if ('ကဂ'.includes(c)) return 'F_K';
  if ('စဇ'.includes(c)) return 'F_S';
  if ('တဒပဗဋဍသ'.includes(c)) return 'F_T';
  if ('နမဏ'.includes(c)) return 'F_N';
  if (c === 'င') return 'F_NG';
  if (c === 'ဉ') return 'F_NY';
  return null;
}
const PUNCT = { '၊':',', '။':'.', ',':',', '.':'.', '?':'?', '!':'!', '…':'.', '—':',', '–':',', ';':',', ':':',', ' ':' ' };
const SYL_RE = new RegExp(`^([${CONS}])([ျြွှ]*)([ါာိီုူေဲ]*)(?:([${CONS}])်)?(ံ?)(့?)(း?)(့?)$`);
const VOWEL_ORDER = 'ေိီုူာဲ';

function parseSyllable(s) {
  if (s in INDEP_SYL) return INDEP_SYL[s];
  const m = SYL_RE.exec(s);
  if (!m) return null;
  const [, base, meds, rawVows, fin, anusvara, dot1, visarga, dot2] = m;
  const dot = dot1 || dot2;
  let onset = ONSET[base], medial = '';
  if (meds.includes('ှ')) onset = ASPIRATE[onset] || onset;
  if (meds.includes('ျ') || meds.includes('ြ')) {
    if (onset in VELAR_PAL) onset = VELAR_PAL[onset];
    else if (onset === 'ŋ') onset = 'ɲ';
    else if (onset !== 'ʃ' && onset !== 'j') medial = 'j';
  }
  let hasW = meds.includes('ွ');
  const vows = rawVows.replace(/ါ/g, 'ာ');
  const vkey = [...vows].sort((a, b) => VOWEL_ORDER.indexOf(a) - VOWEL_ORDER.indexOf(b)).join('');
  let rhyme, tone;
  if (fin || anusvara) {
    const fc = anusvara ? 'F_N' : finalClass(fin);
    if (fin === 'ယ') {
      rhyme = vkey === 'ို' ? 'o' : 'ɛ'; tone = '˧';
    } else if (fin === 'လ' || fin === 'ဟ') {
      if (!(vkey in VOWELS)) return null;
      rhyme = VOWELS[vkey][0]; tone = '˧';
    } else if (fin === 'ည') {
      rhyme = vkey === 'ေ' ? 'ɛ' : 'e'; tone = '˧';
    } else if (fc) {
      let wkey = (hasW && (`ွ|${fc}` in RHYME_CLOSED) && !vkey) ? 'ွ' : vkey;
      if (wkey === 'ွ') hasW = false;
      rhyme = RHYME_CLOSED[`${wkey}|${fc}`];
      if (!rhyme) return null;
      if (base === 'ဝ' && !vkey) rhyme = ({ 'aʔ':'ʊʔ', 'aɴ':'ʊɴ' }[rhyme] || rhyme);
      tone = rhyme.endsWith('ʔ') ? null : '˧';
    } else return null;
  } else {
    if (!(vkey in VOWELS)) return null;
    [rhyme, tone] = VOWELS[vkey];
  }
  if (tone !== null) {
    if (visarga) tone = '˥';
    else if (dot) tone = 'ˀ';
  }
  const parts = [onset];
  if (hasW) medial = medial ? medial + 'w' : 'w';
  if (medial) parts.push(medial);
  parts.push(rhyme);
  if (tone) parts.push(tone);
  return parts.join('-');
}

const VOICE_MAP = { k:'g', 'kʰ':'g', s:'z', 'sʰ':'z', t:'d', 'tʰ':'d', p:'b', 'pʰ':'b', 'tɕ':'dʑ', 'tɕʰ':'dʑ', 'θ':'ð' };
const CLASSIFIERS = new Set(['ယောက်','ခု','ခါ','နေ့','ချက်','ချောင်း','လုံး','ဖက်','ကောင်','ရက်','မျိုး','ပတ်','ခေါက်','စု','ပါး','စီး','ဆူ','ရွက်','စောင်','လက်','ပင်','အုပ်','ထည်','ခွန်း','လှမ်း','ဝိုင်း','သျှူး','ချောင်','နာရီ','မိနစ်','လ','နှစ်','ကြိမ်','ဦး','ပုဒ်','ခန်း','တန်း']);

function titReduces(chunk, i) {
  const nxt = chunk[i + 1];
  if (CLASSIFIERS.has(nxt)) return true;
  if (i > 0) {
    const a = chunk[i - 1], b = chunk[i];
    if (chunk[i + 1] === a && chunk[i + 2] === b) return false;
    if (i >= 3 && chunk[i - 3] === a && chunk[i - 2] === b) return false;
    if (a === nxt) return false;
  }
  return true;
}

function applyMined(chunk, parses, minedV, minedS) {
  const out = [...parses];
  for (let i = 0; i < chunk.length; i++) {
    const syl = chunk[i], p = out[i];
    if (!p) continue;
    const parts = p.split('-');
    if (syl === 'တစ်' && i + 1 < chunk.length && titReduces(chunk, i)) {
      out[i] = 't-ə'; continue;
    }
    if (i > 0 && minedV.has(`${chunk[i - 1]}\t${syl}`) && (parts[0] in VOICE_MAP)) {
      parts[0] = VOICE_MAP[parts[0]];
      out[i] = parts.join('-');
    }
    if (i + 1 < chunk.length && minedS.has(`${chunk[i + 1]}\t${syl}`)) {
      out[i] = `${parts[0]}-ə`;
    }
  }
  return out;
}

const MIDSYL = new Set('ါာိီုူေဲံ့း်ျြွှ');
const EN_RE = /[A-Za-zæðθŋʒɐ-ʯᵻˈˌː]/;
const TOK_WORD_RE = /^[^\W\d_]/u;

function g2pBurmese(text, lex, lexKeys, minedV, minedS, minSpaceSyls = 1) {
  text = normalizeBurmese(text).replace(/ော်|ေါ်/g, '\ue001');
  const out = [], chunks = [];
  let i = 0, n = text.length;
  while (i < n) {
    let hit = null;
    for (const k of lexKeys) {
      if (text.startsWith(k, i)) {
        const j = i + k.length;
        if (j < n && MIDSYL.has(text[j])) continue;
        hit = k; break;
      }
    }
    if (hit) { chunks.push(['PHON', lex[hit]]); i += hit.length; }
    else { chunks.push(['RAW', text[i]]); i++; }
  }

  function flush(buf) {
    const syls = splitSyllables(buf);
    let runsyl = [];
    function closeRun() {
      if (!runsyl.length) return;
      const parses = runsyl.map(s => {
        if (s === '\ue001') return 'ʔ-ɔ-˧';
        if (s.includes('\ue001')) {
          const p = parseSyllable(s.replace(/\ue001/g, 'ော'));
          return p ? p.replace(/ɔ-˥$/, 'ɔ-˧') : null;
        }
        return parseSyllable(s);
      });
      for (const p of applyMined(runsyl, parses, minedV, minedS)) {
        if (p !== null) out.push(p);
      }
      runsyl = [];
    }
    for (const syl of syls) {
      if (HAS_CONS_OR_INDEP.test(syl) || syl.includes('\ue001')) runsyl.push(syl);
      else {
        closeRun();
        if (syl in PUNCT) out.push(PUNCT[syl]);
        else if (syl.trim()) out.push(syl);
        else out.push(' ');
      }
    }
    closeRun();
  }

  let buf = '';
  for (const [kind, val] of chunks) {
    if (kind === 'RAW') buf += val;
    else { if (buf) { flush(buf); buf = ''; } out.push(val); }
  }
  if (buf) flush(buf);

  const isEn = tok => !tok.includes('-') && EN_RE.test(tok);
  const merged = [];
  let sylsSincePause = 0;
  for (let idx = 0; idx < out.length; idx++) {
    const tok = out[idx];
    if (tok === ' ') {
      let nxt = null;
      for (let k = idx + 1; k < out.length; k++) { if (out[k] !== ' ') { nxt = out[k]; break; } }
      const prev = merged[merged.length - 1];
      if (merged.length && !',.?!'.includes(prev) && !isEn(prev) && (nxt === null || !isEn(nxt))) {
        if (sylsSincePause >= minSpaceSyls) {
          merged.push(',');
          sylsSincePause = 0;
        }
      }
    } else if ('.?!,'.includes(tok)) {
      const prev = merged[merged.length - 1];
      if (merged.length && prev === ',') merged[merged.length - 1] = tok;
      else if (merged.length && '.?!'.includes(prev)) { if (tok !== prev) merged.push(tok); }
      else merged.push(tok);
      sylsSincePause = 0;
    } else {
      merged.push(tok);
      sylsSincePause += tok.includes(' ') ? tok.split(/\s+/).length : 1;
    }
  }
  while (merged.length && merged[merged.length - 1] === ',') merged.pop();
  while (merged.length && ',.?!'.includes(merged[0])) merged.shift();

  const finalOut = [];
  for (const tok of merged) {
    if (tok === ',' || tok === '.' || tok === '?' || tok === '!') finalOut.push(tok);
    else if (tok.includes('-') || (tok in RHYME_SPLIT)) {
      const c = tok.includes('-') ? sylToChars(tok) : tok;
      if (c) finalOut.push(c);
    } else if (EN_RE.test(tok)) finalOut.push(tok);
    else if (TOK_WORD_RE.test(tok)) {
      const c = sylToChars(tok);
      if (c) finalOut.push(c);
    }
  }
  return finalOut.join(' ');
}

// ---------- 5. Movie-script punctuation & syllable-safe speech chunking ----------
const MY_COMBINING = /[\u102b-\u103f\ue001]/;
const MY_QUESTION_RE = /(လဲ|လား|မလဲ|မလား|ပါလဲ|ပါလား|သလဲ|သလား|ရဲ့လား|ဦးမလဲ|ဦးမလား|ပါ့မလဲ|ပါ့မလား|နော်)\s*။/g;

export function prepareMovieScriptText(text, mode = 'review') {
  const cfg = getNaraMode(mode);
  let t = text.replace(/\.{2,}/g, '…');
  if (cfg.questionLift) {
    // Give Burmese rhetorical & cliffhanger questions true rising/question prosody ('?')
    t = t.replace(MY_QUESTION_RE, '$1?');
  }
  // Frame quoted movie dialogue cleanly without leaving raw quote chars
  t = t.replace(/[“"‘]([^”"’\n]{2,120})[”"’]/g, '၊ $1၊ ');
  t = t.replace(/[“”"‘’]/g, '');
  t = t.replace(/\s*[—–]\s*/g, '၊ ');
  return t.replace(/[ \t]{2,}/g, ' ').trim();
}

const IS_MY_CHAR = ch => ch >= '\u1000' && ch <= '\u104f';

/**
 * Prepare text for Cloud Nara Space (which runs upstream g2p_my.py where every space becomes a comma).
 * Joins short Burmese visual word spaces into natural spoken phrase groups so speech flows like a
 * real Movie Reviewer instead of pausing after every word, while keeping English spaces intact.
 */
export function formatForCloudNara(rawText, mode = 'review') {
  const groupLimit = { review: 16, hype: 22, recap: 13, suspense: 10, reading: 0 }[mode] ?? 16;
  let t = prepareMovieScriptText(verbalizeNumbers(rawText), mode);
  if (groupLimit <= 0) return t;

  let out = '';
  let myRun = 0;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === ' ' && i > 0 && i + 1 < t.length && IS_MY_CHAR(t[i - 1]) && IS_MY_CHAR(t[i + 1])) {
      if (myRun < groupLimit) {
        // Merge short Burmese word space so upstream g2p_my doesn't insert a 300ms comma pause
        continue;
      }
      out += ' ';
      myRun = 0;
      continue;
    }
    out += ch;
    if (IS_MY_CHAR(ch)) myRun++;
    else if ('၊။!?…\n,'.includes(ch)) myRun = 0;
  }
  return out;
}

export function splitForCloudNara(formattedText, maxChunkChars = 650) {
  const paras = formattedText.split(/\n+/).map(p => p.trim()).filter(Boolean);
  const sentences = [];
  for (const p of paras) {
    for (const s of p.split(/(?<=[။!?…])\s*/).map(x => x.trim()).filter(Boolean)) {
      if (s.length <= maxChunkChars) {
        sentences.push(s);
      } else {
        let rem = s;
        while (rem.length > maxChunkChars) {
          const cut = safeCutIndex(rem, maxChunkChars);
          sentences.push(rem.slice(0, cut).trim());
          rem = rem.slice(cut).trim();
        }
        if (rem) sentences.push(rem);
      }
    }
  }
  const batches = [];
  let cur = '';
  for (const s of sentences) {
    if (cur && cur.length + 1 + s.length > maxChunkChars) {
      batches.push(cur);
      cur = s;
    } else {
      cur = cur ? `${cur} ${s}` : s;
    }
  }
  if (cur) batches.push(cur);
  return batches;
}

export const CLOUD_MODE_CONFIG = {
  review:   { pace: 1.12, maxSilenceSec: 0.12, batchGapSec: 0.14 },
  hype:     { pace: 1.20, maxSilenceSec: 0.08, batchGapSec: 0.10 },
  recap:    { pace: 1.05, maxSilenceSec: 0.17, batchGapSec: 0.18 },
  suspense: { pace: 0.97, maxSilenceSec: 0.30, batchGapSec: 0.28 },
  reading:  { pace: 1.00, maxSilenceSec: 0.50, batchGapSec: 0.22 },
};

/**
 * Tighten sluggish dead-air pauses inside Cloud WAV output in <2ms using 20ms RMS windows,
 * giving crisp Movie Review / TikTok Hype momentum without clipping consonant attacks.
 */
export function tightenAudioSilences(samples, sampleRate = 24000, maxSilenceSec = 0.12) {
  if (!samples || samples.length < sampleRate * 0.3 || maxSilenceSec >= 0.45) return samples;
  const win = Math.round(sampleRate * 0.02); // 20 ms
  const maxSilentWins = Math.max(2, Math.round(maxSilenceSec / 0.02));
  const nWins = Math.floor(samples.length / win);
  const keep = new Uint8Array(nWins);
  let silentRun = 0;
  for (let w = 0; w < nWins; w++) {
    const off = w * win;
    let sumSq = 0;
    for (let i = 0; i < win; i += 2) {
      const v = samples[off + i];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / (win / 2));
    if (rms < 0.0045) {
      silentRun++;
      keep[w] = silentRun <= maxSilentWins ? 1 : 0;
    } else {
      silentRun = 0;
      keep[w] = 1;
    }
  }
  const rem = samples.length - nWins * win;
  let keptWins = 0;
  for (let w = 0; w < nWins; w++) keptWins += keep[w];
  if (keptWins === nWins) return samples;

  const out = new Float32Array(keptWins * win + rem);
  let p = 0;
  for (let w = 0; w < nWins; w++) {
    if (keep[w]) {
      out.set(samples.subarray(w * win, (w + 1) * win), p);
      p += win;
    }
  }
  if (rem > 0) out.set(samples.subarray(nWins * win), p);
  return out;
}

export async function synthesizeCloudNaraBatch(batchText, voice, signal) {
  const postRes = await fetch(`${NARA_SPACE_API}/call/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: [batchText, voice, true] }),
    signal,
  });
  if (!postRes.ok) throw new Error(`Cloud Nara HTTP ${postRes.status}`);
  const { event_id: eventId } = await postRes.json();
  if (!eventId) throw new Error('Cloud Nara missing event_id');

  const sseRes = await fetch(`${NARA_SPACE_API}/call/generate/${encodeURIComponent(eventId)}`, { signal });
  if (!sseRes.ok) throw new Error(`Cloud Nara stream HTTP ${sseRes.status}`);
  const sseText = await sseRes.text();

  let audioUrl = null;
  let errMsg = null;
  const lines = sseText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('event: error') && lines[i + 1]?.startsWith('data:')) {
      try { errMsg = JSON.parse(lines[i + 1].slice(5).trim())?.error || 'Cloud synthesis error'; }
      catch { errMsg = lines[i + 1].slice(5).trim(); }
    } else if (lines[i].startsWith('event: complete') && lines[i + 1]?.startsWith('data:')) {
      const arr = JSON.parse(lines[i + 1].slice(5).trim());
      audioUrl = arr?.[0]?.url || (arr?.[0]?.path ? `${NARA_SPACE_API}/file=${arr[0].path}` : null);
    }
  }
  if (errMsg) throw new Error(errMsg);
  if (!audioUrl) throw new Error('Cloud Nara returned no audio URL');

  const wavRes = await fetch(audioUrl, { signal });
  if (!wavRes.ok) throw new Error(`Cloud Nara audio HTTP ${wavRes.status}`);
  return await wavRes.arrayBuffer();
}

function safeCutIndex(clause, limit) {
  let cut = clause.lastIndexOf(' ', limit);
  if (cut > 0) return cut;
  cut = Math.min(limit, clause.length);
  while (cut > 1 && MY_COMBINING.test(clause[cut])) cut--;
  if (cut > 2 && cut + 1 < clause.length && clause[cut + 1] === '်') {
    cut--;
    while (cut > 1 && MY_COMBINING.test(clause[cut])) cut--;
  }
  return cut > 0 ? cut : Math.min(limit, clause.length);
}

export function splitNaraSpeech(text, limit = 100) {
  return splitNaraSpeechPlan(text, 'reading', limit).map(x => x.text);
}

export function splitNaraSpeechPlan(text, mode = 'review', overrideLimit = 0) {
  const cfg = getNaraMode(mode);
  const limit = overrideLimit || cfg.maxChars;
  const paras = text.split(/\n+/).map(p => p.trim()).filter(Boolean);
  const plan = [];

  for (let pIdx = 0; pIdx < paras.length; pIdx++) {
    const sentences = paras[pIdx].split(/(?<=[။!?…])\s*/).map(s => s.trim()).filter(Boolean);
    const paraUnits = [];

    for (const sentence of sentences) {
      const isHook = /[!?…]$/.test(sentence);
      if (sentence.length <= limit) {
        paraUnits.push({ text: sentence, hook: isHook, endSentence: true });
        continue;
      }
      const clauses = sentence.split(/(?<=၊)\s*/).map(c => c.trim()).filter(Boolean);
      const sub = [];
      for (let clause of clauses) {
        while (clause.length > limit) {
          const cut = safeCutIndex(clause, limit);
          sub.push(clause.slice(0, cut).trim());
          clause = clause.slice(cut).trim();
        }
        if (clause) sub.push(clause);
      }
      // Pack clauses of the SAME long sentence up to limit
      let cur = '';
      const packed = [];
      for (const c of sub) {
        if (cur && cur.length + 1 + c.length > limit) {
          packed.push(cur); cur = c;
        } else {
          cur = cur ? `${cur} ${c}` : c;
        }
      }
      if (cur) packed.push(cur);
      for (let k = 0; k < packed.length; k++) {
        const last = k === packed.length - 1;
        paraUnits.push({ text: packed[k], hook: last && isHook, endSentence: last });
      }
    }

    // Pack multiple short sentences per paragraph up to `limit` (~230 chars) into one ONNX pass.
    // This cuts 12-layer BERT + HiFi-GAN weight scans by ~3.5x while mid-chunk '.'/'?'/'!' frame
    // durations preserve snappy Movie Review / TikTok Hype rhythm.
    let cur = '';
    let curHook = false;
    for (let u = 0; u < paraUnits.length; u++) {
      const item = paraUnits[u];
      if (cur && cur.length + 1 + item.text.length > limit) {
        plan.push({ text: cur, gapAfterSec: curHook ? cfg.gapHook : cfg.gapNormal });
        cur = item.text;
        curHook = item.hook;
      } else {
        cur = cur ? `${cur} ${item.text}` : item.text;
        curHook = item.hook;
      }
    }
    if (cur) {
      const endGap = pIdx < paras.length - 1 ? Math.max(cfg.gapPara, curHook ? cfg.gapHook : 0) : 0;
      plan.push({ text: cur, gapAfterSec: endGap });
    }
  }
  return plan;
}

// ---------- 6. Runtime state: ORT (WASM-only), phonemizer, frontend tables, 1 active voice session ----------
let ortPromise = null;
let phonemizerPromise = null;
let frontendPromise = null;
let activeVoice = null;
let activeSessionPromise = null;

async function getOrt() {
  if (!ortPromise) {
    ortPromise = import(ORT_CDN).then(mod => {
      const ort = mod.default || mod;
      ort.env.wasm.wasmPaths = ORT_WASM_DIR;
      // Enable multi-threaded SIMD (up to 6 threads) whenever Cross-Origin-Isolation is active (via sw.js).
      const isolated = typeof self !== 'undefined' && self.crossOriginIsolated === true;
      const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
      ort.env.wasm.numThreads = isolated ? Math.min(6, Math.max(2, cores)) : 1;
      ort.env.wasm.simd = true;
      ort.env.wasm.proxy = false;
      return ort;
    });
  }
  return ortPromise;
}

const enWordCache = new Map();

async function getEnPhonemizer() {
  if (!phonemizerPromise) {
    phonemizerPromise = import(PHONEMIZER_CDN).then(m => m.phonemize).catch(() => null);
  }
  return phonemizerPromise;
}

async function enToTokens(text) {
  if (!/[A-Za-z]/.test(text)) return text;
  const enG2p = await getEnPhonemizer();
  if (!enG2p) return text;
  const re = /[A-Za-z][A-Za-z'\-. ]*[A-Za-z]|[A-Za-z]/g;
  let out = '', last = 0, m;
  while ((m = re.exec(text)) !== null) {
    out += text.slice(last, m.index);
    const phrase = m[0];
    const key = phrase.toLowerCase();
    if (enWordCache.has(key)) {
      out += enWordCache.get(key);
    } else {
      try {
        const res = await enG2p(phrase, 'en-us');
        const ps = (Array.isArray(res) ? res.join(' ') : String(res || '')).replace(/\u0329/g, '').trim() || phrase;
        if (enWordCache.size < 1000) enWordCache.set(key, ps);
        out += ps;
      } catch {
        out += phrase;
      }
    }
    last = m.index + phrase.length;
  }
  out += text.slice(last);
  return out.replace(/  +/g, ' ').trim();
}

async function getFrontendTables() {
  if (!frontendPromise) {
    frontendPromise = (async () => {
      const [lexTxt, minedTxt] = await Promise.all([
        fetchCachedText(`${HF_BASE}/frontend/lexicon_exceptions.tsv`),
        fetchCachedText(`${HF_BASE}/frontend/mined_rules.tsv`),
      ]);
      const lex = {};
      for (const line of lexTxt.split(/\r?\n/)) {
        if (!line || line.startsWith('#')) continue;
        const [rawK, v] = line.split('\t');
        if (rawK && v !== undefined) {
          const k = normalizeBurmese(rawK).replace(/ော်|ေါ်/g, '\ue001');
          lex[k] = v;
        }
      }
      const lexKeys = Object.keys(lex).sort((a, b) => b.length - a.length);
      const minedV = new Set(), minedS = new Set();
      for (const line of minedTxt.split(/\r?\n/)) {
        if (!line || line.startsWith('#')) continue;
        const [kind, ctx, syl] = line.split('\t');
        if (kind && ctx && syl) (kind === 'voicing' ? minedV : minedS).add(`${ctx}\t${syl}`);
      }
      return { lex, lexKeys, minedV, minedS };
    })();
  }
  return frontendPromise;
}

async function getVoiceSession(voice, onProgress) {
  if (activeVoice === voice && activeSessionPromise) return activeSessionPromise;

  // Release any previous voice's WASM sessions before loading a new 190 MB voice
  if (activeSessionPromise) {
    try {
      const prev = await activeSessionPromise;
      await prev.encoder.release?.();
      await prev.decoder.release?.();
    } catch {}
    activeSessionPromise = null;
    activeVoice = null;
  }

  activeVoice = voice;
  activeSessionPromise = (async () => {
    const ort = await getOrt();
    const base = `${HF_BASE}/onnx/${encodeURIComponent(voice)}`;
    onProgress?.({ phase: 'download', file: 'voice.json', loaded: 0, total: 0 });
    const [metaTxt] = await Promise.all([
      fetchCachedText(`${base}/voice.json`),
      getFrontendTables(),
    ]);
    const metadata = JSON.parse(metaTxt);
    const opts = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };

    // Sequential load & immediate JS buffer release cuts peak memory by >50%
    let encBytes = await fetchCached(`${base}/encoder.onnx`, (loaded, total) => {
      onProgress?.({ phase: 'download', file: 'encoder.onnx', loaded, total });
    });
    onProgress?.({ phase: 'init', file: 'encoder.onnx' });
    const encoder = await ort.InferenceSession.create(encBytes, opts);
    encBytes = null;

    let decBytes = await fetchCached(`${base}/decoder.onnx`, (loaded, total) => {
      onProgress?.({ phase: 'download', file: 'decoder.onnx', loaded, total });
    });
    onProgress?.({ phase: 'init', file: 'decoder.onnx' });
    const decoder = await ort.InferenceSession.create(decBytes, opts);
    decBytes = null;

    return { ort, metadata, encoder, decoder };
  })().catch(err => {
    activeSessionPromise = null;
    activeVoice = null;
    throw err;
  });

  return activeSessionPromise;
}

function repeatAxis2(ort, tensor, durs, totalDur) {
  const [B, C, L] = tensor.dims;
  const src = tensor.data;
  const dst = new Float32Array(B * C * totalDur);
  for (let c = 0; c < C; c++) {
    const srcOff = c * L;
    let dstOff = c * totalDur;
    for (let t = 0; t < L; t++) {
      const v = src[srcOff + t];
      const rep = durs[t];
      for (let k = 0; k < rep; k++) dst[dstOff++] = v;
    }
  }
  return new ort.Tensor('float32', dst, [B, C, totalDur]);
}

export async function preloadNaraVoice(voice, onProgress) {
  await getVoiceSession(voice, onProgress);
}

export async function synthesizeNaraPiecePcm16(piece, voice, onProgress, mode = 'review', speed = 1) {
  const modeCfg = getNaraMode(mode);
  const speedInv = 1 / Math.max(0.7, Math.min(1.5, Number(speed) || 1));
  const [{ ort, metadata, encoder, decoder }, { lex, lexKeys, minedV, minedS }] = await Promise.all([
    getVoiceSession(voice, onProgress),
    getFrontendTables(),
  ]);

  const prepared = await enToTokens(replaceNames(piece));
  const chars = g2pBurmese(prepared, lex, lexKeys, minedV, minedS, modeCfg.minSpaceSyls);
  const tokens = [];
  for (const ch of chars) {
    if (ch in metadata.vocab) tokens.push(metadata.vocab[ch]);
  }
  if (!tokens.length) return null;
  if (tokens.length > 508) tokens.length = 508;

  let bestIdx = 0, bestDiff = Infinity;
  for (let i = 0; i < metadata.centers.length; i++) {
    const d = Math.abs(metadata.centers[i] - tokens.length);
    if (d < bestDiff) { bestDiff = d; bestIdx = i; }
  }
  const baseStyle = metadata.styles[bestIdx];
  const expressiveStyle = metadata.styles[0]; // short-utterance conversational prosody bin
  const styleArr = new Float32Array(baseStyle.length);
  for (let i = 0; i < baseStyle.length; i++) {
    if (i < 128) {
      // Preserve exact acoustic speaker timbre (first 128 dims)
      styleArr[i] = baseStyle[i];
    } else {
      // Blend prosodic half (dims 128..255) toward expressive conversational contour
      const b = modeCfg.expressiveBlend;
      styleArr[i] = ((1 - b) * baseStyle[i] + b * expressiveStyle[i]) * modeCfg.prosodyGain;
    }
  }
  const styleTensor = new ort.Tensor('float32', styleArr, [1, styleArr.length]);
  const tokIds = new BigInt64Array(tokens.length + 2);
  tokIds[0] = 0n;
  for (let i = 0; i < tokens.length; i++) tokIds[i + 1] = BigInt(tokens[i]);
  tokIds[tokens.length + 1] = 0n;
  const tokTensor = new ort.Tensor('int64', tokIds, [1, tokIds.length]);

  let encOut = null, repProsody = null, repText = null, decOut = null;
  try {
    encOut = await encoder.run({ tokens: tokTensor, style: styleTensor });
    const durData = encOut.durations.data;
    const durs = new Array(durData.length);
    let totalDur = 0, accExact = 0, accInt = 0;
    for (let i = 0; i < durData.length; i++) {
      const raw = Number(durData[i]);
      if (raw < 1) throw new Error('Invalid predicted duration');
      const tid = Number(tokIds[i]);
      const isMidPunct = i > 1 && i < durData.length - 3;
      if (isMidPunct && tid === 4) {
        // Mid-chunk '.' between packed sentences: exact crisp narrative beat
        const d = Math.max(2, Math.round(modeCfg.midDotFrames * speedInv));
        accExact += d; accInt += d; durs[i] = d; totalDur += d;
        continue;
      }
      if (isMidPunct && (tid === 5 || tid === 6)) {
        // Mid-chunk '?' or '!' between packed sentences: dramatic hook beat
        const d = Math.max(3, Math.round(modeCfg.midHookFrames * speedInv));
        accExact += d; accInt += d; durs[i] = d; totalDur += d;
        continue;
      }
      let scale = modeCfg.speechDur * speedInv;
      if (tid === 3) scale = modeCfg.commaDur * speedInv;
      else if (tid === 4 || tid === 5 || tid === 6 || tid === 0) scale = modeCfg.endDur * speedInv;
      accExact += raw * scale;
      let d = Math.round(accExact - accInt);
      if (d < 1) d = 1;
      accInt += d;
      durs[i] = d;
      totalDur += d;
    }
    if (totalDur < 1 || totalDur > 20000) throw new Error('Invalid total predicted duration');

    repProsody = repeatAxis2(ort, encOut.prosody, durs, totalDur);
    repText = repeatAxis2(ort, encOut.text, durs, totalDur);
    encOut.durations.dispose?.();
    encOut.prosody.dispose?.();
    encOut.text.dispose?.();
    encOut = null;

    decOut = await decoder.run({
      prosody: repProsody,
      text: repText,
      style: styleTensor,
    });
    const firstKey = Object.keys(decOut)[0];
    const samples = decOut[firstKey].data;
    const pcm16 = new Int16Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      const v = samples[i];
      const clamped = v > 1 ? 1 : v < -1 ? -1 : v;
      pcm16[i] = Math.round(clamped * 32767);
    }
    return pcm16;
  } finally {
    tokTensor.dispose?.();
    styleTensor.dispose?.();
    if (encOut) {
      encOut.durations?.dispose?.();
      encOut.prosody?.dispose?.();
      encOut.text?.dispose?.();
    }
    repProsody?.dispose?.();
    repText?.dispose?.();
    if (decOut) {
      for (const k of Object.keys(decOut)) decOut[k]?.dispose?.();
    }
  }
}

// ---------- 7. Dedicated Web Worker entrypoint ----------
const IS_WORKER = typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope;
if (IS_WORKER) {
  let workerQueue = Promise.resolve();
  self.onmessage = (e) => {
    const msg = e.data || {};
    if (msg.type === 'preload') {
      workerQueue = workerQueue.then(() => preloadNaraVoice(msg.voice || 'ko-banyar')).catch(() => {});
      return;
    }
    if (msg.type !== 'synthesize') return;
    const { id, text, voice, mode = 'review', speed = 1 } = msg;
    workerQueue = workerQueue.then(async () => {
      try {
        await preloadNaraVoice(voice, info => {
          self.postMessage({ type: 'progress', id, info });
        });
        const ort = await getOrt();
        const threads = ort.env.wasm.numThreads || 1;
        // Verbalize numbers & prepare movie script phrasing BEFORE chunking
        const scripted = prepareMovieScriptText(verbalizeNumbers(text), mode);
        const plan = splitNaraSpeechPlan(scripted, mode);
        const totalChars = Math.max(1, plan.reduce((n, p) => n + p.text.length, 0));
        self.postMessage({ type: 'started', id, totalParts: plan.length, totalChars, threads });

        const speedInv = 1 / Math.max(0.7, Math.min(1.5, Number(speed) || 1));
        for (let i = 0; i < plan.length; i++) {
          const item = plan[i];
          const pcm16 = await synthesizeNaraPiecePcm16(item.text, voice, null, mode, speed);
          const buf = pcm16 ? pcm16.buffer : new ArrayBuffer(0);
          self.postMessage(
            {
              type: 'chunk',
              id,
              partNo: i + 1,
              totalParts: plan.length,
              chars: item.text.length,
              gapAfterSec: item.gapAfterSec * speedInv,
              pcmBuffer: buf,
            },
            buf.byteLength ? [buf] : []
          );
        }
        self.postMessage({ type: 'done', id });
      } catch (err) {
        self.postMessage({ type: 'error', id, message: err?.message || String(err) });
      }
    });
  };
}
