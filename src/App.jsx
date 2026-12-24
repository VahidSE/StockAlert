import React, { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Boxes,
  Building2,
  ChevronDown,
  CircleHelp,
  ClipboardList,
  LogOut,
  Pencil,
  Plus,
  Settings2,
  ShoppingBag,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { apiRequest, extractToken, readField, readList, roleLabel } from "./api.js";

const pendingMonthlySummaryRequests = new Map();

const pageConfig = {
  Overview: { title: "Overview", subtitle: "A quick look at this shop's inventory activity." },
  Stock: { title: "Stock", subtitle: "Manage items currently in your inventory.", action: "Add stock" },
  Transactions: { title: "Transactions", subtitle: "Review recorded sales and inventory movements.", action: "Record transaction" },
  Categories: { title: "Categories", subtitle: "Organize inventory with categories and subcategories.", action: "Add category" },
  Team: { title: "Team", subtitle: "Manage the people who can access this shop.", action: "Add team member" },
};

const formConfig = {
  shop: {
    title: "Create a shop",
    description: "Set up a shop to start managing inventory.",
    fields: [{ name: "shopName", label: "Shop name", required: true, placeholder: "e.g. Downtown Store" }],
  },
  stock: {
    title: "Add stock",
    editTitle: "Edit stock",
    description: "Enter the item details to add inventory.",
    fields: [
      { name: "category", label: "Category", type: "category", required: true },
      { name: "subcategory", label: "Subcategory", type: "subcategory", required: true },
      { name: "brand", label: "Brand", placeholder: "Brand name" },
      { name: "date", label: "Date", type: "date", required: true },
      { name: "quantity", label: "Quantity", type: "number", min: "0", step: "any", required: true },
      { name: "costPrice", label: "Cost price", type: "number", min: "0", step: "any", required: true },
    ],
  },
  transaction: {
    title: "Record transaction",
    editTitle: "Edit transaction",
    description: "Record a sale against this shop's inventory.",
    fields: [
      { name: "category", label: "Category", type: "category", required: true },
      { name: "subcategory", label: "Subcategory", type: "subcategory", required: true },
      { name: "brand", label: "Brand", placeholder: "Brand name" },
      { name: "date", label: "Date", type: "date", required: true },
      { name: "quantity", label: "Quantity", type: "number", min: "0", step: "any", required: true },
      { name: "soldPrice", label: "Sold price", type: "number", min: "0", step: "any", required: true },
    ],
  },
  category: {
    title: "Add category",
    editTitle: "Edit category",
    description: "Create a category for organizing stock.",
    fields: [
      { name: "categoryName", label: "Category name", required: true, placeholder: "e.g. Beverages" },
      { name: "subcategory", label: "Subcategory", placeholder: "Optional subcategory" },
    ],
  },
  user: {
    title: "Add team member",
    description: "Create an account with access to this shop.",
    fields: [
      { name: "username", label: "Username", required: true, placeholder: "Team member username" },
      { name: "password", label: "Temporary password", type: "password", required: true, placeholder: "Enter a password" },
      { name: "role", label: "Role", type: "select", required: true, options: [{ value: "0", label: "Admin" }, { value: "1", label: "User" }] },
    ],
  },
  userEdit: {
    title: "Update team member",
    description: "Update this member's role and access status.",
    fields: [
      { name: "role", label: "Role", type: "select", required: true, options: [{ value: "0", label: "Admin" }, { value: "1", label: "User" }] },
      { name: "isActive", label: "Active", type: "checkbox" },
    ],
  },
};

const sectionIcons = {
  Overview: Boxes,
  Stock: ShoppingBag,
  Transactions: ClipboardList,
  Categories: Boxes,
  Team: Users,
};

function getShopId(shop) {
  return String(readField(shop, ["id", "shopId", "shopID"], ""));
}

function getShopName(shop) {
  return String(readField(shop, ["shopName", "name"], "Unnamed shop"));
}

function getRecordId(page, record) {
  const keys = {
    Stock: ["stockId", "id"],
    Transactions: ["transactionId", "id"],
    Categories: ["categoryId", "id"],
    Team: ["shopUserId", "id"],
  }[page] || ["id"];
  const id = readField(record, keys, "");
  return id === "" ? "" : String(id);
}

function getRecordLabel(page, record) {
  if (page === "Team") return String(readField(record, ["username", "name"], "this team member"));
  if (page === "Categories") return String(readField(record, ["categoryName", "category", "name"], "this category"));
  const category = readField(record, ["category", "categoryName"], "");
  const subcategory = readField(record, ["subcategory"], "");
  return [category, subcategory].filter((value) => value && value !== "—").join(" / ") || `this ${page.toLowerCase()} record`;
}

function findSummaryList(value) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return null;
  for (const key of ["items", "data", "results", "result", "summary", "stockSummary"]) {
    const candidate = Object.entries(value).find(([name]) => name.toLowerCase() === key.toLowerCase())?.[1];
    if (Array.isArray(candidate)) return candidate;
    if (candidate && typeof candidate === "object") {
      const nested = findSummaryList(candidate);
      if (nested) return nested;
    }
  }
  return null;
}

function formatSummaryLabel(value) {
  return String(value)
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatSummaryValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function parseMonthlySummary(value, fallbackMonth) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  const normalizeKey = (key) => key.replace(/[^a-z]/gi, "").toLowerCase();
  const earnedEntry = entries.find(([key]) => {
    const name = normalizeKey(key);
    return name.includes("amount") && name.includes("earned");
  });
  const investedEntry = entries.find(([key]) => {
    const name = normalizeKey(key);
    return name.includes("amount") && name.includes("invested");
  });
  if (!earnedEntry || !investedEntry) return null;

  const totalAmountEarned = Number(earnedEntry[1]);
  const totalAmountInvested = Number(investedEntry[1]);
  const rawMonth = readField(value, ["month", "monthNumber"], null);
  const month = rawMonth === null ? fallbackMonth : Number(rawMonth);
  if (!Number.isFinite(totalAmountEarned) || !Number.isFinite(totalAmountInvested) || !Number.isInteger(month) || month < 0 || month > 12) {
    return null;
  }
  return { month, totalAmountEarned, totalAmountInvested };
}

function readMonthlySummaries(value, requestedMonth) {
  if (Array.isArray(value)) {
    const summaries = value.map((item, index) => parseMonthlySummary(
      item,
      requestedMonth ? Number(requestedMonth) : value.length > 1 ? index + 1 : 0,
    ));
    return summaries.every(Boolean) ? summaries : null;
  }
  if (!value || typeof value !== "object") return null;

  const entries = Object.entries(value);
  const directSummary = parseMonthlySummary(value, requestedMonth ? Number(requestedMonth) : 0);
  if (directSummary) return [directSummary];
  for (const [, nested] of entries) {
    if (nested && typeof nested === "object") {
      const summaries = readMonthlySummaries(nested, requestedMonth);
      if (summaries) return summaries;
    }
  }
  return null;
}

function requestMonthlySummary(path, token) {
  const key = `${token}:${path}`;
  if (!pendingMonthlySummaryRequests.has(key)) {
    const request = apiRequest(path, { token }).finally(() => pendingMonthlySummaryRequests.delete(key));
    pendingMonthlySummaryRequests.set(key, request);
  }
  return pendingMonthlySummaryRequests.get(key);
}

function getEditValues(page, record) {
  const stringValue = (keys) => {
    const value = readField(record, keys, "");
    return value === "—" ? "" : String(value);
  };
  if (page === "Categories") {
    return {
      categoryName: stringValue(["categoryName", "category", "name"]),
      subcategory: stringValue(["subcategory", "subCategory"]),
    };
  }
  if (page === "Team") {
    const active = readField(record, ["isActive", "active"], true);
    return {
      role: stringValue(["role", "employeeRole"]) || "1",
      isActive: active !== false && String(active).toLowerCase() !== "false",
    };
  }
  const rawDate = stringValue(["date", "createdDate"]);
  const parsedDate = rawDate ? new Date(rawDate) : null;
  const date = rawDate.match(/^\d{4}-\d{2}-\d{2}/)?.[0]
    || (parsedDate && !Number.isNaN(parsedDate.getTime())
      ? `${parsedDate.getFullYear()}-${String(parsedDate.getMonth() + 1).padStart(2, "0")}-${String(parsedDate.getDate()).padStart(2, "0")}`
      : "");
  return {
    category: stringValue(["category", "categoryName"]),
    subcategory: stringValue(["subcategory", "subCategory"]),
    brand: stringValue(["brand"]),
    date,
    quantity: stringValue(["quantity"]),
    ...(page === "Stock"
      ? { costPrice: stringValue(["costPrice", "price"]) }
      : { soldPrice: stringValue(["soldPrice", "price"]) }),
  };
}

function formatDate(value) {
  if (!value || value === "—") return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString();
}

function formatAmount(value) {
  if (value === "—") return value;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount.toLocaleString(undefined, { maximumFractionDigits: 2 }) : String(value);
}

function getCategoryName(category) {
  const name = readField(category, ["categoryName", "category", "name"], "");
  return String(name).trim();
}

function getCategoryOptions(categories) {
  return [...new Set(categories.map(getCategoryName).filter(Boolean))];
}

function getSubcategoryOptions(categories, selectedCategory) {
  return [...new Set(categories
    .filter((category) => getCategoryName(category) === selectedCategory)
    .map((category) => String(readField(category, ["subcategory", "subCategory", "subcategoryName"], "")).trim())
    .filter(Boolean))];
}

function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      let response;
      if (mode === "register") {
        response = await apiRequest("/auth/register", {
          method: "POST",
          body: { username, password, role: Number(role) },
        });
      }

      let token = extractToken(response);
      if (!token) {
        const loginResponse = await apiRequest("/auth/login", {
          method: "POST",
          body: { username, password },
        });
        token = extractToken(loginResponse);
      }
      if (!token) {
        throw new Error("The API did not return a bearer token. Check the login response in Swagger or the API logs.");
      }
      onAuthenticated(token);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <a className="brand auth-brand" href="#" aria-label="StockAlert home">
          <span className="brand-mark"><Boxes size={20} /></span>
          <span>stock<span className="brand-light">alert</span></span>
        </a>
        <span className="auth-eyebrow">SHOP INVENTORY</span>
        <h1>{mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <p className="auth-copy">{mode === "login" ? "Sign in to manage your shops and inventory." : "Register to get started with your shop workspace."}</p>
        {error && <div className="error-banner" role="alert">{error}</div>}
        <label className="field-label" htmlFor="username">Username</label>
        <input id="username" className="form-input" autoComplete="username" required value={username} onChange={(event) => setUsername(event.target.value)} />
        <label className="field-label" htmlFor="password">Password</label>
        <input id="password" className="form-input" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required value={password} onChange={(event) => setPassword(event.target.value)} />
        {mode === "register" && (
          <>
            <label className="field-label" htmlFor="account-role">Account role</label>
            <select id="account-role" className="form-input" value={role} onChange={(event) => setRole(event.target.value)}>
              <option value="0">Admin</option>
              <option value="1">User</option>
            </select>
          </>
        )}
        <button className="primary-button auth-submit" type="submit" disabled={busy}>
          {busy ? "Connecting..." : mode === "login" ? "Sign in" : "Create account"}
        </button>
        <p className="auth-switch">
          {mode === "login" ? "New here?" : "Already have an account?"}{" "}
          <button type="button" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>
            {mode === "login" ? "Create an account" : "Sign in"}
          </button>
        </p>
        <p className="api-caption">Connected to the configured OpenHero API.</p>
      </form>
    </main>
  );
}

function Dialog({ type, categories, initialValues, onClose, onNavigate, onSubmit, busy }) {
  const config = formConfig[type];
  const title = initialValues ? (config.editTitle || config.title) : config.title;
  const [values, setValues] = useState(() => Object.fromEntries(
    config.fields.map((field) => [
      field.name,
      initialValues?.[field.name] ?? (field.name === "date" ? new Date().toISOString().slice(0, 10) : field.name === "role" ? "1" : field.type === "checkbox" ? false : ""),
    ]),
  ));
  const isInventoryForm = type === "stock" || type === "transaction";
  const categoryOptions = getCategoryOptions(categories);
  if (initialValues?.category && !categoryOptions.includes(initialValues.category)) {
    categoryOptions.unshift(initialValues.category);
  }
  const subcategoryOptions = getSubcategoryOptions(categories, values.category);
  if (initialValues?.subcategory && values.category === initialValues.category && !subcategoryOptions.includes(initialValues.subcategory)) {
    subcategoryOptions.unshift(initialValues.subcategory);
  }

  function submit(event) {
    event.preventDefault();
    const body = { ...values };
    if (isInventoryForm && (!body.category || !body.subcategory)) return;
    for (const key of ["quantity", "costPrice", "soldPrice"]) {
      if (body[key] !== undefined) body[key] = Number(body[key]);
    }
    if (body.role !== undefined) body.role = Number(body.role);
    if (body.isActive !== undefined) body.isActive = Boolean(body.isActive);
    if (body.date) body.date = new Date(`${body.date}T00:00:00`).toISOString();
    onSubmit(body);
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="form-dialog" onSubmit={submit}>
        <button type="button" className="dialog-close icon-button" aria-label="Close dialog" onClick={onClose}><X size={18} /></button>
        <div className="dialog-symbol"><Plus size={19} /></div>
        <h2>{title}</h2>
        <p className="dialog-description">{config.description}</p>
        <div className="dialog-fields">
          {config.fields.map((field) => (
            <label className="dialog-field" key={field.name}>
              <span>{field.label}{field.required && <i> *</i>}</span>
              {field.type === "select" ? (
                <select required={field.required} value={values[field.name]} onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}>
                  {field.options.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
                </select>
              ) : field.type === "checkbox" ? (
                <span className="checkbox-control">
                  <input
                    type="checkbox"
                    checked={values[field.name]}
                    onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.checked }))}
                  />
                  <span>{values[field.name] ? "Enabled" : "Disabled"}</span>
                </span>
              ) : field.type === "category" ? (
                <select
                  required={field.required && categoryOptions.length > 0}
                  disabled={!categoryOptions.length}
                  value={values.category}
                  onChange={(event) => setValues((current) => ({ ...current, category: event.target.value, subcategory: "" }))}
                >
                  <option value="">{categoryOptions.length ? "Select a category" : "No categories available"}</option>
                  {categoryOptions.map((category) => <option key={category} value={category}>{category}</option>)}
                </select>
              ) : field.type === "subcategory" ? (
                <select
                  required={field.required && subcategoryOptions.length > 0}
                  disabled={!values.category || !subcategoryOptions.length}
                  value={values.subcategory}
                  onChange={(event) => setValues((current) => ({ ...current, subcategory: event.target.value }))}
                >
                  <option value="">{subcategoryOptions.length ? "Select a subcategory" : "No subcategories available"}</option>
                  {subcategoryOptions.map((subcategory) => <option key={subcategory} value={subcategory}>{subcategory}</option>)}
                </select>
              ) : (
                <input
                  type={field.type || "text"}
                  required={field.required}
                  min={field.min}
                  step={field.step}
                  placeholder={field.placeholder}
                  value={values[field.name]}
                  onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
                />
              )}
            </label>
          ))}
        </div>
        {isInventoryForm && (!categoryOptions.length || (values.category && !subcategoryOptions.length)) && (
          <div className="category-notice" role="status">
            <span>
              {!categoryOptions.length
                ? "Add a category and subcategory before continuing."
                : `Add a subcategory under ${values.category} before continuing.`}
            </span>
            <button type="button" onClick={() => { onClose(); onNavigate("Categories"); }}>Go to Categories</button>
          </div>
        )}
        <div className="dialog-actions">
          <button type="button" className="cancel-button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary-button" disabled={busy || (isInventoryForm && (!values.category || !subcategoryOptions.includes(values.subcategory)))}>{busy ? "Saving..." : initialValues ? "Save changes" : config.title}</button>
        </div>
      </form>
    </div>
  );
}

function DeleteConfirmation({ page, record, busy, onCancel, onConfirm }) {
  const label = getRecordLabel(page, record);
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onCancel(); }}>
      <section className="form-dialog delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-title">
        <button type="button" className="dialog-close icon-button" aria-label="Close dialog" onClick={onCancel} disabled={busy}><X size={18} /></button>
        <div className="delete-symbol"><Trash2 size={19} /></div>
        <h2 id="delete-title">Delete {label}?</h2>
        <p className="dialog-description">This action cannot be undone.</p>
        <div className="dialog-actions">
          <button type="button" className="cancel-button" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className="danger-button" onClick={onConfirm} disabled={busy}>{busy ? "Deleting..." : "Delete"}</button>
        </div>
      </section>
    </div>
  );
}

function DataTable({ page, rows, onEdit, onDelete }) {
  const columns = {
    Stock: [
      ["Item", (row) => [readField(row, ["category", "categoryName"]), readField(row, ["subcategory"], "")].filter((value) => value && value !== "—").join(" / ") || "—"],
      ["Brand", (row) => readField(row, ["brand"])],
      ["Date added", (row) => formatDate(readField(row, ["date", "createdDate"]))],
      ["Quantity", (row) => formatAmount(readField(row, ["quantity"]))],
      ["Cost price", (row) => formatAmount(readField(row, ["costPrice", "price"]))],
    ],
    Transactions: [
      ["Item", (row) => [readField(row, ["category", "categoryName"]), readField(row, ["subcategory"], "")].filter((value) => value && value !== "—").join(" / ") || "—"],
      ["Brand", (row) => readField(row, ["brand"])],
      ["Date", (row) => formatDate(readField(row, ["date", "createdDate"]))],
      ["Quantity", (row) => formatAmount(readField(row, ["quantity"]))],
      ["Sold price", (row) => formatAmount(readField(row, ["soldPrice", "price"]))],
    ],
    Categories: [
      ["Category", (row) => readField(row, ["categoryName", "category", "name"])],
      ["Subcategory", (row) => readField(row, ["subcategory"])],
    ],
    Team: [
      ["Username", (row) => readField(row, ["username", "name"])],
      ["Role", (row) => roleLabel(readField(row, ["role", "employeeRole"], ""))],
      ["Status", (row) => readField(row, ["isActive", "active"], "—") === true ? "Active" : readField(row, ["isActive", "active"], "—") === false ? "Inactive" : "—"],
    ],
  }[page] || [];

  if (!rows.length) {
    return <div className="empty-table"><div className="empty-icon"><Boxes size={20} /></div><strong>No {page.toLowerCase()} yet</strong><span>Add a record to see it listed here.</span></div>;
  }

  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead><tr>{columns.map(([label]) => <th key={label}>{label}</th>)}<th className="actions-heading">ACTIONS</th></tr></thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={getRecordId(page, row) || readField(row, ["username"], index)}>
              {columns.map(([label, render]) => <td key={label}>{render(row)}</td>)}
              <td className="row-actions">
                <div>
                  <button type="button" aria-label={`Edit ${getRecordLabel(page, row)}`} onClick={() => onEdit(page, row)}><Pencil size={14} /></button>
                  <button type="button" className="delete-action" aria-label={`Delete ${getRecordLabel(page, row)}`} onClick={() => onDelete(page, row)}><Trash2 size={14} /></button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Overview({ data, stockSummary, stockSummaryLoading, stockSummaryError, monthlyAmounts, monthlyAmountLoading, monthlyAmountError, monthlyYear, monthlyMonth, onMonthlyYearChange, onMonthlyMonthChange, onGetMonthlyAmounts, shopName, onNavigate, onEdit, onDelete }) {
  const cards = [
    { label: "STOCK RECORDS", value: data.stock.length, icon: ShoppingBag, className: "blue" },
    { label: "TRANSACTIONS", value: data.transactions.length, icon: ClipboardList, className: "green" },
    { label: "CATEGORIES", value: data.categories.length, icon: Boxes, className: "purple" },
  ];
  const summaryRecords = findSummaryList(stockSummary);
  let summarySource = stockSummary;
  if (summarySource && !Array.isArray(summarySource) && typeof summarySource === "object") {
    for (const key of ["data", "result", "summary", "stockSummary"]) {
      const candidate = Object.entries(summarySource).find(([name]) => name.toLowerCase() === key.toLowerCase())?.[1];
      if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
        summarySource = candidate;
        break;
      }
    }
  }
  const summaryObject = summarySource && !Array.isArray(summarySource) && typeof summarySource === "object"
    ? Object.entries(summarySource).filter(([, value]) => typeof value !== "object")
    : [];
  const summaryColumns = summaryRecords
    ? [...new Set(summaryRecords.flatMap((record) => record && typeof record === "object" ? Object.keys(record) : []))].slice(0, 7)
    : [];
  return (
    <>
      <div className="overview-welcome">
        <div><span className="overline">SHOP OVERVIEW</span><h1>{shopName}</h1><p>Here’s the latest activity across your shop.</p></div>
        <button className="outline-button" onClick={() => onNavigate("Stock")}><ShoppingBag size={15} /> Manage inventory</button>
      </div>
      <div className="summary-cards">
        {cards.map(({ label, value, icon: Icon, className }) => (
          <article className="summary-card" key={label}>
            <div className={`summary-icon ${className}`}><Icon size={18} /></div><span className="summary-label">{label}</span>
            <strong>{value}</strong>
          </article>
        ))}
      </div>
      <section className="panel stock-summary-panel">
        <div className="panel-head">
          <div><h2>Stock summary</h2><p>Live result from GetStockSummary.</p></div>
          {stockSummaryLoading && <span className="loading-label">Refreshing…</span>}
        </div>
        {stockSummaryError ? (
          <div className="summary-empty"><strong>Summary unavailable</strong><span>{stockSummaryError}</span></div>
        ) : stockSummaryLoading ? (
          <div className="summary-empty"><span>Loading stock summary…</span></div>
        ) : summaryRecords ? (
          summaryRecords.length ? (
            <div className="table-scroll">
              <table className="data-table summary-table">
                <thead><tr>{summaryColumns.map((key) => <th key={key}>{formatSummaryLabel(key)}</th>)}</tr></thead>
                <tbody>{summaryRecords.map((record, index) => (
                  <tr key={index}>{summaryColumns.map((key) => <td key={key}>{formatSummaryValue(record?.[key])}</td>)}</tr>
                ))}</tbody>
              </table>
            </div>
          ) : (
            <div className="summary-empty"><strong>No summary data</strong><span>The API returned an empty stock summary.</span></div>
          )
        ) : summaryObject.length ? (
          <div className="stock-summary-values">
            {summaryObject.map(([key, value]) => (
              <div className="stock-summary-value" key={key}>
                <span>{formatSummaryLabel(key)}</span>
                <strong>{formatSummaryValue(value)}</strong>
              </div>
            ))}
          </div>
        ) : (
          <div className="summary-empty"><strong>No summary data</strong><span>The API returned no stock summary values.</span></div>
        )}
      </section>
      <section className="panel monthly-amount-panel">
        <div className="panel-head">
          <div><h2>Monthly amount summary</h2><p>Live result from GetMonthlyAmountSummary.</p></div>
          {monthlyAmountLoading && <span className="loading-label">Loading…</span>}
        </div>
        <form className="monthly-amount-filters" onSubmit={(event) => { event.preventDefault(); onGetMonthlyAmounts(); }}>
          <label>Year
            <input type="number" min="1" step="1" required value={monthlyYear} onChange={(event) => onMonthlyYearChange(event.target.value)} />
          </label>
          <label>Month
            <select value={monthlyMonth} onChange={(event) => onMonthlyMonthChange(event.target.value)}>
              <option value="">All months</option>
              {Array.from({ length: 12 }, (_, index) => (
                <option value={index + 1} key={index}>{new Date(2000, index).toLocaleString(undefined, { month: "long" })}</option>
              ))}
            </select>
          </label>
          <button className="primary-button" type="submit" disabled={monthlyAmountLoading}>Get</button>
        </form>
        {monthlyAmountError ? (
          <div className="summary-empty"><strong>Monthly summary unavailable</strong><span>{monthlyAmountError}</span></div>
        ) : monthlyAmountLoading ? (
          <div className="summary-empty"><span>Loading monthly amounts…</span></div>
        ) : monthlyAmounts.length ? (
          <div className="monthly-amount-list">
            {monthlyAmounts.map(({ month, totalAmountEarned, totalAmountInvested }) => (
              <div className="monthly-amount-row" key={month}>
                <span>{month === 0 ? "Year total" : new Date(2000, month - 1).toLocaleString(undefined, { month: "long" })}</span>
                <div className="monthly-amount-values">
                  <div><small>Total Amount Earned</small><strong>{formatAmount(totalAmountEarned)}</strong></div>
                  <div><small>Total Amount Invested</small><strong>{formatAmount(totalAmountInvested)}</strong></div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="summary-empty"><span>No monthly amounts greater than 0 for {monthlyYear}{monthlyMonth ? `, ${new Date(2000, Number(monthlyMonth) - 1).toLocaleString(undefined, { month: "long" })}` : ""}.</span></div>
        )}
      </section>
      <section className="panel recent-panel">
        <div className="panel-head"><div><h2>Recent inventory</h2><p>Latest stock entries for this shop.</p></div><button className="link-button" onClick={() => onNavigate("Stock")}>View stock <ArrowUpRight size={14} /></button></div>
        <DataTable page="Stock" rows={data.stock.slice(0, 5)} onEdit={onEdit} onDelete={onDelete} />
      </section>
    </>
  );
}

function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem("openhero.token") || "");
  const [user, setUser] = useState(null);
  const [shops, setShops] = useState([]);
  const [shopId, setShopId] = useState("");
  const [page, setPage] = useState("Overview");
  const [data, setData] = useState({ stock: [], transactions: [], categories: [], users: [] });
  const [stockSummary, setStockSummary] = useState(null);
  const [stockSummaryLoading, setStockSummaryLoading] = useState(false);
  const [stockSummaryError, setStockSummaryError] = useState("");
  const currentYear = new Date().getFullYear();
  const [monthlyYear, setMonthlyYear] = useState(String(currentYear));
  const [monthlyMonth, setMonthlyMonth] = useState("");
  const [monthlyQuery, setMonthlyQuery] = useState({ year: currentYear, month: "" });
  const [monthlyAmounts, setMonthlyAmounts] = useState([]);
  const [monthlyAmountLoading, setMonthlyAmountLoading] = useState(false);
  const [monthlyAmountError, setMonthlyAmountError] = useState("");
  const [loadingSession, setLoadingSession] = useState(Boolean(token));
  const [loadingData, setLoadingData] = useState(false);
  const [dialog, setDialog] = useState("");
  const [editingRecord, setEditingRecord] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState("");

  const currentShop = shops.find((shop) => getShopId(shop) === shopId);
  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    setLoadingSession(true);
    setError("");
    Promise.all([
      apiRequest("/users/me", { token }),
      apiRequest("/shops", { token }),
    ]).then(([profile, shopsResponse]) => {
      if (!active) return;
      const nextShops = readList(shopsResponse, "shops");
      setUser(profile);
      setShops(nextShops);
      setShopId((current) => current && nextShops.some((shop) => getShopId(shop) === current)
        ? current
        : getShopId(nextShops[0]) || "");
    }).catch((requestError) => {
      if (!active) return;
      setError(requestError.message);
      if (requestError.status === 401) {
        sessionStorage.removeItem("openhero.token");
        setToken("");
      }
    }).finally(() => {
      if (active) setLoadingSession(false);
    });
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    if (!token || !shopId || !currentShop) {
      setLoadingData(false);
      return undefined;
    }
    let active = true;
    setLoadingData(true);
    setError("");
    const id = encodeURIComponent(shopId);
    const collection = page === "Stock" ? "stock" : page === "Transactions" ? "transactions" : page === "Categories" ? "categories" : "users";
    const endpoints = page === "Overview"
      ? [
          apiRequest(`/shops/${id}/stock`, { token }),
          apiRequest(`/shops/${id}/transactions`, { token }),
          apiRequest(`/shops/${id}/categories`, { token }),
        ]
      : page === "Stock" || page === "Transactions"
        ? [
            apiRequest(`/shops/${id}/${collection}`, { token }),
            apiRequest(`/shops/${id}/categories`, { token }),
          ]
        : [apiRequest(`/shops/${id}/${collection}`, { token })];

    Promise.all(endpoints).then((responses) => {
      if (!active) return;
      if (page === "Overview") {
        setData((current) => ({
          ...current,
          stock: readList(responses[0], "stock"),
          transactions: readList(responses[1], "transactions"),
          categories: readList(responses[2], "categories"),
        }));
        setStockSummaryLoading(true);
        setStockSummaryError("");
        const summaryShopName = encodeURIComponent(getShopName(currentShop));
        apiRequest(`/reports/stock-summary?shopName=${summaryShopName}`, { token })
          .then((summaryResponse) => {
            if (active) setStockSummary(summaryResponse);
          })
          .catch((summaryError) => {
            if (active) {
              setStockSummary(null);
              setStockSummaryError(summaryError.message);
            }
          })
          .finally(() => {
            if (active) setStockSummaryLoading(false);
          });
      } else if (page === "Stock" || page === "Transactions") {
        setData((current) => ({
          ...current,
          [collection]: readList(responses[0], collection),
          categories: readList(responses[1], "categories"),
        }));
      } else {
        setData((current) => ({ ...current, [collection]: readList(responses[0], collection) }));
      }
    }).catch((requestError) => {
      if (active) setError(requestError.message);
    }).finally(() => {
      if (active) setLoadingData(false);
    });
    return () => { active = false; };
  }, [token, shopId, currentShop, page, refreshKey]);

  useEffect(() => {
    if (!token || !shopId || !currentShop || page !== "Overview") return undefined;
    let active = true;
    setMonthlyAmountLoading(true);
    setMonthlyAmountError("");
    const shopName = encodeURIComponent(getShopName(currentShop));
    const monthFilter = monthlyQuery.month ? `&month=${monthlyQuery.month}` : "";
    const path = `/reports/monthly-amount-summary?year=${monthlyQuery.year}${monthFilter}&shopName=${shopName}`;
    requestMonthlySummary(path, token)
      .then((response) => {
        const results = readMonthlySummaries(response, monthlyQuery.month);
        if (!results) {
          throw new Error("The API returned an unexpected monthly amount summary response.");
        }
        return results;
      }).then((results) => {
      if (active) setMonthlyAmounts(results.filter(({ totalAmountEarned, totalAmountInvested }) => totalAmountEarned > 0 || totalAmountInvested > 0));
    }).catch((requestError) => {
      if (active) {
        setMonthlyAmounts([]);
        setMonthlyAmountError(requestError.message);
      }
    }).finally(() => {
      if (active) setMonthlyAmountLoading(false);
    });
    return () => { active = false; };
  }, [token, shopId, currentShop, page, monthlyQuery]);

  function getMonthlyAmounts() {
    const year = Number(monthlyYear);
    if (Number.isInteger(year) && year > 0) {
      setMonthlyQuery({ year, month: monthlyMonth });
    }
  }

  function authenticate(nextToken) {
    sessionStorage.setItem("openhero.token", nextToken);
    setToken(nextToken);
  }

  function signOut() {
    sessionStorage.removeItem("openhero.token");
    setToken("");
    setUser(null);
    setShops([]);
    setShopId("");
    setData({ stock: [], transactions: [], categories: [], users: [] });
    setError("");
  }

  async function submitDialog(body) {
    setSaving(true);
    setError("");
    try {
      if (dialog === "shop") {
        await apiRequest("/shops", { token, method: "POST", body });
        const response = await apiRequest("/shops", { token });
        const nextShops = readList(response, "shops");
        setShops(nextShops);
        const created = nextShops.find((shop) => getShopName(shop) === body.shopName);
        if (created) setShopId(getShopId(created));
      } else {
        const resourcePage = editingRecord?.page || (dialog === "stock" ? "Stock"
          : dialog === "transaction" ? "Transactions"
            : dialog === "category" ? "Categories" : "Team");
        const path = resourcePage === "Stock" ? "stock"
          : resourcePage === "Transactions" ? "transactions"
            : resourcePage === "Categories" ? "categories" : "users";
        const recordId = editingRecord ? getRecordId(resourcePage, editingRecord.record) : "";
        if (editingRecord && !recordId) throw new Error("Cannot update this record because the API response did not include its ID.");
        const endpoint = `/shops/${encodeURIComponent(shopId)}/${path}${editingRecord ? `/${encodeURIComponent(recordId)}` : ""}`;
        await apiRequest(endpoint, { token, method: editingRecord ? "PUT" : "POST", body });
        setRefreshKey((value) => value + 1);
      }
      setDialog("");
      setEditingRecord(null);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  function openEditDialog(recordPage, record) {
    if (!getRecordId(recordPage, record)) {
      setError("Cannot edit this record because the API response did not include its ID.");
      return;
    }
    const type = recordPage === "Stock" ? "stock"
      : recordPage === "Transactions" ? "transaction"
        : recordPage === "Categories" ? "category" : "userEdit";
    setError("");
    setEditingRecord({ page: recordPage, record });
    setDialog(type);
  }

  function requestDelete(recordPage, record) {
    if (!getRecordId(recordPage, record)) {
      setError("Cannot delete this record because the API response did not include its ID.");
      return;
    }
    setError("");
    setPendingDelete({ page: recordPage, record });
  }

  async function deleteRecord() {
    if (!pendingDelete) return;
    const { page: recordPage, record } = pendingDelete;
    const path = recordPage === "Stock" ? "stock"
      : recordPage === "Transactions" ? "transactions"
        : recordPage === "Categories" ? "categories" : "users";
    const recordId = getRecordId(recordPage, record);
    setDeleting(true);
    setError("");
    try {
      await apiRequest(`/shops/${encodeURIComponent(shopId)}/${path}/${encodeURIComponent(recordId)}`, { token, method: "DELETE" });
      setPendingDelete(null);
      setRefreshKey((value) => value + 1);
    } catch (requestError) {
      setPendingDelete(null);
      setError(requestError.message);
    } finally {
      setDeleting(false);
    }
  }

  if (!token) return <AuthScreen onAuthenticated={authenticate} />;

  const displayName = readField(user, ["username"], "Account");
  const role = readField(user, ["role"], "");

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" aria-label="StockAlert home">
          <span className="brand-mark"><Boxes size={20} /></span><span>stock<span className="brand-light">alert</span></span>
        </a>
        <div className="side-label">WORKSPACE</div>
        <label className="shop-select-wrap">
          <span className="shop-select-icon"><Building2 size={15} /></span>
          <select aria-label="Select shop" value={shopId} onChange={(event) => setShopId(event.target.value)} disabled={!shops.length}>
            {shops.length ? shops.map((shop, index) => <option key={getShopId(shop) || index} value={getShopId(shop)}>{getShopName(shop)}</option>) : <option value="">No shops yet</option>}
          </select>
          <ChevronDown size={14} />
        </label>
        <div className="side-label menu-label">MENU</div>
        <nav className="main-nav" aria-label="Shop navigation">
          {Object.keys(pageConfig).map((name) => {
            const Icon = sectionIcons[name];
            return <button key={name} className={`nav-item ${page === name ? "active" : ""}`} onClick={() => { setPage(name); setError(""); }}><Icon size={18} />{name}</button>;
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card"><span><CircleHelp size={16} /></span><strong>Need a hand?</strong><p>Manage your stock, sales, and shop team in one place.</p></div>
          <div className="profile">
            <div className="profile-avatar">{displayName.slice(0, 1).toUpperCase()}</div>
            <div className="profile-copy"><strong>{displayName}</strong><span>{role === "" ? "Signed in" : roleLabel(role)}</span></div>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumbs">Workspace <span>/</span> <strong>{page}</strong></div>
          <div className="topbar-user">
            <span className="connection-dot" /><span className="connection-label">API connected</span>
            <button className="top-signout" onClick={signOut}><LogOut size={14} /> Sign out</button>
            <span className="top-avatar">{displayName.slice(0, 1).toUpperCase()}</span>
          </div>
        </header>
        <div className="page-content">
          {error && <div className="error-banner page-error" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError("")}><X size={15} /></button></div>}
          {loadingSession ? (
            <div className="loading-state">Loading your workspace…</div>
          ) : !shops.length ? (
            <section className="empty-workspace">
              <div className="empty-icon large"><Building2 size={24} /></div>
              <span className="overline">YOUR WORKSPACE</span>
              <h1>Create your first shop</h1>
              <p>Set up a shop to start adding categories, inventory, and transactions.</p>
              <button className="primary-button" onClick={() => setDialog("shop")}><Plus size={16} /> Create a shop</button>
            </section>
          ) : (
            <>
              {page === "Overview" ? (
                loadingData ? <div className="loading-state">Loading shop data…</div> : <Overview data={data} stockSummary={stockSummary} stockSummaryLoading={stockSummaryLoading} stockSummaryError={stockSummaryError} monthlyAmounts={monthlyAmounts} monthlyAmountLoading={monthlyAmountLoading} monthlyAmountError={monthlyAmountError} monthlyYear={monthlyYear} monthlyMonth={monthlyMonth} onMonthlyYearChange={setMonthlyYear} onMonthlyMonthChange={setMonthlyMonth} onGetMonthlyAmounts={getMonthlyAmounts} shopName={getShopName(currentShop)} onNavigate={setPage} onEdit={openEditDialog} onDelete={requestDelete} />
              ) : (
                <>
                  <section className="section-heading">
                    <div><span className="overline">{getShopName(currentShop)}</span><h1>{pageConfig[page].title}</h1><p>{pageConfig[page].subtitle}</p></div>
                    <button className="primary-button" disabled={loadingData} onClick={() => setDialog(page === "Stock" ? "stock" : page === "Transactions" ? "transaction" : page === "Categories" ? "category" : "user")}><Plus size={16} />{pageConfig[page].action}</button>
                  </section>
                  <section className="panel records-panel">
                    <div className="panel-head">
                      <div><h2>{page === "Stock" ? "Inventory records" : page === "Team" ? "Shop members" : page}</h2><p>{page === "Team" ? "Users with access to this shop." : "Records loaded directly from the API."}</p></div>
                      {loadingData && <span className="loading-label">Refreshing…</span>}
                    </div>
                    {loadingData ? <div className="table-loading">Loading {page.toLowerCase()}…</div> : <DataTable page={page} rows={data[page === "Stock" ? "stock" : page === "Transactions" ? "transactions" : page === "Categories" ? "categories" : "users"]} onEdit={openEditDialog} onDelete={requestDelete} />}
                  </section>
                </>
              )}
            </>
          )}
          <footer className="page-footer"><span>© {new Date().getFullYear()} StockAlert</span><span>Shop data is provided by your configured API.</span><button onClick={() => setPage("Overview")}><Settings2 size={13} /> Workspace</button></footer>
        </div>
      </main>
      {dialog && <Dialog
        type={dialog}
        categories={data.categories}
        initialValues={editingRecord ? getEditValues(editingRecord.page, editingRecord.record) : undefined}
        onClose={() => { setDialog(""); setEditingRecord(null); }}
        onNavigate={setPage}
        onSubmit={submitDialog}
        busy={saving}
      />}
      {pendingDelete && <DeleteConfirmation
        page={pendingDelete.page}
        record={pendingDelete.record}
        busy={deleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={deleteRecord}
      />}
    </div>
  );
}

export default App;
