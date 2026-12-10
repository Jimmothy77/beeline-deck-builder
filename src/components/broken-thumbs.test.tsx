/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlyoutLayer, type FlyoutShown } from "@/components/CardFlyout";
import { CardThumb } from "@/components/thumbs";
import { ThumbGate } from "@/lib/thumb-load";

class Visible {
  private callback: IntersectionObserverCallback;
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
  }
  observe() {
    this.callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
  disconnect() {}
}

describe("a thumbnail Drive can't make (a big PDF has none)", () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal("IntersectionObserver", Visible);
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });

  it("shows the card's name, not a broken image, until the picture has loaded", async () => {
    await act(async () => {
      root.render(<CardThumb id="made-up-file" alt="Ancient Tomb (City Ruins)" gate={new ThumbGate(2)} />);
    });
    await act(async () => {
      await Promise.resolve();
    });
    const image = () => host.querySelector("img")!;
    expect(image().className).toContain("opacity-0");
    expect(host.textContent).toContain("Ancient Tomb (City Ruins)");
    await act(async () => {
      image().dispatchEvent(new Event("load"));
    });
    expect(image().className).not.toContain("opacity-0");
    expect(host.textContent).not.toContain("Ancient Tomb (City Ruins)");
  });

  it("the pop-up says which card it is when neither size comes, and never draws a broken image", async () => {
    const shown: FlyoutShown = {
      card: { key: "k", front: "made-up-file", alt: "Basalt Monolith (Access Point Transporter)" },
      placement: { left: 0, top: 0, width: 300, height: 420, side: "right" },
      layout: { front: { width: 300, height: 420 }, back: null, size: { width: 300, height: 420 } },
      back: null,
      origin: { x: 0, y: 0 },
      reducedMotion: true,
    };
    await act(async () => {
      root.render(<FlyoutLayer shown={shown} />);
    });
    const fail = async () => {
      await act(async () => {
        for (const image of host.querySelectorAll("img")) image.dispatchEvent(new Event("error"));
      });
    };
    await fail();
    await fail();
    expect(host.querySelector("[data-flyout-missing]")?.textContent).toContain("Basalt Monolith");
    expect(host.querySelectorAll("img")).toHaveLength(0);
  });
});
