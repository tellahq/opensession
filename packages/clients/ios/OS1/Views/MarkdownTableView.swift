import SwiftStreamingMarkdown
import SwiftUI
#if os(iOS)
import UIKit
#else
import AppKit
#endif

/// A GFM table in a transcript message, laid out to FIT the width it is given.
///
/// SwiftStreamingMarkdown renders tables at `max(viewport / columns,
/// min(intrinsic, 200))` per column, so any table of three or four prose
/// columns is about twice a phone's width — permanently clipped, and the only
/// way to the rest of it is a sideways drag with no indicator, no fade and
/// nothing to suggest it is there. This does what the web viewer's
/// `.markdown table` does instead: columns take the width their content asks
/// for, and when the row is wider than the message, the columns holding prose
/// give the space back and their text wraps, so the whole table is on screen.
///
/// A table with so many columns that even their longest words cannot fit —
/// six, eight, a matrix — is handed back to the library, whose boxed table
/// scrolls sideways. That is the one case where scrolling really is the only
/// answer, and the library's version of it already works.
///
/// Cell text is measured, not proposed: every cell is an `AttributedString`
/// with known fonts, so the column solver runs on real widths in one pass
/// rather than asking SwiftUI what a flexible `Text` would like to be (which
/// answers with its unwrapped single-line width, and would make every table
/// look like it must scroll).
struct MarkdownTableView: View {
    let table: MarkdownTable
    /// Narration inside a work fold renders dimmer than a final answer, the
    /// same split `MarkdownBody` makes for prose.
    var dimmed = false
    /// Data fences sort through the same cells and scroll container as the body.
    struct SortControls {
        var selection: (column: Int, direction: DataTableBlock.SortDirection)?
        var select: (Int) -> Void
    }
    var sortControls: SortControls?
    @Environment(\.transcriptQuoteSelection) private var quoteSelection
    @Environment(\.transcriptAnchorEntryId) private var anchorEntryId
    /// A Markdown file frames its tables; a chat message keeps them open.
    @Environment(\.markdownPresentation) private var presentation

    @State private var available: CGFloat = 0

    private var framed: Bool { presentation == .document }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // A zero-height, full-width probe. It is proposed the message's
            // width whatever the table does, so a table that is briefly too
            // wide can never inflate the number the column solver runs on.
            Color.clear
                .frame(height: 0)
                .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { available = $0 }
            if available > 0 {
                let layout = TableLayoutPlan(
                    table: measured,
                    available: framed ? available - 2 * Self.frameInset - 2 : available,
                    gutter: Self.gutter,
                    headerAccessoryWidth: sortControls == nil ? 0 : Self.sortAccessoryWidth
                )
                if sortControls == nil, let cards = TableCardPlan(
                    table: measured,
                    grid: layout,
                    available: available
                ) {
                    cardList(cards)
                } else if layout.fits {
                    grid(layout)
                } else if sortControls != nil {
                    ScrollView(.horizontal) {
                        grid(layout)
                    }
                    .contentShape(Rectangle())
                } else {
                    let base = framed
                        ? MarkdownRenderConfig.os1Document
                        : dimmed ? MarkdownRenderConfig.os1Dim : .os1Static
                    let config = quoteSelection == nil
                        ? base
                        : base.withTextContextMenu(value: .os1QuoteSelection)
                    CachedMarkdownView(
                        text: table.markdownSource(),
                        config: config,
                        listener: quoteSelection?.listener(entryId: anchorEntryId)
                    )
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var measured: MeasuredTable { MeasuredTable.cached(for: table) }

    @ViewBuilder
    private func grid(_ layout: TableLayoutPlan) -> some View {
        let rows = VStack(alignment: .leading, spacing: 0) {
            row(measured.headers, widths: layout.widths, isHeader: true)
            ForEach(Array(measured.rows.enumerated()), id: \.offset) { index, cells in
                row(
                    cells,
                    widths: layout.widths,
                    isHeader: false,
                    isLast: index == measured.rows.count - 1
                )
            }
        }
        .textSelection(.enabled)
        if framed {
            // The document frame: the table hugs its columns inside a
            // hairline, with the header row on a fill step.
            let shape = RoundedRectangle(cornerRadius: 10, style: .continuous)
            rows
                .clipShape(shape)
                .overlay(shape.strokeBorder(OS1VisualStyle.border, lineWidth: 1))
        } else {
            rows
        }
    }

    /// The phone shape of a table that only fits as narrow wrapped columns:
    /// one block per row, its first cell as the title and every other cell
    /// under (or beside) its column's header, at the message's full width.
    private func cardList(_ plan: TableCardPlan) -> some View {
        let rows = measured.rows
        return VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(rows.enumerated()), id: \.offset) { index, cells in
                card(cells, plan: plan)
                    .padding(.top, index == 0 ? Self.cardPadding / 2 : Self.cardPadding)
                    .padding(.bottom, Self.cardPadding)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .overlay(alignment: .bottom) {
                        if index < rows.count - 1 {
                            Rectangle()
                                .fill(OS1VisualStyle.border.opacity(0.6))
                                .frame(height: 0.5)
                        }
                    }
            }
        }
        .textSelection(.enabled)
    }

    @ViewBuilder
    private func card(_ cells: [MeasuredCell], plan: TableCardPlan) -> some View {
        VStack(alignment: .leading, spacing: Self.cardFieldSpacing) {
            if let title = cells.first, !title.isEmpty {
                Text(MarkdownCellText.titled(title.display))
                    .foregroundStyle(bodyColor)
                    .fixedSize(horizontal: false, vertical: true)
            }
            ForEach(Array(cells.enumerated().dropFirst()), id: \.offset) { column, cell in
                if !cell.isEmpty {
                    field(cell, header: measured.headers.indices.contains(column)
                        ? measured.headers[column] : nil, plan: plan)
                }
            }
        }
    }

    @ViewBuilder
    private func field(_ cell: MeasuredCell, header: MeasuredCell?, plan: TableCardPlan) -> some View {
        let label = header.flatMap { $0.isEmpty ? nil : $0 }
        if plan.inlineLabels {
            HStack(alignment: .firstTextBaseline, spacing: TableCardPlan.labelGap) {
                Text(label?.display ?? AttributedString())
                    .foregroundStyle(OS1VisualStyle.textFaint)
                    .frame(width: plan.labelWidth, alignment: .leading)
                Text(cell.display)
                    .foregroundStyle(bodyColor)
                    .fixedSize(horizontal: false, vertical: true)
            }
        } else {
            VStack(alignment: .leading, spacing: 2) {
                if let label {
                    Text(label.display)
                        .foregroundStyle(OS1VisualStyle.textFaint)
                }
                Text(cell.display)
                    .foregroundStyle(bodyColor)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    @ViewBuilder
    private func row(
        _ cells: [MeasuredCell],
        widths: [CGFloat],
        isHeader: Bool,
        isLast: Bool = false
    ) -> some View {
        HStack(alignment: .top, spacing: Self.gutter) {
            ForEach(Array(cells.enumerated()), id: \.offset) { index, cell in
                Group {
                    if isHeader, let sortControls {
                        sortableHeader(cell, index: index, controls: sortControls)
                    } else {
                        Text(cell.display)
                            .font(isHeader ? Self.headerFont : Self.bodyFont)
                            .foregroundStyle(isHeader ? OS1VisualStyle.textFaint : bodyColor)
                    }
                }
                .multilineTextAlignment(textAlignment(index))
                .frame(
                    width: widths.indices.contains(index) ? widths[index] : nil,
                    alignment: frameAlignment(index)
                )
                .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.vertical, isHeader ? Self.headerPadding : Self.cellPadding)
        .padding(.vertical, framed ? 2 : 0)
        .padding(.horizontal, framed ? Self.frameInset : 0)
        .background(framed && isHeader ? OS1VisualStyle.hover : .clear)
        .overlay(alignment: .bottom) {
            if !isLast {
                Rectangle()
                    .fill(isHeader ? OS1VisualStyle.border : OS1VisualStyle.border.opacity(0.6))
                    .frame(height: isHeader ? 1 : 0.5)
            }
        }
    }

    private func sortableHeader(_ cell: MeasuredCell, index: Int, controls: SortControls) -> some View {
        let direction = controls.selection.flatMap { $0.column == index ? $0.direction : nil }
        return Button {
            controls.select(index)
        } label: {
            HStack(alignment: .top, spacing: 3) {
                Text(cell.display)
                    .font(Self.headerFont)
                    .foregroundStyle(direction == nil ? OS1VisualStyle.textFaint : OS1VisualStyle.text)
                Image(systemName: direction == .descending ? "arrow.down" : "arrow.up")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(OS1VisualStyle.accentInk)
                    .frame(width: Self.sortAccessoryWidth - 3)
                    .opacity(direction == nil ? 0 : 1)
                    .accessibilityHidden(true)
            }
            .frame(maxWidth: .infinity, alignment: frameAlignment(index))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Sort by \(String(cell.display.characters))")
        .accessibilityValue(direction.map { $0 == .ascending ? "Ascending" : "Descending" } ?? "Not sorted")
    }

    private static let sortAccessoryWidth: CGFloat = 15
    private static let cardPadding: CGFloat = 10
    private static let cardFieldSpacing: CGFloat = 8
    /// Side padding inside a framed table's hairline.
    private static let frameInset: CGFloat = 14

    private var bodyColor: Color {
        dimmed ? OS1VisualStyle.textNarration : OS1VisualStyle.text
    }

    private func alignment(_ index: Int) -> MarkdownTable.Alignment {
        table.alignments.indices.contains(index) ? table.alignments[index] : .leading
    }

    private func textAlignment(_ index: Int) -> TextAlignment {
        switch alignment(index) {
        case .leading: .leading
        case .center: .center
        case .trailing: .trailing
        }
    }

    private func frameAlignment(_ index: Int) -> Alignment {
        switch alignment(index) {
        case .leading: .topLeading
        case .center: .top
        case .trailing: .topTrailing
        }
    }

    #if os(iOS)
    private static let gutter: CGFloat = 12
    #else
    private static let gutter: CGFloat = 16
    #endif
    #if os(iOS)
    private static let bodyFont = Font.system(size: 15)
    private static let headerFont = Font.system(size: 12, weight: .semibold)
    private static let cellPadding: CGFloat = 7
    private static let headerPadding: CGFloat = 5
    #else
    private static let bodyFont = Font.system(size: 12)
    private static let headerFont = Font.system(size: 11, weight: .semibold)
    private static let cellPadding: CGFloat = 5
    private static let headerPadding: CGFloat = 4
    #endif
}

// MARK: - Measurement

/// A cell's rendered text plus the two widths the column solver needs: what
/// it would take on one line, and the narrowest it can be wrapped to without
/// breaking a word.
struct MeasuredCell {
    let display: AttributedString
    let ideal: CGFloat
    let minimum: CGFloat

    var isEmpty: Bool { display.characters.isEmpty }
}

@MainActor
struct MeasuredTable {
    let headers: [MeasuredCell]
    let rows: [[MeasuredCell]]
    /// Per column, the widest cell measured on one line, and the widest word.
    let ideals: [CGFloat]
    let minimums: [CGFloat]

    static func cached(for table: MarkdownTable) -> MeasuredTable {
        MarkdownTableCache.shared.measured(table)
    }

    init(_ table: MarkdownTable) {
        headers = table.headers.map { MarkdownCellText.measure($0, isHeader: true) }
        rows = table.rows.map { row in row.map { MarkdownCellText.measure($0, isHeader: false) } }
        var ideals = Array(repeating: CGFloat(0), count: table.columnCount)
        var minimums = Array(repeating: CGFloat(0), count: table.columnCount)
        for column in 0..<table.columnCount {
            var ideal = headers.indices.contains(column) ? headers[column].ideal : 0
            var minimum = headers.indices.contains(column) ? headers[column].minimum : 0
            for row in rows where row.indices.contains(column) {
                ideal = max(ideal, row[column].ideal)
                minimum = max(minimum, row[column].minimum)
            }
            ideals[column] = ideal
            minimums[column] = min(minimum, ideal)
        }
        self.ideals = ideals
        self.minimums = minimums
    }
}

/// Measuring and parsing a cell is the expensive half of a table, and a
/// transcript row's `body` runs again for reasons that have nothing to do with
/// its text (presence, selection, a sibling's height). Both are cached on the
/// raw markdown so a re-render is a dictionary lookup.
@MainActor
private final class MarkdownTableCache {
    static let shared = MarkdownTableCache()

    private var tables: [MarkdownTable: MeasuredTable] = [:]
    private var cells: [CellKey: MeasuredCell] = [:]

    struct CellKey: Hashable {
        let source: String
        let isHeader: Bool
    }

    func measured(_ table: MarkdownTable) -> MeasuredTable {
        if let hit = tables[table] { return hit }
        let made = MeasuredTable(table)
        // A transcript can hold a lot of tables; keep the cache from growing
        // without bound over a long-lived session.
        if tables.count > 128 { tables.removeAll(keepingCapacity: true) }
        tables[table] = made
        return made
    }

    func cell(_ key: CellKey, make: () -> MeasuredCell) -> MeasuredCell {
        if let hit = cells[key] { return hit }
        let made = make()
        if cells.count > 2048 { cells.removeAll(keepingCapacity: true) }
        cells[key] = made
        return made
    }
}

/// Inline markdown inside a cell — bold, italic, code, links, strikethrough —
/// parsed with Foundation rather than by nesting a second markdown renderer
/// per cell. The library's renderer parses asynchronously, and a column solver
/// that has to wait for its cells to arrive cannot size anything.
@MainActor
enum MarkdownCellText {
    static func measure(_ source: String, isHeader: Bool) -> MeasuredCell {
        MarkdownTableCache.shared.cell(.init(source: source, isHeader: isHeader)) {
            build(source, isHeader: isHeader)
        }
    }

    private static func build(_ source: String, isHeader: Bool) -> MeasuredCell {
        // GFM cells can't hold a newline, so a break is written as a tag.
        let text = source
            .replacingOccurrences(of: "<br>", with: "\n")
            .replacingOccurrences(of: "<br/>", with: "\n")
            .replacingOccurrences(of: "<br />", with: "\n")
        let parsed = (try? AttributedString(
            markdown: text,
            options: .init(
                interpretedSyntax: .inlineOnlyPreservingWhitespace,
                failurePolicy: .returnPartiallyParsedIfPossible
            )
        )) ?? AttributedString(text)

        var display = AttributedString()
        var widest: CGFloat = 0
        var lineWidth: CGFloat = 0
        var minimum: CGFloat = 0
        var wordWidth: CGFloat = 0

        for run in parsed.runs {
            var piece = AttributedString(parsed[run.range])
            let intent = run.inlinePresentationIntent ?? []
            let isCode = intent.contains(.code)
            let isBold = intent.contains(.stronglyEmphasized) || isHeader
            let isItalic = intent.contains(.emphasized)
            let font = platformFont(isHeader: isHeader, isCode: isCode, isBold: isBold)

            if isCode {
                piece.font = .system(size: size(isHeader: isHeader) - 1, design: .monospaced)
                piece.backgroundColor = OS1VisualStyle.markdownInlineCode
            } else {
                var swiftUIFont = Font.system(
                    size: size(isHeader: isHeader),
                    weight: isBold ? .semibold : .regular
                )
                if isItalic { swiftUIFont = swiftUIFont.italic() }
                piece.font = swiftUIFont
            }
            if run.link != nil { piece.foregroundColor = OS1VisualStyle.link }
            if intent.contains(.strikethrough) { piece.strikethroughStyle = .single }
            display.append(piece)

            // Width bookkeeping: the ideal is the widest LINE, the minimum the
            // widest single word, both measured in the font that run renders
            // in rather than one nominal font for the whole cell.
            let plain = String(parsed[run.range].characters)
            for (index, line) in plain.components(separatedBy: "\n").enumerated() {
                if index > 0 {
                    widest = max(widest, lineWidth)
                    lineWidth = 0
                    wordWidth = 0
                }
                lineWidth += width(of: line, font: font)
                for (wordIndex, word) in line.components(separatedBy: " ").enumerated() {
                    if wordIndex > 0 {
                        minimum = max(minimum, wordWidth)
                        wordWidth = 0
                    }
                    wordWidth += width(of: word, font: font)
                }
            }
        }
        widest = max(widest, lineWidth)
        minimum = max(minimum, wordWidth)
        // SwiftUI's own layout and a bounding-rect measurement disagree by a
        // fraction of a point; a hair of slack keeps a fitting cell from
        // wrapping its last word.
        return MeasuredCell(
            display: display,
            ideal: ceil(widest) + 2,
            minimum: min(ceil(minimum) + 2, ceil(widest) + 2)
        )
    }

    /// A cell set as a row title: the body size in semibold, code and
    /// italics kept.
    static func titled(_ display: AttributedString) -> AttributedString {
        var out = display
        let runs = out.runs.map { ($0.range, $0.inlinePresentationIntent ?? []) }
        for (range, intent) in runs where !intent.contains(.code) {
            var font = Font.system(size: size(isHeader: false), weight: .semibold)
            if intent.contains(.emphasized) { font = font.italic() }
            out[range].font = font
        }
        return out
    }

    private static func size(isHeader: Bool) -> CGFloat {
        #if os(iOS)
        isHeader ? 12 : 15
        #else
        isHeader ? 11 : 12
        #endif
    }

    private static func platformFont(isHeader: Bool, isCode: Bool, isBold: Bool) -> PlatformFont {
        let points = size(isHeader: isHeader)
        if isCode {
            return PlatformFont.monospacedSystemFont(ofSize: points - 1, weight: .regular)
        }
        return PlatformFont.systemFont(ofSize: points, weight: isBold ? .semibold : .regular)
    }

    private static func width(of text: String, font: PlatformFont) -> CGFloat {
        guard !text.isEmpty else { return 0 }
        return (text as NSString).size(withAttributes: [.font: font]).width
    }
}

// MARK: - Column widths

/// The column solver. Four outcomes, in order of preference: every column
/// gets its natural width; the row is too wide but the columns holding prose
/// give the space back and wrap (the web's auto table layout, and what makes
/// a table readable on a phone); not even that fits, so columns go below their
/// longest word and a long word breaks; or there are so many columns that even
/// a floor of `hardMinimum` each overflows — `fits` is false and the caller
/// hands the table to the library's scrolling one.
struct TableLayoutPlan {
    let widths: [CGFloat]
    let fits: Bool

    init(table: MeasuredTable, available: CGFloat, gutter: CGFloat, headerAccessoryWidth: CGFloat = 0) {
        let columns = table.ideals.count
        guard columns > 0 else {
            widths = []
            fits = true
            return
        }
        let ideals = table.ideals.enumerated().map { index, width in
            max(width, table.headers[index].ideal + headerAccessoryWidth)
        }
        let minimums = table.minimums.enumerated().map { index, width in
            max(width, table.headers[index].minimum + headerAccessoryWidth)
        }
        // Before the first layout pass nothing has been measured yet: render
        // at natural widths for one frame rather than collapsing every column
        // to nothing.
        guard available > 0 else {
            widths = ideals
            fits = true
            return
        }
        let budget = available - gutter * CGFloat(columns - 1)
        // What a column can shrink to before its longest word has to break.
        let soft = zip(ideals, minimums).map { min($0, $1) }
        // And the floor below that, where words do break — still better than
        // hiding a column off the edge of the screen.
        let hard = ideals.map { min($0, Self.hardMinimum) }
        let idealTotal = ideals.reduce(0, +)

        if idealTotal <= budget {
            widths = ideals
            fits = true
            return
        }
        // Take the overflow out of the columns that have room to wrap, in
        // proportion to how much each can give. A short "Typing" column keeps
        // its width; the sentence beside it is the one that wraps.
        if let shrunk = Self.shrink(from: ideals, toward: soft, into: budget) {
            widths = shrunk
            fits = true
            return
        }
        if let shrunk = Self.shrink(from: soft, toward: hard, into: budget) {
            widths = shrunk
            fits = true
            return
        }
        // Too many columns to show at once. The caller renders these with the
        // library instead, which scrolls; the widths are only a fallback.
        widths = soft
        fits = false
    }

    /// `widths` fitted into `budget` by capping the WIDEST columns — never
    /// below `floors` — or nil when even the floors are too wide.
    ///
    /// Largest-first rather than proportional: the space has to come out of
    /// the column holding a paragraph, not a little out of every column. Take
    /// it proportionally and a two-word heading loses the few points that make
    /// it fit, so "TypeScript" comes out as "TypeScrip / t" beside a sentence
    /// with room to spare.
    private static func shrink(
        from widths: [CGFloat],
        toward floors: [CGFloat],
        into budget: CGFloat
    ) -> [CGFloat]? {
        let total = widths.reduce(0, +)
        if total <= budget { return widths }
        // A floor can never widen a column past what it asked for.
        let bounds = zip(widths, floors).map { min($0, $1) }
        guard bounds.reduce(0, +) <= budget else { return nil }

        func capped(at cap: CGFloat) -> [CGFloat] {
            zip(widths, bounds).map { width, bound in max(min(width, cap), bound) }
        }
        var low: CGFloat = 0
        var high = widths.max() ?? 0
        for _ in 0..<40 {
            let mid = (low + high) / 2
            if capped(at: mid).reduce(0, +) <= budget { low = mid } else { high = mid }
        }
        // Floored, not rounded: a fraction over the budget on each column is
        // enough to push the last one off the edge again.
        return capped(at: low).map { max(1, $0.rounded(.down)) }
    }

    /// The narrowest a column is allowed to get before the table gives up and
    /// scrolls. Roughly four or five characters of prose — enough that a
    /// broken word still reads.
    #if os(iOS)
    private static let hardMinimum: CGFloat = 64
    #else
    private static let hardMinimum: CGFloat = 52
    #endif
}

// MARK: - Cards

/// When a table reads better as a list of cards than as a grid.
///
/// Three or more columns of prose on a phone fit only by wrapping every
/// column to a few words a line, so each row becomes a tall, narrow tower of
/// text that has to be read across three columns at once. Past that point the
/// table is shown one row at a time instead: the first cell as a title, every
/// other cell labelled with its column's header, at the message's full width.
/// Two-column tables (a label and its sentence) still wrap as a grid, and so
/// does anything that fits without squeezing.
struct TableCardPlan {
    /// Short values sit beside their label on one line, like a key and its
    /// value; anything longer goes under its label.
    let inlineLabels: Bool
    let labelWidth: CGFloat

    init?(
        table: MeasuredTable,
        grid: TableLayoutPlan,
        available: CGFloat,
        narrowestReadableColumn: CGFloat = Self.narrowestReadableColumn
    ) {
        let columns = table.ideals.count
        guard narrowestReadableColumn > 0, columns >= 3, available > 0, !table.rows.isEmpty else {
            return nil
        }
        if grid.fits {
            // Squeezed: some column wraps, and to a width too narrow to read.
            let squeezed = zip(grid.widths, table.ideals).contains { width, ideal in
                width < ideal - 1 && width < narrowestReadableColumn
            }
            guard squeezed else { return nil }
        }
        let labels = table.headers.dropFirst().map(\.ideal)
        let labelWidth = ceil(labels.max() ?? 0)
        let valueRoom = available - labelWidth - Self.labelGap
        let values = table.rows.flatMap { $0.dropFirst() }.map(\.ideal)
        self.labelWidth = labelWidth
        inlineLabels = labelWidth <= available * 0.4
            && values.allSatisfy { $0 <= valueRoom }
    }

    static let labelGap: CGFloat = 12

    #if os(iOS)
    /// About 24 characters of body text: below this a wrapped prose column
    /// reads a couple of words a line.
    static let narrowestReadableColumn: CGFloat = 180
    #else
    /// Zero turns cards off: a Mac window has the width for the grid, and
    /// keeps scrolling the rare table that is wider still.
    static let narrowestReadableColumn: CGFloat = 0
    #endif
}
