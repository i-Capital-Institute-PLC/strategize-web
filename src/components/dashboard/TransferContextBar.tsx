"use client";

import React, { useEffect } from "react";
import { useQuery } from "@apollo/client";
import { Building2, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GET_MY_TRANSFER_HISTORY } from "@/lib/graphql/queries/target-rebalancing";
import { useAuthStore, useTransferViewStore, type TransferHistoryItem } from "@/stores";

interface TransferContextBarProps {
  currentDepartmentName?: string;
  compact?: boolean;
  personalScorecard?: boolean;
}

export default function TransferContextBar({
  currentDepartmentName,
  compact = false,
  personalScorecard = false,
}: TransferContextBarProps) {
  const user = useAuthStore((state) => state.user);
  const { selectedHistoryTransfer, setSelectedHistoryTransfer } =
    useTransferViewStore();

  const { data } = useQuery<{ myTransferHistory: TransferHistoryItem[] }>(
    GET_MY_TRANSFER_HISTORY,
    {
      skip: !user?.employeeId,
      fetchPolicy: "cache-and-network",
    },
  );

  const historyItems = data?.myTransferHistory || [];

  useEffect(() => {
    if (
      selectedHistoryTransfer &&
      historyItems.length > 0 &&
      !historyItems.some(
        (item) => item.transferId === selectedHistoryTransfer.transferId,
      )
    ) {
      setSelectedHistoryTransfer(null);
    }
  }, [historyItems, selectedHistoryTransfer, setSelectedHistoryTransfer]);

  if (historyItems.length === 0) {
    return null;
  }

  const latestToDept = historyItems[0]?.toDepartmentName;
  const activeDeptLabel =
    currentDepartmentName ||
    user?.departments?.[0]?.name ||
    latestToDept ||
    "Current Department";

  const formatDate = (value: string) => {
    const d = new Date(value);
    return Number.isNaN(d.getTime())
      ? value
      : d.toLocaleDateString(undefined, {
          year: "numeric",
          month: "short",
          day: "numeric",
        });
  };

  return (
    <div
      className={
        compact
          ? "flex flex-col gap-2 rounded-xl border border-slate-200/80 bg-white/95 px-3.5 py-2.5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
          : "flex flex-col gap-2.5 rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-3 shadow-xs dark:border-white/[0.08] dark:bg-zinc-900/90"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          {selectedHistoryTransfer ? (
            <History className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          ) : (
            <Building2 className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
          )}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">
              {selectedHistoryTransfer
                ? `History: ${selectedHistoryTransfer.fromDepartmentName}`
                : `Current Department: ${activeDeptLabel}`}
            </p>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {selectedHistoryTransfer
                ? !personalScorecard && selectedHistoryTransfer.historyScope === "DEPARTMENT"
                  ? `Read-only department history prior to transfer on ${formatDate(selectedHistoryTransfer.transferredAt)}.`
                  : `Read-only personal history associated with ${selectedHistoryTransfer.fromDepartmentName} prior to transfer on ${formatDate(selectedHistoryTransfer.transferredAt)}.`
                : "Active dashboard and planning scope for your current assignment."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={!selectedHistoryTransfer ? "default" : "outline"}
            onClick={() => setSelectedHistoryTransfer(null)}
            className="h-8 gap-1.5 rounded-lg text-xs"
          >
            <Building2 className="h-3.5 w-3.5" />
            Current Department
          </Button>

          {historyItems.length === 1 ? (
            <Button
              type="button"
              size="sm"
              variant={selectedHistoryTransfer ? "default" : "outline"}
              onClick={() => setSelectedHistoryTransfer(historyItems[0])}
              className={
                selectedHistoryTransfer
                  ? "h-8 gap-1.5 rounded-lg text-xs bg-amber-600 hover:bg-amber-700 text-white"
                  : "h-8 gap-1.5 rounded-lg text-xs border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-300"
              }
            >
              <History className="h-3.5 w-3.5" />
              History: {historyItems[0].fromDepartmentName}
            </Button>
          ) : (
            <Select
              value={selectedHistoryTransfer?.transferId || ""}
              onValueChange={(value) => {
                const match = historyItems.find((h) => h.transferId === value);
                setSelectedHistoryTransfer(match || null);
              }}
            >
              <SelectTrigger className="h-8 w-[220px] rounded-lg border-amber-300 text-xs dark:border-amber-700">
                <SelectValue placeholder="Previous Department History..." />
              </SelectTrigger>
              <SelectContent>
                {historyItems.map((item) => (
                  <SelectItem key={item.transferId} value={item.transferId}>
                    {item.fromDepartmentName} ({formatDate(item.transferredAt)})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>
    </div>
  );
}
