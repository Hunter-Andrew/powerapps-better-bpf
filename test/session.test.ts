import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openPanelLink, type PanelLink } from "../src/bridge/channel";
import type { Command, Snapshot } from "../src/bridge/protocol";
import type { BPFConfig } from "../src/core/types";
import { FormSession } from "../src/form/session";

const CREATE = 1;
const EDIT = 2;
const INACTIVE = 4;
const config = (deactivate = false): BPFConfig => ({
  primaryEntityLogicalName: "x_thing",
  columns: { activeStage: "x_stage", activeStageKey: "x_key", traversedPath: "x_path", bpfCompletedOn: "x_done" },
  finish: deactivate ? { deactivate: true, statusReason: 2 } : undefined,
  startStage: "a",
  stages: [
    { key: "a", name: "A", fields: [{ column: "x_amount" }, { column: "x_note", requiredWhen: { column: "x_amount", op: "gt", value: 500 } }], next: "b" },
    { key: "b", name: "B", next: null },
  ],
});
const TYPES: Record<string, string> = { x_owner: "lookup", x_amount: "money", x_done: "datetime" };

/** A stand-in for a form, with only what the session uses. */
function fakeForm(values: Record<string, unknown>, type = EDIT) {
  const state: Record<string, unknown> = { x_stage: null, x_key: null, x_path: null, x_done: null, x_amount: null, x_note: null, x_owner: null, ...values };
  const saves: Record<string, unknown>[] = [];
  const locked = new Set<string>();
  const onSave: (() => void)[] = [];
  const control = { type, failSave: false };
  const attributes = Object.fromEntries(
    Object.keys(state).map((name) => [
      name,
      {
        getName: () => name,
        getValue: () => state[name],
        setValue: (v: unknown) => void (state[name] = v),
        getAttributeType: () => TYPES[name] ?? "string",
        getFormat: () => "datetime",
        getMin: () => 0,
        getMax: () => 1000,
        getMaxLength: () => 100,
        getSubmitMode: () => "dirty",
        setSubmitMode: vi.fn(),
        getIsDirty: () => false,
        addOnChange: vi.fn(),
        removeOnChange: vi.fn(),
        fireOnChange: vi.fn(),
        controls: { get: () => [{ getLabel: () => name, getDisabled: () => locked.has(name), ...(name === "x_owner" && { getEntityTypes: () => ["systemuser", "team"] }) }] },
      },
    ]),
  );
  const save = async () => {
    onSave.forEach((h) => h());
    if (control.failSave) throw new Error("Server said no.");
    saves.push({ ...state });
  };
  const form = {
    getAttribute: (name: string) => attributes[name] ?? null,
    ui: { getFormType: () => control.type },
    data: {
      isValid: () => true,
      refresh: async () => undefined,
      save,
      addOnLoad: vi.fn(),
      removeOnLoad: vi.fn(),
      entity: { getId: () => (control.type === CREATE ? "" : "{1}"), addOnSave: (h: () => void) => onSave.push(h), removeOnSave: vi.fn() },
    },
  } as unknown as Xrm.FormContext;
  return { form, state, attributes, saves, locked, control, save };
}

let statecode = 0;
let session: FormSession | undefined;
let panel: PanelLink | undefined;
let sessions = 0;
beforeEach(() => {
  statecode = 0;
  vi.stubGlobal("Xrm", {
    WebApi: { retrieveRecord: async () => ({ statecode }) },
    Utility: { getGlobalContext: () => ({ getClientUrl: () => "https://org.example" }) },
  });
  const options = [{ Value: 1, State: 0 }, { Value: 2, State: 1 }];
  vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => ({ value: [{ OptionSet: { Options: options } }] }) }));
});
afterEach(() => {
  session?.dispose();
  panel?.close();
  vi.unstubAllGlobals();
});

/** Opens a form with a panel on it, as the PCF would. */
function open(fake: ReturnType<typeof fakeForm>, bpf = config()) {
  const id = `test-${++sessions}`;
  let snapshot: Snapshot | undefined;
  panel = openPanelLink(id);
  panel.onMessage = (m) => m.type === "snapshot" && (snapshot = m.snapshot);
  session = new FormSession(id, fake.form, bpf, [], Object.keys(fake.state), false);
  const send = (...commands: Command[]) => commands.forEach((command) => panel?.send({ type: "command", command }));
  const shows = (test: (s: Snapshot) => void) =>
    vi.waitFor(() => {
      expect(snapshot).toBeDefined();
      test(snapshot as Snapshot);
    }, 4000);
  return { send, shows };
}
const next: Command = { kind: "move", move: { kind: "next" } };
const set = (value: number): Command => ({ kind: "setValue", column: "x_amount", value });
const inA = { x_stage: "A", x_key: "a", x_amount: 50 };
const inB = { x_stage: "B", x_key: "b", x_path: "a" };

describe("values the form refuses", () => {
  it("block Next, and stay on show with the reason", async () => {
    const fake = fakeForm(inA);
    const { send, shows } = open(fake);
    send(set(5000), next);
    await shows((s) => {
      expect(s.message).toBe("Correct: x_amount.");
      expect(s.stages[0].fields[0]).toMatchObject({ value: 5000, error: "Enter 1000 or less." });
    });
    expect(fake.saves).toEqual([]);
    expect(fake.state).toMatchObject({ x_key: "a", x_amount: 50 });

    send(set(60), next);
    await shows((s) => expect(s.position).toBe(2));
    expect(fake.saves).toHaveLength(1);
    expect(fake.saves[0]).toMatchObject({ x_key: "b", x_path: "a", x_amount: 60 });
  });

  it("can be replaced by the value the form already had", async () => {
    const { send, shows } = open(fakeForm(inA));
    send(set(5000), set(50), next);
    await shows((s) => expect(s.position).toBe(2));
  });

  it("are forgotten when the form gets another value", async () => {
    const fake = fakeForm(inA);
    const { send, shows } = open(fake);
    send(set(5000));
    await shows((s) => expect(s.stages[0].fields[0].error).toBeTruthy());
    fake.state.x_amount = 70;
    await shows((s) => {
      expect(s.stages[0].fields[0].error).toBeUndefined();
      expect(s.stages[0].fields[0].value).toBe(70);
    });
  });

  it("are forgotten when the field is locked, so the user is not stuck", async () => {
    const fake = fakeForm(inA);
    const { send, shows } = open(fake);
    send(set(5000), next);
    await shows((s) => expect(s.message).toMatch(/Correct/));
    fake.locked.add("x_amount");
    send(next);
    await shows((s) => expect(s.position).toBe(2));
  });
});

describe("the completion date", () => {
  const done = new Date(2027, 0, 1);

  it("survives a save on an active record that this form did not see reactivated", async () => {
    const fake = fakeForm({ ...inB, x_done: done });
    const { send, shows } = open(fake, config(true));
    await shows((s) => expect(s.completed).toBe(false));
    await fake.save();
    expect(fake.saves[0].x_done).toBe(done);
    send({ kind: "move", move: { kind: "back" } });
    await shows((s) => expect(s.position).toBe(1));
    expect(fake.state.x_done).toBeNull();
  });

  it("is removed by the first save after a reactivation from the command bar", async () => {
    statecode = 1;
    const fake = fakeForm({ ...inB, x_done: done }, INACTIVE);
    const { shows } = open(fake, config(true));
    await shows((s) => expect(s.completed).toBe(true));
    statecode = 0;
    fake.control.type = EDIT;
    await shows((s) => expect(s.completed).toBe(false));
    await fake.save();
    expect(fake.saves[0].x_done).toBeNull();
  });
});

describe("moves", () => {
  it("are blocked by an empty required field", async () => {
    const fake = fakeForm({ ...inA, x_amount: 600 });
    const { send, shows } = open(fake);
    send(next);
    await shows((s) => expect(s.message).toBe("Fill in: x_note."));
    expect(fake.saves).toEqual([]);
  });

  it("are undone when the save fails", async () => {
    const fake = fakeForm(inA);
    fake.control.failSave = true;
    const { send, shows } = open(fake);
    send(next);
    await shows((s) => expect(s.message).toMatch(/Nothing was changed.*Server said no/));
    expect(fake.state).toMatchObject({ x_key: "a", x_stage: "A", x_path: null });
  });

  it("do not happen when values change", async () => {
    const fake = fakeForm({ ...inB, x_amount: 1 });
    const { send, shows } = open(fake);
    send(set(900));
    await shows((s) => expect(s.stages[0].fields[0].value).toBe(900));
    expect(fake.state).toMatchObject({ x_key: "b", x_path: "a" });
  });
});

it("a new record gets its first stage with its first save", async () => {
  const fake = fakeForm({}, CREATE);
  const { shows } = open(fake);
  await shows((s) => expect(s.position).toBe(1));
  expect(fake.state.x_key).toBeNull();
  await fake.save();
  expect(fake.saves[0]).toMatchObject({ x_key: "a", x_stage: "A" });
});

describe("a lookup's view", () => {
  const VIEW = "{AAAAAAAA-0000-0000-0000-00000000000";
  /** Each test has its own view, because the session remembers which table a view is for. */
  const withViews = (a: string | undefined, b?: string): BPFConfig => {
    const bpf = config();
    bpf.stages[0].fields = [{ column: "x_owner", view: a }];
    bpf.stages[1].fields = [{ column: "x_owner", view: b }];
    return bpf;
  };
  const pick = (stage: string): Command => ({ kind: "pickLookup", stage, column: "x_owner", all: false });
  const picker = vi.fn();
  const serve = (view: object | null) => {
    Object.assign(Xrm.WebApi, {
      retrieveRecord: async () => {
        if (!view) throw new Error("Does Not Exist");
        return view;
      },
    });
    Object.assign(Xrm.Utility, { lookupObjects: picker.mockReset().mockResolvedValue([{ id: "{9}", name: "Ann", entityType: "systemuser" }]) });
  };

  it("is the only one offered, with only its table, and is the stage's own", async () => {
    serve({ returnedtypecode: "systemuser", statecode: 0 });
    const { send, shows } = open(fakeForm(inA), withViews(`${VIEW}1}`, `${VIEW}2}`));
    for (const [stage, id] of [["a", "1"], ["b", "2"]]) {
      send(pick(stage));
      await vi.waitFor(() => expect(picker).toHaveBeenCalledTimes(Number(id)));
      const view = `aaaaaaaa-0000-0000-0000-00000000000${id}`;
      expect(picker.mock.lastCall?.[0]).toMatchObject({ entityTypes: ["systemuser"], defaultEntityType: "systemuser", defaultViewId: view, viewIds: [view], disableMru: true });
    }
    await shows((s) => expect(s.stages[0].fields[0]).toMatchObject({ value: "Ann", hasView: true }));
  });

  it("changes nothing when left out", async () => {
    serve(null);
    const { send } = open(fakeForm(inA), withViews(undefined));
    send(pick("a"));
    await vi.waitFor(() => expect(picker).toHaveBeenCalled());
    expect(picker.mock.lastCall?.[0]).toEqual({ entityTypes: ["systemuser", "team"], defaultEntityType: "systemuser", allowMultiSelect: false });
  });

  it.each<[string, object | null, RegExp]>([
    ["3", null, /view "\{AAAAAAAA.*could not be read/],
    ["4", { returnedtypecode: "systemuser", statecode: 1 }, /turned off/],
    ["5", { returnedtypecode: "account", statecode: 0 }, /lists "account"/],
  ])("names the problem instead of offering every record (%s)", async (id, view, expected) => {
    serve(view);
    const { send, shows } = open(fakeForm(inA), withViews(`${VIEW}${id}}`));
    send(pick("a"));
    await shows((s) => expect(s.message).toMatch(expected));
    expect(picker).not.toHaveBeenCalled();
  });

  it("is refused on a field that is not a lookup, and blocks Next", async () => {
    const bpf = config();
    bpf.stages[0].fields = [{ column: "x_note", view: `${VIEW}6}` }];
    const fake = fakeForm(inA);
    const { send, shows } = open(fake, bpf);
    send(next);
    await shows((s) => expect(s.message).toMatch(/"x_note" has a "view", which only a lookup can have/));
    expect(fake.saves).toEqual([]);
  });
});
