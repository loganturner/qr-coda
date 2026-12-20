// Node only: run a card's loader and player in a vm with stubbed browser APIs and return every AudioBuffer it renders on load.
// Used by cli.mjs for the SPEC 3.3 PCM check. The page's own code runs, so only use it on cards you mean to test.
import vm from 'node:vm';
import { LOADER } from '../ref/loader.js';

export function makeRunner(playerLength) {
  return digits => {
    const bufs = [];
    class AudioBuffer { constructor(o) { this.a = new Float32Array(o.length); bufs.push(this.a); this.duration = o.length / 44100; } getChannelData() { return this.a; } }
    const stub = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : stub(), apply: () => stub(), construct: () => stub(), set: () => true });
    const ctx = { N: { innerText: digits, innerHTML: '', append() {} }, document: stub(), navigator: stub(), AudioBuffer, AudioContext: stub(), Audio: stub(),
      URL: stub(), Blob: stub(), MediaMetadata: stub(), setTimeout: f => f() };
    vm.createContext(ctx);
    vm.runInContext(LOADER(playerLength), ctx, { timeout: 120000 });
    return bufs;   // every buffer the page created on load, with no input
  };
}
