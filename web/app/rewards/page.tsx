"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/ui/Spinner";

export default function RewardsPage() {
  const router = useRouter();

  useEffect(() => {
    // Rewards program is retired; redirect to home page
    router.replace("/");
  }, [router]);

  return (
    <div className="flex min-h-[50vh] items-center justify-center py-24">
      <Spinner />
    </div>
  );
}
