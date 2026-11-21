import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";

interface ProductImageProps {
    src?: string;
    alt: string;
    className?: string;
}

export function ProductImage({ src, alt, className = "" }: ProductImageProps) {
    const [hasError, setHasError] = useState(false);

    useEffect(() => setHasError(false), [src]);

    return (
        <div className={`flex shrink-0 items-center justify-center overflow-hidden bg-[#eee5d9] ${className}`}>
            {src && !hasError ? (
                <img
                    src={src}
                    alt={alt}
                    className="h-full w-full object-contain"
                    loading="lazy"
                    onError={() => setHasError(true)}
                />
            ) : (
                <div role="img" aria-label={`${alt} image unavailable`} className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center text-[#8a7d70]">
                    <ImageOff aria-hidden="true" className="h-5 w-5" />
                    <span className="text-[10px] leading-tight">Image unavailable</span>
                </div>
            )}
        </div>
    );
}

export function ProductImageFilePreview({ file, alt, className = "" }: { file: File; alt: string; className?: string }) {
    const [src, setSrc] = useState<string>();

    useEffect(() => {
        const objectUrl = URL.createObjectURL(file);
        setSrc(objectUrl);
        return () => URL.revokeObjectURL(objectUrl);
    }, [file]);

    return (
        <div className={`inline-flex max-h-80 max-w-full items-center justify-center overflow-hidden bg-[#eee5d9] ${className}`}>
            {src && <img src={src} alt={alt} className="block h-auto max-h-80 w-auto max-w-full object-contain" />}
        </div>
    );
}
