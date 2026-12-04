"use client";
import Logo from "@/components/Logo";
import StrategyPeriodGrid from "@/components/strategy-period/StrategyPeriodGrid";
import NewStrategyButton from "@/components/strategy-period/NewStrategyButton";
import { useAuthStore } from "@/stores";
import { useVerifiedCurrentUser } from "@/hooks/auth/useVerifiedCurrentUser";

export default function StrategyPeriodPage() {
  // Fetch user data and sync to store
  const { loading, shouldRedirectToAuth } = useVerifiedCurrentUser();

  const user = useAuthStore((state) => state.user);
  const canManagePeriods = user?.role === "SUPER_ADMIN";

  if (loading || shouldRedirectToAuth) {
    return null;
  }

  return (
    <>
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#09090b] flex flex-col">
      {/* Header with Logo */}
      <div className="w-full px-6 py-6 md:px-12 md:py-8">
        <Logo width={120} height={30} />
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col items-center justify-start px-4 py-8 md:py-12">
        <div className="w-full max-w-6xl mx-auto">
          <h1 className="text-2xl md:text-3xl lg:text-4xl font-semibold text-center mb-12 md:mb-16 text-[#11181C] dark:text-gray-100">
            Choose Strategy
          </h1>
          
          <StrategyPeriodGrid />
          
          {canManagePeriods && (
            <div className="flex justify-center mt-12 md:mt-16">
              <NewStrategyButton />
            </div>
          )}
        </div>
      </div>
    </div>
    </>
  );
}
