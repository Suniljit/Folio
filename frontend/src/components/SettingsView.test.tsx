import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import type { IbkrSettings } from "../types";
import { SettingsView } from "./SettingsView";

vi.mock("../api");

const settings: IbkrSettings = {
  host: "127.0.0.1",
  port: 7496,
  client_id: 17,
  flex_query_id: "987654",
  has_flex_token: true,
  secure_storage: true,
};

describe("SettingsView", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.getIbkrSettings).mockResolvedValue(settings);
    vi.mocked(api.saveIbkrSettings).mockResolvedValue(settings);
  });

  it("keeps the saved token when the token box is left blank", async () => {
    const user = userEvent.setup();
    render(<SettingsView />);

    await user.clear(await screen.findByLabelText("Port"));
    await user.type(screen.getByLabelText("Port"), "4001");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(api.saveIbkrSettings).toHaveBeenCalledWith(
      expect.objectContaining({ port: 4001, flex_token: null }),
    );
  });

  it("removes the token on request", async () => {
    const user = userEvent.setup();
    render(<SettingsView />);

    await user.click(await screen.findByRole("button", { name: "Remove token" }));

    expect(api.saveIbkrSettings).toHaveBeenCalledWith(expect.objectContaining({ flex_token: "" }));
  });
});
