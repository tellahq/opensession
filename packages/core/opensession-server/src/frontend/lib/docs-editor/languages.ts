/** Languages the code block picker offers (the fence's info string). */
export const CODE_LANGUAGES: Array<{ id: string | null; label: string }> = [
  { id: null, label: "Plain text" },
  { id: "bash", label: "Bash" },
  { id: "css", label: "CSS" },
  { id: "diff", label: "Diff" },
  { id: "go", label: "Go" },
  { id: "html", label: "HTML" },
  { id: "java", label: "Java" },
  { id: "js", label: "JavaScript" },
  { id: "json", label: "JSON" },
  { id: "kotlin", label: "Kotlin" },
  { id: "markdown", label: "Markdown" },
  { id: "mermaid", label: "Mermaid diagram" },
  { id: "python", label: "Python" },
  { id: "ruby", label: "Ruby" },
  { id: "rust", label: "Rust" },
  { id: "sql", label: "SQL" },
  { id: "swift", label: "Swift" },
  { id: "ts", label: "TypeScript" },
  { id: "tsx", label: "TSX" },
  { id: "yaml", label: "YAML" },
];

export function codeLanguageLabel(id: string | null): string {
  if (!id) return "Plain text";
  return CODE_LANGUAGES.find((option) => option.id === id)?.label ?? id;
}
