import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import '../i18n';

afterEach(() => cleanup());

// jsdom has no modal <dialog>; this stand-in opens and closes it the way browsers do. Focus
// trapping and focus return are the browser's job and are checked in a real browser instead.
const proto = HTMLDialogElement.prototype as HTMLDialogElement & { showModal?: () => void };
if (typeof proto.showModal !== 'function') {
  if (!('open' in proto)) {
    Object.defineProperty(proto, 'open', {
      get(this: HTMLElement) {
        return this.hasAttribute('open');
      },
    });
  }
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  proto.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}
