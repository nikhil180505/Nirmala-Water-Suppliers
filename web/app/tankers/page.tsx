import { Suspense } from "react";
import { Spinner } from "@/components/ui/Spinner";
import { TankersBrowseContent } from "@/features/tankers/components/TankersBrowseContent";

export default function TankersPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-24">
          <Spinner />
        </div>
      }
    >
      <TankersBrowseContent />
    </Suspense>
  );
}
