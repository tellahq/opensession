import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import {
  COMPANY_LABEL,
  HORIZON_LABELS,
  ROADMAP_HORIZONS,
  SIGNAL_SOURCE_LABELS,
  type Idea,
  type Initiative,
  type RoadmapHorizon,
  type RoadmapProduct,
  type SignalSource,
} from "../../../shared/roadmap";
import {
  createIdeaApi,
  createInitiativeApi,
  createProductApi,
  deleteProductApi,
  updateIdeaApi,
  updateInitiativeApi,
  updateProductApi,
} from "../../lib/api/roadmap";
import { cachedRepos, fetchRepos, type RepoInfo } from "../../lib/api/repos";
import { errorMessage } from "../../lib/error-message";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { useConfirm } from "../../ui/confirm";
import { Field, FieldGrid, Input, Textarea } from "../../ui/input";
import { Modal } from "../../ui/modal";
import { OptionSelect } from "../../ui/select";
import { InlineAlert } from "../../ui/state";
import { color, space, text, weight } from "../../ui/tokens.stylex";

const styles = stylex.create({
  form: { display: "flex", flexDirection: "column", gap: space.s14 },
  repos: {
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
  },
  repo: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    fontSize: text.body,
    color: color.fg,
    cursor: "pointer",
  },
  group: { display: "flex", flexDirection: "column", gap: space.s6 },
  // Field's label, for a group of controls that cannot sit in one <label>.
  groupLabel: {
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
  },
  hint: { margin: 0, fontSize: text.meta, color: color.dim },
  grow: { flex: 1 },
});

/** The company level, as a product picker's value. */
const COMPANY = "company";

/** A product picker's choices: the company level, then each product. */
export function productOptions(
  products: RoadmapProduct[],
): { value: string; label: string }[] {
  return [
    { value: COMPANY, label: COMPANY_LABEL },
    ...products.map((p) => ({ value: p.id, label: p.name })),
  ];
}

/** A product picker's value as the API takes it: an id, or null. */
function productValue(pick: string): string | null {
  return pick === COMPANY ? null : pick;
}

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
  products,
  defaultProduct,
  initiative,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where a new one goes. */
  horizon: RoadmapHorizon;
  products: RoadmapProduct[];
  /** The product a new one goes to; the company level without one. */
  defaultProduct?: string;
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
  const [product, setProduct] = useState(COMPANY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setProduct((initiative ? initiative.product : defaultProduct) ?? COMPANY);
    setTitle(initiative?.title ?? "");
    setSummary(initiative?.summary ?? "");
    setWhere(initiative?.horizon ?? horizon);
    setTarget(initiative?.target ?? "");
    setOwner(initiative?.owner ?? "");
    setError(null);
  }, [open, initiative, horizon, defaultProduct]);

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
      product: productValue(product),
    };
    await (
      initiative
        ? updateInitiativeApi(initiative.id, fields)
        : createInitiativeApi({
            ...fields,
            target: fields.target ?? undefined,
            owner: fields.owner ?? undefined,
            product: fields.product ?? undefined,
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
          {products.length > 0 && (
            <Field label="Product">
              <OptionSelect
                label="Product"
                value={product}
                options={productOptions(products)}
                onChange={setProduct}
              />
            </Field>
          )}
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
  products = [],
  defaultProduct,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** For a new idea's product picker. */
  products?: RoadmapProduct[];
  /** The product a new idea goes to; the company level without one. */
  defaultProduct?: string;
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
  const [product, setProduct] = useState(COMPANY);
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
    setProduct(defaultProduct ?? COMPANY);
    setError(null);
  }, [open, idea, defaultProduct]);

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
          product: adding ? undefined : (productValue(product) ?? undefined),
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
              {!editing && products.length > 0 && (
                <Field label="Product">
                  <OptionSelect
                    label="Product"
                    value={product}
                    options={productOptions(products)}
                    onChange={setProduct}
                  />
                </Field>
              )}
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

/**
 * New product, or edit one: its name and the registered repositories that
 * belong to it. Sessions in those repositories read its plan. Deleting it
 * moves its initiatives and ideas to the company level.
 */
export function ProductDialog({
  open,
  onOpenChange,
  product,
  onSaved,
  onDeleted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Set to edit this one. */
  product?: RoadmapProduct;
  onSaved: (saved: RoadmapProduct) => void;
  onDeleted: () => void;
}) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [repos, setRepos] = useState<string[]>([]);
  const [known, setKnown] = useState<RepoInfo[]>(cachedRepos);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, confirmDialog] = useConfirm();

  useEffect(() => {
    if (!open) return;
    setName(product?.name ?? "");
    setRepos(product?.repos ?? []);
    setError(null);
    let live = true;
    fetchRepos()
      .then((list) => live && setKnown(list))
      .catch(() => {
        // The cached list stands in.
      });
    return () => {
      live = false;
    };
  }, [open, product]);

  // A repository the product names that is no longer registered still
  // shows, so saving does not drop it silently.
  const choices = [
    ...known.map((r) => ({ id: r.id, label: r.label || r.id })),
    ...repos
      .filter((id) => !known.some((r) => r.id === id))
      .map((id) => ({ id, label: id })),
  ];

  const toggle = (id: string, on: boolean) =>
    setRepos((list) =>
      on ? [...list.filter((r) => r !== id), id] : list.filter((r) => r !== id),
    );

  const save = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    await (
      product
        ? updateProductApi(product.id, { name, repos })
        : createProductApi({ name, repos })
    )
      .then(({ product: saved }) => {
        onOpenChange(false);
        onSaved(saved);
      })
      .catch((e) => setError(errorMessage(e, "Couldn't save the product")));
    setBusy(false);
  };

  const remove = (target: RoadmapProduct) =>
    confirm({
      title: `Delete ${target.name}?`,
      description:
        "Its initiatives and ideas move to the company level, and its direction is removed.",
      confirmLabel: "Delete",
      destructive: true,
      onConfirm: () => {
        void deleteProductApi(target.id)
          .then(() => {
            onOpenChange(false);
            onDeleted();
          })
          .catch((e) =>
            setError(errorMessage(e, "Couldn't delete the product")),
          );
      },
    });

  return (
    <>
      <Modal.Root
        open={open}
        onOpenChange={(next) => !busy && onOpenChange(next)}
      >
        <Modal.Content initialFocus={nameRef}>
          <Modal.Header
            title={product ? `Edit ${product.name}` : "New product"}
          />
          <form
            {...stylex.props(styles.form)}
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <Field label="Name">
              <Input
                ref={nameRef}
                value={name}
                placeholder="Acme"
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            {/* Not a Field: that is a <label>, and each checkbox row is one. */}
            <div
              role="group"
              aria-labelledby="roadmap-product-repos"
              {...stylex.props(styles.group)}
            >
              <span
                id="roadmap-product-repos"
                {...stylex.props(styles.groupLabel)}
              >
                Repositories
              </span>
              <p {...stylex.props(styles.hint)}>
                Sessions in these repositories read this product's plan.
              </p>
              {choices.length ? (
                <div {...stylex.props(styles.repos)}>
                  {choices.map((repo) => (
                    <label key={repo.id} {...stylex.props(styles.repo)}>
                      <Checkbox
                        checked={repos.includes(repo.id)}
                        onCheckedChange={(on) => toggle(repo.id, on)}
                      />
                      {repo.label}
                    </label>
                  ))}
                </div>
              ) : (
                <p {...stylex.props(styles.hint)}>No repositories yet.</p>
              )}
            </div>
            {error && <InlineAlert>{error}</InlineAlert>}
            <Modal.Footer>
              {product && (
                <>
                  <Button
                    variant="danger"
                    disabled={busy}
                    onClick={() => remove(product)}
                  >
                    Delete
                  </Button>
                  <span {...stylex.props(styles.grow)} />
                </>
              )}
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={!name.trim() || busy}
              >
                {product ? "Save" : "Add product"}
              </Button>
            </Modal.Footer>
          </form>
        </Modal.Content>
      </Modal.Root>
      {confirmDialog}
    </>
  );
}
