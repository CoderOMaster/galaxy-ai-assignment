import { UserButton } from "@clerk/nextjs";
import DashboardClient from "./dashboard-client";

export default function DashboardPage() {
  return (
    <div className="min-h-screen bg-[#0b0d12] text-neutral-100">
      <header className="flex h-14 items-center justify-between border-b border-white/10 px-5">
        <div className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 text-sm font-bold">
            Py
          </span>
          <span className="text-sm font-semibold">Workflows</span>
        </div>
        <UserButton afterSignOutUrl="/sign-in" />
      </header>
      <DashboardClient />
    </div>
  );
}
