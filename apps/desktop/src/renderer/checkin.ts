import { mountCheckin } from './checkin-view';
import type { TodiApi } from '../preload/api';

declare global {
  interface Window { todi: TodiApi }
}

mountCheckin(document, window.todi, new Date());
