import { useLabels } from "../../lib/labels";
import { useState, type ComponentProps } from "react";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import type { UseFormRegisterReturn } from "react-hook-form";

type Direction = "auto" | "ltr" | "rtl";
interface SharedProps {
    label: string;
    registration: UseFormRegisterReturn;
    required?: boolean;
    onDirectionChange?: (name: string, direction: Direction) => void;
    direction?: Direction;
    placeholder?: string;
}

function DirectionControl({ label, direction, setDirection }: {
    label: string; direction: Direction; setDirection: (value: Direction) => void;
}) {
    const tr = useLabels();
    return <label className="inline-flex items-center gap-1.5 text-caption font-normal text-muted-foreground">{tr("Text direction")}<select aria-label={`${label} ${tr("Text direction").toLowerCase()}`} value={direction} onChange={(event) => {
            const next = event.target.value as Direction;
            setDirection(next);
        }} className="rounded border border-input bg-white px-1.5 py-1 text-xs text-foreground">
            <option value="auto">{tr("Auto")}</option><option value="ltr">{tr("Left to right")}</option><option value="rtl">{tr("Right to left")}</option>
        </select>
    </label>;
}

export function DirectionalInput({ label, registration, required, onDirectionChange, direction: directionOverride, placeholder, ...inputProps }: SharedProps & Omit<ComponentProps<typeof Input>, "name">) {
    const [localDirection, setLocalDirection] = useState<Direction>("auto");
    const direction = directionOverride ?? localDirection;
    const setDirection = (value: Direction) => { setLocalDirection(value); onDirectionChange?.(registration.name, value); };
    const showDirection = !["date", "time", "number"].includes(String(inputProps.type ?? "text"));
    return <div className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><label htmlFor={registration.name} className="text-sm font-medium text-foreground">{label}{required ? " *" : ""}</label>{showDirection && <DirectionControl label={label} direction={direction} setDirection={setDirection} />}</div><Input id={registration.name} dir={direction} required={required} placeholder={placeholder} {...registration} {...inputProps} className={`min-h-11 border-input bg-white text-foreground placeholder:text-input focus-visible:border-primary focus-visible:ring-primary/20 ${inputProps.className || ""}`} /></div>;
}

export function DirectionalTextarea({ label, registration, required, onDirectionChange, direction: directionOverride, placeholder, ...textareaProps }: SharedProps & Omit<ComponentProps<typeof Textarea>, "name">) {
    const [localDirection, setLocalDirection] = useState<Direction>("auto");
    const direction = directionOverride ?? localDirection;
    const setDirection = (value: Direction) => { setLocalDirection(value); onDirectionChange?.(registration.name, value); };
    return <div className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><label htmlFor={registration.name} className="text-sm font-medium text-foreground">{label}{required ? " *" : ""}</label><DirectionControl label={label} direction={direction} setDirection={setDirection} /></div><Textarea id={registration.name} dir={direction} required={required} placeholder={placeholder} {...registration} {...textareaProps} className={`min-h-28 border-input bg-white text-foreground placeholder:text-input focus-visible:border-primary focus-visible:ring-primary/20 ${textareaProps.className || ""}`} /></div>;
}
