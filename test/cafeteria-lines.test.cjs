'use strict';

/**
 * Every character has break-room lines of their own (owner, 2026-09-27: "add
 * some for everyone"), Darryl, Erin, Nick and Sadiq included.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const src = fs.readFileSync(path.resolve(__dirname, '..', 'src/renderer/src/scene/office/cafeteriaLines.ts'), 'utf8');
const castSrc = fs.readFileSync(path.resolve(__dirname, '..', 'src/renderer/src/scene/office/cast.ts'), 'utf8');
const cast = [...new Set([...castSrc.matchAll(/name: '([a-z]+)'/g)].map((m) => m[1]))];
const { createIdleLines, createBanter } = loadTs('src/renderer/src/scene/office/cafeteriaLines.ts');

test('every character has at least four lines of their own', () => {
  assert.match(src, /const BY_CHARACTER: Record<OfficeCharacterName, readonly string\[\]> = \{/, 'a full record: a new character fails to compile without lines');
  const block = src.slice(src.indexOf('const BY_CHARACTER'), src.indexOf('};', src.indexOf('const BY_CHARACTER')));
  for (const c of cast) {
    const m = new RegExp(`\\n  ${c}:\\s*\\[(.*)\\],`).exec(block);
    assert.ok(m, `${c} has lines`);
    const lines = [...m[1].matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g)];
    assert.ok(lines.length >= 4, `${c} has ${lines.length} lines`);
  }
});

test('the new characters speak in their own voice, briefly and without dashes', () => {
  for (const c of ['darryl', 'erin', 'nick', 'sadiq', 'pete', 'gabe']) {
    const seen = new Set();
    const own = createIdleLines(() => 0);
    for (let i = 0; i < 20; i++) seen.add(own(c));
    for (const line of seen) {
      assert.ok(line.length <= 44, `${c}: "${line}" fits the bubble`);
      assert.doesNotMatch(line, /[–—]| - /, `${c}: "${line}"`);
    }
    assert.ok(createBanter(() => 0)(c, ['jim']).beats.length >= 2, `${c} opens with a bit of their own`);
  }
});

/**
 * The studio uses only these Office lines (owner, 2026-10-01: "dont show made
 * up lines. use everything from the office"), dealt like a deck so nothing
 * repeats until its pool runs out, and conversations from the exchanges.
 */
test('studio idle lines come from this file and never repeat before their pool runs out', () => {
  // Always the shared pool (random never under 0.6): every break-room line once, then again.
  const shared = createIdleLines(() => 0.99);
  const first = [];
  for (let i = 0; i < 23; i++) first.push(shared('pam'));
  assert.equal(new Set(first).size, 23, 'all 23 break-room lines before any repeat');
  // Always their own (random 0): each of Dwight's lines once before any repeat.
  const own = createIdleLines(() => 0);
  const d = [];
  for (let i = 0; i < 7; i++) d.push(own('dwight'));
  assert.equal(new Set(d).size, 7);
  for (const line of [...first, ...d]) assert.ok(src.includes(line.replace(/'/g, "\\'")) || src.includes(line), `"${line}" is one of the file's lines`);
});

test('studio conversations are the full set of Office exchanges', () => {
  let seed = 11;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const twss = src.slice(src.indexOf('const TWSS_EXCHANGES'), src.indexOf('const PAIR_POOL'));
  const next = createBanter(random);
  const seen = new Set();
  let twssSeen = 0;
  // Everyone takes a turn opening, with the rest of the office free to reply.
  for (let i = 0; i < 600; i++) {
    const opener = cast[i % cast.length];
    const ex = next(opener, cast.filter((c) => c !== opener)).beats;
    assert.ok(ex.length >= 2, 'at least a line and a reply');
    seen.add(ex.join(' / '));
    if (twss.includes(`['${ex[0]}', '${ex[1]}'`)) twssSeen++;
  }
  const pool = (src.slice(src.indexOf('const EXCHANGES'), src.indexOf('// Everything a pair can draw from')).match(/^  (?:bit\()?\['/gm) || []).length;
  assert.ok(pool >= 100, `${pool} exchanges in the file`);
  assert.ok(seen.size >= pool, `${seen.size} of ${pool} exchanges played`);
  assert.ok(twssSeen > 0, 'the that\'s what she said bits are in');
  // A signature opener plays once at most for the same person.
  const keyed = createBanter(() => 0);
  assert.deepEqual([...keyed('stanley', ['jim']).beats], ['is it Pretzel Day?', 'no, Stanley.', '...did I stutter?']);
  assert.notDeepEqual([...keyed('stanley', ['jim']).beats], ['is it Pretzel Day?', 'no, Stanley.', '...did I stutter?']);
});

/**
 * Each side of an exchange is said by someone who said it on the show
 * (owner, 2026-10-03: Pam was saying "that's what she said", and Pam never
 * did). "that's what she said" is Michael's alone.
 */
test('only Michael says that\'s what she said in a conversation', () => {
  const others = cast.filter((c) => c !== 'michael');
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const next = createBanter(random);
  let michaelSaid = 0;
  for (let i = 0; i < 2000; i++) {
    const opener = cast[i % cast.length];
    const partners = i % 3 ? others.filter((c) => c !== opener) : cast.filter((c) => c !== opener);
    const pick = next(opener, partners);
    if (!pick) continue;
    const partner = partners[pick.partner];
    assert.ok(partner, 'the partner is one of those offered');
    pick.beats.forEach((beat, j) => {
      const who = j % 2 ? partner : opener;
      if (/that.s what she said/i.test(beat.replace(/^\*[^*]+\*\s*/, '')) && !/^(you|why|nobody)/.test(beat)) {
        assert.equal(who, 'michael', `${who} said "${beat}" in ${JSON.stringify(pick.beats)}`);
        michaelSaid++;
      }
    });
  }
  assert.ok(michaelSaid > 0, 'Michael still says it');
});

test('signature lines go to their owner, whoever else is idle', () => {
  // A varying random: a constant one deals the same order each time, so some bits never come up.
  let seed = 13;
  const next = createBanter(() => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646);
  const lines = new Map();
  for (let i = 0; i < 6000; i++) {
    const opener = cast[i % cast.length];
    const partners = cast.filter((c) => c !== opener);
    const pick = next(opener, partners);
    if (!pick) continue;
    pick.beats.forEach((beat, j) => lines.set(beat, (lines.get(beat) || new Set()).add(j % 2 ? partners[pick.partner] : opener)));
  }
  const only = (beat, who) => assert.deepEqual([...(lines.get(beat) || [])], [who], `"${beat}"`);
  only('I went to Cornell.', 'andy');
  only('Phyllis Vance.', 'phyllis');
  only('why few word when lot word?', 'kevin');
  only('victory. and beets.', 'dwight');
});

test('nobody can be paired when no partner fits, and Michael never warns about himself', () => {
  assert.equal(createBanter(() => 0.5)('pam', []), null);
  const shared = createIdleLines(() => 0.99);
  for (let i = 0; i < 60; i++) assert.doesNotMatch(shared('michael'), /michael/i);
});

/**
 * More of the show's small talk (owner, 2026-10-03: "lot of short small talk
 * that was funny"), from each character's running jokes, each line said by
 * someone who would say it.
 */
test('the running gags are in, short, and nobody says a line about themselves', () => {
  // Value: protects=the new exchanges play, fit the bubble, and never put a name in its own mouth; fails_when=the block is dropped from the pool, a beat is too long or has a dash, or Michael says "Michael's in the warehouse"; why_new=104 new exchanges and the not list; seam=none
  const block = src.slice(src.indexOf('const RUNNING_GAGS'), src.indexOf('// Everything a pair can draw from'));
  assert.ok((block.match(/^  (?:bit\()?\['/gm) || []).length >= 100, 'at least 100 running gags');
  assert.match(src, /\[\.\.\.EXCHANGES, \.\.\.RUNNING_GAGS, \.\.\.TWSS_EXCHANGES\]/);
  for (const m of block.matchAll(/'((?:[^'\\]|\\.)*)'/g)) {
    if (cast.includes(m[1])) continue;
    assert.ok(m[1].length <= 44, `"${m[1]}" fits the bubble`);
    assert.doesNotMatch(m[1], /[–—]| - /, m[1]);
  }
  let seed = 3;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const next = createBanter(random);
  // Saying your own name on purpose: an introduction, or the joke itself.
  const own = new Set(['Meredith.', 'hi. Nick. from IT.', '...Nick.', 'it’s Nick.', 'Phyllis Vance.', 'Creed isn’t my real name.', 'three-hole-punch Jim returns.', 'what Jim?', 'Dunder Mifflin, this is Pam.']);
  const gags = new Set();
  for (let i = 0; i < 20000; i++) {
    const opener = cast[i % cast.length];
    const partners = cast.filter((c) => c !== opener);
    const pick = next(opener, partners);
    if (!pick) continue;
    if (block.includes(pick.beats[0].replace(/'/g, "\\'"))) gags.add(pick.beats[0]);
    pick.beats.forEach((beat, j) => {
      const who = j % 2 ? partners[pick.partner] : opener;
      const name = who[0].toUpperCase() + who.slice(1);
      if (!own.has(beat)) assert.doesNotMatch(beat, new RegExp(`\\b${name}\\b`), `${who} says "${beat}"`);
    });
    if (pick.beats[0] === 'Michael’s in the warehouse.') assert.ok(opener !== 'michael' && partners[pick.partner] === 'darryl');
  }
  assert.ok(gags.size >= 95, `${gags.size} running gags played`);
});

/**
 * Pete, the Research member, joins the idle talk (owner, 2026-10-13: "find
 * original the office fun conversations ... to make him part of idle time
 * fun"), in lines from his season 9 story, never his Research job (D1).
 */
test('Pete speaks from his season 9 story, never by name, and Plop is Andy\'s word for him', () => {
  // Value: protects=Pete's lines are show lines, no line says Pete (renamable), only Andy calls him Plop; fails_when=a research line returns, a beat names Pete, or a Plop bit loses its pins; why_new=no Pete line test existed; seam=none; no_claim=none beyond protects
  const own = createIdleLines(() => 0);
  const solo = new Set();
  for (let i = 0; i < 12; i++) solo.add(own('pete'));
  assert.equal(solo.size, 6, 'six lines of his own');
  for (const line of solo) {
    assert.doesNotMatch(line, /look that up|source|sites|internet/i, `"${line}" is from the show, not his Research job`);
    assert.doesNotMatch(line, /\bPete\b/, `"${line}"`);
  }
  let seed = 5;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const next = createBanter(random);
  const peteSaw = new Set();
  for (let i = 0; i < 20000; i++) {
    const opener = cast[i % cast.length];
    const partners = cast.filter((c) => c !== opener);
    const pick = next(opener, partners);
    if (!pick) continue;
    const partner = partners[pick.partner];
    pick.beats.forEach((beat, j) => {
      const who = j % 2 ? partner : opener;
      assert.doesNotMatch(beat, /\bPete\b/, `${who} says "${beat}"`);
      if (/\bPlop\b/.test(beat)) assert.ok(who === 'pete' || (who === 'andy' && (j % 2 ? opener : partner) === 'pete'), `${who} says "${beat}" in ${JSON.stringify(pick.beats)}`);
      if (/Die Hard|Poor Richard/.test(beat)) assert.deepEqual([opener, partner].sort(), ['erin', 'pete'], `"${beat}"`);
    });
    if (opener === 'pete' || partner === 'pete') peteSaw.add(opener === 'pete' ? partner : opener);
  }
  for (const c of ['andy', 'erin', 'jim', 'kelly', 'stanley', 'dwight', 'creed', 'oscar', 'kevin', 'toby', 'phyllis']) assert.ok(peteSaw.has(c), `Pete trades planes with ${c}`);
});

/**
 * Gabe is mocked as the skeleton and the mantis (owner, 2027-01-01), always by
 * someone else, and nobody says his name, so a renamed Gabe still reads right.
 */
test('Gabe trades planes with the office, and the skeleton and mantis jokes are on him', () => {
  let seed = 9;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const next = createBanter(random);
  const met = new Set();
  const jokes = new Set();
  for (let i = 0; i < 20000; i++) {
    const opener = cast[i % cast.length];
    const partners = cast.filter((c) => c !== opener);
    const pick = next(opener, partners);
    if (!pick) continue;
    const pair = [opener, partners[pick.partner]];
    pick.beats.forEach((beat) => assert.doesNotMatch(beat, /\bGabe\b/, `"${beat}"`));
    if (pair.includes('gabe')) met.add(pair.find((c) => c !== 'gabe'));
    if (!/skeleton|mantis/.test(pick.beats.join(' '))) continue;
    jokes.add(pick.beats[0]);
    pick.beats.forEach((beat, j) => {
      if (/skeleton by the copier/.test(pick.beats[0])) assert.ok(!pair.includes('gabe'), 'said behind his back');
      else if (/skeleton|mantis/.test(beat) && !/in my chair/.test(beat)) assert.notEqual(pair[j % 2], 'gabe', `he says "${beat}" about himself`);
    });
  }
  assert.ok(jokes.size >= 7, `${jokes.size} skeleton and mantis bits played`);
  for (const c of ['michael', 'dwight', 'andy', 'kelly', 'jim', 'kevin', 'stanley', 'creed', 'phyllis', 'meredith', 'erin', 'toby']) assert.ok(met.has(c), `he trades planes with ${c}`);
  assert.deepEqual([...createBanter(() => 0)('gabe', ['jim']).beats], ['hi. I’m from corporate.', 'we know.', '...I have a memo.'], 'his signature opener');
});

/**
 * Michael trades planes from his office (owner, 2027-01-01: "let Michael
 * join"). He sits in no pod, so none of his lines had ever played there.
 */
test('Michael joins the chats while he is free, and with Toby only in the bits written for both', () => {
  const { bossFree } = loadTs('src/renderer/src/shell/closingFloor.ts');
  const m = { id: 'god', status: 'idle', action: 'running the floor' };
  const none = new Set();
  assert.equal(bossFree(m, none, 'clocking in…'), m);
  assert.equal(bossFree({ ...m, status: 'working' }, none, 'clocking in…'), null, 'at work');
  assert.equal(bossFree({ ...m, action: 'clocking in…' }, none, 'clocking in…'), null, 'not in yet');
  assert.equal(bossFree(m, new Set(['god']), 'clocking in…'), null, 'gone home');
  assert.equal(bossFree(undefined, none, 'clocking in…'), null, 'an employee may not see him');

  const stage = fs.readFileSync(path.resolve(__dirname, '..', 'src/renderer/src/scene/studio/StudioStage.tsx'), 'utf8');
  const life = fs.readFileSync(path.resolve(__dirname, '..', 'src/renderer/src/scene/studio/life.tsx'), 'utf8');
  assert.match(stage, /const chat = \(\): boolean => \{\n\s+const idle = chatters\(\);/);
  assert.match(stage, /const still = chatters\(\)\.map/, 'a chat with him goes on past the first beat');
  assert.match(life, /const b = toId === god \? 'hub' : s\.get\(toId\)\?\.pod\.grid;/, 'a plane lands at his office');
  assert.match(stage, /\{quote\?\.agentId === god\.id && \(/, 'and its line shows over it');

  let seed = 17;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const next = createBanter(random);
  const withToby = new Set();
  let others = 0;
  for (let i = 0; i < 20000; i++) {
    const opener = ['michael', 'toby', 'pam'][i % 3];
    const partners = ['michael', 'toby', 'pam', 'gabe'].filter((c) => c !== opener);
    const pick = next(opener, partners);
    if (!pick) continue;
    const pair = [opener, partners[pick.partner]];
    assert.ok(pair[1], 'someone answers');
    if (pair.includes('michael') && pair.includes('toby')) withToby.add(pick.beats.join(' / '));
    else if (pair.includes('michael')) others++;
  }
  assert.ok(others > 500, 'he chats with the others');
  const block = src.slice(src.indexOf('const EXCHANGES'), src.indexOf('// Everything a pair can draw from'));
  const written = [...block.matchAll(/^  bit\(\[(.*)\], \{ a: \['(?:michael|toby)'\], b: \['(?:michael|toby)'\] \}\),$/gm)].length;
  assert.ok(written >= 6 && withToby.size === written, `${withToby.size} of the ${written} bits for both, and no small talk`);
  // Only the two of them free: still someone to answer, or nobody speaks.
  const two = createBanter(() => 0);
  for (let i = 0; i < 12; i++) { const p = two('michael', ['toby']); assert.ok(p === null || p.partner === 0); }
});

/**
 * No teammate is left out of idle talk again (owner, 2026-10-13, E1): Pete
 * was silent because the studio filtered him out, and nothing noticed.
 */
test('every cast member is a named side of a bit or has a signature opener, and the studio filters nobody out', () => {
  // Value: protects=each character has idle talk of their own and the studio's chat candidates carry no id filter; fails_when=a new character lands with no bits or an id filter returns on quietPeople; why_new=E1; seam=none; no_claim=pod and compact grid rules (by design, closing-floor and studio-home tests)
  const keyedBlock = src.slice(src.indexOf('const KEYED_EXCHANGES'), src.indexOf('export function createBanter'));
  for (const c of cast) {
    const named = new RegExp(`[ab]: \\[[^\\]]*'${c}'`).test(src);
    const keyed = new RegExp(`\\n  ${c}:\\s*\\[`).test(keyedBlock);
    assert.ok(named || keyed, `${c} has a bit or a signature opener`);
  }
  const stage = fs.readFileSync(path.resolve(__dirname, '..', 'src/renderer/src/scene/studio/StudioStage.tsx'), 'utf8');
  assert.match(stage, /const quietPeople = \(\) => chatCandidates\(live\.current\.pods, live\.current\.gone, ACTIVE, ACTION_CLOCKING_IN\);/, 'the studio chat candidates, with nothing chained on');
});

/**
 * Pete's first day welcome draws only Pete's bits, and never disturbs the
 * deck the rest of the office plays from (owner, 2026-10-13, E3).
 */
test('a welcome draw is always one of Pete\'s bits and leaves the deck as it was', () => {
  // Value: protects=a must draw names Pete as a side, skips others' signature openers, is null when none fits, and leaves the normal deck order; fails_when=it pulls another bit or keyed opener, or reshuffles the deck; why_new=E3; seam=createBanter third argument (the welcome calls it); no_claim=none beyond protects
  const others = cast.filter((c) => c !== 'pete');
  // A varying random, so every opener slot comes up, not one fixed index.
  let wseed = 11;
  const welcome = createBanter(() => ((wseed = (wseed * 16807) % 2147483647) - 1) / 2147483646);
  const openers = new Set();
  for (let i = 0; i < 200; i++) {
    const own = welcome('pete', others, 'pete');
    assert.ok(own, 'Pete has bits to open with');
    assert.ok(/Plop|New Jim|Die Hard|nickname|junior|about Erin/.test(own.beats[0]), JSON.stringify(own.beats));
    openers.add(own.beats[0]);
  }
  assert.ok(openers.size >= 3, `several of Pete's bits came up (${openers.size})`);
  assert.deepEqual([...createBanter(() => 0.5)('stanley', ['pete'], 'pete').beats], ['you’re a junior Jim.', 'is that bad?', 'one Jim was plenty.'], 'Stanley\'s Pretzel Day opener is not a welcome');
  assert.equal(createBanter(() => 0.5)('michael', ['pete'], 'pete'), null, 'Michael and Pete never shared the show');
  assert.equal(createBanter(() => 0.5)('andy', ['jim'], 'pete'), null, 'no Pete, no welcome');
  // The same constant random never reorders the deck, so any difference in the
  // normal draws comes from the welcome draws in between.
  const plain = createBanter(() => 0.99);
  const mixed = createBanter(() => 0.99);
  for (let i = 0; i < 300; i++) {
    const opener = cast[i % cast.length];
    const partners = cast.filter((c) => c !== opener);
    mixed('pete', others, 'pete');
    mixed('kelly', ['pete'], 'pete');
    assert.deepEqual(mixed(opener, partners), plain(opener, partners), `draw ${i}`);
  }
});

test('Michael throws jabs at Toby: short, no dashes, no names, none repeated early', () => {
  // Value: protects=the owner's ask for more of Michael's dislike of Toby on the same paper planes, in lines that fit the bubble and survive a rename; fails_when=a jab is too long, has a dash or names Michael or Toby, the pool shrinks, or the deck repeats a jab before using them all; why_new=owner 2026-12-16; seam=none
  const { MICHAEL_AT_TOBY, createJabs } = loadTs('src/renderer/src/scene/office/cafeteriaLines.ts');
  assert.ok(MICHAEL_AT_TOBY.length >= 20, `${MICHAEL_AT_TOBY.length} jabs`);
  for (const line of MICHAEL_AT_TOBY) {
    assert.ok(line.length <= 44, `"${line}" fits the bubble`);
    assert.doesNotMatch(line, /[–—]| - /, line);
    assert.doesNotMatch(line, /michael|toby/i, `"${line}" names nobody`);
  }
  const next = createJabs(() => 0.42);
  const first = new Set(MICHAEL_AT_TOBY.map(() => next()));
  assert.equal(first.size, MICHAEL_AT_TOBY.length, 'every jab once before any repeats');
});

test('the floor throws a jab from Michael\'s office to Toby only while both are idle', () => {
  // Value: protects=Michael, who has no pod, can throw a banter plane from his office, and only at a quiet Toby while Michael himself is idle and in; fails_when=throwNote stops starting Michael's planes at his office, the jab ignores Michael's state or targets anyone but Toby, or the timer stops trying it; why_new=owner 2026-12-16; seam=StudioStage and life render inside the app only, so their wiring is read as source
  const stage = fs.readFileSync(path.resolve(__dirname, '..', 'src/renderer/src/scene/studio/StudioStage.tsx'), 'utf8');
  const life = fs.readFileSync(path.resolve(__dirname, '..', 'src/renderer/src/scene/studio/life.tsx'), 'utf8');
  assert.match(life, /const a = fromId === god \? 'hub' : s\.get\(fromId\)\?\.pod\.grid;/);
  assert.match(stage, /const jab = \(\): boolean => \{\n\s+const m = bossFree\(live\.current\.god, live\.current\.gone, ACTION_CLOCKING_IN\);\n\s+if \(!m\) return false;/);
  assert.match(stage, /const toby = quietPeople\(\)\.find\(\(a\) => a\.character === 'toby'\);/);
  assert.match(stage, /show\(\{ agentId: toby\.id, text, from: \{ name: m\.name/);
  assert.match(stage, /if \(welcomeChat\(\)\) return;\n\s+if \(Math\.random\(\) < 0\.3 && jab\(\)\) return;\n\s+if \(Math\.random\(\) < 0\.55 && chat\(\)\) return;/);
  assert.match(stage, /closing\?\.out \?\? NOBODY, god\);/, 'the stage hands Michael to the timer');
});
