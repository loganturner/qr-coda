// Stage: music source -> MIDI file at midi/<id>.mid (committed). Owned by the toolkit; the deck pipeline in
// print/pipeline imports it.
//
// card.score.source:
//   "mutopia"  path: Mutopia .ly under ftp/ (CC0/PD scores). Compiled with LilyPond inside bubblewrap,
//              since LilyPond 2.23.12+ has no safe mode and .ly files can run Scheme code.
//   "midi"     file: a MIDI file path relative to the deck folder, used as is.
// Options: unfold (play repeats as written), bpm (quarter-note tempo, for sources without a metronome mark).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as mutopia from './lib/mutopia.js';
import * as midi from './lib/midi.js';
import { isGap, provenance } from '../../print/pipeline/lib/deck.js';
import { here } from './lib/paths.js';

export default {
  name: 'score', scope: 'card', version: 1, code: here('score.js', 'lib/midi.js', 'lib/mutopia.js'), keys: ['score'],
  describe: 'Music source to MIDI (midi/<id>.mid)',
  gaps(card) {
    const s = card.score || {}, g = [];
    if (isGap(s.source)) g.push({ field: 'score.source', ask: 'Where the notes come from: "mutopia" (give score.path) or "midi" (give score.file). Must be public domain or openly licensed.' });
    if (s.source === 'mutopia' && isGap(s.path)) g.push({ field: 'score.path', ask: 'Mutopia .ly path under ftp/, e.g. SatieE/gymnopedie_1/gymnopedie_1.ly. `deck find-score <ComposerDir>` lists candidates with licenses.' });
    if (s.bpm === '?') g.push({ field: 'score.bpm', ask: 'Source has no metronome mark (LilyPond plays 60). Choose a quarter-note tempo typical of good recordings.' });
    if (s.unfold === '?') g.push({ field: 'score.unfold', ask: 'Play repeats as written? true unless the code runs out of room.' });
    return g;
  },
  inputs(card, ctx) { return card.score?.source === 'midi' ? [ctx.p(card.score.file)] : []; },
  outputs(card, ctx) { return [ctx.p('midi', card.id + '.mid')]; },
  async run(card, ctx) {
    const s = card.score, out = ctx.p('midi', card.id + '.mid'); fs.mkdirSync(path.dirname(out), { recursive: true });
    let buf;
    if (s.source === 'midi') buf = fs.readFileSync(ctx.p(s.file));
    else if (s.source === 'mutopia') {
      const { dir, commit } = mutopia.ensure([path.dirname(s.path)], ctx.deck.mutopiaCommit);
      const work = ctx.b('ly', card.id); fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true });
      fs.cpSync(path.join(dir, 'ftp', path.dirname(s.path)), work, { recursive: true });
      for (const f of fs.readdirSync(work).filter(f => /\.i?ly$/.test(f))) {
        try { execFileSync('convert-ly', ['-e', path.join(work, f)], { stdio: 'ignore' }); } catch { /* already current */ }
      }
      const main = path.join(work, path.basename(s.path));
      if (s.unfold) fs.writeFileSync(main, fs.readFileSync(main, 'utf8').replace(/^\\score\s*{/m, '\\score { \\unfoldRepeats'));
      const outDir = path.join(ctx.build, 'mid', card.id);
      fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true });
      const args = ['--ro-bind', '/', '/', '--tmpfs', '/tmp', '--bind', work, work, '--bind', outDir, outDir, '--dev', '/dev', '--proc', '/proc',
        '--unshare-all', '--die-with-parent', '--setenv', 'HOME', '/tmp',
        'lilypond', '-dno-print-pages', '-s', '-I', work, '-o', path.join(outDir, card.id), main];
      try { execFileSync('bwrap', args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: 300000 }); }
      catch (e) { throw new Error(`${card.id}: lilypond failed\n${e.stderr?.toString().slice(-2000)}`); }
      const mids = fs.readdirSync(outDir).filter(f => /\.midi?$/.test(f)).sort();
      if (!mids.length) throw new Error(`${card.id}: no MIDI produced (the score may lack a \\midi block)`);
      buf = fs.readFileSync(path.join(outDir, mids[0]));
      provenance(ctx, card.id, { score: { source: 'mutopia', path: s.path, commit, ...mutopia.header(s.path) } });
    } else throw new Error(`${card.id}: unknown score.source ${s.source}`);
    let m = midi.parse(buf);
    if (typeof s.bpm === 'number') { m = midi.setTempo(m, s.bpm); buf = midi.serialize(m); }
    fs.writeFileSync(out, buf);
    return { notes: midi.noteStarts(m).length, tempos: midi.tempos(m).map(Math.round), offGrid4: +midi.offGrid(m, 4).toFixed(4) };
  },
};
