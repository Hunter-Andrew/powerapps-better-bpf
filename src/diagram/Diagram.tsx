import * as React from "react";
import { nextRules } from "../core/bpf";
import { findStage } from "../core/config";
import type { BPFConfig, Condition, FieldConfig, StageConfig } from "../core/types";
import { arrange, CARD_WIDTH, type Layout, type Line } from "./layout";
import type { Trial } from "./trial";
import { columnName, commentOf, comparisonText, type Names, viewName } from "./wording";

/** Stage keys cannot contain spaces, so this cannot clash with one. */
const END = "the end";

interface Props {
  config: BPFConfig;
  names: Names;
  showFields: boolean;
  showComments: boolean;
  fit: boolean;
  trial: Trial | null;
}

const lineId = (stage: string, rule: number) => `${stage} ${rule}`;

export function Diagram(props: Props): React.ReactElement {
  const { config, trial, fit } = props;
  const frame = React.useRef<HTMLDivElement>(null);
  const measured = React.useRef("");
  const [layout, setLayout] = React.useState<Layout | null>(null);
  const [frameWidth, setFrameWidth] = React.useState(0);
  const [pointed, setPointed] = React.useState<string | null>(null);

  // Cards are as tall as their text, so they are drawn first, measured, and then placed.
  React.useLayoutEffect(() => {
    const root = frame.current as HTMLDivElement;
    const cards = [...root.querySelectorAll<HTMLElement>("[data-card]")].map((e) => ({ id: e.dataset.card as string, height: e.offsetHeight }));
    const exits = new Map([...root.querySelectorAll<HTMLElement>("[data-rule]")].map((e) => [e.dataset.rule, e.offsetTop + e.offsetHeight / 2]));
    const lines: Line[] = config.stages.flatMap((s) =>
      nextRules(s).map((r, i) => ({ id: lineId(s.key, i), from: s.key, to: r.goTo ?? END, exit: exits.get(lineId(s.key, i)) ?? 0 })),
    );
    const now = JSON.stringify([cards, lines]);
    if (now === measured.current) return;
    measured.current = now;
    setLayout(arrange(cards, lines));
  });
  React.useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setFrameWidth(entry.contentRect.width));
    observer.observe(frame.current as HTMLDivElement);
    return () => observer.disconnect();
  }, []);

  const scale = fit && layout && frameWidth ? Math.min(1, frameWidth / layout.width) : 1;
  const place = (id: string): React.CSSProperties => {
    const at = layout?.cards.get(id);
    return { width: CARD_WIDTH, left: at?.x ?? 0, top: at?.y ?? 0, visibility: at ? undefined : "hidden" };
  };
  const onPath = new Set(trial ? [...trial.stages.map((s) => s.key), ...(reachesEnd(trial) ? [END] : [])] : []);
  const mark = (id: string) => (!trial ? "" : onPath.has(id) ? " on" : " off");

  const lines = config.stages.flatMap((s) => nextRules(s).map((r, i) => ({ id: lineId(s.key, i), from: s.key, to: r.goTo ?? END, on: trial?.rules.get(s.key) === i })));
  const strong = (l: (typeof lines)[number]) => l.on || l.from === pointed || l.to === pointed;
  const pathOf = new Map(layout?.lines.map((l) => [l.id, l.path]));

  return (
    <div className="frame" ref={frame} tabIndex={0} role="region" aria-label="Diagram">
      <div style={{ width: (layout?.width ?? 0) * scale, height: (layout?.height ?? 0) * scale }}>
        <div className="canvas" style={{ width: layout?.width, height: layout?.height, transform: `scale(${scale})` }}>
          <svg width={layout?.width} height={layout?.height} aria-hidden="true">
            <defs>
              {["plain", "strong"].map((m) => (
                <marker key={m} id={m} className={m} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto">
                  <path d="M0,0L10,5L0,10z" />
                </marker>
              ))}
            </defs>
            {/* Strong lines last, so that they are on top. */}
            {[...lines]
              .sort((a, b) => Number(strong(a)) - Number(strong(b)))
              .map((l) => (
                <path
                  key={l.id}
                  d={pathOf.get(l.id)}
                  className={`line${strong(l) ? " strong" : trial ? " off" : ""}`}
                  markerEnd={`url(#${strong(l) ? "strong" : "plain"})`}
                />
              ))}
          </svg>
          {config.stages.map((stage) => (
            <section
              key={stage.key}
              data-card={stage.key}
              data-testid={stage.key}
              className={`card${mark(stage.key)}`}
              style={place(stage.key)}
              onMouseEnter={() => setPointed(stage.key)}
              onMouseLeave={() => setPointed(null)}
            >
              <StageCard {...props} stage={stage} />
            </section>
          ))}
          <section data-card={END} className={`card end${mark(END)}`} style={place(END)} onMouseEnter={() => setPointed(END)} onMouseLeave={() => setPointed(null)}>
            <EndCard {...props} />
          </section>
        </div>
      </div>
    </div>
  );
}

export function reachesEnd(trial: Trial): boolean {
  return !trial.error;
}

function Comment({ of, show }: { of: object | undefined; show: boolean }): React.ReactElement | null {
  const text = show ? commentOf(of) : null;
  return text === null ? null : <div className="comment">{text}</div>;
}

function StageCard({ config, stage, names, showFields, showComments, trial }: Props & { stage: StageConfig }): React.ReactElement {
  const rules = nextRules(stage);
  return (
    <>
      <h2>
        {stage.name}
        {stage.key === config.startStage && <span className="tag">Start</span>}
      </h2>
      {names.raw && <div className="key">{stage.key}</div>}
      <Comment of={stage} show={showComments} />
      {showFields && Boolean(stage.fields?.length) && (
        <ul className="fields">
          {stage.fields?.map((f) => (
            <Field key={f.column} field={f} stage={stage} names={names} showComments={showComments} trial={trial} />
          ))}
        </ul>
      )}
      <ol className="rules">
        {rules.map((rule, i) => (
          <li key={i} data-rule={lineId(stage.key, i)} className={trial?.rules.get(stage.key) === i ? "taken" : undefined}>
            {rule.when ? (
              <>
                <b>{i === 0 ? "If" : "Otherwise, if"}</b> <When condition={rule.when} names={names} showComments={showComments} />
              </>
            ) : (
              <b>{rules.length > 1 ? "Otherwise" : "Always"}</b>
            )}
            <div className="target">→ {rule.goTo === null ? "End" : findStage(config, rule.goTo)?.name}</div>
            <Comment of={rule} show={showComments} />
          </li>
        ))}
      </ol>
    </>
  );
}

function Field({ field, stage, names, showComments, trial }: Pick<Props, "names" | "showComments" | "trial"> & { field: FieldConfig; stage: StageConfig }): React.ReactElement {
  const { visibleWhen: visible = true, requiredWhen: required = false } = field;
  const state = trial?.fields.get(stage.key)?.get(field.column);
  const starred = trial ? state?.required : required === true;
  return (
    <li className={trial && !state ? "hidden-field" : undefined}>
      {columnName(names, field.column)}
      {starred && (
        <span className="star" title="Required">
          {" *"}
        </span>
      )}
      {trial && !state && <span className="rule"> (hidden)</span>}
      {visible === false && <div className="rule">Never shown</div>}
      {typeof visible === "object" && (
        <div className="rule">
          <b>Shown if</b> <When condition={visible} names={names} showComments={showComments} />
        </div>
      )}
      {required === true && visible !== false && <div className="rule">Required{visible === true ? "" : " when shown"}</div>}
      {typeof required === "object" && (
        <div className="rule">
          <b>Required if</b> <When condition={required} names={names} showComments={showComments} />
        </div>
      )}
      {field.view && <div className="rule">Records from the view {viewName(names, field.view)}</div>}
      {state?.error && <div className="bad">{state.error}</div>}
      <Comment of={field} show={showComments} />
    </li>
  );
}

function When({ condition, names, showComments }: { condition: Condition; names: Names; showComments: boolean }): React.ReactElement {
  const comment = <Comment of={condition} show={showComments} />;
  const nested = (c: Condition) => <When condition={c} names={names} showComments={showComments} />;
  if ("not" in condition) {
    const { not } = condition;
    // Exact opposites, so they can be said directly. The others are not: an empty amount is neither more nor less.
    const flipped = "op" in not && not.op === "eq" ? ("neq" as const) : "op" in not && not.op === "neq" ? ("eq" as const) : null;
    if (!names.raw && flipped && "op" in not)
      return (
        <>
          {nested({ ...not, op: flipped })}
          {comment}
        </>
      );
    return (
      <>
        {names.raw ? "not" : "this is not true:"}
        <ul>
          <li>{nested(not)}</li>
        </ul>
        {comment}
      </>
    );
  }
  if ("op" in condition)
    return (
      <>
        {comparisonText(names, condition)}
        {comment}
      </>
    );
  const [parts, word] = "all" in condition ? [condition.all, "all"] : [condition.any, "any"];
  return (
    <>
      {names.raw ? word : `${word} of these ${word === "all" ? "are" : "is"} true:`}
      <ul>
        {parts.map((p, i) => (
          <li key={i}>{nested(p)}</li>
        ))}
      </ul>
      {comment}
    </>
  );
}

function EndCard({ config, names, showComments }: Props): React.ReactElement {
  const { finish } = config;
  const reason = finish?.statusReason;
  const label = names.raw || reason === undefined ? reason : (names.table?.columns.get("statuscode")?.optionLabels?.get(reason) ?? reason);
  return (
    <>
      <h2>End</h2>
      <div className="rule">{finish?.deactivate ? `Finish makes the record inactive, with status reason ${label}.` : "Finish leaves the record active."}</div>
      <Comment of={finish} show={showComments} />
    </>
  );
}
