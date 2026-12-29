"use client";

import React, { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { GET_STRATEGIC_PERIODS } from "@/lib/graphql/queries/strategicPeriods";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Calendar,
  TrendingUp,
  Award,
  Users,
  Target,
  Search,
  FileSpreadsheet,
  RefreshCw,
  Save,
  SlidersHorizontal,
} from "lucide-react";
import { useAuthStore } from "@/stores";
import {
  GET_ALL_SEMI_ANNUAL_RESULTS,
  GET_ORGANIZATION_SHARED_KPI_ASSIGNMENTS,
  GET_SEMI_ANNUAL_BASE_SCORES_PREVIEW,
  GET_SEMI_ANNUAL_CONFIG,
  GET_SHARED_KPI_UNITS,
  SYNC_SHARED_KPI_UNITS,
  CREATE_OR_UPDATE_CONFIG,
  ASSIGN_SHARED_KPI,
  CALCULATE_SEMI_ANNUAL_PERFORMANCE,
  RECALCULATE_ALL_SEMI_ANNUAL_RESULTS,
} from "@/lib/graphql/queries/semiAnnualPerformance";
import {
  SharedUnitsPickerDialog,
  SharedKPIUnit,
  getUnitDisplayName,
  getUnitKind,
} from "@/components/semi-annual/SharedUnitsPickerDialog";
import UserAvatar from "@/components/UserAvatar";
import * as XLSX from "xlsx";
import { toast } from "sonner";

const EMPTY_WEIGHTS: Record<string, number> = {};

export default function SemiAnnualReportPage() {
  const user = useAuthStore((state) => state.user);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState("");
  const [ownPerformanceWeight, setOwnPerformanceWeight] = useState(70);
  const [divisionAchievements, setDivisionAchievements] = useState<Record<string, number>>({});
  const [employeeAssignments, setEmployeeAssignments] = useState<Record<string, Record<string, number>>>({});
  const [hasChanges, setHasChanges] = useState(false);
  const [savingPicker, setSavingPicker] = useState(false);
  const [pickerEmployee, setPickerEmployee] = useState<{
    employeeId: string;
    fullName: string;
    title?: string;
  } | null>(null);

  const fullAccessRoles = ["SUPER_ADMIN", "ADMIN", "HR", "SMEAL", "CEO"];
  const hasFullAccess = fullAccessRoles.includes(user?.role as string);

  // Fetch all strategic periods (high limit so 2026+ periods are never truncated)
  const { data: periodsData } = useQuery(GET_STRATEGIC_PERIODS, {
    variables: {
      page: 1,
      limit: 1000,
      organizationId: user?.organizationId,
    },
    skip: !user?.organizationId,
    fetchPolicy: "cache-and-network",
  });

  const periods = useMemo(() => {
    const items = [...(periodsData?.strategicPeriods?.items || [])];
    return items.sort((a: any, b: any) => {
      if (a.status === "ACTIVE" && b.status !== "ACTIVE") return -1;
      if (b.status === "ACTIVE" && a.status !== "ACTIVE") return 1;
      return String(b.startDate || "").localeCompare(String(a.startDate || ""));
    });
  }, [periodsData]);

  // Auto-select first period
  useEffect(() => {
    if (!selectedPeriodId && periods.length > 0) {
      setSelectedPeriodId(periods[0].strategicPeriodId);
    }
  }, [periods, selectedPeriodId]);

  // Fetch configuration (always fresh from DB when navigating back)
  const { data: configData } = useQuery(GET_SEMI_ANNUAL_CONFIG, {
    variables: {
      semiAnnualPeriodId: selectedPeriodId,
      organizationId: user?.organizationId,
    },
    skip: !selectedPeriodId || !user?.organizationId,
    fetchPolicy: "network-only",
  });

  const config = configData?.semiAnnualPerformanceConfig;

  // Update local ownPerformanceWeight when config loads (preserve 0%)
  useEffect(() => {
    if (config) {
      setOwnPerformanceWeight(config.ownPerformanceWeight ?? 70);
    }
  }, [config]);

  // Fetch all active Shared KPI units (whole Divisions, Departments, & independent SSUs)
  const { data: divisionsData, refetch: refetchDivisions, loading: divisionsLoading } = useQuery(
    GET_SHARED_KPI_UNITS,
    {
      variables: {
        semiAnnualPeriodId: selectedPeriodId,
        organizationId: user?.organizationId,
      },
      skip: !selectedPeriodId || !user?.organizationId || !hasFullAccess,
      fetchPolicy: "network-only",
      nextFetchPolicy: "network-only",
      onCompleted: (data) => {
        const items: SharedKPIUnit[] = data.sharedKPIUnits || [];
        const achievements: Record<string, number> = {};
        items.forEach((kpi) => {
          achievements[kpi.sharedKpiId] = kpi.achievementScore || 0;
        });
        setDivisionAchievements(achievements);

        // If no units synced yet for this period, auto-sync Divisions, Departments & SSUs
        if (items.length === 0 && selectedPeriodId && user?.organizationId) {
          handleSyncDivisions();
        }
      },
      onError: (error) => {
        console.error('Error fetching shared KPI units:', error);
      },
    }
  );

  const divisions: SharedKPIUnit[] = divisionsData?.sharedKPIUnits || [];

  // Summary counts for header status line
  const unitCounts = useMemo(() => {
    let divisionCount = 0;
    let departmentCount = 0;
    let ssuCount = 0;
    for (const u of divisions) {
      const kind = getUnitKind(u);
      if (kind === "division") divisionCount++;
      else if (kind === "department") departmentCount++;
      else ssuCount++;
    }
    return { divisionCount, departmentCount, ssuCount };
  }, [divisions]);

  // Flat list of units ordered Divisions -> Departments -> SSUs
  const orderedUnits = useMemo(() => {
    const order = { division: 0, department: 1, ssu: 2 } as const;
    return [...divisions].sort((a, b) => {
      const ka = order[getUnitKind(a)];
      const kb = order[getUnitKind(b)];
      if (ka !== kb) return ka - kb;
      return getUnitDisplayName(a).localeCompare(getUnitDisplayName(b));
    });
  }, [divisions]);

  // Sync Divisions, Departments & SSUs mutation
  const [syncDivisions, { loading: syncing }] = useMutation(SYNC_SHARED_KPI_UNITS, {
    onCompleted: () => {
      toast.success("Divisions, departments, and SSUs synced successfully");
      refetchDivisions();
    },
    onError: (error) => {
      toast.error(`Failed to sync units: ${error.message}`);
    },
  });

  // Update division achievement score
  const [updateDivisionScore] = useMutation(gql`
    mutation UpdateSharedKPIScore($sharedKpiId: String!, $achievementScore: Float!) {
      updateSharedKPIScore(
        sharedKpiId: $sharedKpiId
        achievementScore: $achievementScore
      ) {
        sharedKpiId
        achievementScore
      }
    }
  `);

  // Update config mutation
  const [updateConfig] = useMutation(CREATE_OR_UPDATE_CONFIG);

  // Assign shared KPI mutation
  const [assignSharedKPI] = useMutation(ASSIGN_SHARED_KPI);

  const [calculateSingleResult] = useMutation(CALCULATE_SEMI_ANNUAL_PERFORMANCE);
  const [recalculateAllResults] = useMutation(RECALCULATE_ALL_SEMI_ANNUAL_RESULTS);

  // Fetch all results (always fresh from DB when returning from another page)
  const { data: resultsData, loading: resultsLoading, refetch: refetchResults } = useQuery(
    GET_ALL_SEMI_ANNUAL_RESULTS,
    {
      variables: {
        semiAnnualPeriodId: selectedPeriodId,
        organizationId: user?.organizationId,
      },
      skip: !selectedPeriodId || !user?.organizationId || !hasFullAccess,
      fetchPolicy: "network-only",
      nextFetchPolicy: "network-only",
    }
  );

  // Fetch saved assignments directly so even partial/draft weights persist across pages
  const { data: assignmentsData, refetch: refetchAssignments } = useQuery(
    GET_ORGANIZATION_SHARED_KPI_ASSIGNMENTS,
    {
      variables: {
        semiAnnualPeriodId: selectedPeriodId,
        organizationId: user?.organizationId,
      },
      skip: !selectedPeriodId || !user?.organizationId || !hasFullAccess,
      fetchPolicy: "network-only",
      nextFetchPolicy: "network-only",
    }
  );

  const results = resultsData?.allSemiAnnualPerformanceResults || [];
  const savedAssignments = assignmentsData?.organizationSharedKPIAssignments || [];

  // Fetch live KPI & 360° base scores so rows display real results even before saving Shared KPIs
  const { data: previewData } = useQuery(GET_SEMI_ANNUAL_BASE_SCORES_PREVIEW, {
    variables: {
      semiAnnualPeriodId: selectedPeriodId,
      organizationId: user?.organizationId,
    },
    skip: !selectedPeriodId || !user?.organizationId || !hasFullAccess,
    fetchPolicy: "network-only",
  });
  const baseScoresPreviewMap = useMemo(() => {
    const map = new Map<
      string,
      { kpiScore: number; evaluation360Score: number; baseScore: number }
    >();
    const items = previewData?.semiAnnualBaseScoresPreview || [];
    for (const item of items) {
      map.set(item.employeeId, {
        kpiScore: Number(item.kpiScore) || 0,
        evaluation360Score: Number(item.evaluation360Score) || 0,
        baseScore: Number(item.baseScore) || 0,
      });
    }
    return map;
  }, [previewData]);

  // Hydrate saved employee weights directly from DB assignments (with results fallback)
  useEffect(() => {
    if (hasChanges) return;
    if (!savedAssignments.length && !results.length) return;
    setEmployeeAssignments((prev) => {
      const next: Record<string, Record<string, number>> = { ...prev };
      let changed = false;

      for (const a of savedAssignments) {
        const empId = a.employeeId;
        const key = a.sharedKpiId;
        const weight = Number(a.assignedWeight) || 0;
        if (!empId || !key) continue;
        if (next[empId]?.[key] !== weight) {
          next[empId] = { ...(next[empId] || {}), [key]: weight };
          changed = true;
        }
      }

      for (const res of results) {
        const empId = res.employee?.employeeId;
        if (!empId || !Array.isArray(res.sharedKPIScores)) continue;
        for (const scoreItem of res.sharedKPIScores) {
          const key = scoreItem.sharedKpiId;
          const weight = Number(scoreItem.assignedWeight) || 0;
          if (next[empId]?.[key] === undefined) {
            next[empId] = { ...(next[empId] || {}), [key]: weight };
            changed = true;
          }
        }
      }
      return changed ? next : prev;
    });
  }, [savedAssignments, results, hasChanges]);

  // Fetch all employees
  const { data: employeesData } = useQuery(gql`
    query GetAllEmployees {
      employees(page: 1, limit: 1000) {
        items {
          employeeId
          fullName
          title
          picture
          departments {
            departmentId
            name
          }
        }
      }
    }
  `, {
    skip: !user?.organizationId || !hasFullAccess,
  });

  const allEmployees = employeesData?.employees?.items || [];

  // Merge employees with saved results (falling back to live KPI + 360° preview)
  const employeeRows = useMemo(() => {
    return allEmployees.map((employee: any) => {
      const saved = results.find(
        (r: any) => r.employee?.employeeId === employee.employeeId,
      );
      if (saved) {
        return { employee, result: saved };
      }

      const preview = baseScoresPreviewMap.get(employee.employeeId);
      const kpiScore = preview?.kpiScore ?? 0;
      const evaluation360Score = preview?.evaluation360Score ?? 0;
      const baseScore = preview?.baseScore ?? 0;
      const ownPerformanceScore = (baseScore / 100) * ownPerformanceWeight;

      const empWeights = employeeAssignments[employee.employeeId] || {};
      const totalSharedKPIScore = orderedUnits.reduce((sum: number, unit: any) => {
        const ach = Number(unit.achievementScore ?? 0);
        const weight = empWeights[unit.sharedKpiId] ?? 0;
        return sum + (ach / 100) * weight;
      }, 0);

      const finalScore = ownPerformanceScore + totalSharedKPIScore;
      const rating =
        baseScore === 0 && totalSharedKPIScore === 0
          ? "-"
          : finalScore >= 90
            ? "Exceptional"
            : finalScore >= 80
              ? "Exceeds Expectations"
              : finalScore >= 70
                ? "Meets Expectations"
                : finalScore >= 60
                  ? "Needs Improvement"
                  : "Below Expectations";

      return {
        employee,
        result: {
          kpiScore,
          evaluation360Score,
          baseScore,
          ownPerformanceWeight,
          ownPerformanceScore,
          sharedKPIScores: [],
          totalSharedKPIScore,
          finalScore,
          rating,
          isFinalized: false,
          isPreview: true,
        },
      };
    });
  }, [
    allEmployees,
    results,
    baseScoresPreviewMap,
    ownPerformanceWeight,
    employeeAssignments,
    divisions,
    divisionAchievements,
  ]);

  // Filter results by search term
  const filteredResults = useMemo(() => {
    if (!searchTerm) return employeeRows;
    const term = searchTerm.toLowerCase();
    return employeeRows.filter((row: any) =>
      row.employee.fullName.toLowerCase().includes(term) ||
      row.employee.title?.toLowerCase().includes(term) ||
      row.employee.departments?.[0]?.name?.toLowerCase().includes(term)
    );
  }, [employeeRows, searchTerm]);

  // Calculate statistics
  const stats = useMemo(() => {
    if (!filteredResults.length) {
      return {
        totalEmployees: 0,
        avgScore: 0,
        highestScore: 0,
        excellenceRate: 0,
      };
    }

    const total = filteredResults.length;
    const avgScore =
      filteredResults.reduce((sum: number, row: any) => sum + row.result.finalScore, 0) / total;
    const highestScore = Math.max(
      ...filteredResults.map((row: any) => row.result.finalScore)
    );
    const excellenceCount = filteredResults.filter(
      (row: any) => row.result.finalScore >= 90
    ).length;

    return {
      totalEmployees: total,
      avgScore,
      highestScore,
      excellenceRate: (excellenceCount / total) * 100,
    };
  }, [filteredResults]);

  const getScoreColor = (score: number) => {
    if (score >= 90) return "text-emerald-600 dark:text-emerald-400";
    if (score >= 80) return "text-blue-600 dark:text-blue-400";
    if (score >= 70) return "text-green-600 dark:text-green-400";
    if (score >= 60) return "text-yellow-600 dark:text-yellow-400";
    return "text-red-600 dark:text-red-400";
  };

  const getRatingBadge = (rating: string) => {
    const variants: any = {
      Exceptional: "bg-emerald-100 text-emerald-700",
      "Exceeds Expectations": "bg-blue-100 text-blue-700",
      "Meets Expectations": "bg-green-100 text-green-700",
      "Needs Improvement": "bg-yellow-100 text-yellow-700",
      "Below Expectations": "bg-red-100 text-red-700",
    };
    return variants[rating] || "bg-gray-100 text-gray-700";
  };

  const handleSyncDivisions = async () => {
    if (!selectedPeriodId || !user?.organizationId) return;
    
    try {
      await syncDivisions({
        variables: {
          semiAnnualPeriodId: selectedPeriodId,
          organizationId: user.organizationId,
        },
      });
    } catch (error) {
      // Error already handled in mutation onError
      console.error('Sync divisions error:', error);
    }
  };

  const handleDivisionAchievementChange = (divisionId: string, value: string) => {
    const numValue = parseFloat(value) || 0;
    setDivisionAchievements(prev => ({
      ...prev,
      [divisionId]: numValue,
    }));
    setHasChanges(true);
  };

  const handleApplySharedUnits = async (
    employeeId: string,
    weights: Record<string, number>,
  ): Promise<boolean> => {
    if (!selectedPeriodId || !user?.organizationId) {
      toast.error("Please select a period first.");
      return false;
    }

    const actorId = user?.employeeId || "system";
    const expectedShared = Math.max(0, 100 - ownPerformanceWeight);
    const totalAssigned = orderedUnits.reduce(
      (sum, u) => sum + (Number(weights[u.sharedKpiId]) || 0),
      0,
    );
    const previousWeights = employeeAssignments[employeeId] || EMPTY_WEIGHTS;
    const idsToSave = Array.from(
      new Set([...Object.keys(weights), ...Object.keys(previousWeights)]),
    ).filter((sharedKpiId) => {
      const nextWeight = Number(weights[sharedKpiId]) || 0;
      const prevWeight = Number(previousWeights[sharedKpiId]) || 0;
      return nextWeight !== 0 || prevWeight !== 0;
    });

    if (idsToSave.length === 0) {
      toast.error("Enter a percentage (%) for at least one unit before saving.");
      return false;
    }

    setSavingPicker(true);
    let step = "config";
    try {
      await updateConfig({
        variables: {
          input: {
            semiAnnualPeriodId: selectedPeriodId,
            organizationId: user.organizationId,
            ownPerformanceWeight,
            createdBy: actorId,
          },
        },
      });

      step = "assign";
      for (const sharedKpiId of idsToSave) {
        const nextWeight = Number(weights[sharedKpiId]) || 0;
        await assignSharedKPI({
          variables: {
            input: {
              employeeId,
              sharedKpiId,
              semiAnnualPeriodId: selectedPeriodId,
              organizationId: user.organizationId,
              assignedWeight: nextWeight,
              assignedBy: actorId,
            },
          },
        });
      }

      setEmployeeAssignments((prev) => ({
        ...prev,
        [employeeId]: {
          ...(prev[employeeId] || {}),
          ...weights,
        },
      }));

      if (Math.abs(totalAssigned - expectedShared) < 0.01) {
        step = "calculate";
        await calculateSingleResult({
          variables: {
            employeeId,
            semiAnnualPeriodId: selectedPeriodId,
            organizationId: user.organizationId,
          },
        });
        toast.success("Shared units saved and score recalculated");
      } else {
        toast.success(
          `Shared units saved (${totalAssigned.toFixed(1)}% / ${expectedShared}% expected — complete total to calculate final score)`,
        );
      }

      await Promise.all([refetchAssignments(), refetchResults()]);
      return true;
    } catch (error: any) {
      console.error(`[SemiAnnual] Failed during ${step}:`, error);
      toast.error(`Failed to save (${step}): ${error?.message || "Unknown error"}`);
      return false;
    } finally {
      setSavingPicker(false);
    }
  };

  const handleSaveChanges = async () => {
    if (!selectedPeriodId || !user?.organizationId) return;

    const actorId = user?.employeeId || "system";
    try {
      // First, always create or update Own Performance % config
      await updateConfig({
        variables: {
          input: {
            semiAnnualPeriodId: selectedPeriodId,
            organizationId: user.organizationId,
            ownPerformanceWeight: ownPerformanceWeight,
            createdBy: actorId,
          },
        },
      });

      // Save employee weights (department/SSU achievement scores are fetched live from KPI scorecards)
      for (const employeeId in employeeAssignments) {
        for (const sharedKpiId in employeeAssignments[employeeId]) {
          const unit = orderedUnits.find((u: any) => u.sharedKpiId === sharedKpiId);
          if (unit) {
            await assignSharedKPI({
              variables: {
                input: {
                  employeeId,
                  sharedKpiId: unit.sharedKpiId,
                  semiAnnualPeriodId: selectedPeriodId,
                  organizationId: user.organizationId,
                  assignedWeight: employeeAssignments[employeeId][sharedKpiId],
                  assignedBy: actorId,
                },
              },
            });
          }
        }
      }

      // Recalculate semi-annual results so table updates immediately
      await recalculateAllResults({
        variables: {
          semiAnnualPeriodId: selectedPeriodId,
          organizationId: user.organizationId,
        },
      });

      setHasChanges(false);
      await Promise.all([refetchAssignments(), refetchResults()]);
      toast.success("Changes saved and scores recalculated successfully");
    } catch (error: any) {
      toast.error(`Failed to save changes: ${error.message}`);
    }
  };

  const handleExport = () => {
    if (!filteredResults.length) return;

    const exportData = filteredResults.map((row: any, index: number) => {
      const baseData: any = {
        NO: index + 1,
        Name: row.employee.fullName,
        Title: row.employee.title || "",
        Department: row.employee.departments?.[0]?.name || "",
        "Own KPI (75%)": row.result.kpiScore.toFixed(2),
        "360 Evaluation (25%)": row.result.evaluation360Score.toFixed(2),
        "Total Value (100%)": row.result.baseScore.toFixed(2),
        "Own Performance %": (
          row.result.ownPerformanceWeight ?? ownPerformanceWeight
        ).toFixed(2),
        "Own Performance Value": row.result.ownPerformanceScore.toFixed(2),
      };

      // Add division, department & SSU columns
      const breakdownParts: string[] = [];
      orderedUnits.forEach((unit) => {
        const kind = getUnitKind(unit);
        const baseName = getUnitDisplayName(unit);
        const label = kind === "division" ? `${baseName} (Division)` : baseName;
        const assignment =
          employeeAssignments[row.employee.employeeId]?.[unit.sharedKpiId] || 0;
        const value = (Number(unit.achievementScore ?? 0) / 100) * assignment;
        if (assignment > 0) {
          breakdownParts.push(`${label}: ${assignment.toFixed(1)}% (+${value.toFixed(2)})`);
        }
        baseData[`${label} (%)`] = assignment.toFixed(2);
        baseData[`${label} (Value)`] = value.toFixed(2);
      });

      baseData["Shared Breakdown"] = breakdownParts.join("; ");

      baseData["Total Shared KPI"] = row.result.totalSharedKPIScore.toFixed(2);
      baseData["Final Result"] = row.result.finalScore.toFixed(2);
      baseData["Rating"] = row.result.rating;

      return baseData;
    });

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Semi-Annual Report");

    const periodName = periods.find((p: any) => p.strategicPeriodId === selectedPeriodId)?.name || "Report";
    XLSX.writeFile(workbook, `Semi_Annual_Report_${periodName}.xlsx`);
  };

  if (!hasFullAccess) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Access Restricted</CardTitle>
            <CardDescription>
              You do not have permission to view semi-annual performance reports.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-gray-100">
            Semi-Annual Performance Report
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
            Comprehensive performance summary with shared division contributions
          </p>
        </div>
        <div className="flex gap-2">
          {hasChanges && (
            <Button onClick={handleSaveChanges} className="gap-2">
              <Save className="h-4 w-4" />
              Save Changes
            </Button>
          )}
          <Button
            onClick={handleExport}
            disabled={!filteredResults.length}
            variant="outline"
            className="gap-2"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export to Excel
          </Button>
        </div>
      </div>

      {/* Period Selector */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              <CardTitle>Select Period</CardTitle>
            </div>
            <Button
              onClick={handleSyncDivisions}
              disabled={syncing || !selectedPeriodId}
              variant="outline"
              size="sm"
              className="gap-2"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
              Sync Units
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <Select value={selectedPeriodId} onValueChange={setSelectedPeriodId}>
            <SelectTrigger className="w-full sm:w-[300px]">
              <SelectValue placeholder="Select period" />
            </SelectTrigger>
            <SelectContent>
              {periods.map((period: any) => (
                <SelectItem key={period.strategicPeriodId} value={period.strategicPeriodId}>
                  {period.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Own Performance % Configuration */}
          <div className="flex items-center gap-4 p-4 bg-muted rounded-lg">
            <label className="text-sm font-medium">Own Performance %:</label>
            <Input
              type="number"
              min="0"
              max="100"
              step="1"
              value={ownPerformanceWeight}
              onChange={(e) => {
                setOwnPerformanceWeight(parseFloat(e.target.value) || 0);
                setHasChanges(true);
              }}
              className="w-20"
            />
            <span className="text-sm text-muted-foreground">
              (Shared: {100 - ownPerformanceWeight}%)
            </span>
            {divisionsLoading ? (
              <span className="text-sm text-muted-foreground">Loading units...</span>
            ) : (
              <span className="text-sm text-muted-foreground">
                {unitCounts.divisionCount} division(s) · {unitCounts.departmentCount} department(s) · {unitCounts.ssuCount} SSU(s)
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {!selectedPeriodId ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Calendar className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-lg font-medium">No Period Selected</p>
            <p className="text-sm text-muted-foreground mt-2">
              Please select a strategic period above to view employee performance data
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Statistics Cards */}
          {employeeRows.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-medium text-muted-foreground">
                      Total Employees
                    </CardTitle>
                    <Users className="h-4 w-4 text-muted-foreground" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold">{stats.totalEmployees}</div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-medium text-muted-foreground">
                      Average Score
                    </CardTitle>
                    <Target className="h-4 w-4 text-muted-foreground" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className={`text-3xl font-bold ${getScoreColor(stats.avgScore)}`}>
                    {stats.avgScore.toFixed(1)}%
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-medium text-muted-foreground">
                      Highest Score
                    </CardTitle>
                    <Award className="h-4 w-4 text-muted-foreground" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className={`text-3xl font-bold ${getScoreColor(stats.highestScore)}`}>
                    {stats.highestScore.toFixed(1)}%
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-medium text-muted-foreground">
                      Excellence Rate
                    </CardTitle>
                    <TrendingUp className="h-4 w-4 text-muted-foreground" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold text-emerald-600">
                    {stats.excellenceRate.toFixed(0)}%
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Show sync prompt only if no units are loaded yet */}
          {divisionsLoading ? (
            <Card>
              <CardContent className="py-12 text-center">
                <RefreshCw className="h-8 w-8 mx-auto text-muted-foreground mb-4 animate-spin" />
                <p className="text-lg font-medium">Loading Shared Units...</p>
              </CardContent>
            </Card>
          ) : divisions.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <Target className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-lg font-medium">No Units Found</p>
                <p className="text-sm text-muted-foreground mt-2 mb-4">
                  Click &quot;Sync Units&quot; to load divisions, departments, and SSUs from your organization structure
                </p>
                <Button onClick={handleSyncDivisions} disabled={syncing}>
                  <RefreshCw className={`mr-2 h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
                  Sync Units Now
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {/* Performance Table */}
          <Card>
            <CardHeader>
              <CardTitle>Performance Results</CardTitle>
              <CardDescription>
                Assign shared weight from any combination of Whole Divisions, Departments, or Independent SSUs
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="relative mb-4">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by name, title, or department..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>

              {resultsLoading ? (
                <div className="flex items-center justify-center py-12">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
                </div>
              ) : filteredResults.length === 0 ? (
                <div className="text-center py-12">
                  <p className="text-muted-foreground">No employees found</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-12">NO</TableHead>
                        <TableHead>Employee</TableHead>
                        <TableHead className="text-right">KPI (75%)</TableHead>
                        <TableHead className="text-right">360° (25%)</TableHead>
                        <TableHead className="text-right">Base (100%)</TableHead>
                        <TableHead className="text-right">Own %</TableHead>
                        <TableHead className="text-right">Own Value</TableHead>
                        <TableHead className="min-w-[260px]">Shared From</TableHead>
                        <TableHead className="text-right">Shared Value</TableHead>
                        <TableHead className="text-right">Final Score</TableHead>
                        <TableHead>Rating</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredResults.map((row: any, index: number) => {
                        const empWeights =
                          employeeAssignments[row.employee.employeeId] || {};
                        const selectedItems = orderedUnits
                          .map((unit) => {
                            const weight = Number(empWeights[unit.sharedKpiId]) || 0;
                            const live = Number(unit.achievementScore) || 0;
                            return {
                              unit,
                              kind: getUnitKind(unit),
                              name: getUnitDisplayName(unit),
                              weight,
                              earned: (live / 100) * weight,
                            };
                          })
                          .filter((item) => item.weight > 0);
                        const assignedSum = selectedItems.reduce(
                          (s, item) => s + item.weight,
                          0,
                        );
                        const expectedShared = Math.max(
                          0,
                          100 - (row.result.ownPerformanceWeight ?? ownPerformanceWeight),
                        );
                        const liveSharedValue = selectedItems.reduce(
                          (s, item) => s + item.earned,
                          0,
                        );
                        const isMismatch =
                          selectedItems.length > 0 &&
                          Math.abs(assignedSum - expectedShared) >= 0.01;

                        return (
                          <TableRow key={row.employee.employeeId}>
                            <TableCell>{index + 1}</TableCell>
                            <TableCell>
                              <div className="flex items-center gap-3">
                                <UserAvatar
                                  src={row.employee.picture}
                                  alt={row.employee.fullName}
                                  size="sm"
                                />
                                <div>
                                  <p className="font-medium">{row.employee.fullName}</p>
                                  <p className="text-xs text-muted-foreground">
                                    {row.employee.title || '-'}
                                  </p>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {row.result.kpiScore?.toFixed(2) || '0.00'}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {row.result.evaluation360Score?.toFixed(2) || '0.00'}
                            </TableCell>
                            <TableCell className="text-right font-medium tabular-nums">
                              {row.result.baseScore?.toFixed(2) || '0.00'}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {row.result.ownPerformanceWeight ?? ownPerformanceWeight}%
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {row.result.ownPerformanceScore?.toFixed(2) || '0.00'}
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-col gap-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {selectedItems.map((item) => (
                                    <Badge
                                      key={item.unit.sharedKpiId}
                                      variant="secondary"
                                      className={`text-xs font-normal gap-1 ${
                                        item.kind === "division"
                                          ? "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200"
                                          : item.kind === "ssu"
                                            ? "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200"
                                            : "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200"
                                      }`}
                                    >
                                      <span>
                                        {item.name}
                                        {item.kind === "division" ? " (Div)" : ""}
                                      </span>
                                      <span className="font-semibold">
                                        {item.weight}%
                                      </span>
                                      <span className="opacity-70">
                                        (+{item.earned.toFixed(2)})
                                      </span>
                                    </Badge>
                                  ))}
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-7 px-2 text-xs gap-1"
                                    disabled={divisions.length === 0}
                                    onClick={() =>
                                      setPickerEmployee({
                                        employeeId: row.employee.employeeId,
                                        fullName: row.employee.fullName,
                                        title: row.employee.title,
                                      })
                                    }
                                  >
                                    <SlidersHorizontal className="h-3 w-3" />
                                    {selectedItems.length > 0 ? "Edit" : "Select Units"}
                                  </Button>
                                </div>
                                {isMismatch && (
                                  <span className="text-[11px] text-amber-600 dark:text-amber-400">
                                    Total {assignedSum.toFixed(1)}% / {expectedShared}% expected
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {(row.result.isPreview
                                ? liveSharedValue
                                : row.result.totalSharedKPIScore ?? liveSharedValue
                              ).toFixed(2)}
                            </TableCell>
                            <TableCell className="text-right">
                              <span
                                className={`text-lg font-bold tabular-nums ${getScoreColor(row.result.finalScore || 0)}`}
                              >
                                {row.result.finalScore?.toFixed(2) || '0.00'}
                              </span>
                            </TableCell>
                            <TableCell>
                              <Badge className={getRatingBadge(row.result.rating || '-')}>
                                {row.result.rating || '-'}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          {pickerEmployee && (
            <SharedUnitsPickerDialog
              key={pickerEmployee.employeeId}
              open={!!pickerEmployee}
              onOpenChange={(open) => {
                if (!open) setPickerEmployee(null);
              }}
              employeeName={pickerEmployee.fullName}
              employeeTitle={pickerEmployee.title}
              expectedSharedWeight={Math.max(0, 100 - ownPerformanceWeight)}
              units={orderedUnits}
              initialWeights={employeeAssignments[pickerEmployee.employeeId] || EMPTY_WEIGHTS}
              saving={savingPicker}
              onApply={(weights) =>
                handleApplySharedUnits(pickerEmployee.employeeId, weights)
              }
            />
          )}
        </>
      )}
    </div>
  );
}
