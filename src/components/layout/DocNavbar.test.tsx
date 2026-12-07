import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { DocNavbar } from "./DocNavbar";

afterEach(cleanup);

describe("DocNavbar save status", () => {
  it("shows Saving… while a save is in progress", () => {
    render(<DocNavbar docTitle="Doc" saveStatus="saving" />);
    expect(screen.getByRole("status")).toHaveTextContent("Saving…");
  });

  it("shows Saved locally after a successful save", () => {
    render(<DocNavbar docTitle="Doc" saveStatus="saved" />);
    expect(screen.getByRole("status")).toHaveTextContent("Saved locally");
  });

  it("shows Save failed with the error message in the tooltip", () => {
    render(<DocNavbar docTitle="Doc" saveStatus="error" saveError="disk full" />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Save failed");
    expect(status).toHaveAttribute("title", "disk full");
  });
});
