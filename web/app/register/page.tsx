import { Suspense } from "react";
import { Spinner } from "@/components/ui/Spinner";
import { PorterAuthFlow } from "@/features/auth/components/PorterAuthFlow";

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-24">
          <Spinner />
        </div>
      }
    >
      <div id="credentials">
        <PorterAuthFlow initialMode="register" />
      </div>
    </Suspense>
  );
}
