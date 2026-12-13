import { useEffect, useRef, useState } from "react";
import { Sparkles, Send, Bot } from "lucide-react";
import { SectionHeading } from "./shared";

// What the AI in BudgetIQ actually does: voice entry (speech -> draft entries) and
// category suggestions for spending left in Others. Keep these examples to real features.
const EXCHANGES: { prompt: string; response: string }[] = [
  {
    prompt: "“Petrol dhai hazaar, kal”",
    response: "Draft ready: Fuel · ₹2,500 · yesterday, note “petrol”. Check it and tap Add.",
  },
  {
    prompt: "“Sabzi 300 and doodh 60”",
    response: "Two drafts: Groceries ₹300 “sabzi” and Groceries ₹60 “doodh”, both dated today.",
  },
  {
    prompt: "“Swiggy 450 last Friday”",
    response: "Draft ready: Eating out · ₹450 · last Friday's date, note “Swiggy”.",
  },
  {
    prompt: "Sort my Others",
    response: "23 entries in Others. “Blinkit order” looks like Groceries; “Uber office” looks like Travel. You filed “Netflix” under Subscriptions before. Nothing moves until you confirm.",
  },
];

export default function AISection() {
  const [active, setActive] = useState(0);
  const [thinking, setThinking] = useState(true);
  const [typed, setTyped] = useState("");
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const typer = useRef<ReturnType<typeof setInterval> | null>(null);

  // Drive one prompt: brief "thinking" pause → typewriter answer → advance.
  useEffect(() => {
    const clearAll = () => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
      if (typer.current) clearInterval(typer.current);
    };
    setThinking(true);
    setTyped("");
    const full = EXCHANGES[active].response;

    timers.current.push(
      setTimeout(() => {
        setThinking(false);
        let i = 0;
        typer.current = setInterval(() => {
          i += 1;
          setTyped(full.slice(0, i));
          if (i >= full.length) {
            if (typer.current) clearInterval(typer.current);
            timers.current.push(
              setTimeout(() => setActive((a) => (a + 1) % EXCHANGES.length), 3000),
            );
          }
        }, 16);
      }, 850),
    );

    return clearAll;
  }, [active]);

  const typing = !thinking && typed.length < EXCHANGES[active].response.length;

  return (
    <section id="ai" className="relative scroll-mt-20 overflow-hidden py-16 sm:py-24">
      <div
        aria-hidden
        className="lp-pulse-glow pointer-events-none absolute top-[30%] left-1/2 h-[520px] w-[820px] max-w-[120vw] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(180,83,15,0.13),transparent)] blur-2xl dark:bg-[radial-gradient(closest-side,rgba(224,145,92,0.16),transparent)]"
      />
      <div className="relative mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow={
            <>
              <Sparkles size={14} /> AI in BudgetIQ
            </>
          }
          title={
            <>
              Say it, and it's{" "}
              <span className="bg-gradient-to-r from-teal-600 to-amber-700 bg-clip-text text-transparent dark:from-teal-400 dark:to-amber-500">
                logged
              </span>
            </>
          }
          subtitle="Speak an expense in English, Hindi or Hinglish and BudgetIQ drafts the entry. Anything left in Others gets a suggested category from its note. You confirm every one."
          className="mb-12 sm:mb-14"
        />

        <div className="grid items-start gap-5 lg:grid-cols-2">
          {/* Prompt chips */}
          <div>
            <div className="mb-3 text-xs font-bold tracking-wider text-slate-400">TRY SAYING…</div>
            <div className="flex flex-col gap-3">
              {EXCHANGES.map((e, i) => {
                const on = i === active;
                return (
                  <button
                    key={e.prompt}
                    onClick={() => setActive(i)}
                    className={`flex w-full items-center gap-3 rounded-2xl border px-4 py-3.5 text-left text-sm font-medium transition-all ${
                      on
                        ? "border-teal-600/25 bg-teal-600/10 text-slate-900 dark:border-teal-400/25 dark:bg-teal-400/10 dark:text-white"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-white/20"
                    }`}
                  >
                    <Sparkles size={16} className="shrink-0 text-teal-600 dark:text-teal-400" />
                    <span>{e.prompt}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Chat panel */}
          <div className="overflow-hidden rounded-3xl border border-white/60 bg-white/70 shadow-xl shadow-slate-900/5 backdrop-blur-xl dark:border-white/10 dark:bg-white/5 dark:shadow-black/40">
            <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-4 dark:border-white/10">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-teal-600 to-amber-700 text-white">
                <Bot size={19} />
              </span>
              <div className="flex-1">
                <div className="text-sm font-bold text-slate-900 dark:text-white">BudgetIQ Assistant</div>
                <div className="flex items-center gap-1.5 text-[11.5px] text-emerald-600 dark:text-emerald-400">
                  <span className="lp-blink h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Online · analyzing your data
                </div>
              </div>
            </div>

            <div className="flex min-h-[280px] flex-col gap-4 p-4 sm:p-5">
              {/* user bubble */}
              <div className="max-w-[84%] self-end rounded-2xl rounded-br-sm bg-gradient-to-br from-teal-600 to-amber-700 px-4 py-2.5 text-sm font-medium leading-relaxed text-white shadow-lg shadow-amber-700/20">
                {EXCHANGES[active].prompt}
              </div>
              {/* assistant bubble */}
              <div className="flex max-w-[90%] gap-2.5">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-teal-600 to-amber-700 text-white">
                  <Sparkles size={14} />
                </span>
                <div className="min-h-5 rounded-2xl rounded-bl-sm bg-slate-100 px-4 py-3 text-sm leading-relaxed text-slate-900 dark:bg-white/5 dark:text-slate-100">
                  {thinking ? (
                    <span className="inline-flex gap-1.5 py-1">
                      <span className="lp-dot h-2 w-2 rounded-full bg-slate-400" />
                      <span className="lp-dot h-2 w-2 rounded-full bg-slate-400" style={{ animationDelay: "0.15s" }} />
                      <span className="lp-dot h-2 w-2 rounded-full bg-slate-400" style={{ animationDelay: "0.3s" }} />
                    </span>
                  ) : (
                    <span className={typing ? "lp-caret" : ""}>{typed}</span>
                  )}
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 p-4 dark:border-white/10">
              <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pr-2.5 pl-4 dark:border-white/10 dark:bg-white/5">
                <span className="flex-1 text-sm text-slate-400">
                  Ask BudgetIQ anything about your money…
                </span>
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-teal-600 to-amber-700 text-white">
                  <Send size={16} />
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
