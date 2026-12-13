"use client";

import { useOptimistic, useTransition } from "react";
import { setTitleState, type StateField } from "@/app/actions";

type State = Record<StateField, boolean>;

const ICONS: Record<StateField, React.ReactNode> = {
  favorite: <path d="M10 17s-6.5-3.9-6.5-8.6A3.6 3.6 0 0 1 10 6.2a3.6 3.6 0 0 1 6.5 2.2C16.5 13.1 10 17 10 17z" />,
  watchlist: <path d="M5.5 3h9v14l-4.5-3.2L5.5 17z" />,
  watched: <path d="M4 10.5l3.8 3.8L16 6" />,
  hidden: (
    <>
      <path d="M2.5 10s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5z" />
      <path d="M3.5 16.5l13-13" />
    </>
  ),
};

const LABELS: Record<StateField, [string, string]> = {
  favorite: ["Add to favorites", "Remove from favorites"],
  watchlist: ["Add to watchlist", "Remove from watchlist"],
  watched: ["Mark as watched", "Mark as not watched"],
  hidden: ["Hide this title", "Show this title again"],
};

const SHORT: Record<StateField, string> = {
  favorite: "Favorite",
  watchlist: "Watchlist",
  watched: "Watched",
  hidden: "Hide",
};

export function StatusButtons({
  titleId,
  state,
  variant = "compact",
}: {
  titleId: number;
  state: State;
  variant?: "compact" | "labeled";
}) {
  const [optimistic, apply] = useOptimistic(state, (s: State, [f, v]: [StateField, boolean]) => ({ ...s, [f]: v }));
  const [, startTransition] = useTransition();

  const toggle = (field: StateField) => {
    const value = !optimistic[field];
    startTransition(async () => {
      apply([field, value]);
      await setTitleState(titleId, field, value);
    });
  };

  const fields: StateField[] = ["favorite", "watchlist", "watched", "hidden"];
  return (
    <div className={variant === "labeled" ? "flex flex-wrap gap-2" : "flex gap-1"}>
      {fields.map((f) => {
        const on = optimistic[f];
        const color = on ? (f === "hidden" ? "text-warn" : "text-lamp") : "text-mute hover:text-paper";
        const fillIcon = on && (f === "favorite" || f === "watchlist");
        return (
          <button
            key={f}
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggle(f);
            }}
            aria-pressed={on}
            aria-label={LABELS[f][on ? 1 : 0]}
            title={LABELS[f][on ? 1 : 0]}
            className={
              variant === "labeled"
                ? `flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${
                    on ? (f === "hidden" ? "border-warn/60 text-warn" : "border-lamp/60 text-lamp") : "border-line text-paper hover:border-mute"
                  }`
                : `grid h-9 w-9 place-items-center rounded-full transition-colors hover:bg-dusk-2 ${color}`
            }
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 20 20"
              fill={fillIcon ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {ICONS[f]}
            </svg>
            {variant === "labeled" && <span>{on && f === "hidden" ? "Hidden" : SHORT[f]}</span>}
          </button>
        );
      })}
    </div>
  );
}
