import { useLabels } from "../../lib/labels";
import { useEffect, useRef, useState } from "react";
import { PrintIllustration } from "./PrintIllustration";
import { ImageOff } from "lucide-react";

interface ProductImageProps {
    src?: string;
    alt: string;
    className?: string;
    illustration?: string;
    priority?: boolean;
}

export function ProductImage({ src, alt, illustration, priority = false, className = "" }: ProductImageProps) {
    const tr = useLabels();
    const [failed, setFailed] = useState<string>();

    return (
        <div
            className={`flex shrink-0 items-center justify-center overflow-hidden bg-muted ${className}`}
        >
            {src && src !== failed ? (
                <img
                    src={src}
                    alt={alt}
                    className="h-full w-full object-contain"
                    loading={priority ? "eager" : "lazy"}
                    fetchPriority={priority ? "high" : "auto"}
                    onError={() => setFailed(src)}
                />
            ) : illustration ? (
                <div role="img" className="size-full" aria-label={`${alt} ${tr("Image unavailable")}`}>
                    <PrintIllustration name={illustration} />
                </div>
            ) : (
                <div
                    role="img"
                    aria-label={`${alt} ${tr("Image unavailable")}`}
                    className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center text-muted-foreground"
                >
                    <ImageOff aria-hidden="true" className="h-5 w-5" />
                    <span className="text-caption leading-tight">{tr("Image unavailable")}</span>
                </div>
            )}
        </div>
    );
}

export function ProductImageFilePreview({
    file,
    alt,
    className = "",
}: {
    file: File;
    alt: string;
    className?: string;
}) {
    const image = useRef<HTMLImageElement>(null);

    useEffect(() => {
        const objectUrl = URL.createObjectURL(file);
        if (image.current) image.current.src = objectUrl;
        return () => URL.revokeObjectURL(objectUrl);
    }, [file]);

    return (
        <div
            className={`inline-flex max-h-80 max-w-full items-center justify-center overflow-hidden bg-muted ${className}`}
        >
            <img ref={image} alt={alt} className="block h-auto max-h-80 w-auto max-w-full object-contain" />
        </div>
    );
}
