export const PLANS_CONFIG = {
  system: "SANAD",
  defaultPlan: "free",
  plans: {
    free: {
      id: "free",
      name: "مجاني",
      price: 0,
      currency: "USD",
      badgeColor: "#64748b",
      features: ["messaging", "basic-sync"]
    },
    pro: {
      id: "pro",
      name: "احترافي",
      price: 9.99,
      currency: "USD",
      badgeColor: "#0ea5e9",
      features: ["messaging", "group-chat", "priority-sync"]
    }
  }
};

export default PLANS_CONFIG;
