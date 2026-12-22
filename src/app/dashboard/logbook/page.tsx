"use client";

import { useState, useMemo } from "react";
import { useAuthStore } from '@/stores';
import { CeoLogbookMonitor } from '@/components/logbook/CeoLogbookMonitor';
import { OrganizationLogbooksMonitor } from '@/components/logbook/OrganizationLogbooksMonitor';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { User, Users } from "lucide-react";
import { useQuery } from "@apollo/client";
import { GET_LOGBOOK_ENTRIES } from "@/lib/graphql/queries/logbook";
import { GET_ME } from "@/lib/graphql/queries/auth";
import { GET_MY_TRANSFER_HISTORY } from "@/lib/graphql/queries/target-rebalancing";
import { LogbookTable } from "@/components/logbook/LogbookTable";
import { getLogbookEntryPermissions } from "@/components/logbook/logbookPermissions";
import { filterPersonalLogbookEntries } from "@/components/logbook/logbook-submission-readiness";
import { LogbookEntryDialog } from "@/components/logbook/LogbookEntryDialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import SyncButton from "@/components/shared/SyncButton";
import { PlusIcon, SearchIcon, FilterXIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { FrontendLogbookItem } from "@/types/logbook";

// Helper function to map backend entry to frontend format
const mapEntryToFrontend = (entry: any): FrontendLogbookItem => ({
  id: entry.logbookEntryId,
  activity: entry.activityDescription,
  description: entry.evidenceDescription || "",
  outcome: entry.decisionsMade || entry.lessonsLearned || "",
  entryDate: entry.entryDate,
  attachmentUrl: entry.evidenceUrl || null,
  evidenceItems: entry.evidenceItems || [],
  status: entry.entryStatus,
  linkedKpiId: entry.linkedKpiId || "",
  linkedKpi: entry.linkedKpi || null,
  quarterPlan: entry.quarterPlan || null,
  metricObservations: entry.metricObservations || [],
  kpiTargetValue: entry.kpiTargetValue ?? null,
  kpiAchievedValue: entry.kpiAchievedValue ?? null,
  kpiActualDenominator: entry.kpiActualDenominator ?? null,
  kpiResultInputMode: entry.kpiResultInputMode ?? null,
  kpiActualNumeratorExact: entry.kpiActualNumeratorExact ?? null,
  kpiActualRateExact: entry.kpiActualRateExact ?? null,
  kpiActualBasisExact: entry.kpiActualBasisExact ?? null,
  kpiCompletionPercent: entry.kpiCompletionPercent ?? null,
  contributionUnit: entry.contributionUnit || "",
  strategicPeriodId: entry.strategicPeriod?.strategicPeriodId || "",
  rejectionReason: entry.rejectionReason || "",
  evidenceApprovalRequired: entry.evidenceApprovalRequired ?? false,
  evidenceApprovalStatus: entry.evidenceApprovalStatus ?? null,
  evidenceApproverId: entry.evidenceApproverId ?? null,
  evidenceApprover: entry.evidenceApprover ?? null,
  evidenceApprovalRevision: entry.evidenceApprovalRevision ?? 0,
  evidenceCurrentStage: entry.evidenceCurrentStage ?? null,
  evidenceTotalStages: entry.evidenceTotalStages ?? null,
  evidenceReviewedAt: entry.evidenceReviewedAt ?? null,
  evidenceRejectionReason: entry.evidenceRejectionReason ?? null,
  isHistoricalReadOnly: Boolean(entry.isHistoricalReadOnly),
  createdAt: entry.createdAt,
  updatedAt: entry.updatedAt,
  employee: entry.owner,
});

export default function LogbookPage() {
  const role = useAuthStore((state) => state.user?.role);

  if (role === 'CEO') {
    return <CeoLogbookMonitor />;
  }

  if (role === 'SMEAL') {
    return (
      <Tabs defaultValue="organization" className="space-y-4">
        <TabsList>
          <TabsTrigger value="organization" className="gap-2">
            <Users className="h-4 w-4" />
            Organization Logbooks
          </TabsTrigger>
          <TabsTrigger value="personal" className="gap-2">
            <User className="h-4 w-4" />
            My Personal Logbook
          </TabsTrigger>
        </TabsList>
        <TabsContent value="organization">
          <OrganizationLogbooksMonitor />
        </TabsContent>
        <TabsContent value="personal">
          <PersonalLogbookPage />
        </TabsContent>
      </Tabs>
    );
  }

  return <PersonalLogbookPage />;
}

function PersonalLogbookPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const [isAddEntryOpen, setIsAddEntryOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<FrontendLogbookItem | null>(
    null,
  );

  // Get current user
  const { data: userData } = useQuery(GET_ME);
  const currentUser = userData?.me;
  const isOffboarded = currentUser?.status === "DISABLED";

  const { data: transferHistoryData } = useQuery(GET_MY_TRANSFER_HISTORY, {
    skip: !currentUser?.employeeId,
    fetchPolicy: "cache-first",
  });
  const latestTransfer = transferHistoryData?.myTransferHistory?.[0] ?? null;
  const latestTransferAt: string | null = latestTransfer?.transferredAt ?? null;

  // Get logbook entries
  const { data, loading, refetch } = useQuery(GET_LOGBOOK_ENTRIES, {
    variables: {
      ownerUserId: currentUser?.employeeId,
      limit: 100,
      page: 1,
    },
    skip: !currentUser?.employeeId,
    fetchPolicy: "cache-and-network",
    nextFetchPolicy: "cache-first",
  });

  // Map entries to frontend format
  const entries = useMemo<FrontendLogbookItem[]>(() => {
    if (!data?.logbookEntries?.items) return [];
    return data.logbookEntries.items.map(mapEntryToFrontend);
  }, [data]);

  // Filter data based on search and status
  const filteredData = useMemo(
    () => filterPersonalLogbookEntries(entries, searchQuery, statusFilter),
    [entries, searchQuery, statusFilter],
  );
  const hasActiveFilters = searchQuery.trim() !== "" || statusFilter !== "ALL";

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setCurrentPage(1);
  };

  const handleStatusFilterChange = (value: string) => {
    setStatusFilter(value);
    setCurrentPage(1);
  };

  const handleClearFilters = () => {
    setSearchQuery("");
    setStatusFilter("ALL");
    setCurrentPage(1);
  };

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const totalPages = Math.ceil(filteredData.length / itemsPerPage);

  const paginatedData = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return filteredData.slice(startIndex, endIndex);
  }, [filteredData, currentPage]);

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedItems(
        paginatedData
          .filter(
            (item: FrontendLogbookItem) =>
              getLogbookEntryPermissions(item, {
                isOffboarded,
                latestTransferAt,
              }).canSelect,
          )
          .map((item: FrontendLogbookItem) => item.id),
      );
    } else {
      setSelectedItems([]);
    }
  };

  const handleSelectItem = (id: string, checked: boolean) => {
    if (checked) {
      setSelectedItems([...selectedItems, id]);
    } else {
      setSelectedItems(selectedItems.filter((itemId) => itemId !== id));
    }
  };

  const handleEditEntry = (entry: FrontendLogbookItem) => {
    const { canEdit } = getLogbookEntryPermissions(entry, {
      isOffboarded,
      latestTransferAt,
    });
    if (!canEdit) return;
    setEditingEntry(entry);
    setIsAddEntryOpen(true);
  };

  const hasHistoricalReadOnlyEntries = entries.some(
    (entry: FrontendLogbookItem) =>
      getLogbookEntryPermissions(entry, { isOffboarded, latestTransferAt })
        .isHistoricalReadOnly,
  );

  const hasEntries = entries.length > 0;

  const handleSyncLogbook = async () => {
    await refetch();
  };

  return (
    <div className="h-full flex flex-col">
      {isOffboarded && (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 shadow-2xs dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
          <strong>Account Offboarded:</strong> Your past fulfilled tasks and approved evidence remain safely preserved for your historical record. New logbook submissions and edits are closed.
        </div>
      )}
      {!isOffboarded && (latestTransfer || hasHistoricalReadOnlyEntries) && (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 shadow-2xs dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
          <strong>Previous Department Logbooks Read-only:</strong>{" "}
          {latestTransfer?.fromDepartmentName
            ? `Entries created while in ${latestTransfer.fromDepartmentName} remain safely preserved in read-only mode.`
            : "Entries created prior to your department transfer remain safely preserved in read-only mode."}
        </div>
      )}

      {/* Header */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            Logbook
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Track your fulfilled tasks and achievements
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SyncButton onSync={handleSyncLogbook} label="Sync" />
          <Button
            type="button"
            disabled={isOffboarded}
            title={isOffboarded ? "Logbook entries are closed for offboarded accounts." : undefined}
            onClick={() => {
              if (isOffboarded) return;
              setEditingEntry(null);
              setIsAddEntryOpen(true);
            }}
            className={cn("gap-2", isOffboarded && "opacity-50 cursor-not-allowed")}
          >
            <PlusIcon className="h-4 w-4" />
            Add entry
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="text-gray-500">Loading...</div>
        </div>
      ) : !hasEntries ? (
        <div className="flex-1 flex flex-col items-center justify-center">
          {/* Empty State */}
          <div className="mb-8">
            <svg
              width="300"
              height="300"
              viewBox="0 0 300 300"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="opacity-80"
            >
              <rect
                x="75"
                y="50"
                width="150"
                height="200"
                rx="10"
                fill="#E0E7FF"
              />
              <rect
                x="100"
                y="80"
                width="100"
                height="10"
                rx="5"
                fill="#5B5BF7"
              />
              <rect
                x="100"
                y="110"
                width="80"
                height="8"
                rx="4"
                fill="#BDBDBD"
              />
              <rect
                x="100"
                y="130"
                width="90"
                height="8"
                rx="4"
                fill="#BDBDBD"
              />
              <rect
                x="100"
                y="150"
                width="70"
                height="8"
                rx="4"
                fill="#BDBDBD"
              />
              <circle cx="150" cy="200" r="30" fill="#3838EC" opacity="0.2" />
              <path
                d="M140 200 L148 208 L162 192"
                stroke="#3838EC"
                strokeWidth="3"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
            No logbook entries yet
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-8 text-center max-w-md">
            Logbook entries are automatically created when you mark tasks as
            done with fulfilled status (KPI Fulfilled, Initiative Fulfilled, or
            Self Development Fulfilled)
          </p>
          <Button
            type="button"
            onClick={() => {
              setEditingEntry(null);
              setIsAddEntryOpen(true);
            }}
            className="gap-2"
          >
            <PlusIcon className="h-4 w-4" />
            Add entry
          </Button>
        </div>
      ) : (
        <div className="flex-1 flex flex-col">
          {/* Search and Filter */}
          <div className="bg-white dark:bg-gray-800 rounded-t-lg border border-gray-200 dark:border-gray-700 p-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="text-sm text-gray-600 dark:text-gray-400">
                {filteredData.length}{" "}
                {filteredData.length === 1 ? "entry" : "entries"} found
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                <div className="relative w-full sm:w-64">
                  <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <Input
                    placeholder="Search activities or KPIs..."
                    value={searchQuery}
                    onChange={(e) => handleSearchChange(e.target.value)}
                    className="pl-10 h-9"
                  />
                </div>
                <Select
                  value={statusFilter}
                  onValueChange={handleStatusFilterChange}
                >
                  <SelectTrigger
                    aria-label="Filter logbook entries by status"
                    className="h-9 w-full sm:w-[175px]"
                  >
                    <SelectValue placeholder="All Statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Statuses</SelectItem>
                    <SelectItem value="DRAFT">Draft</SelectItem>
                    <SelectItem value="SUBMITTED">Pending Approval</SelectItem>
                    <SelectItem value="APPROVED">Approved</SelectItem>
                    <SelectItem value="REJECTED">Rejected</SelectItem>
                  </SelectContent>
                </Select>
                {hasActiveFilters && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleClearFilters}
                    className="h-9 gap-1.5 text-xs text-muted-foreground"
                  >
                    <FilterXIcon className="w-4 h-4" />
                    Clear
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Logbook Table */}
          <LogbookTable
            data={paginatedData}
            selectedItems={selectedItems}
            onSelectAll={handleSelectAll}
            onSelectItem={handleSelectItem}
            onRefetch={refetch}
            onEditEntry={handleEditEntry}
            latestTransferAt={latestTransferAt}
          />

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="bg-white dark:bg-gray-800 rounded-b-lg border border-t-0 border-gray-200 dark:border-gray-700 px-4 py-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-sm text-gray-500">
                  Showing Page {currentPage} of {totalPages}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                    disabled={currentPage === 1}
                  >
                    Previous
                  </Button>

                  {[...Array(Math.min(5, totalPages))].map((_, i) => {
                    const pageNum = i + 1;
                    return (
                      <Button
                        key={pageNum}
                        variant={
                          currentPage === pageNum ? "default" : "outline"
                        }
                        size="sm"
                        onClick={() => setCurrentPage(pageNum)}
                        className={
                          currentPage === pageNum
                            ? "bg-[#3838EC] hover:bg-[#2d2dbd]"
                            : ""
                        }
                      >
                        {pageNum}
                      </Button>
                    );
                  })}

                  {totalPages > 5 && <span className="text-gray-500">...</span>}

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setCurrentPage(Math.min(totalPages, currentPage + 1))
                    }
                    disabled={currentPage === totalPages}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add/Edit Entry Dialog */}
      <LogbookEntryDialog
        open={isAddEntryOpen}
        onOpenChange={(open) => {
          setIsAddEntryOpen(open);
          if (!open) setEditingEntry(null);
        }}
        onSuccess={() => {
          refetch();
          setIsAddEntryOpen(false);
          setEditingEntry(null);
        }}
        editingEntry={editingEntry}
      />
    </div>
  );
}
