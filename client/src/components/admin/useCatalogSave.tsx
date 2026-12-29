import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { apiClient } from "../../lib/axios";
import { saveCatalogEdit, type Decision, type Editable } from "../../lib/catalogEdit";
import { CatalogComparison, type Review } from "./CatalogComparison";

export function useCatalogSave() {
    const [review, setReview] = useState<Review>();
    const pending = useRef<Review["decide"] | undefined>(undefined);
    const mounted = useRef(false);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            pending.current?.("keep");
        };
    }, []);
    function save<T extends Editable>(path: string, base: T, draft: object) {
        return saveCatalogEdit(apiClient, path, base, draft, comparison => new Promise(resolve => {
            // A late conflict may arrive after the editor and its dialog unmount.
            if (!mounted.current) return resolve("keep");
            pending.current?.("keep");
            const decide = (choice: Decision) => {
                pending.current = undefined;
                if (mounted.current) setReview(undefined);
                resolve(choice);
            };
            pending.current = decide;
            setReview({ ...comparison, decide });
        }));
    }
    return { save, dialog: review && createPortal(<CatalogComparison review={review} />, document.body) };
}
