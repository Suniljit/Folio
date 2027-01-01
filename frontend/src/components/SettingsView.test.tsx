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

const rules = {
  early_profit_pct: 50,
  early_days: 14,
  profit_pct: 80,
  review_days: 21,
  near_expiry_days: 7,
  low_extrinsic: 0.1,
};

describe("SettingsView", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.getIbkrSettings).mockResolvedValue(settings);
    vi.mocked(api.saveIbkrSettings).mockResolvedValue(settings);
    vi.mocked(api.getAlertSettings).mockResolvedValue(rules);
    vi.mocked(api.saveAlertSettings).mockResolvedValue(rules);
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

  it("saves edited closing rules", async () => {
    const user = userEvent.setup();
    render(<SettingsView />);

    const early = await screen.findByLabelText("Early means within (days)");
    await user.clear(early);
    await user.type(early, "7");
    await user.click(screen.getByRole("button", { name: "Save rules" }));

    expect(api.saveAlertSettings).toHaveBeenCalledWith({ ...rules, early_days: 7 });
  });

  it("tests the values in the form before they are saved", async () => {
    vi.mocked(api.testIbkrConnection).mockResolvedValue({ ok: false, message: "Nothing there." });
    const user = userEvent.setup();
    render(<SettingsView />);

    await user.click(await screen.findByRole("button", { name: "Test connection" }));

    expect(api.testIbkrConnection).toHaveBeenCalledWith({
      host: "127.0.0.1",
      port: 7496,
      client_id: 17,
    });
    expect(await screen.findByText("Nothing there.")).toBeInTheDocument();
    expect(api.saveIbkrSettings).not.toHaveBeenCalled();
  });
});
