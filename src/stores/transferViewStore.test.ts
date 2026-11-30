import { describe, it, expect, beforeEach } from 'vitest';
import { useTransferViewStore, useAuthStore } from './index';

describe('useTransferViewStore', () => {
  beforeEach(() => {
    useTransferViewStore.getState().clearHistorySelection();
  });

  it('defaults to Current Department mode (null) and switches to selected previous department', () => {
    expect(useTransferViewStore.getState().selectedHistoryTransfer).toBeNull();

    const transfer = {
      transferId: 'tx-1',
      fromDepartmentId: 'dept-smeal',
      fromDepartmentName: 'SMEAL',
      toDepartmentId: 'dept-ps',
      toDepartmentName: 'People & Strategy',
      transferredAt: '2026-06-15T10:00:00Z',
    };

    useTransferViewStore.getState().setSelectedHistoryTransfer(transfer);
    expect(useTransferViewStore.getState().selectedHistoryTransfer).toEqual(transfer);

    useTransferViewStore.getState().clearHistorySelection();
    expect(useTransferViewStore.getState().selectedHistoryTransfer).toBeNull();
  });

  it('clears history selection on logout', () => {
    useTransferViewStore.getState().setSelectedHistoryTransfer({
      transferId: 'tx-2',
      fromDepartmentId: 'dept-smeal',
      fromDepartmentName: 'SMEAL',
      transferredAt: '2026-06-15T10:00:00Z',
    });

    useAuthStore.getState().logout();
    expect(useTransferViewStore.getState().selectedHistoryTransfer).toBeNull();
  });
});
