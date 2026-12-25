/* parser.js — Persian number-word parsing + voice text -> expense list parsing */
'use strict';

const Parser = (() => {
  const UNITS = {
    'صفر': 0, 'یک': 1, 'دو': 2, 'سه': 3, 'چهار': 4, 'پنج': 5, 'شش': 6, 'شیش': 6,
    'هفت': 7, 'هشت': 8, 'نه': 9, 'ده': 10, 'یازده': 11, 'دوازده': 12, 'سیزده': 13,
    'چهارده': 14, 'پانزده': 15, 'شانزده': 16, 'هفده': 17, 'هجده': 18, 'نوزده': 19,
  };
  const TENS = {
    'بیست': 20, 'سی': 30, 'چهل': 40, 'پنجاه': 50, 'شصت': 60, 'هفتاد': 70, 'هشتاد': 80, 'نود': 90,
  };
  const HUNDREDS = {
    'صد': 100, 'یکصد': 100, 'دویست': 200, 'سیصد': 300, 'چهارصد': 400, 'پانصد': 500,
    'ششصد': 600, 'هفتصد': 700, 'هشتصد': 800, 'نهصد': 900,
  };
  const SCALES = {
    'هزار': 1000, 'میلیون': 1000000, 'میلیارد': 1000000000,
  };
  const CONNECTORS = new Set(['و']);
  const TOMAN_WORDS = ['تومان', 'تومن'];

  function normalizeWords(text) {
    return Utils.toEnDigits(text)
      .replace(/[،,]/g, ' ، ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Parses a run of Persian number-word tokens starting at index i.
  // Returns { value, nextIndex } or null if token[i] isn't part of a number.
  function parseNumberWords(tokens, i) {
    let total = 0;
    let current = 0;
    let matchedAny = false;
    let lastScale = null;
    let j = i;

    while (j < tokens.length) {
      const raw = tokens[j].trim();
      const tok = raw;

      // digit token e.g. "4500000" or "4,500,000"
      if (/^\d+([\d,]*)$/.test(raw)) {
        const n = parseInt(raw.replace(/,/g, ''), 10);
        current += n;
        matchedAny = true;
        j += 1;
        continue;
      }

      if (UNITS.hasOwnProperty(tok)) {
        current += UNITS[tok];
        matchedAny = true;
        j += 1;
      } else if (TENS.hasOwnProperty(tok)) {
        current += TENS[tok];
        matchedAny = true;
        j += 1;
      } else if (HUNDREDS.hasOwnProperty(tok)) {
        current += HUNDREDS[tok];
        matchedAny = true;
        j += 1;
      } else if (SCALES.hasOwnProperty(tok)) {
        const scale = SCALES[tok];
        current = (current === 0 ? 1 : current) * scale;
        total += current;
        current = 0;
        lastScale = scale;
        matchedAny = true;
        j += 1;
      } else if (CONNECTORS.has(tok) && matchedAny) {
        // "و" between number words — peek ahead to confirm another number word follows
        const nextTok = tokens[j + 1] ? tokens[j + 1].trim() : '';
        const isNumberAhead = UNITS.hasOwnProperty(nextTok) || TENS.hasOwnProperty(nextTok) ||
          HUNDREDS.hasOwnProperty(nextTok) || SCALES.hasOwnProperty(nextTok) || /^\d+$/.test(nextTok);
        if (isNumberAhead) { j += 1; continue; }
        break;
      } else {
        break;
      }
    }

    if (!matchedAny) return null;
    // Colloquial shorthand: after a "میلیون" (million) figure, a trailing bare
    // hundreds/tens remainder without an explicit "هزار" is commonly meant in
    // thousands — e.g. "چهار میلیون و پانصد" is spoken to mean ۴,۵۰۰,۰۰۰.
    if (lastScale === SCALES['میلیون'] && current > 0 && current < 1000) {
      current *= 1000;
    }
    total += current;
    return { value: total, nextIndex: j };
  }

  function normalizeAmountToToman(value) {
    // Heuristic: spoken amounts under 1000 without "هزار/میلیون" context are usually
    // meant as thousands (e.g. "چهار میلیون و پانصد" => 4,500,000, already scaled).
    return value;
  }

  // Splits a raw voice transcript into "item + amount" expense entries.
  // e.g. "مرغ چهار میلیون و پانصد، برنج هفت میلیون و هفتصد"
  function parseVoiceText(rawText) {
    const text = normalizeWords(rawText);
    // Split into segments by comma / "و بعد" heuristics — but keep internal "و" of numbers intact.
    const segments = text.split(/[،,]|(?:\s{2,})/).map(s => s.trim()).filter(Boolean);

    const results = [];
    for (const segment of segments) {
      let tokens = segment.split(' ').filter(Boolean);
      // remove trailing currency words
      tokens = tokens.filter(t => !TOMAN_WORDS.includes(t));
      if (tokens.length === 0) continue;

      // find the first index where a number-word run starts
      let numStart = -1;
      for (let k = 0; k < tokens.length; k += 1) {
        const t = tokens[k];
        if (UNITS.hasOwnProperty(t) || TENS.hasOwnProperty(t) || HUNDREDS.hasOwnProperty(t) ||
            SCALES.hasOwnProperty(t) || /^\d+$/.test(t)) {
          numStart = k;
          break;
        }
      }

      if (numStart === -1) {
        // no amount found in this segment — skip (can't create a valid expense)
        continue;
      }

      const itemName = tokens.slice(0, numStart).join(' ').trim();
      const parsed = parseNumberWords(tokens, numStart);
      if (!parsed || !itemName) continue;

      results.push({
        title: itemName,
        amount: normalizeAmountToToman(parsed.value),
      });
    }
    return results;
  }

  return { parseNumberWords, parseVoiceText, normalizeWords };
})();
