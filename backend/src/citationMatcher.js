/**
 * Tolerant citation matching for WF08.
 *
 * LLMs frequently alter punctuation, whitespace, diacritics casing or replace
 * omitted passages with "..." while quoting the source.  Verification should
 * accept those harmless differences without accepting fabricated citations.
 */

function normalizeCitationText(value) {
  return String(value || '')
    .normalize('NFC')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .toLocaleLowerCase('vi');
}

function compactCitationText(value) {
  return normalizeCitationText(value)
    .replace(/…|\.{3,}/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

function tokenizeCitationText(value) {
  return normalizeCitationText(value)
    .replace(/[…]/g, ' ')
    .replace(/\.{3,}/g, ' ')
    .replace(/\[\s*(?:\.\.\.|…)\s*\]/g, ' ')
    .match(/[\p{L}\p{N}]+/gu) || [];
}

function splitEllipsisSegments(value) {
  return normalizeCitationText(value)
    .replace(/\[\s*(?:\.\.\.|…)\s*\]/g, ' … ')
    .split(/\s*(?:…|\.{3,})\s*/)
    .map((segment) => segment.trim())
    .filter(Boolean);
}

function normalizedContains(sourceNorm, needleNorm) {
  return Boolean(needleNorm) && sourceNorm.includes(needleNorm);
}

function compactContains(sourceCompact, needleCompact) {
  // Very short fragments (e.g. one digit/letter) should not be accepted by
  // compact matching because punctuation removal makes them meaningless.
  return needleCompact.length >= 3 && sourceCompact.includes(needleCompact);
}

function orderedSegmentMatch(segments, sourceNorm, sourceCompact) {
  let cursorNorm = 0;
  let cursorCompact = 0;
  for (const segment of segments) {
    const segNorm = segment.replace(/\s+/g, ' ').trim();
    const segCompact = compactCitationText(segNorm);
    if (!segNorm) continue;
    if (segCompact.length >= 4) {
      const compIdx = sourceCompact.indexOf(segCompact, cursorCompact);
      if (compIdx < 0) return { ok: false };
      cursorCompact = compIdx + segCompact.length;
      continue;
    }
    const normIdx = sourceNorm.indexOf(segNorm, cursorNorm);
    if (normIdx < 0) return { ok: false };
    cursorNorm = normIdx + segNorm.length;
  }
  return { ok: true };
}

function tokenCoverage(citationTokens, sourceTokens, minCoverage) {
  if (!citationTokens.length || !sourceTokens.length) return false;
  if (citationTokens.length < 4) return false;

  // Build inverted index only for tokens present in the citation.
  const wanted = new Set(citationTokens);
  const positionsByToken = new Map();
  for (let i = 0; i < sourceTokens.length; i += 1) {
    const token = sourceTokens[i];
    if (!wanted.has(token)) continue;
    let list = positionsByToken.get(token);
    if (!list) {
      list = [];
      positionsByToken.set(token, list);
    }
    if (list.length < 400) list.push(i);
  }
  if (!positionsByToken.size) return false;

  const anchors = [];
  const seenAnchors = new Set();
  const candidateAnchorTokens = [
    citationTokens[0],
    citationTokens[citationTokens.length - 1],
    ...citationTokens.slice().sort((a, b) => b.length - a.length).slice(0, 2),
  ];
  for (const token of candidateAnchorTokens) {
    if (!token || seenAnchors.has(token)) continue;
    const positions = positionsByToken.get(token);
    if (!positions || !positions.length) continue;
    seenAnchors.add(token);
    const anchorTokenIndex = citationTokens.indexOf(token);
    anchors.push({ token, positions, anchorTokenIndex });
  }

  const coverageThreshold = citationTokens.length >= 12 ? minCoverage : Math.max(minCoverage, 0.9);
  const windowPad = Math.max(24, Math.ceil(citationTokens.length * 0.6));

  for (const anchor of anchors) {
    for (const pos of anchor.positions) {
      const start = Math.max(0, pos - anchor.anchorTokenIndex - 2);
      const end = Math.min(sourceTokens.length, pos + (citationTokens.length - anchor.anchorTokenIndex) + windowPad);
      let sourceCursor = start;
      let matched = 0;
      for (const token of citationTokens) {
        let found = -1;
        for (let j = sourceCursor; j < end; j += 1) {
          if (sourceTokens[j] === token) {
            found = j;
            break;
          }
        }
        if (found >= 0) {
          matched += 1;
          sourceCursor = found + 1;
        }
      }
      if (matched / citationTokens.length >= coverageThreshold) return true;
    }
  }
  return false;
}

function isCitationFound(citation, source, options = {}) {
  const rawCitation = String(citation || '').trim();
  const rawSource = String(source || '');
  if (!rawCitation || !rawSource.trim()) return false;

  const citationNorm = normalizeCitationText(rawCitation).replace(/\s+/g, ' ').trim();
  const sourceNorm = normalizeCitationText(rawSource).replace(/\s+/g, ' ');
  if (!citationNorm) return false;

  // 1. Exact normalized substring (case/accent-aware whitespace tolerant).
  if (normalizedContains(sourceNorm, citationNorm)) return true;

  // 2. Punctuation / ellipsis / whitespace-insensitive compact comparison.
  const citationCompact = compactCitationText(citationNorm);
  const sourceCompact = compactCitationText(sourceNorm);
  if (citationCompact.length < 4) return false;
  if (compactContains(sourceCompact, citationCompact)) return true;

  // 3. Ordered ellipsis-separated fragments ("...", "…", "[...]").
  const segments = splitEllipsisSegments(rawCitation);
  if (segments.length >= 2) {
    const significantSegments = segments.filter((segment) => compactCitationText(segment).length >= 4);
    if (significantSegments.length >= 2) {
      const result = orderedSegmentMatch(significantSegments, sourceNorm, sourceCompact);
      if (result.ok) return true;
    }
  }

  // 4. Token coverage fallback for long citations with minor paraphrasing /
  // omitted filler words.  Anchored windows keep matching linear-ish.
  const citationTokens = tokenizeCitationText(rawCitation);
  if (citationTokens.length >= 6) {
    const sourceTokens = tokenizeCitationText(rawSource);
    const minCoverage = Number.isFinite(options.minCoverage) ? options.minCoverage : 0.85;
    if (tokenCoverage(citationTokens, sourceTokens, minCoverage)) return true;
  }

  return false;
}

module.exports = {
  normalizeCitationText,
  compactCitationText,
  tokenizeCitationText,
  isCitationFound,
};
