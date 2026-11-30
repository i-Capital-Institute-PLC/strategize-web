import { describe, it, expect, beforeEach } from 'vitest';
import {
  isTransferBannerDismissedInStorage,
  persistTransferBannerDismissal,
} from './EmployeeLifecycleBanner';

describe('EmployeeLifecycleBanner dismissal persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('persists dismissal per employee and transfer request across logins while allowing future transfers to display', () => {
    expect(isTransferBannerDismissedInStorage('emp-mulu', 'tx-1')).toBe(false);

    persistTransferBannerDismissal('emp-mulu', 'tx-1');

    expect(isTransferBannerDismissedInStorage('emp-mulu', 'tx-1')).toBe(true);
    expect(isTransferBannerDismissedInStorage('emp-kaleb', 'tx-1')).toBe(false);
    expect(isTransferBannerDismissedInStorage('emp-mulu', 'tx-2')).toBe(false);
  });
});
