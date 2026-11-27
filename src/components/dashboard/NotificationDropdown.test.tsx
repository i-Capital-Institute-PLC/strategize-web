import { describe, expect, it } from "vitest";
import { getNotificationCategory } from "./NotificationDropdown";

describe("getNotificationCategory", () => {
  it("routes cascaded objective ASSIGNMENT notifications to the strategy column", () => {
    const category = getNotificationCategory({
      notificationType: "ASSIGNMENT",
      relatedEntityType: "OBJECTIVE",
      title: "Objective Cascaded: Scale AI Delivery",
      message:
        'Super Admin cascaded the objective "Scale AI Delivery" to department "Digital and AI Solution" with 2 KPIs.',
    });

    expect(category).toBe("strategy");
  });

  it("routes support objective assignments to the strategy column", () => {
    const category = getNotificationCategory({
      notificationType: "ASSIGNMENT",
      relatedEntityType: "OBJECTIVE",
      title: "Support Objective Assigned: Platform Uptime",
      message:
        'Super Admin assigned the support objective "Platform Uptime" to department "DAS".',
    });

    expect(category).toBe("strategy");
  });

  it("keeps approval requests under requests", () => {
    const category = getNotificationCategory({
      notificationType: "APPROVAL_REQUEST",
      relatedEntityType: "SUBMISSION",
      title: "Objective Approval Request: Scale AI Delivery",
      message: "Mekuriya submitted the Department Objective for your review and approval.",
    });

    expect(category).toBe("requests");
  });
});
