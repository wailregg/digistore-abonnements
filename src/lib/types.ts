export type Client = {
  id: string;
  phone: string; // normalised: 0XXXXXXXXX, or @handle, or "" when unknown
  name: string;
  source: string;
  note: string;
  created_at: string;
};

export type Account = {
  id: string;
  product: string;
  label: string;
  email: string;
  password: string;
  profiles: number;
  device_limit: number;
  activated_on: string | null; // YYYY-MM-DD, day the account was activated at the supplier
  days: number; // how long the account lasts at the supplier (30 for Netflix)
  supplier_end: string | null; // YYYY-MM-DD = activated_on + days (kept in sync on every save)
  note: string;
  archived: boolean;
  created_at: string;
};

export type Sub = {
  id: string;
  client_id: string;
  product: string;
  months: number;
  start_date: string; // YYYY-MM-DD
  end_date: string; // start + 30 days per month
  account_id: string | null;
  profile: number | null;
  devices: number;
  price: number | null;
  paid: boolean;
  pay_method: string;
  last_move: string | null;
  reminded_on?: string | null; // last day a reminder was sent to him
  closed_on?: string | null; // he does not renew: out of the lists, kept in the history
  note: string;
  created_at: string;
};

export type Expense = {
  id: string;
  date: string;
  amount: number;
  account_id: string | null;
  note: string;
  created_at: string;
};

export type Settings = {
  templates: Record<TemplateKey, string>;
  default_device_limit: number;
  prices: Prices;
  remind_before: number; // days before the end a reminder shows up (0 = the last day only)
};

/** Usual price per product and number of months, one device. */
export type Prices = Record<string, Record<string, number>>;

export type TemplateKey = "welcome" | "renew" | "renewed" | "ended" | "move" | "pay" | "down";

export type Data = {
  clients: Client[];
  accounts: Account[];
  subs: Sub[];
  expenses: Expense[];
  settings: Settings;
};

export type Table = "clients" | "accounts" | "subscriptions" | "expenses";

/** One line of the change log kept by the database. */
export type Change = {
  id: number;
  at: string;
  tbl: Table | "settings";
  op: "INSERT" | "UPDATE" | "DELETE";
  row_id: string;
  old: Record<string, unknown> | null;
  new: Record<string, unknown> | null;
};
