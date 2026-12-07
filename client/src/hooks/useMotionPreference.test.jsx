import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useMotionPreference } from "./useMotionPreference.js";

/**
 * Stands in for the device's own setting. It reports whether the device asks
 * for less movement, keeps the listener the hook registers, as a browser does,
 * and lets a test change the setting afterwards.
 *
 * @param {boolean} reduced - Whether the device asks for less movement.
 */
function stubDevice(reduced) {
  /** @type {Set<(event: { matches: boolean }) => void>} */
  const listeners = new Set();
  vi.stubGlobal("matchMedia", () => ({
    matches: reduced,
    addEventListener(_type, listener) {
      listeners.add(listener);
    },
    removeEventListener(_type, listener) {
      listeners.delete(listener);
    },
  }));

  return {
    /** The device changes its setting. */
    changesTo: (matches) => {
      act(() => {
        for (const listener of listeners) listener({ matches });
      });
    },
    listeners: () => listeners.size,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useMotionPreference", () => {
  it("follows the device setting until the visitor chooses (requirement N5)", () => {
    const device = stubDevice(false);
    const { result } = renderHook(() => useMotionPreference());

    expect(result.current[0]).toBe(false);

    device.changesTo(true);
    expect(result.current[0]).toBe(true);

    device.changesTo(false);
    expect(result.current[0]).toBe(false);
  });

  it("keeps the visitor's choice when the device setting changes afterwards (requirement N5)", () => {
    const device = stubDevice(false);
    const { result } = renderHook(() => useMotionPreference());

    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);

    // The device says nothing is wrong with movement. The visitor said otherwise.
    device.changesTo(false);
    expect(result.current[0]).toBe(true);
    expect(window.localStorage.getItem("mondrian.motion")).toBe("reduced");
  });

  it("uses the remembered choice in preference to the device, and stops listening to the device", () => {
    window.localStorage.setItem("mondrian.motion", "reduced");
    const device = stubDevice(false);
    const { result } = renderHook(() => useMotionPreference());

    expect(result.current[0]).toBe(true);
    expect(device.listeners()).toBe(0);
  });

  it("ignores a remembered choice that says nothing, rather than believing it", () => {
    // Whatever wrote this, it was not this page. The device is believed instead.
    window.localStorage.setItem("mondrian.motion", "banana");
    const device = stubDevice(true);
    const { result } = renderHook(() => useMotionPreference());

    expect(result.current[0]).toBe(true);

    device.changesTo(false);
    expect(result.current[0]).toBe(false);
  });

  it("stops listening when it goes away", () => {
    const device = stubDevice(false);
    const { unmount } = renderHook(() => useMotionPreference());

    expect(device.listeners()).toBe(1);
    unmount();
    expect(device.listeners()).toBe(0);
  });

  it("tells the stylesheet, which switches the transitions off", () => {
    stubDevice(false);
    const { result } = renderHook(() => useMotionPreference());

    expect(document.documentElement).toHaveAttribute("data-motion", "full");

    act(() => result.current[1](true));
    expect(document.documentElement).toHaveAttribute("data-motion", "reduced");
  });
});
