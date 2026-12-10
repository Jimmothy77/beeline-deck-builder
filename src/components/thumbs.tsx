import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { retryDelayMs, thumbGate, thumbSources, THUMB_RETRIES, type ThumbGate } from "@/lib/thumb-load";

export function CardThumb({
  id,
  alt,
  className,
  gate = thumbGate,
  tag,
}: {
  id?: string | null;
  alt: string;
  className?: string;
  gate?: ThumbGate;
  /** A short word over the bottom of the card, such as "no foil map". */
  tag?: string;
}) {
  const [visible, setVisible] = useState(false);
  const [slot, setSlot] = useState(false);
  const [source, setSource] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const loaded = loadedFor === (id ?? null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const held = useRef(false);
  const sources = id ? thumbSources(id) : [];

  useEffect(() => {
    const element = rootRef.current;
    if (!element || !id) return;
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [id]);

  useEffect(() => {
    if (!id || !visible) return;
    let cancel = false;
    held.current = false;
    void gate.acquire().then(() => {
      if (cancel) {
        gate.release();
        return;
      }
      held.current = true;
      setSlot(true);
    });
    return () => {
      cancel = true;
      if (held.current) {
        held.current = false;
        gate.release();
      }
    };
  }, [gate, id, visible]);

  function releaseSlot() {
    if (!held.current) return;
    held.current = false;
    gate.release();
  }

  const waiting = !id || failed || !slot;
  // Until the picture has arrived, the card's name stands in for it: a request that is being retried
  // never shows the browser's broken-image icon.
  const src = sources[Math.min(source, sources.length - 1)];
  const showImage = !waiting && Boolean(src);

  return (
    <div ref={rootRef} className={cn("relative w-full", className)}>
      {!showImage || !loaded ? (
        <div className="flex aspect-[63/88] w-full items-center justify-center rounded-md bg-black/25 px-2 text-center text-[10px] leading-tight text-muted-foreground">
          {alt}
        </div>
      ) : null}
      {showImage ? (
        <img
          key={`${src}:${attempt}`}
          src={src}
          alt={alt}
          loading="eager"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => {
            setLoadedFor(id ?? null);
            releaseSlot();
          }}
          onError={() => {
            if (attempt + 1 < THUMB_RETRIES) {
              window.setTimeout(() => setAttempt((value) => value + 1), retryDelayMs(attempt));
              return;
            }
            if (source + 1 < sources.length) {
              setSource((value) => value + 1);
              setAttempt(0);
              return;
            }
            setFailed(true);
            releaseSlot();
          }}
          className={loaded ? "aspect-[63/88] w-full rounded-md bg-black/20 object-cover" : "pointer-events-none absolute inset-0 h-full w-full opacity-0"}
        />
      ) : null}
      {tag ? (
        <span data-thumb-tag="" className="pointer-events-none absolute inset-x-1 bottom-1 rounded bg-black/75 px-1 py-0.5 text-center text-[9px] leading-tight font-medium text-white lg:text-[11px]">
          {tag}
        </span>
      ) : null}
    </div>
  );
}
