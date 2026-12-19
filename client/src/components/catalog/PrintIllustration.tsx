import { Flower2, Stamp } from "lucide-react";

// Decorative category artwork for prints that have no catalog photography.
export function PrintIllustration({ name }: { name: string }) {
    const sign = /banner|poster|flex|sign|billboard/i.test(name);
    const stamp = /stamp|seal/i.test(name);
    const invitation = /invitation|wedding|shadi|nikah/i.test(name);
    const card = /visiting|business.card|id.card/i.test(name);
    const paper = "#fffdf6";
    const gold = "#daac64";
    const ink = sign ? "#21504c" : stamp ? "#3c4e69" : "#782c40";
    const background = sign ? "#e0eae3" : stamp ? "#e0e6ec" : "#f3e8da";
    return (
        <svg
            viewBox="0 0 200 150"
            className="h-full w-full"
            aria-hidden="true"
            style={{ background, color: ink }}
        >
            <g fill="none" stroke="currentColor" opacity=".35">
                <path d="M19 29V19H29 M171 19H181V29 M19 121V131H29 M171 131H181V121" />
            </g>
            <g transform="rotate(-9 100 75)" style={{ filter: "drop-shadow(2px 5px 3px #26150624)" }}>
                {sign ? (
                    <>
                        <path fill={ink} d="M35 38H165V112H35Z" />
                        <path d="M35 88L88 57L118 77L165 49V112H35Z" fill="#67968d" />
                        <circle cx="124" cy="56" r="10" fill={gold} />
                        <path d="M35 99L88 79L122 88L165 76V112H35Z" fill="#a1beb0" />
                        <path stroke={paper} strokeWidth="4" d="M35 37H165M35 113H165" />
                    </>
                ) : stamp ? (
                    <>
                        <rect x="51" y="40" width="98" height="76" fill={paper} />
                        <circle cx="100" cy="77" r="30" fill="none" stroke={ink} strokeDasharray="2 2" />
                        <Stamp x={81} y={56} width={38} height={38} strokeWidth={1.4} />
                    </>
                ) : card ? (
                    <>
                        <rect x="40" y="30" width="98" height="56" rx="2" fill={ink} />
                        <path fill={gold} d="m64 45 12 12-12 12-12-12Z" />
                        <rect
                            x="67"
                            y="66"
                            width="98"
                            height="56"
                            rx="2"
                            fill={paper}
                            transform="rotate(13 116 94)"
                        />
                        <path
                            transform="rotate(13 116 94)"
                            stroke={ink}
                            strokeWidth="3"
                            d="M80 83H120M80 96H151M80 104H137"
                        />
                    </>
                ) : (
                    <>
                        <rect x="50" y="26" width="79" height="104" fill={ink} transform="rotate(-6 89 78)" />
                        <rect
                            x="72"
                            y="23"
                            width="77"
                            height="104"
                            fill={paper}
                            transform="rotate(12 110 75)"
                        />
                        <g transform="rotate(12 110 75)" fill="none">
                            {invitation ? (
                                <>
                                    <rect x="77" y="28" width="67" height="94" rx="23" stroke={gold} />
                                    <Flower2 x={98} y={38} width={24} height={24} strokeWidth={1.1} />
                                    <path d="M92 71H129 M86 79H135 M95 87H126" stroke={ink} strokeWidth="2" />
                                    <path d="M105 103H116" stroke={gold} strokeWidth="2" />
                                </>
                            ) : (
                                <>
                                    <path fill={ink} d="M81 33H93V45H81Z M98 35H132V38H98Z" />
                                    <path d="M98 42H118 M81 115H140" stroke={gold} strokeWidth="2" />
                                    <path
                                        d="M81 61H108 M81 71H137 M81 77H129 M81 83H138 M81 89H119"
                                        stroke={ink}
                                        strokeOpacity=".44"
                                        strokeWidth="2"
                                    />
                                </>
                            )}
                        </g>
                    </>
                )}
            </g>
        </svg>
    );
}
