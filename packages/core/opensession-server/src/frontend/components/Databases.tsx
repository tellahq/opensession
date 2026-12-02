import * as stylex from "@stylexjs/stylex";
/**
 * The Databases view: every database the instance keeps down the left, the
 * open one on the right as its rows, one table at a time, or as the result
 * of a read-only query. The shape is the Reports page's (see
 * lib/databases-classes.ts for why the list column is literally that one),
 * with a toolbar under the header because a database has more than one way
 * to be looked at.
 *
 * Writes from here are the few a person makes by hand: create an empty
 * database to point a session at, rename, delete, download. Filling one is a
 * session's job through the opensession-databases tools, and the view keeps
 * up through `databases_changed`.
 */
import {
  color,
  leading,
  media,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import React, {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { docTitle } from "../lib/brand";
import {
  createDatabaseApi,
  databaseExportUrl,
  databaseTableCsvUrl,
  deleteDatabaseApi,
  fetchDatabase,
  fetchDatabaseRows,
  fetchDatabases,
  queryDatabaseApi,
  updateDatabaseApi,
} from "../lib/api";
import type {
  DatabaseMeta,
  DatabaseQueryResult,
  DatabaseRowsPage,
  DatabaseSchema,
  WSServerMessage,
} from "../lib/types";
import { useIsPhone } from "../hooks/useIsPhone";
import { Button } from "../ui/button";
import { Menu, MENU_ICON, MenuLabel } from "../ui/menu";
import { ListRow } from "../ui/list-row";
import { OptionSelect } from "../ui/select";
import { Segmented, SegmentedOption } from "../ui/segmented";
import { TopBar, TopBarActions } from "../ui/top-bar";
import { Page } from "../ui/page";
import { EmptyState, InlineAlert, LoadingState } from "../ui/state";
import { Input, Textarea } from "../ui/input";
import { ResponsiveDialog } from "../ui/sheet";
import { useConfirm } from "../ui/confirm";
import { DataGrid, type DataGridSort } from "../ui/data-grid";
import { SIDEBAR_RAIL } from "../lib/sidebar-classes";
import { shortTime, clockOptions } from "../lib/time";
import { errorMessage } from "../lib/error-message";
import { databaseDetail } from "./SessionDatabasesPanel";
import {
  IconChevronLeft,
  IconChevronRight,
  IconDatabase,
  IconDotsHorizontal,
  IconDownload,
  IconPencil,
  IconPlus,
  IconTrash,
} from "./icons";
import { databasesStyles as ds } from "../lib/databases-classes";
import { reportsStyles as rs } from "../lib/reports-classes";
import {
  databasesScale,
  reportsRowMarker,
  reportsScale,
} from "../lib/pages.stylex";

interface Props {
  selectedDatabaseId?: string;
  selectedTable?: string;
  onSelect: (databaseId: string, table?: string) => void;
  /** Phone list/detail navigation: clear the selection to return to the list. */
  onBack: () => void;
  onOpenSession: (id: string) => void;
  addHandler: (handler: (message: WSServerMessage) => void) => () => void;
}

const PAGE_SIZE = 100;

type Mode = "rows" | "query";

interface Detail {
  database: DatabaseMeta;
  schema: DatabaseSchema;
}

/** Start a download of a URL the server answers with an attachment. */
function download(url: string): void {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "";
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...clockOptions(),
  }).format(new Date(value));
}

export function Databases({
  selectedDatabaseId,
  selectedTable,
  onSelect,
  onBack,
  onOpenSession,
  addHandler,
}: Props) {
  const [databases, setDatabases] = useState<DatabaseMeta[] | null>(null);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [mode, setMode] = useState<Mode>("rows");
  const isPhone = useIsPhone();

  // loadList is also invoked from the mount-scoped ws handler, where props
  // from that first render would be stale; the live values come via refs.
  const selectionRef = useRef(selectedDatabaseId);
  const isPhoneRef = useRef(isPhone);
  useLayoutEffect(() => {
    selectionRef.current = selectedDatabaseId;
    isPhoneRef.current = isPhone;
  });

  async function loadList() {
    try {
      const next = await fetchDatabases();
      setDatabases(next);
      setError("");
      // On phones the bare /databases route IS the list page, so don't
      // auto-select: that would skip straight past it into the detail.
      if (!selectionRef.current && !isPhoneRef.current && next[0])
        onSelect(next[0].id);
    } catch (e) {
      setError(errorMessage(e, "Failed to load databases"));
      setDatabases([]);
    }
  }
  const loadListEvent = useEffectEvent(() => loadList());

  // Rows: one page of the selected table, ordered on the server. Declared
  // ahead of the socket handler below, which bumps rowsVersion on a write.
  const [page, setPage] = useState<DatabaseRowsPage | null>(null);
  const [offset, setOffset] = useState(0);
  const [sort, setSort] = useState<DataGridSort | undefined>();
  const [rowsVersion, setRowsVersion] = useState(0);
  const [rowsError, setRowsError] = useState("");

  // The open database's meta and schema. Rows are loaded separately below,
  // since they change with the table, the page and the order.
  const [detailError, setDetailError] = useState("");
  const loadDetail = useEffectEvent(async (id: string) => {
    try {
      const next = await fetchDatabase(id);
      setDetail(next);
      setDetailError("");
      if (!selectedTable && next.schema.tables[0])
        onSelect(id, next.schema.tables[0].name);
    } catch (e) {
      setDetail(null);
      setDetailError(errorMessage(e, "Failed to load database"));
    }
  });

  useEffect(() => {
    document.title = docTitle("Databases");
    loadListEvent();
    return addHandler((message) => {
      if (message.type !== "databases_changed") return;
      loadListEvent();
      if (message.databaseId === selectionRef.current) {
        loadDetail(message.databaseId);
        setRowsVersion((version) => version + 1);
      }
    });
  }, [addHandler]);

  useEffect(() => {
    if (!selectedDatabaseId) {
      setDetail(null);
      return;
    }
    setMode("rows");
    loadDetail(selectedDatabaseId);
  }, [selectedDatabaseId]);

  useEffect(() => {
    setOffset(0);
    setSort(undefined);
  }, [selectedDatabaseId, selectedTable]);
  useEffect(() => {
    if (!selectedDatabaseId || !selectedTable) {
      setPage(null);
      return;
    }
    let alive = true;
    fetchDatabaseRows(selectedDatabaseId, selectedTable, {
      offset,
      limit: PAGE_SIZE,
      sort: sort?.column,
      dir: sort?.dir,
    })
      .then((next) => {
        if (!alive) return;
        setPage(next);
        setRowsError("");
      })
      .catch((e) => {
        if (!alive) return;
        setPage(null);
        setRowsError(errorMessage(e, "Failed to load rows"));
      });
    return () => {
      alive = false;
    };
  }, [selectedDatabaseId, selectedTable, offset, sort, rowsVersion]);

  // Query: a statement the person types, run read-only.
  const [sql, setSql] = useState("");
  const [queryResult, setQueryResult] = useState<DatabaseQueryResult | null>(
    null,
  );
  const [queryError, setQueryError] = useState("");
  const [running, setRunning] = useState(false);
  useEffect(() => {
    setSql("");
    setQueryResult(null);
    setQueryError("");
  }, [selectedDatabaseId]);
  const runQuery = async () => {
    if (!selectedDatabaseId || !sql.trim() || running) return;
    setRunning(true);
    try {
      setQueryResult(await queryDatabaseApi(selectedDatabaseId, sql));
      setQueryError("");
    } catch (e) {
      setQueryResult(null);
      setQueryError(errorMessage(e, "Query failed"));
    }
    setRunning(false);
  };

  // New / rename share one small form.
  const [form, setForm] = useState<{
    kind: "new" | "rename";
    name: string;
    description: string;
  } | null>(null);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const submitForm = async () => {
    if (!form || saving) return;
    const name = form.name.trim();
    if (!name) {
      setFormError("A name is required");
      return;
    }
    setSaving(true);
    try {
      if (form.kind === "new") {
        const created = await createDatabaseApi({
          name,
          description: form.description.trim() || undefined,
        });
        onSelect(created.id);
      } else if (selectedDatabaseId) {
        const updated = await updateDatabaseApi(selectedDatabaseId, {
          name,
          description: form.description.trim(),
        });
        setDetail((current) =>
          current ? { ...current, database: updated } : current,
        );
      }
      setForm(null);
      setFormError("");
    } catch (e) {
      setFormError(errorMessage(e, "Failed to save"));
    }
    setSaving(false);
  };

  const [confirm, confirmElement] = useConfirm();
  const removeSelected = () => {
    const database = detail?.database;
    if (!database) return;
    confirm({
      title: `Delete "${database.name}"?`,
      description:
        "Every table in it goes with it. Download it first if anything in it matters.",
      confirmLabel: "Delete",
      destructive: true,
      onConfirm: () => {
        deleteDatabaseApi(database.id)
          .then(() => onBack())
          .catch((e) => setDetailError(errorMessage(e, "Failed to delete")));
      },
    });
  };

  if (databases === null)
    return (
      <LoadingState xstyle={styles.fillState}>Loading databases…</LoadingState>
    );

  const formDialog = (
    <ResponsiveDialog
      open={!!form}
      onClose={() => setForm(null)}
      phone={isPhone}
      label={form?.kind === "rename" ? "Rename database" : "New database"}
    >
      <form
        {...stylex.props(styles.databasesStack)}
        onSubmit={(event) => {
          event.preventDefault();
          void submitForm();
        }}
      >
        <h2 {...stylex.props(styles.databasesHeading)}>
          {form?.kind === "rename" ? "Rename database" : "New database"}
        </h2>
        <label {...stylex.props(styles.databasesLabel)}>
          Name
          <Input
            autoFocus
            value={form?.name ?? ""}
            onChange={(event) =>
              setForm((current) =>
                current ? { ...current, name: event.target.value } : current,
              )
            }
            placeholder="Support tickets"
          />
        </label>
        <label {...stylex.props(styles.databasesLabel)}>
          Description
          <Textarea
            value={form?.description ?? ""}
            onChange={(event) =>
              setForm((current) =>
                current
                  ? { ...current, description: event.target.value }
                  : current,
              )
            }
            placeholder="What the data is and where it comes from"
            rows={2}
          />
        </label>
        {formError && <InlineAlert>{formError}</InlineAlert>}
        <div {...stylex.props(styles.databasesRow2)}>
          <Button type="button" size="md" onClick={() => setForm(null)}>
            Cancel
          </Button>
          <Button type="submit" size="md" variant="primary" disabled={saving}>
            {form?.kind === "rename" ? "Save" : "Create"}
          </Button>
        </div>
      </form>
    </ResponsiveDialog>
  );

  const openNewForm = () => setForm({ kind: "new", name: "", description: "" });

  // An empty page keeps the header the list column wears, so the page is
  // named in the same place with or without databases.
  if (!databases.length)
    return (
      <Page title="Databases" width="full" scroll={false}>
        <div {...stylex.props(styles.emptyBody)}>
          <EmptyState
            placement="page"
            icon={<IconDatabase size={22} />}
            title="No databases yet"
            action={
              <Button size="md" variant="primary" onClick={openNewForm}>
                New database
              </Button>
            }
          >
            Ask a session to keep data in a database, or create an empty one
            here and point a session at it.
          </EmptyState>
          {error && (
            <InlineAlert xstyle={styles.emptyAlert}>{error}</InlineAlert>
          )}
          {formDialog}
        </div>
      </Page>
    );

  // Phone: the two panes become separate pages, the list at bare
  // /databases, the detail once one is selected, with a back button between.
  const showList = !isPhone || !selectedDatabaseId;
  const showDetail = !isPhone || !!selectedDatabaseId;
  const database = detail?.database;
  const tables = detail?.schema.tables ?? [];
  const tableOptions = tables.map((table) => ({
    value: table.name,
    label: table.kind === "view" ? `${table.name} (view)` : `${table.name}`,
  }));
  const currentTable = tables.find((table) => table.name === selectedTable);
  const shown = page?.rows.length ?? 0;

  // The open database's own actions: the way to the session that fills it
  // as a button, the rare ones (rename, download, delete) in one menu, so
  // the header holds two controls rather than a row of grey pills.
  const actions = database && (
    <>
      {database.lastSessionId && (
        <Button
          size="md"
          xstyle={styles.noShrink}
          onClick={() => onOpenSession(database.lastSessionId!)}
        >
          Open session
        </Button>
      )}
      <Menu.Root>
        <Menu.Trigger
          render={
            <Button
              size="md"
              xstyle={styles.noShrink}
              icon={<IconDotsHorizontal size={20} />}
              aria-label="More database actions"
              title="More actions"
            />
          }
        />
        <Menu.Popup align="end">
          <Menu.Item
            onClick={() =>
              setForm({
                kind: "rename",
                name: database.name,
                description: database.description ?? "",
              })
            }
          >
            <IconPencil size={20} className={MENU_ICON} />
            <MenuLabel>Rename</MenuLabel>
          </Menu.Item>
          <Menu.Item onClick={() => download(databaseExportUrl(database.id))}>
            <IconDownload size={20} className={MENU_ICON} />
            <MenuLabel>Download .sqlite</MenuLabel>
          </Menu.Item>
          <Menu.Separator />
          <Menu.Item tone="danger" onClick={removeSelected}>
            <IconTrash size={20} className={MENU_ICON} />
            <MenuLabel>Delete</MenuLabel>
          </Menu.Item>
        </Menu.Popup>
      </Menu.Root>
    </>
  );

  const panes = (
    <div {...stylex.props(styles.panes)}>
      {showList && (
        <aside {...stylex.props(rs.column)}>
          {/* On desktop the page's header row names the list (Page). */}
          {isPhone && (
            <TopBar
              as="header"
              xstyle={rs.columnHeader}
              // base.css hangs the desktop shell's drag region off this name.
              className="wco-chrome"
            >
              <h1 {...stylex.props(rs.columnTitle)}>Databases</h1>
              <TopBarActions>
                <span {...stylex.props(rs.columnCount)}>
                  {databases.length}
                </span>
                <Button
                  size="sm"
                  icon={<IconPlus size={20} />}
                  aria-label="New database"
                  title="New database"
                  onClick={openNewForm}
                />
              </TopBarActions>
            </TopBar>
          )}
          <div {...stylex.props(rs.list)}>
            {databases.map((meta) => (
              <ListRow
                key={meta.id}
                xstyle={[rs.row, reportsRowMarker]}
                data-active={
                  (!isPhone && selectedDatabaseId === meta.id) || undefined
                }
                aria-current={
                  (!isPhone && selectedDatabaseId === meta.id) || undefined
                }
                onClick={() => onSelect(meta.id)}
              >
                <span className={SIDEBAR_RAIL}>
                  <IconDatabase
                    size={16}
                    dense
                    className={stylex.props(styles.faint).className}
                  />
                </span>
                <span {...stylex.props(styles.databasesText)}>
                  <span {...stylex.props(rs.rowHead)}>
                    <span {...stylex.props(rs.rowName)}>{meta.name}</span>
                    <span
                      {...stylex.props(rs.rowTime)}
                      title={new Date(meta.updatedAt).toLocaleString()}
                    >
                      {shortTime(meta.updatedAt)}
                    </span>
                  </span>
                  <span {...stylex.props(rs.rowLatest)}>
                    {databaseDetail(meta)}
                    {meta.automationName ? ` · ${meta.automationName}` : ""}
                  </span>
                </span>
                {isPhone && (
                  <IconChevronRight
                    size={20}
                    className={stylex.props(styles.chevron).className}
                  />
                )}
              </ListRow>
            ))}
          </div>
          {error && (
            <InlineAlert xstyle={styles.alertListed}>{error}</InlineAlert>
          )}
        </aside>
      )}

      {showDetail && (
        <section {...stylex.props(styles.databasesStack4)}>
          {isPhone ? (
            <TopBar as="header" xstyle={styles.phoneBar}>
              <Button
                variant="ghost"
                xstyle={styles.back}
                icon={<IconChevronLeft size={20} />}
                onClick={onBack}
              >
                Databases
              </Button>
              {database && (
                <div {...stylex.props(styles.databasesRow4)}>
                  <h2 {...stylex.props(styles.databasesHeading2)}>
                    {database.name}
                  </h2>
                  {actions}
                </div>
              )}
            </TopBar>
          ) : null}

          {detailError && (
            <InlineAlert xstyle={styles.alertPane}>{detailError}</InlineAlert>
          )}

          {database && (
            <div {...stylex.props(styles.detailBody)}>
              <div {...stylex.props(ds.meta)}>
                {database.description && (
                  <p {...stylex.props(styles.databasesBox)}>
                    {database.description}
                  </p>
                )}
                <p {...stylex.props(ds.metaLine)}>
                  {databaseDetail(database)}
                  {database.createdBy
                    ? ` · created by ${database.createdBy}`
                    : ""}
                  {` · updated ${formatDate(database.updatedAt)}`}
                </p>
              </div>

              <div {...stylex.props(ds.toolbar)}>
                <Segmented
                  label="Show"
                  size="sm"
                  value={mode}
                  onValueChange={(value) =>
                    setMode(value === "query" ? "query" : "rows")
                  }
                >
                  <SegmentedOption value="rows">Rows</SegmentedOption>
                  <SegmentedOption value="query">Query</SegmentedOption>
                </Segmented>
                {mode === "rows" && tables.length > 0 && (
                  <OptionSelect
                    label="Table"
                    size="sm"
                    // On a phone the picker takes its own line rather than
                    // truncating the table name beside the download button.
                    className={stylex.props(styles.tablePicker).className}
                    value={selectedTable ?? tables[0].name}
                    options={tableOptions}
                    onChange={(table) => onSelect(database.id, table)}
                  />
                )}
                {mode === "rows" && currentTable && (
                  <Button
                    size="sm"
                    variant="ghost"
                    xstyle={styles.download}
                    onClick={() =>
                      download(
                        databaseTableCsvUrl(database.id, currentTable.name),
                      )
                    }
                  >
                    Download CSV
                  </Button>
                )}
              </div>

              {mode === "rows" &&
                (tables.length === 0 ? (
                  <EmptyState title="No tables yet" xstyle={styles.fillPane}>
                    A session can add some with execute_sql, or a schema at
                    create time.
                  </EmptyState>
                ) : rowsError ? (
                  <InlineAlert xstyle={styles.gutterAlert}>
                    {rowsError}
                  </InlineAlert>
                ) : page === null ? (
                  <LoadingState xstyle={styles.fillState}>
                    Loading rows…
                  </LoadingState>
                ) : page.rows.length === 0 ? (
                  <EmptyState title="No rows" xstyle={styles.fillPane}>
                    This table is empty.
                  </EmptyState>
                ) : (
                  <DataGrid
                    columns={page.columns}
                    rows={page.rows}
                    sort={sort}
                    onSort={(next) => {
                      setSort(next);
                      setOffset(0);
                    }}
                    footer={
                      <>
                        <span>
                          {page.offset + 1}–{page.offset + shown} of{" "}
                          {page.total.toLocaleString()}
                        </span>
                        {page.total > shown && (
                          <span {...stylex.props(styles.databasesRow7)}>
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={<IconChevronLeft size={20} />}
                              aria-label="Previous page"
                              title="Previous page"
                              disabled={page.offset === 0}
                              onClick={() =>
                                setOffset(Math.max(0, page.offset - PAGE_SIZE))
                              }
                            />
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={<IconChevronRight size={20} />}
                              aria-label="Next page"
                              title="Next page"
                              disabled={page.offset + shown >= page.total}
                              onClick={() => setOffset(page.offset + PAGE_SIZE)}
                            />
                          </span>
                        )}
                      </>
                    }
                  />
                ))}

              {mode === "query" && (
                <>
                  <div {...stylex.props(styles.databasesStack5)}>
                    <Textarea
                      xstyle={ds.queryEditor}
                      aria-label="SQL query"
                      value={sql}
                      spellCheck={false}
                      placeholder={
                        currentTable
                          ? `SELECT * FROM "${currentTable.name}" LIMIT 50`
                          : "SELECT …"
                      }
                      onChange={(event) => setSql(event.target.value)}
                      onKeyDown={(event) => {
                        if (
                          event.key === "Enter" &&
                          (event.metaKey || event.ctrlKey)
                        ) {
                          event.preventDefault();
                          void runQuery();
                        }
                      }}
                    />
                    <div {...stylex.props(styles.databasesRow8)}>
                      <Button
                        size="md"
                        variant="primary"
                        disabled={!sql.trim() || running}
                        onClick={() => void runQuery()}
                      >
                        {running ? "Running…" : "Run"}
                      </Button>
                      <span {...stylex.props(styles.databasesMeta)}>
                        Read-only. {isPhone ? "" : "⌘⏎ runs it."}
                      </span>
                    </div>
                  </div>
                  {queryError && (
                    <InlineAlert xstyle={styles.gutterAlert}>
                      {queryError}
                    </InlineAlert>
                  )}
                  {queryResult &&
                    (queryResult.rows.length ? (
                      <DataGrid
                        columns={queryResult.columns}
                        rows={queryResult.rows}
                        footer={
                          <span>
                            {queryResult.rows.length.toLocaleString()} row
                            {queryResult.rows.length === 1 ? "" : "s"}
                            {queryResult.truncated ? " (truncated)" : ""}
                          </span>
                        }
                      />
                    ) : (
                      <div {...stylex.props(styles.databasesMuted)}>
                        No rows.
                      </div>
                    ))}
                </>
              )}
            </div>
          )}
          {formDialog}
          {confirmElement}
        </section>
      )}
      {!showDetail && formDialog}
    </div>
  );
  if (isPhone) return panes;
  // Desktop: the page's one header row names the page and, once a database
  // is open, which one and what can be done with it.
  return (
    <Page
      title="Databases"
      count={databases.length}
      width="full"
      scroll={false}
      controls={
        database && (
          <>
            <h2 {...stylex.props(styles.openTitle)}>{database.name}</h2>
            <div {...stylex.props(styles.openActions)}>{actions}</div>
          </>
        )
      }
      action={
        <Button
          variant="primary"
          icon={<IconPlus size={20} />}
          onClick={openNewForm}
        >
          New database
        </Button>
      }
    >
      {panes}
    </Page>
  );
}

const styles = stylex.create({
  // A block state that fills the space it stands in, centred by its own
  // placement.
  fillState: { flex: 1, minHeight: 0 },
  fillPane: { flex: 1, paddingInline: space.s32 },
  emptyBody: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
    alignItems: "center",
    paddingInline: space.s32,
    paddingBottom: space.s32,
  },
  panes: { display: "flex", minHeight: 0, flex: 1 },
  // The open database: what it is and how to look at it on the pane's
  // gutter, then the grid running edge to edge under them.
  detailBody: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
    gap: space.s12,
    paddingTop: { default: space.s12, [media.phone]: space.s4 },
  },
  gutterAlert: {
    marginInline: { default: space.s16, [media.phone]: space.s12 },
  },
  openTitle: {
    margin: 0,
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.dim,
  },
  openActions: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
  },
  emptyAlert: { marginTop: space.s8, maxWidth: reportsScale.alertMax },
  faint: { color: color.faint },
  chevron: { marginTop: space.s2, flexShrink: 0, color: color.faint },
  alertListed: { margin: space.s12 },
  alertPane: { margin: space.s16 },
  phoneBar: {
    display: "block",
    flexShrink: 0,
    paddingInline: space.s12,
    paddingTop: space.s8,
    paddingBottom: space.s12,
  },
  back: { marginInlineStart: `-${space.s4}` },
  // On a phone the picker takes its own line rather than truncating the
  // table name beside the download button.
  tablePicker: {
    minWidth: 0,
    maxWidth: { default: databasesScale.tableMax, [media.phone]: "none" },
    flex: 1,
    order: { default: null, [media.phone]: 9999 },
    flexBasis: { default: null, [media.phone]: "100%" },
  },
  download: { marginInlineStart: "auto", flexShrink: 0 },
  noShrink: { flexShrink: 0 },
  databasesStack: {
    display: "flex",
    flexDirection: "column",
    gap: space.s12,
    padding: space.s16,
  },
  databasesHeading: {
    margin: 0,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  databasesLabel: {
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
    fontSize: text.label,
    color: color.dim,
  },
  databasesRow2: {
    display: "flex",
    justifyContent: "flex-end",
    gap: space.s8,
  },
  databasesStack2: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
  },
  databasesStack3: {
    display: "flex",
    minHeight: 0,
    flex: 1,
    flexDirection: "column",
    alignItems: "center",
    paddingInline: space.s32,
    paddingBottom: space.s32,
  },
  databasesRow3: {
    display: "flex",
    minHeight: 0,
    flex: 1,
  },
  databasesText: {
    minWidth: 0,
    flex: 1,
  },
  databasesStack4: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
    backgroundColor: color.page,
  },
  // The open database's name with its actions at the end of the same line.
  databasesHeading2: {
    margin: 0,
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.sectionTitle,
    lineHeight: leading.snug,
    fontWeight: weight.title,
    color: color.fg,
  },
  databasesRow4: {
    marginTop: space.s4,
    display: "flex",
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s4,
  },
  databasesHeading3: {
    margin: 0,
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.dim,
  },
  databasesBox: {
    margin: 0,
    marginBottom: space.s4,
    color: color.fg,
  },
  databasesRow7: {
    display: "flex",
    alignItems: "center",
    gap: space.s4,
  },
  databasesStack5: {
    display: "flex",
    flexShrink: 0,
    flexDirection: "column",
    gap: space.s8,
    paddingInline: { default: space.s16, [media.phone]: space.s12 },
  },
  databasesRow8: {
    display: "flex",
    alignItems: "center",
    gap: space.s8,
  },
  databasesMeta: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  databasesMuted: {
    paddingInline: { default: space.s16, [media.phone]: space.s12 },
    fontSize: text.label,
    color: color.dim,
  },
});
