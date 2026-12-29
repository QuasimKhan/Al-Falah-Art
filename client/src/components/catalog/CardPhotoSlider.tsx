import { useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { scrollBehavior } from "../../lib/motion";
import { useLanguage, useWords } from "../../lib/studio";
import { ProductImage } from "./ProductImage";

// Move only this rail. scrollIntoView would also scroll the page or outer list.
function center(rail: HTMLElement | null, index: number, behavior: ScrollBehavior = "instant") {
    const item = rail?.children[index];
    if (!rail || !item) return;
    const box = rail.getBoundingClientRect(), child = item.getBoundingClientRect();
    rail.scrollBy({ left: child.left + child.width / 2 - box.left - box.width / 2, behavior });
}

export function CardPhotoSlider({ photos, alt, illustration }: { photos: string[]; alt: string; illustration: string }) {
    const rtl = useLanguage().locale === "ur";
    const t = useWords();
    const [index, setIndex] = useState(0);
    const track = useRef<HTMLDivElement>(null);
    const dots = useRef<HTMLDivElement>(null);
    const active = useRef(index);
    const alignedWidth = useRef(0);
    const count = photos.length;
    useLayoutEffect(() => {
        center(dots.current, index);
    }, [index]);
    useLayoutEffect(() => {
        const rail = track.current;
        if (!rail) return;
        const realign = () => {
            alignedWidth.current = rail.clientWidth;
            center(rail, active.current);
            center(dots.current, active.current);
        };
        realign();
        const observer = new ResizeObserver(realign);
        observer.observe(rail);
        return () => observer.disconnect();
    }, [count, rtl]);

    function select(next: number) {
        const target = (next + count) % count;
        active.current = target;
        setIndex(target);
        center(track.current, target, scrollBehavior());
    }
    function sync() {
        const rail = track.current;
        // The old scroll offset can fire at the new width before ResizeObserver
        // realigns the rail. It doesn't represent a new choice.
        if (!rail?.clientWidth || rail.clientWidth !== alignedWidth.current) return;
        const left = rail.getBoundingClientRect().left;
        const distances = Array.from(rail.children, item => Math.abs(item.getBoundingClientRect().left - left));
        active.current = distances.indexOf(Math.min(...distances));
        setIndex(active.current);
    }
    const position = (n: number) => t(`Photo ${n} of ${count}`, `${count} में से फ़ोटो ${n}`, `${count} میں سے تصویر ${n}`);
    return (
        <div className="card-slider" dir={rtl ? "rtl" : "ltr"}>
            <div className="card-track" ref={track} role="region" tabIndex={0}
                aria-label={t("Photos of ", "फ़ोटो · ", "تصاویر · ") + alt} onScroll={sync}
                onKeyDown={event => {
                    if (event.altKey || event.ctrlKey || event.metaKey) return;
                    switch (event.key) {
                        case "Home": select(0); break;
                        case "End": select(count - 1); break;
                        case "ArrowLeft": select(index + (rtl ? 1 : -1)); break;
                        case "ArrowRight": select(index + (rtl ? -1 : 1)); break;
                        default: return;
                    }
                    event.preventDefault();
                }}>
                {photos.map((src, i) => (
                    <div key={src} className="h-full w-full shrink-0 snap-center" aria-hidden={i !== index}>
                        <ProductImage src={src} alt={alt} illustration={illustration} className="h-full w-full" />
                    </div>
                ))}
            </div>
            <span className="sr-only" role="status" aria-atomic="true">{position(index + 1)}</span>
            <button type="button" className="card-arrow start-2" onClick={() => select(index - 1)}
                aria-label={t("Previous photo", "पिछली फ़ोटो", "پچھلی تصویر")}>
                <ChevronLeft size={16} className="rtl:rotate-180" />
            </button>
            <button type="button" className="card-arrow end-2" onClick={() => select(index + 1)}
                aria-label={t("Next photo", "अगली फ़ोटो", "اگلی تصویر")}>
                <ChevronRight size={16} className="rtl:rotate-180" />
            </button>
            <div className="card-dots" ref={dots} onKeyDown={event => {
                if (event.altKey || event.metaKey || event.ctrlKey) return;
                const current = Array.from(event.currentTarget.children).indexOf(event.target as Element);
                const next = event.key === "Home" ? 0 : event.key === "End" ? count - 1 :
                    event.key === "ArrowLeft" ? current + (rtl ? 1 : -1) :
                    event.key === "ArrowRight" ? current + (rtl ? -1 : 1) : null;
                if (next === null) return;
                event.preventDefault();
                select(next);
                dots.current?.querySelectorAll("button")[(next + count) % count]?.focus({ preventScroll: true });
            }}>
                {photos.map((src, i) => (
                    <button type="button" key={src} aria-label={position(i + 1)} aria-current={i === index || undefined}
                        onClick={() => select(i)}>
                        <span aria-hidden="true" />
                    </button>
                ))}
            </div>
        </div>
    );
}
