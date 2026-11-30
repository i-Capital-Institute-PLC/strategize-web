import { create } from "zustand";

export interface TransferHistoryItem {
  transferId: string;
  fromDepartmentId: string;
  fromDepartmentName: string;
  toDepartmentId?: string | null;
  toDepartmentName?: string | null;
  transferredAt: string;
  historyScope?: "DEPARTMENT" | "PERSONAL";
}

interface TransferViewState {
  selectedHistoryTransfer: TransferHistoryItem | null;
  setSelectedHistoryTransfer: (transfer: TransferHistoryItem | null) => void;
  clearHistorySelection: () => void;
}

export const useTransferViewStore = create<TransferViewState>((set) => ({
  selectedHistoryTransfer: null,
  setSelectedHistoryTransfer: (transfer) =>
    set({ selectedHistoryTransfer: transfer }),
  clearHistorySelection: () => set({ selectedHistoryTransfer: null }),
}));
