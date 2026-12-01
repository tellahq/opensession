import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "../ui/button";
import { Disclosure } from "../ui/disclosure";
import { Fold } from "../ui/fold";

const FIXTURE_PAGE: React.CSSProperties = {
  backgroundColor: "var(--bg)",
  padding: "16px",
  color: "var(--text)",
};

function CollapsibleFixture() {
  const [open, setOpen] = useState(false);
  const [nested, setNested] = useState(false);
  const [lines, setLines] = useState(1);
  return (
    // Inline: this harness links the app's compiled sheets, which carry no
    // rules for a style declared only here.
    <main style={FIXTURE_PAGE}>
      <h1>Open Session disclosure regression</h1>
      <Button onClick={() => setOpen(!open)}>Toggle work</Button>
      <Button onClick={() => setLines(lines + 20)}>Append output</Button>
      <section data-outer>
        <Fold open={open}>
          <div>
            <Button onClick={() => setNested(!nested)}>Toggle step</Button>
            <section data-inner>
              <Fold open={nested}>
                <div>
                  {Array.from({ length: lines }, (_, i) => (
                    <p key={i}>Tool output line {i + 1}</p>
                  ))}
                </div>
              </Fold>
            </section>
            <p>Last step</p>
          </div>
        </Fold>
      </section>
      <p data-after>After work</p>
      <Disclosure title="Initially open" defaultOpen>
        <p>Visible on mount</p>
      </Disclosure>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<CollapsibleFixture />);
