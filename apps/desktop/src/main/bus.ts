import { EventEmitter } from 'node:events';

/** In-process events between Todi's main-process modules. */
export const bus = new EventEmitter();
