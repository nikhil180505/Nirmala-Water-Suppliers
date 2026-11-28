"use client";

import { useContext } from "react";
import { AuthContext } from "@/app/providers";

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider (check app/layout.tsx).");
  }
  return context;
}
