"use client";

import { useState, useEffect, useCallback } from "react";
import { getCurrentCoordinates, geolocationErrorMessage } from "@/utils/geolocation";

export interface UserLocation {
  address: string;
  coords?: { lat: number; lng: number };
  accuracyMeters?: number;
}

export type LocationPermissionState = "prompt" | "requesting" | "granted" | "denied" | "unavailable";

const EMPTY_LOCATION: UserLocation = { address: "Choose a delivery location" };

export function useUserLocation() {
  const [currentLocation, setCurrentLocation] = useState<UserLocation | null>(null);
  const [permissionState, setPermissionState] = useState<LocationPermissionState>("prompt");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isOnboardingCompleted, setIsOnboardingCompleted] = useState(true);
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const completed = localStorage.getItem("nws_onboarding_completed") === "true";
    setIsOnboardingCompleted(completed);
    const storedLoc = localStorage.getItem("nws_user_location");
    if (storedLoc) {
      try {
        const parsed = JSON.parse(storedLoc) as UserLocation;
        if (parsed.address && parsed.coords && Number.isFinite(parsed.coords.lat) && Number.isFinite(parsed.coords.lng)) {
          setCurrentLocation(parsed);
          setPermissionState("granted");
          return;
        }
        if (parsed.address) setCurrentLocation({ address: parsed.address });
      } catch {
        // Ignore invalid saved location data.
      }
    }
    if (!completed) setPermissionState("prompt");
  }, []);

  const requestBrowserLocation = useCallback(async (): Promise<boolean> => {
    setPermissionState("requesting");
    setErrorMessage(null);
    try {
      const fix = await getCurrentCoordinates();
      const newLocation: UserLocation = {
        address: `Near Pin (${fix.latitude.toFixed(4)}, ${fix.longitude.toFixed(4)})`,
        coords: { lat: fix.latitude, lng: fix.longitude },
        accuracyMeters: fix.accuracyMeters ?? undefined,
      };
      setCurrentLocation(newLocation);
      setPermissionState("granted");
      setIsOnboardingCompleted(true);
      setIsLocationModalOpen(false);
      localStorage.setItem("nws_user_location", JSON.stringify(newLocation));
      localStorage.setItem("nws_onboarding_completed", "true");
      sessionStorage.setItem("nws:request-location", JSON.stringify({ location: newLocation.address, coords: newLocation.coords }));
      return true;
    } catch (err: unknown) {
      const msg = geolocationErrorMessage(err);
      setErrorMessage(msg);
      if (typeof window !== "undefined" && "navigator" in window && "permissions" in navigator) {
        try {
          const status = await navigator.permissions.query({ name: "geolocation" });
          if (status.state === "denied") {
            setPermissionState("denied");
            return false;
          }
        } catch {
          // Permissions API is optional.
        }
      }
      setPermissionState("unavailable");
      return false;
    }
  }, []);

  const setManualLocation = useCallback((address: string, coords?: { lat: number; lng: number }) => {
    const loc: UserLocation = { address: address.trim(), ...(coords ? { coords } : {}) };
    setCurrentLocation(loc);
    setPermissionState(coords ? "granted" : "unavailable");
    setIsOnboardingCompleted(true);
    setIsLocationModalOpen(false);
    setErrorMessage(null);
    localStorage.setItem("nws_user_location", JSON.stringify(loc));
    localStorage.setItem("nws_onboarding_completed", "true");
    sessionStorage.setItem("nws:request-location", JSON.stringify({ location: loc.address, coords: loc.coords }));
  }, []);

  const dismissOnboarding = useCallback(() => {
    setIsOnboardingCompleted(true);
    localStorage.setItem("nws_onboarding_completed", "true");
  }, []);

  return {
    currentLocation: currentLocation ?? EMPTY_LOCATION,
    permissionState,
    errorMessage,
    isOnboardingCompleted,
    isLocationModalOpen,
    setIsLocationModalOpen,
    requestBrowserLocation,
    setManualLocation,
    dismissOnboarding,
  };
}
