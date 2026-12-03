"use client";

// The app's icons read a React context, so they render on the client side of
// this server-rendered page.
import { IconChevronLeft } from "../../../../core/opensession-server/src/frontend/components/icons";

export function BackHomeLink() {
  return (
    <a className="announcement-home" href="/">
      <IconChevronLeft size={20} aria-hidden="true" />
      Back to home
    </a>
  );
}
