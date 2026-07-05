import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { UserButton } from "@clerk/nextjs";
import WorkflowBuilder from "../workflow-builder";

export default async function WorkflowPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <div className="h-screen overflow-hidden bg-[#f6f6f8] text-gray-900">
      <header className="flex h-12 items-center justify-between border-b border-gray-200 bg-white px-3">
        <Link href="/dashboard" className="flex items-center gap-2 text-gray-500 hover:text-gray-800">
          <ArrowLeft className="size-4" />
          <span className="flex items-center gap-1.5 text-sm font-semibold text-gray-800">
            <span className="flex size-5 items-center justify-center rounded bg-gradient-to-br from-violet-500 to-fuchsia-500 text-[11px] font-bold text-white">
              Py
            </span>
            Dashboard
          </span>
        </Link>
        <UserButton afterSignOutUrl="/sign-in" />
      </header>
      <WorkflowBuilder workflowId={id} />
    </div>
  );
}
