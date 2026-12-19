// One optimize.wasm search in a worker thread (see optimize.js).
import { parentPort, workerData } from 'node:worker_threads';
import { runWasi } from './wasi.js';
const { module, args, input } = workerData;
parentPort.postMessage(runWasi(module, args, { '/in.txt': input }));
