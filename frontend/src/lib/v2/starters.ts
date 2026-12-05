import type { BudgetCategoryCreate } from "../../types/api";

/** Suggested first categories for a new v2 user. */
export const STARTER_CATEGORIES: BudgetCategoryCreate[] = [
  { name: "Rent", icon: "house", color: "blue", mode: "monthly" },
  { name: "Groceries", icon: "cart", color: "green", mode: "monthly" },
  { name: "Bills & utilities", icon: "electricity", color: "amber", mode: "monthly" },
  { name: "Fuel", icon: "fuel", color: "orange", mode: "yearly" },
  { name: "Eating out", icon: "dining", color: "red", mode: "monthly" },
  { name: "Shopping", icon: "shopping", color: "pink", mode: "monthly" },
  { name: "Entertainment", icon: "movies", color: "purple", mode: "monthly" },
  { name: "Health", icon: "health", color: "teal", mode: "yearly" },
  { name: "Travel", icon: "luggage", color: "sky", mode: "yearly" },
  { name: "Investments", icon: "savings", color: "indigo", mode: "monthly", is_investment: true },
];
