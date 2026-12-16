import * as stylex from "@stylexjs/stylex";
import { automationsScale } from "../lib/pages.stylex";
import {
  color,
  controlHeight,
  corner,
  media,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../ui/tokens.stylex";
import type { AutomationInput, AutomationOutput } from "../lib/api";
import {
  automationFormStyles as formStyles,
  uniqueFlowId,
} from "../lib/automation-form";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input, Select } from "../ui/input";

export function AutomationDataFlowEditor({
  inputs,
  outputs,
  onInputsChange,
  onOutputsChange,
}: {
  inputs: AutomationInput[];
  outputs: AutomationOutput[];
  onInputsChange: (value: AutomationInput[]) => void;
  onOutputsChange: (value: AutomationOutput[]) => void;
}) {
  const updateInput = (index: number, value: AutomationInput) =>
    onInputsChange(inputs.map((input, at) => (at === index ? value : input)));
  const updateOutput = (index: number, value: AutomationOutput) =>
    onOutputsChange(
      outputs.map((output, at) => (at === index ? value : output)),
    );

  return (
    <div {...stylex.props(styles.automationDataFlowEditorStack)}>
      <div>
        <span {...stylex.props(styles.automationDataFlowEditorText)}>
          Data flow
        </span>
        <span {...stylex.props(styles.automationDataFlowEditorMuted)}>
          Gather and flatten inputs before each run, then publish the result
        </span>
      </div>

      <div {...stylex.props(styles.automationDataFlowEditorStack2)}>
        <div {...stylex.props(styles.automationDataFlowEditorRow)}>
          <span {...stylex.props(styles.automationDataFlowEditorMuted2)}>
            Inputs
          </span>
          <span {...stylex.props(styles.automationDataFlowEditorMuted3)}>
            Each source is bounded and treated as untrusted data
          </span>
          <div {...stylex.props(styles.automationDataFlowEditorRow2)}>
            <Button
              size="sm"
              onClick={() =>
                onInputsChange([
                  ...inputs,
                  {
                    id: uniqueFlowId(
                      "slack",
                      inputs.map((input) => input.id),
                    ),
                    label: "Slack channel",
                    window: {
                      mode: "since_last_success",
                      minutes: 120,
                      overlapMinutes: 10,
                    },
                    reduce: { model: "claude-haiku-5-5", maxOutputChars: 8000 },
                    source: {
                      type: "slack_channel",
                      channel: "",
                      includeThreads: true,
                      includeBots: false,
                      limit: 200,
                    },
                  },
                ])
              }
            >
              + Slack
            </Button>
            <Button
              size="sm"
              onClick={() =>
                onInputsChange([
                  ...inputs,
                  {
                    id: uniqueFlowId(
                      "reports",
                      inputs.map((input) => input.id),
                    ),
                    label: "Previous reports",
                    source: { type: "reports", automationId: "self", limit: 3 },
                  },
                ])
              }
            >
              + Reports
            </Button>
          </div>
        </div>

        {inputs.length === 0 ? (
          <div {...stylex.props(styles.automationDataFlowEditorMuted4)}>
            No collected inputs. The run receives only its instructions and
            trigger context.
          </div>
        ) : (
          inputs.map((input, index) => {
            const slack =
              input.source.type === "slack_channel" ? input.source : null;
            const reports =
              input.source.type === "reports" ? input.source : null;
            return (
              <div
                key={input.id}
                {...stylex.props(styles.automationDataFlowEditorChip)}
              >
                <div {...stylex.props(styles.automationDataFlowEditorRow3)}>
                  <Select
                    xstyle={styles.sourcePicker}
                    value={input.source.type}
                    onChange={(e) => {
                      const source =
                        e.target.value === "slack_channel"
                          ? {
                              type: "slack_channel" as const,
                              channel: "",
                              includeThreads: true,
                              includeBots: false,
                              limit: 200,
                            }
                          : {
                              type: "reports" as const,
                              automationId: "self",
                              limit: 3,
                            };
                      updateInput(index, {
                        id: input.id,
                        label: input.label,
                        source,
                      });
                    }}
                  >
                    <option value="slack_channel">Slack channel</option>
                    <option value="reports">Report history</option>
                  </Select>
                  <Input
                    value={input.label || ""}
                    onChange={(e) =>
                      updateInput(index, { ...input, label: e.target.value })
                    }
                    placeholder="Label"
                  />
                  <Button
                    variant="quiet"
                    onClick={() =>
                      onInputsChange(inputs.filter((_, at) => at !== index))
                    }
                  >
                    Remove
                  </Button>
                </div>

                {slack && (
                  <>
                    <div {...stylex.props(formStyles.formRow)}>
                      <label {...stylex.props(formStyles.fieldLabel)}>
                        Channel ID
                        <Input
                          className="mono-input"
                          value={slack.channel}
                          onChange={(e) =>
                            updateInput(index, {
                              ...input,
                              source: {
                                ...slack,
                                channel: e.target.value.toUpperCase(),
                              },
                            })
                          }
                          placeholder="C0123456789"
                        />
                      </label>
                      <label {...stylex.props(formStyles.fieldLabel)}>
                        Initial lookback
                        <Input
                          type="number"
                          min={15}
                          max={10080}
                          value={input.window?.minutes ?? 120}
                          onChange={(e) =>
                            updateInput(index, {
                              ...input,
                              window: {
                                ...input.window,
                                minutes: Number(e.target.value),
                              },
                            })
                          }
                        />
                      </label>
                      <label {...stylex.props(formStyles.fieldLabel)}>
                        Reducer model
                        <Input
                          value={input.reduce?.model || ""}
                          onChange={(e) =>
                            updateInput(index, {
                              ...input,
                              reduce: {
                                ...input.reduce,
                                model: e.target.value,
                              },
                            })
                          }
                          placeholder="Default Haiku"
                        />
                      </label>
                    </div>
                    <div {...stylex.props(styles.automationDataFlowEditorRow4)}>
                      <label
                        {...stylex.props(styles.automationDataFlowEditorRow)}
                      >
                        <Checkbox
                          checked={slack.includeThreads !== false}
                          onCheckedChange={(checked) =>
                            updateInput(index, {
                              ...input,
                              source: { ...slack, includeThreads: checked },
                            })
                          }
                        />
                        Include thread replies
                      </label>
                      <label
                        {...stylex.props(styles.automationDataFlowEditorRow)}
                      >
                        <Checkbox
                          checked={slack.includeBots === true}
                          onCheckedChange={(checked) =>
                            updateInput(index, {
                              ...input,
                              source: { ...slack, includeBots: checked },
                            })
                          }
                        />
                        Include bot messages
                      </label>
                    </div>
                  </>
                )}

                {reports && (
                  <div {...stylex.props(formStyles.formRow)}>
                    <label {...stylex.props(formStyles.fieldLabel)}>
                      Automation ID
                      <Input
                        className="mono-input"
                        value={reports.automationId}
                        onChange={(e) =>
                          updateInput(index, {
                            ...input,
                            source: {
                              ...reports,
                              automationId: e.target.value,
                            },
                          })
                        }
                        placeholder="self"
                      />
                    </label>
                    <label {...stylex.props(formStyles.fieldLabel)}>
                      Reports to include
                      <Input
                        type="number"
                        min={1}
                        max={10}
                        value={reports.limit ?? 3}
                        onChange={(e) =>
                          updateInput(index, {
                            ...input,
                            source: {
                              ...reports,
                              limit: Number(e.target.value),
                            },
                          })
                        }
                      />
                    </label>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div {...stylex.props(styles.automationDataFlowEditorStack3)}>
        <div {...stylex.props(styles.automationDataFlowEditorRow)}>
          <span {...stylex.props(styles.automationDataFlowEditorMuted2)}>
            Outputs
          </span>
          <span {...stylex.props(styles.automationDataFlowEditorMuted3)}>
            Reports are durable; Slack delivery is optional
          </span>
          <div {...stylex.props(styles.automationDataFlowEditorRow2)}>
            {!outputs.some((output) => output.type === "report") && (
              <Button
                size="sm"
                onClick={() =>
                  onOutputsChange([
                    ...outputs,
                    {
                      id: uniqueFlowId(
                        "report",
                        outputs.map((output) => output.id),
                      ),
                      type: "report",
                      enabled: true,
                      publish: "always",
                    },
                  ])
                }
              >
                + Report
              </Button>
            )}
            <Button
              size="sm"
              onClick={() =>
                onOutputsChange([
                  ...outputs,
                  {
                    id: uniqueFlowId(
                      "slack",
                      outputs.map((output) => output.id),
                    ),
                    type: "slack",
                    enabled: false,
                    channel: "",
                    minUrgency: "high",
                    minConfidence: "high",
                  },
                ])
              }
            >
              + Slack
            </Button>
          </div>
        </div>

        {outputs.length === 0 ? (
          <div {...stylex.props(styles.automationDataFlowEditorMuted4)}>
            No required output. The run behaves like a normal automation
            session.
          </div>
        ) : (
          outputs.map((output, index) => (
            <div
              key={output.id}
              {...stylex.props(styles.automationDataFlowEditorChip)}
            >
              <div {...stylex.props(styles.automationDataFlowEditorRow)}>
                <span {...stylex.props(styles.automationDataFlowEditorText2)}>
                  {output.type === "report" ? "Report" : "Slack"}
                </span>
                {output.type === "report" ? (
                  <Select
                    value={output.publish || "always"}
                    onChange={(e) =>
                      updateOutput(index, {
                        ...output,
                        publish:
                          e.target.value === "on_findings"
                            ? "on_findings"
                            : "always",
                      })
                    }
                  >
                    <option value="always">Publish every run</option>
                    <option value="on_findings">Only with findings</option>
                  </Select>
                ) : (
                  <>
                    <Input
                      className="mono-input"
                      value={output.channel}
                      onChange={(e) =>
                        updateOutput(index, {
                          ...output,
                          channel: e.target.value.toUpperCase(),
                        })
                      }
                      placeholder="C0123456789"
                    />
                    <label
                      {...stylex.props(styles.automationDataFlowEditorLabel)}
                    >
                      <Checkbox
                        checked={output.enabled !== false}
                        onCheckedChange={(checked) =>
                          updateOutput(index, { ...output, enabled: checked })
                        }
                      />
                      Send
                    </label>
                  </>
                )}
                <Button
                  size="sm"
                  variant="quiet"
                  onClick={() =>
                    onOutputsChange(outputs.filter((_, at) => at !== index))
                  }
                >
                  Remove
                </Button>
              </div>
              {output.type === "slack" && (
                <div {...stylex.props(styles.automationDataFlowEditorGrid)}>
                  <label {...stylex.props(formStyles.fieldLabel)}>
                    Minimum urgency
                    <Select
                      value={output.minUrgency || "high"}
                      onChange={(e) => {
                        const value = e.target.value;
                        updateOutput(index, {
                          ...output,
                          minUrgency:
                            value === "low" ||
                            value === "medium" ||
                            value === "critical"
                              ? value
                              : "high",
                        });
                      }}
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="critical">Critical</option>
                    </Select>
                  </label>
                  <label {...stylex.props(formStyles.fieldLabel)}>
                    Minimum confidence
                    <Select
                      value={output.minConfidence || "high"}
                      onChange={(e) => {
                        const value = e.target.value;
                        updateOutput(index, {
                          ...output,
                          minConfidence:
                            value === "low" || value === "medium"
                              ? value
                              : "high",
                        });
                      }}
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </Select>
                  </label>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

const styles = stylex.create({
  sourcePicker: { maxWidth: automationsScale.flowSourceMax },
  automationDataFlowEditorStack: {
    display: "flex",
    flexDirection: "column",
    gap: space.s10,
  },
  automationDataFlowEditorText: {
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  automationDataFlowEditorMuted: {
    marginLeft: space.s8,
    fontSize: text.label,
    color: color.dim,
  },
  automationDataFlowEditorStack2: {
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
  },
  automationDataFlowEditorRow: {
    display: "flex",
    minHeight: controlHeight.xl,
    alignItems: "center",
    gap: space.s8,
  },
  automationDataFlowEditorMuted2: {
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.dim,
  },
  automationDataFlowEditorMuted3: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  automationDataFlowEditorRow2: {
    marginLeft: "auto",
    display: "flex",
    gap: space.s6,
  },
  automationDataFlowEditorMuted4: {
    borderRadius: radius.control,
    borderStyle: "dashed",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    paddingInline: space.s12,
    paddingBlock: space.s12,
    fontSize: text.label,
    color: color.faint,
    ["cornerShape"]: corner.squircle,
  },
  automationDataFlowEditorChip: {
    borderRadius: radius.control,
    backgroundColor: color.page,
    padding: space.s12,
    ["cornerShape"]: corner.squircle,
  },
  automationDataFlowEditorRow3: {
    marginBottom: space.s8,
    display: "flex",
    minHeight: controlHeight.xl,
    alignItems: "center",
    gap: space.s8,
  },
  automationDataFlowEditorRow4: {
    marginTop: space.s8,
    display: "flex",
    flexWrap: "wrap",
    columnGap: space.s20,
    rowGap: space.s4,
    fontSize: text.label,
    color: color.dim,
  },
  automationDataFlowEditorStack3: {
    marginTop: space.s4,
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
  },
  automationDataFlowEditorText2: {
    width: automationsScale.flowKindWidth,
    flexShrink: 0,
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  automationDataFlowEditorLabel: {
    display: "flex",
    minHeight: controlHeight.xl,
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    fontSize: text.label,
    color: color.dim,
  },
  automationDataFlowEditorGrid: {
    marginTop: space.s8,
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      [media.phone]: "repeat(1, minmax(0, 1fr))",
    },
    gap: space.s12,
  },
});
