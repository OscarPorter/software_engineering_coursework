import { useCallback, useEffect, useState } from "react";

/** Remembers the visitor's choice in the browser. */
const STORAGE_KEY = "mondrian.motion";

/** The device setting that asks for less movement. */
const MEDIA_QUERY = "(prefers-reduced-motion: reduce)";

/**
 * @returns {boolean} Whether the visitor's device asks for less movement.
 */
function devicePrefersReducedMotion() {
  return typeof window.matchMedia === "function" && window.matchMedia(MEDIA_QUERY).matches;
}

/**
 * @returns {"reduced" | "full" | null} The visitor's saved choice, if there is one.
 */
function readChoice() {
  try {
    const choice = window.localStorage.getItem(STORAGE_KEY);
    return choice === "reduced" || choice === "full" ? choice : null;
  } catch {
    // Storage can be unavailable. The choice then lasts for this visit only.
    return null;
  }
}

/**
 * @param {"reduced" | "full"} choice - The choice to remember.
 */
function writeChoice(choice) {
  try {
    window.localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // Storage can be unavailable. The choice then lasts for this visit only.
  }
}

/**
 * Whether movement should be reduced, and a way to change it.
 *
 * Until the visitor chooses, the device's own setting is followed. A choice is
 * remembered for the next visit (requirement N5).
 *
 * @returns {[boolean, (reduced: boolean) => void]} Whether movement is reduced,
 * and how to change it.
 */
export function useMotionPreference() {
  const [reduced, setReduced] = useState(() => {
    const choice = readChoice();
    return choice === null ? devicePrefersReducedMotion() : choice === "reduced";
  });

  // Tell the stylesheet, which switches off transitions and animations.
  useEffect(() => {
    document.documentElement.dataset.motion = reduced ? "reduced" : "full";
  }, [reduced]);

  // Follow the device setting for as long as the visitor has not chosen.
  useEffect(() => {
    if (readChoice() !== null || typeof window.matchMedia !== "function") return undefined;

    const query = window.matchMedia(MEDIA_QUERY);
    /** @param {MediaQueryListEvent} event */
    const follow = (event) => {
      // The visitor may have chosen since this listener was registered. Their choice stands.
      if (readChoice() === null) setReduced(event.matches);
    };

    query.addEventListener("change", follow);
    return () => query.removeEventListener("change", follow);
  }, []);

  const setReducedMotion = useCallback((value) => {
    writeChoice(value ? "reduced" : "full");
    setReduced(value);
  }, []);

  return [reduced, setReducedMotion];
}
