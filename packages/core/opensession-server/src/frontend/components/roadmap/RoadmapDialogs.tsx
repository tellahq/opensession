import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import {
  HORIZON_LABELS,
  ROADMAP_HORIZONS,
  SIGNAL_SOURCE_LABELS,
  type Idea,
  type Initiative,
  type RoadmapHorizon,
  type SignalSource,
} from "../../../shared/roadmap";
import {
  createIdeaApi,
  createInitiativeApi,
  updateIdeaApi,
  updateInitiativeApi,
} from "../../lib/api/roadmap";
import { errorMessage } from "../../lib/error-message";
import { Button } from "../../ui/button";
import { Field, FieldGrid, Input, Textarea } from "../../ui/input";
import { Modal } from "../../ui/modal";
import { OptionSelect } from "../../ui/select";
import { InlineAlert } from "../../ui/state";
import { space } from "../../ui/tokens.stylex";

const styles = stylex.create({
  form: { display: "flex", flexDirection: "column", gap: space.s14 },
});

const HORIZON_OPTIONS = ROADMAP_HORIZONS.map((value) => ({
  value,
  label: HORIZON_LABELS[value],
}));

// A person files what they heard; an agent's own sightings come in through
// its tools.
const PERSON_SOURCES: SignalSource[] = ["customer", "team", "data"];
const SOURCE_OPTIONS = PERSON_SOURCES.map((value) => ({
  value,
  label: SIGNAL_SOURCE_LABELS[value],
}));

/** New initiative, or edit one: title, summary, where it sits, target. */
export function InitiativeDialog({
  open,
  onOpenChange,
  horizon,
  initiative,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where a new one goes. */
  horizon: RoadmapHorizon;
  /** Set to edit this one. */
  initiative?: Initiative;
  onSaved: (saved: Initiative) => void;
}) {
  const titleRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [where, setWhere] = useState<RoadmapHorizon>(horizon);
  const [target, setTarget] = useState("");
  const [owner, setOwner] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(initiative?.title ?? "");
    setSummary(initiative?.summary ?? "");
    setWhere(initiative?.horizon ?? horizon);
    setTarget(initiative?.target ?? "");
    setOwner(initiative?.owner ?? "");
    setError(null);
  }, [open, initiative, horizon]);

  const save = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    setError(null);
    const fields = {
      title,
      summary,
      horizon: where,
      target: target.trim() || null,
      owner: owner.trim() || null,
    };
    await (
      initiative
        ? updateInitiativeApi(initiative.id, fields)
        : createInitiativeApi({
            ...fields,
            target: fields.target ?? undefined,
            owner: fields.owner ?? undefined,
          })
    )
      .then(({ initiative: saved }) => {
        onOpenChange(false);
        onSaved(saved);
      })
      .catch((e) => setError(errorMessage(e, "Couldn't save the initiative")));
    setBusy(false);
  };

  return (
    <Modal.Root
      open={open}
      onOpenChange={(next) => !busy && onOpenChange(next)}
    >
      <Modal.Content initialFocus={titleRef} width="lg">
        <Modal.Header
          title={initiative ? "Edit initiative" : "New initiative"}
        />
        <form
          {...stylex.props(styles.form)}
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Field label="Title">
            <Input
              ref={titleRef}
              value={title}
              placeholder="Faster exports"
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Field label="Summary">
            <Textarea
              rows={5}
              value={summary}
              placeholder="What it is, why it matters, and how we will know it worked."
              onChange={(e) => setSummary(e.target.value)}
            />
          </Field>
          <FieldGrid>
            <Field label="When">
              <OptionSelect
                label="When"
                value={where}
                options={HORIZON_OPTIONS}
                onChange={setWhere}
              />
            </Field>
            <Field label="Target">
              <Input
                value={target}
                placeholder="Q1 2027"
                onChange={(e) => setTarget(e.target.value)}
              />
            </Field>
          </FieldGrid>
          <Field label="Owner">
            <Input
              value={owner}
              placeholder="Who drives it"
              onChange={(e) => setOwner(e.target.value)}
            />
          </Field>
          {error && <InlineAlert>{error}</InlineAlert>}
          <Modal.Footer>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={!title.trim() || busy}
            >
              {initiative ? "Save" : "Create initiative"}
            </Button>
          </Modal.Footer>
        </form>
      </Modal.Content>
    </Modal.Root>
  );
}

/**
 * New idea, edit one, or add evidence to one (`evidenceFor`): an idea is a
 * title and the problem behind it; evidence is what someone said, who, and
 * where.
 */
export function IdeaDialog({
  open,
  onOpenChange,
  idea,
  evidenceFor,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Set to edit this idea's title and problem. */
  idea?: Idea;
  /** Set to add evidence to this idea. */
  evidenceFor?: Idea;
  onSaved: (saved: Idea) => void;
}) {
  const firstRef = useRef<HTMLInputElement>(null);
  const evidenceRef = useRef<HTMLTextAreaElement>(null);
  const [title, setTitle] = useState("");
  const [problem, setProblem] = useState("");
  const [evidence, setEvidence] = useState("");
  const [who, setWho] = useState("");
  const [url, setUrl] = useState("");
  const [source, setSource] = useState<SignalSource>("customer");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editing = !!idea;
  const adding = !!evidenceFor && !idea;

  useEffect(() => {
    if (!open) return;
    setTitle(idea?.title ?? "");
    setProblem(idea?.problem ?? "");
    setEvidence("");
    setWho("");
    setUrl("");
    setSource("customer");
    setError(null);
  }, [open, idea]);

  const ready = adding ? !!evidence.trim() : !!title.trim();
  const save = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    const signal = evidence.trim()
      ? {
          source,
          text: evidence,
          who: who.trim() || undefined,
          url: url.trim() || undefined,
        }
      : undefined;
    const request = idea
      ? updateIdeaApi(idea.id, { title, problem })
      : createIdeaApi({
          ideaId: evidenceFor?.id,
          title: evidenceFor?.title ?? title,
          problem: adding ? undefined : problem || undefined,
          signal,
        });
    await request
      .then(({ idea: saved }) => {
        onOpenChange(false);
        onSaved(saved);
      })
      .catch((e) => setError(errorMessage(e, "Couldn't save the idea")));
    setBusy(false);
  };

  return (
    <Modal.Root
      open={open}
      onOpenChange={(next) => !busy && onOpenChange(next)}
    >
      <Modal.Content initialFocus={adding ? evidenceRef : firstRef} width="lg">
        <Modal.Header
          title={editing ? "Edit idea" : adding ? "Add evidence" : "New idea"}
          description={adding ? evidenceFor.title : undefined}
        />
        <form
          {...stylex.props(styles.form)}
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {!adding && (
            <>
              <Field label="Title">
                <Input
                  ref={firstRef}
                  value={title}
                  placeholder="Export recordings as GIF"
                  onChange={(e) => setTitle(e.target.value)}
                />
              </Field>
              <Field label="Problem">
                <Textarea
                  rows={3}
                  value={problem}
                  placeholder="What gets in people's way today."
                  onChange={(e) => setProblem(e.target.value)}
                />
              </Field>
            </>
          )}
          {!editing && (
            <>
              <Field label="What they said">
                <Textarea
                  ref={evidenceRef}
                  rows={3}
                  value={evidence}
                  placeholder="Quote the ask, or say what the data shows."
                  onChange={(e) => setEvidence(e.target.value)}
                />
              </Field>
              <FieldGrid>
                <Field label="From">
                  <OptionSelect
                    label="From"
                    value={source}
                    options={SOURCE_OPTIONS}
                    onChange={setSource}
                  />
                </Field>
                <Field label="Who">
                  <Input
                    value={who}
                    placeholder="Acme"
                    onChange={(e) => setWho(e.target.value)}
                  />
                </Field>
              </FieldGrid>
              <Field label="Link">
                <Input
                  type="url"
                  value={url}
                  placeholder="A ticket, thread or call"
                  onChange={(e) => setUrl(e.target.value)}
                />
              </Field>
            </>
          )}
          {error && <InlineAlert>{error}</InlineAlert>}
          <Modal.Footer>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!ready || busy}>
              {editing ? "Save" : adding ? "Add evidence" : "Add idea"}
            </Button>
          </Modal.Footer>
        </form>
      </Modal.Content>
    </Modal.Root>
  );
}
