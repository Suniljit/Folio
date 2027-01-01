import { cleanup } from "@testing-library/react";
import { afterAll, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";

afterEach(() => {
  cleanup();
});

// jsdom lacks pointer capture, which the toast's swipe handling calls on click.
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};

// Sonner removes a dismissed toast on a 200ms timer it never cancels. Let that fire
// while jsdom still exists, or a passing run fails with "window is not defined".
afterAll(() => new Promise((resolve) => setTimeout(resolve, 300)));
