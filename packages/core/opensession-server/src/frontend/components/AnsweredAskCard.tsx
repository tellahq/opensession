import type { AnsweredAskData } from "@tellahq/opensession-protocol/notices";
import { markdownStyles } from "../lib/markdown-classes";
import { ANSWER_OPTION_LETTERS, answeredAskState } from "../lib/answered-ask";
import { renderMarkdown } from "../lib/markdown";
import * as stylex from "@stylexjs/stylex";
import { msgStyles } from "../lib/msg-classes";
import { msgScale } from "../lib/transcript.stylex";
import {
  color,
  controlHeight,
  corner,
  geometry,
  leading,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { IconCheck } from "./icons";
import { useMarkdownRepo } from "./MarkdownBody";

function ChoiceRow({
  letter,
  label,
  description,
  selected,
}: {
  letter: string;
  label: string;
  description?: string;
  selected: boolean;
}) {
  return (
    <div
      role="listitem"
      aria-label={`${label}${selected ? ", selected" : ""}`}
      data-selected={selected ? "" : undefined}
      {...stylex.props(
        styles.choice,
        selected ? styles.choiceSelected : styles.choiceOther,
      )}
    >
      <span {...stylex.props(styles.letter)}>{letter}</span>
      <span {...stylex.props(styles.choiceText)}>
        <span
          {...stylex.props(
            styles.choiceLabel,
            selected ? styles.choiceLabelSelected : styles.choiceLabelOther,
          )}
        >
          {label}
        </span>
        {description && (
          <span
            {...stylex.props(
              styles.choiceDescription,
              selected ? styles.dim : styles.faint,
            )}
          >
            {description}
          </span>
        )}
      </span>
      <span
        aria-hidden="true"
        {...stylex.props(
          styles.mark,
          selected ? styles.markOn : styles.markOff,
        )}
      >
        <IconCheck size={20} />
      </span>
    </div>
  );
}

/** A durable receipt for an answer sent through AskCard. It sits on the
 * sender side of the transcript, while its quiet surface and status label
 * distinguish it from an ordinary message. Every offered option stays for
 * context, with the exact choice marked as selected. */
export function AnsweredAskCard({
  record,
  entryId,
}: {
  record: AnsweredAskData;
  entryId: string;
}) {
  const repo = useMarkdownRepo();
  const count = record.questions.length;
  const lone = count === 1 ? record.questions[0] : undefined;

  return (
    <div
      // `msg` is the transcript row hook base.css selects and lays out by.
      className={`msg ${stylex.props(msgStyles.row, msgStyles.rowTurn).className}`}
      data-eid={entryId}
      data-answered-ask=""
    >
      <div {...stylex.props(styles.receipt)}>
        <div {...stylex.props(styles.status)}>
          <span aria-hidden="true" {...stylex.props(styles.statusMark)}>
            <IconCheck size={20} />
          </span>
          <span {...stylex.props(styles.dim)}>
            {count === 1 ? "Answer sent" : `${count} answers sent`}
          </span>
          {lone?.header && (
            <>
              <span aria-hidden="true" {...stylex.props(styles.faint)}>
                ·
              </span>
              <span {...stylex.props(styles.faint)}>{lone.header}</span>
            </>
          )}
        </div>

        <div {...stylex.props(styles.questions)}>
          {record.questions.map((question, index) => {
            const { selected, typed } = answeredAskState(question);
            const options = question.options ?? [];
            return (
              <section key={`${question.question}:${index}`}>
                {question.header && !lone && (
                  <div {...stylex.props(styles.header)}>{question.header}</div>
                )}
                <div
                  // `markdown` is the hook base-markdown.css styles it by.
                  className={`markdown ${stylex.props(markdownStyles.root, styles.question).className}`}
                  dangerouslySetInnerHTML={{
                    __html: renderMarkdown(question.question, { repo }),
                  }}
                />
                <div
                  {...stylex.props(styles.choices)}
                  role="list"
                  aria-label="Answer choices"
                >
                  {options.map((option, optionIndex) => (
                    <ChoiceRow
                      key={`${option.label}:${optionIndex}`}
                      letter={ANSWER_OPTION_LETTERS[optionIndex] ?? "–"}
                      label={option.label}
                      description={option.description}
                      selected={selected.has(option.label)}
                    />
                  ))}
                  {typed.map((answer, typedIndex) => (
                    <ChoiceRow
                      key={`${answer}:${typedIndex}`}
                      letter="–"
                      label={answer}
                      description={options.length ? "Custom answer" : undefined}
                      selected
                    />
                  ))}
                  {!question.answer.trim() && (
                    <ChoiceRow letter="–" label="No answer" selected />
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const styles = stylex.create({
  receipt: {
    maxWidth: msgScale.bubbleMax,
    alignSelf: "flex-end",
    borderRadius: radius.card,
    backgroundColor: color.panel,
    padding: space.s16,
    ["cornerShape"]: corner.squircle,
  },
  status: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s6,
    rowGap: space.s2,
    fontSize: text.label,
    fontWeight: weight.strong,
  },
  statusMark: {
    display: "flex",
    height: space.s16,
    width: space.s16,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: color.greenSoft,
    color: color.green,
  },
  dim: { color: color.dim },
  faint: { color: color.faint },
  questions: {
    marginTop: space.s12,
    display: "flex",
    flexDirection: "column",
    gap: space.s16,
  },
  header: {
    marginBottom: space.s4,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.faint,
  },
  question: {
    fontSize: text.label,
    lineHeight: leading.box20,
    textWrap: "pretty",
    overflowWrap: "anywhere",
    color: color.dim,
  },
  choices: {
    marginTop: space.s8,
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
  },
  choice: {
    display: "flex",
    minHeight: controlHeight.lg,
    alignItems: "flex-start",
    gap: space.s10,
    borderRadius: radius.sm,
    paddingInline: space.s10,
    paddingBlock: space.s8,
    ["cornerShape"]: corner.squircle,
  },
  choiceSelected: { backgroundColor: color.control },
  choiceOther: { color: color.dim },
  letter: {
    width: space.s14,
    flexShrink: 0,
    paddingTop: geometry.hairline,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.box20,
    color: color.faint,
  },
  choiceText: { minWidth: 0, flex: 1 },
  choiceLabel: {
    display: "block",
    fontSize: text.label,
    lineHeight: leading.box20,
    overflowWrap: "anywhere",
  },
  choiceLabelSelected: { fontWeight: weight.strong, color: color.fg },
  choiceLabelOther: { fontWeight: weight.medium },
  choiceDescription: {
    marginTop: space.s2,
    display: "block",
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.body,
    overflowWrap: "anywhere",
  },
  mark: {
    display: "flex",
    height: controlHeight.xs,
    width: controlHeight.xs,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
  },
  markOn: { backgroundColor: color.greenSoft, color: color.green },
  markOff: { color: color.transparent },
});
