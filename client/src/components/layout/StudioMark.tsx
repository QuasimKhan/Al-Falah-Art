// The folds of an invitation fan out into the petals of a lotus.
export function StudioMark({ className }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 56 48" aria-hidden="true" fill="none">
            <path
                fill="currentColor"
                d="M28 3C20 13 19 23 28 36C37 23 36 13 28 3ZM11 11C10 24 15 33 26 38C21 28 20 20 21 17Z
            M45 11L35 17C36 20 35 28 30 38C41 33 46 24 45 11Z"
            />
            <path
                d="M2 22C5 34 13 41 27 41C16 37 11 30 10 25ZM54 22L46 25C45 30 40 37 29 41C43 41 51 34 54 22Z"
                fill="#ae793b"
            />
            <path d="M28 14V32M19 44H37" stroke="#c99350" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
    );
}
