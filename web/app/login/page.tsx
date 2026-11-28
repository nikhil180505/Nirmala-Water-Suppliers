import { Suspense } from "react";
import { Spinner } from "@/components/ui/Spinner";
import { LoginForm } from "@/features/auth/components/LoginForm";

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-24">
          <Spinner />
        </div>
      }
    >
      <div id="credentials">
        <LoginForm />
      </div>
    </Suspense>
  );
}
