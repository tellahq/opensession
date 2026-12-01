import { describe, expect, test } from "bun:test";
import { type DiagramTokens, mermaidThemeConfig } from "./mermaid-theme";

const light: DiagramTokens = {
  dark: false,
  canvas: "#fbfbfc",
  node: "#ffffff",
  fg: "#1a1a1a",
  dim: "#646464",
  edge: "#737379",
  line: "#c4c4c9",
  group: "#f1f1f3",
  font: "Inter, sans-serif",
  palette: ["#0074ca", "#cc6600"],
};

describe("mermaidThemeConfig", () => {
  test("draws boxes, lines and text in the page's own tokens", () => {
    const config = mermaidThemeConfig(light);
    const vars = config.themeVariables;
    expect(config.theme).toBe("base");
    expect(vars.darkMode).toBe(false);
    expect(vars.fontFamily).toBe("Inter, sans-serif");
    expect(vars.primaryColor).toBe("#ffffff");
    expect(vars.nodeBorder).toBe("#c4c4c9");
    expect(vars.lineColor).toBe("#737379");
    expect(vars.primaryTextColor).toBe("#1a1a1a");
    expect(vars.background).toBe("#fbfbfc");
    expect(vars.pie1).toBe("#0074ca");
    expect(vars.pie2).toBe("#cc6600");
    expect(vars.pieOpacity).toBe("1");
    // Sequence diagrams take their text size from the top level.
    expect(config.fontSize).toBe(14);
  });

  test("passes concrete colours, never var() references", () => {
    // Mermaid runs colour math on these; a var() would parse as garbage.
    const vars = JSON.stringify(mermaidThemeConfig(light).themeVariables);
    expect(vars).not.toContain("var(");
  });

  test("follows the dark theme", () => {
    const config = mermaidThemeConfig({ ...light, dark: true });
    expect(config.themeVariables.darkMode).toBe(true);
  });
});
