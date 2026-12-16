import { describe, expect, it, vi } from "vitest";
import { createBatteryReport } from "./battery-report";

const half = { level: 0.5, charging: false };

describe("createBatteryReport", () => {
  it("sends a level once per room, and again when it changes", async () => {
    const send = vi.fn().mockResolvedValue(true);
    const { report, forget } = createBatteryReport(send);
    await report(["a", "b"], half);
    await report(["a", "b"], half);
    expect(send).toHaveBeenCalledTimes(2);
    await report(["a"], { ...half, charging: true });
    expect(send).toHaveBeenLastCalledWith("a", { level: 0.5, charging: true });
    forget("b");
    await report(["b"], half);
    expect(send).toHaveBeenCalledTimes(4);
  });

  it("tries again when there was no position yet or the request failed", async () => {
    const send = vi.fn().mockResolvedValueOnce(false).mockRejectedValueOnce(new Error("offline")).mockResolvedValue(true);
    const { report } = createBatteryReport(send);
    for (let i = 0; i < 4; i++) await report(["a"], half);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("stops asking a database that doesn't have it", async () => {
    const send = vi.fn().mockRejectedValue({ code: "PGRST202" });
    const { report } = createBatteryReport(send);
    await report(["a"], half);
    await report(["a"], half);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
