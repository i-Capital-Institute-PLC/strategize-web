"use client";

import React from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ArrowRightLeft, Info, Loader2, Send } from "lucide-react";
import type { AssignmentConflict } from "@/lib/org-structure/assignment-conflicts";

interface AssignmentTransferDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityLabel: string;
  targetName: string;
  conflicts: AssignmentConflict[];
  loading?: boolean;
  onTransferNow?: () => void | Promise<void>;
  onRequestApproval?: () => void | Promise<void>;
  transferNowLabel?: string;
  requestApprovalLabel?: string;
}

export function AssignmentTransferDialog({
  open,
  onOpenChange,
  entityLabel,
  targetName,
  conflicts,
  loading = false,
  onTransferNow,
  onRequestApproval,
  transferNowLabel = "Confirm Reassignment",
  requestApprovalLabel = "Request Approval",
}: AssignmentTransferDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="w-[calc(100%-2rem)] sm:max-w-2xl max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
        {/* Header */}
        <AlertDialogHeader className="px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800 text-left">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
              <ArrowRightLeft className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <AlertDialogTitle className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white leading-snug">
                Transfer Existing Assignment?
              </AlertDialogTitle>
              <AlertDialogDescription className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                Each employee belongs to one primary {entityLabel.toLowerCase()} at a time. The selected people below are currently assigned elsewhere before moving to{" "}
                <span className="font-semibold text-slate-900 dark:text-white">
                  {targetName}
                </span>
                .
              </AlertDialogDescription>
            </div>
          </div>
        </AlertDialogHeader>

        {/* Scrollable Conflict List */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3 space-y-2 dark:border-amber-900/50 dark:bg-amber-950/20">
            {conflicts.map((c) => (
              <div
                key={c.key}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-3 rounded-lg border border-amber-200/70 bg-white px-3.5 py-2.5 shadow-2xs dark:border-amber-800/40 dark:bg-slate-900"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white break-words">
                    {c.name}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    New role: {c.roleLabel}
                  </p>
                </div>
                <span className="inline-flex w-fit max-w-full items-center rounded-md bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800 break-words dark:bg-amber-900/50 dark:text-amber-200">
                  Currently: {c.currentAssignment}
                </span>
              </div>
            ))}
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
            <Info className="h-4 w-4 shrink-0 text-slate-500 mt-0.5" />
            <div className="min-w-0 space-y-1 leading-relaxed">
              <p>
                Transferring sweeps any active remaining KPI targets into the previous department&apos;s Holding Pool and cleanly clears the old assignment.
              </p>
              {onRequestApproval && (
                <p className="text-slate-500 dark:text-slate-400">
                  <strong>{requestApprovalLabel}:</strong> saves the {entityLabel.toLowerCase()} (keeping conflicting seats unassigned for now) and notifies CEO / DCEO / HR to approve the transfer.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <AlertDialogFooter className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40 flex flex-col-reverse sm:flex-row sm:flex-wrap sm:items-center sm:justify-end gap-2.5">
          <AlertDialogCancel
            disabled={loading}
            className="w-full sm:w-auto mt-0"
          >
            Cancel
          </AlertDialogCancel>
          {onRequestApproval && (
            <Button
              type="button"
              variant={onTransferNow ? "outline" : "default"}
              disabled={loading}
              onClick={() => void onRequestApproval()}
              className={
                onTransferNow
                  ? "w-full sm:w-auto border-indigo-300 text-indigo-700 hover:bg-indigo-50 dark:border-indigo-700 dark:text-indigo-300"
                  : "w-full sm:w-auto bg-indigo-600 hover:bg-indigo-700 text-white"
              }
            >
              {loading ? (
                <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <Send className="mr-2 h-4 w-4 shrink-0" />
              )}
              <span>{requestApprovalLabel}</span>
            </Button>
          )}
          {onTransferNow && (
            <Button
              type="button"
              disabled={loading}
              onClick={() => void onTransferNow()}
              className="w-full sm:w-auto bg-amber-600 hover:bg-amber-700 text-white"
            >
              {loading ? (
                <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <ArrowRightLeft className="mr-2 h-4 w-4 shrink-0" />
              )}
              <span>{transferNowLabel}</span>
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
