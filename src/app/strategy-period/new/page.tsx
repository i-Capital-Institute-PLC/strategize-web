"use client";
import Logo from "@/components/Logo";
import AddNewStrategyForm from "@/components/strategy-period/AddNewStrategyForm";
import { useVerifiedCurrentUser } from "@/hooks/auth/useVerifiedCurrentUser";

export default function AddNewStrategyPage() {
  const { loading, shouldRedirectToAuth } = useVerifiedCurrentUser();

  if (loading || shouldRedirectToAuth) {
    return null;
  }

  return (
    <div className="min-h-screen bg-white dark:bg-[#09090b] p-4 flex flex-col">
      {/* Logo at the top left */}
      <div className="w-full flex items-center mb-2">
        <Logo />
      </div>
      {/* Centered form section */}
      <div className="flex flex-col items-center justify-center flex-1">
        <h1 className="text-2xl md:text-3xl font-bold text-center mb-2">
          Add Strategic Period
        </h1>
        <p className="text-sm text-gray-500 text-center mb-10">
          Define a new period under your active strategic plan.
        </p>
        <AddNewStrategyForm />
      </div>
    </div>
  );
}
