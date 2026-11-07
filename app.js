"use strict";

/* Task state lives in one object and is saved as a small, versioned snapshot. */
const STORAGE_KEY = "taskmanager:v1";
const PALETTE = [
  { name: "Blue", value: "#007AFF" }, { name: "Green", value: "#34C759" },
  { name: "Orange", value: "#FF9500" }, { name: "Red", value: "#FF3B30" },
  { name: "Purple", value: "#AF52DE" }, { name: "Pink", value: "#FF2D55" },
  { name: "Teal", value: "#5AC8FA" }, { name: "Yellow", value: "#FFCC00" }
];
const ICONS = {
  person: '<circle cx="12" cy="8" r="3.4"/><path d="M5 20c.6-3.6 3-5.4 7-5.4s6.4 1.8 7 5.4"/>',
  briefcase: '<rect x="3.5" y="7" width="17" height="13" rx="2.2"/><path d="M8 7V5.5A1.5 1.5 0 0 1 9.5 4h5A1.5 1.5 0 0 1 16 5.5V7M3.5 12h17M10 12v2h4v-2"/>',
  cart: '<path d="M3 4h2l2.1 10.2a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 1.9-1.4L21 8H6"/><circle cx="9.5" cy="19" r="1.2"/><circle cx="17" cy="19" r="1.2"/>',
  heart: '<path d="M20.5 8.8c0 4.1-8.5 10-8.5 10s-8.5-5.9-8.5-10a4.5 4.5 0 0 1 8.5-2 4.5 4.5 0 0 1 8.5 2Z"/>',
  circle: '<circle cx="12" cy="12" r="8.5"/>'
};
const DEFAULT_CATEGORIES = [
  { id: "personal", name: "Personal", color: "#007AFF", icon: "person" },
  { id: "work", name: "Work", color: "#AF52DE", icon: "briefcase" },
  { id: "shopping", name: "Shopping", color: "#FF9500", icon: "cart" },
  { id: "health", name: "Health", color: "#34C759", icon: "heart" }
];
const priorityRank = { high: 0, medium: 1, low: 2, none: 3 };
const emptyState = () => ({ tasks: [], categories: DEFAULT_CATEGORIES.map(item => ({ ...item })), prefs: { categoryFilter: "all", statusFilter: "all", theme: "auto" } });

function validColor(value) { return PALETTE.some(color => color.value === value) ? value : PALETTE[0].value; }
function newId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") return globalThis.crypto.randomUUID();
  return `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
function normalizeState(raw) {
  if (!raw || !Array.isArray(raw.tasks) || !Array.isArray(raw.categories)) return emptyState();
  const categories = [];
  const ids = new Set();
  const names = new Set();
  for (const item of raw.categories) {
    if (!item || typeof item.id !== "string" || typeof item.name !== "string") continue;
    const name = item.name.trim().slice(0, 30);
    const normalizedName = name.toLocaleLowerCase();
    if (!name || ids.has(item.id) || names.has(normalizedName) || ["all", "uncategorized"].includes(normalizedName)) continue;
    ids.add(item.id);
    names.add(normalizedName);
    categories.push({ id: item.id.slice(0, 80), name, color: validColor(item.color), icon: ICONS[item.icon] ? item.icon : "circle" });
  }
  const tasks = [];
  for (const item of raw.tasks) {
    if (!item || typeof item.title !== "string" || typeof item.id !== "string") continue;
    const title = item.title.trim().slice(0, 200);
    if (!title) continue;
    const dueDate = typeof item.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.dueDate) ? item.dueDate : "";
    const categoryId = item.categoryId === null || categories.some(category => category.id === item.categoryId) ? item.categoryId : null;
    const priority = ["none", "low", "medium", "high"].includes(item.priority) ? item.priority : "none";
    tasks.push({
      id: item.id.slice(0, 100), title,
      notes: typeof item.notes === "string" ? item.notes.slice(0, 2000) : "",
      categoryId, dueDate, priority, completed: item.completed === true,
      createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now()
    });
  }
  const rawPrefs = raw.prefs && typeof raw.prefs === "object" ? raw.prefs : {};
  const categoryFilter = rawPrefs.categoryFilter === "all" || rawPrefs.categoryFilter === "uncategorized" || categories.some(category => category.id === rawPrefs.categoryFilter) ? rawPrefs.categoryFilter : "all";
  const statusFilter = ["all", "active", "completed"].includes(rawPrefs.statusFilter) ? rawPrefs.statusFilter : "all";
  return { tasks, categories, prefs: { categoryFilter, statusFilter, theme: "auto" } };
}
function loadState() {
  try {
    const serialized = localStorage.getItem(STORAGE_KEY);
    return serialized ? normalizeState(JSON.parse(serialized)) : emptyState();
  } catch (error) {
    return emptyState();
  }
}
let state = loadState();
function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch (error) { /* Storage can be unavailable in private or restricted contexts. */ }
}

const $ = selector => document.querySelector(selector);
const taskList = $("#taskList");
const categoryChips = $("#categoryChips");
const countLabel = $("#taskCount");
const searchInput = $("#searchInput");
const clearSearch = $("#clearSearch");
const emptyPanel = $("#emptyState");
const sheetBackdrop = $("#sheetBackdrop");
const taskSheet = $("#taskSheet");
const categorySheet = $("#categorySheet");
const taskForm = $("#taskForm");
const titleInput = $("#taskTitle");
const notesInput = $("#taskNotes");
const categorySelect = $("#taskCategory");
const dateInput = $("#taskDueDate");
const dateToggle = $("#dueToggle");
const prioritySelect = $("#taskPriority");
const taskError = $("#taskError");
const categoryError = $("#categoryError");
const categoryManagerList = $("#categoryManagerList");
const newCategoryName = $("#newCategoryName");
const newCategoryColors = $("#newCategoryColors");
let activeSheet = null;
let previousFocus = null;
let editingTaskId = null;
let newCategoryColor = PALETTE[0].value;
let confirmAction = null;
let pendingDeletes = new Set();

function makeIcon(name, className = "") {
  const wrapper = document.createElement("span");
  wrapper.className = className;
  wrapper.setAttribute("aria-hidden", "true");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("focusable", "false");
  // Icon paths are fixed trusted SVG fragments; no user text is inserted here.
  svg.innerHTML = ICONS[name] || ICONS.circle;
  wrapper.append(svg);
  return wrapper;
}
function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
function dateLabel(value) {
  if (!value) return "";
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  const today = localDateString();
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowString = localDateString(tomorrow);
  if (value === today) return "Today";
  if (value === tomorrowString) return "Tomorrow";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: year === new Date().getFullYear() ? undefined : "numeric" }).format(date);
}
function getCategory(categoryId) { return state.categories.find(category => category.id === categoryId) || null; }
function categoryName(categoryId) { return getCategory(categoryId)?.name || "Uncategorized"; }
function categoryMatches(task) {
  if (state.prefs.categoryFilter === "all") return true;
  if (state.prefs.categoryFilter === "uncategorized") return task.categoryId === null;
  return task.categoryId === state.prefs.categoryFilter;
}
function matchesSearch(task) {
  const query = searchInput.value.trim().toLocaleLowerCase();
  return !query || `${task.title} ${task.notes}`.toLocaleLowerCase().includes(query);
}
function getMatchingTasks() { return state.tasks.filter(task => categoryMatches(task) && matchesSearch(task)); }
function getVisibleTasks() {
  const tasks = getMatchingTasks().filter(task => {
    if (state.prefs.statusFilter === "active") return !task.completed;
    if (state.prefs.statusFilter === "completed") return task.completed;
    return true;
  });
  return tasks.sort((a, b) => {
    if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed);
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    const priorityDifference = priorityRank[a.priority] - priorityRank[b.priority];
    return priorityDifference || a.createdAt - b.createdAt;
  });
}
function updateCount() {
  const tasks = getMatchingTasks();
  const active = tasks.filter(task => !task.completed).length;
  const completed = tasks.length - active;
  countLabel.textContent = `${active} active · ${completed} completed`;
  $("#clearCompleted").hidden = completed === 0;
  $("#toolbarHint").textContent = state.prefs.categoryFilter === "all" ? "" : state.prefs.categoryFilter === "uncategorized" ? "Uncategorized" : (getCategory(state.prefs.categoryFilter)?.name || "");
}
function appendTaskMeta(parent, task) {
  const meta = document.createElement("span");
  meta.className = "task-meta";
  const category = getCategory(task.categoryId);
  const categoryMeta = document.createElement("span");
  categoryMeta.className = "meta-category";
  const dot = document.createElement("span");
  dot.className = "meta-dot";
  dot.style.setProperty("--category-color", category?.color || "var(--secondary)");
  categoryMeta.append(dot, document.createTextNode(category?.name || "Uncategorized"));
  meta.append(categoryMeta);
  if (task.dueDate) {
    const due = document.createElement("span");
    due.className = "task-due";
    if (!task.completed && task.dueDate < localDateString()) due.classList.add("is-overdue");
    due.textContent = dateLabel(task.dueDate);
    meta.append(due);
  }
  if (task.priority !== "none") {
    const priority = document.createElement("span");
    priority.className = `task-priority ${task.priority}`;
    priority.textContent = `${task.priority[0].toUpperCase()}${task.priority.slice(1)}`;
    meta.append(priority);
  }
  parent.append(meta);
}
function createTaskRow(task) {
  const item = document.createElement("li");
  item.className = `task-item${task.completed ? " is-completed" : ""}`;
  item.dataset.taskId = task.id;
  const removeButton = document.createElement("button");
  removeButton.className = "task-delete";
  removeButton.type = "button";
  removeButton.dataset.action = "delete";
  removeButton.textContent = "Delete";
  removeButton.setAttribute("aria-label", `Delete ${task.title}`);
  removeButton.tabIndex = -1;
  removeButton.setAttribute("aria-hidden", "true");
  const main = document.createElement("div");
  main.className = "task-main";
  const check = document.createElement("button");
  check.className = "task-checkbox";
  check.type = "button";
  check.dataset.action = "toggle";
  check.setAttribute("role", "checkbox");
  check.setAttribute("aria-checked", String(task.completed));
  check.setAttribute("aria-label", `${task.completed ? "Mark incomplete" : "Complete"}: ${task.title}`);
  check.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.1 8.2 3.1 3.1 6.7-7"/></svg>';
  const openButton = document.createElement("button");
  openButton.className = "task-open";
  openButton.type = "button";
  openButton.dataset.action = "edit";
  openButton.setAttribute("aria-label", `Edit ${task.title}`);
  const copy = document.createElement("span");
  copy.className = "task-copy";
  const title = document.createElement("span");
  title.className = "task-title";
  title.textContent = task.title;
  copy.append(title);
  if (task.notes.trim()) {
    const note = document.createElement("span");
    note.className = "task-note";
    note.textContent = task.notes.trim();
    copy.append(note);
  }
  appendTaskMeta(copy, task);
  openButton.append(copy);
  main.append(check, openButton);
  item.append(removeButton, main);
  return item;
}
function updateEmptyState(visibleTasks) {
  emptyPanel.hidden = visibleTasks.length > 0;
  if (visibleTasks.length) return;
  const title = $("#emptyTitle");
  const subtitle = $("#emptySubtitle");
  const query = searchInput.value.trim();
  if (query) {
    title.textContent = "No Results";
    subtitle.textContent = "Try a different search for your tasks or notes.";
  } else if (state.prefs.statusFilter === "completed") {
    title.textContent = "No Completed Tasks";
    subtitle.textContent = "Finished tasks will show up here.";
  } else if (state.tasks.length === 0 && state.prefs.categoryFilter === "all") {
    title.textContent = "No Tasks";
    subtitle.textContent = "Tap + New Reminder to add your first task.";
  } else if (state.prefs.statusFilter === "active") {
    title.textContent = "All Caught Up";
    subtitle.textContent = "You have no active tasks in this list.";
  } else {
    title.textContent = "No Tasks Here";
    subtitle.textContent = "Tap + New Reminder to add something to this list.";
  }
}
function renderTaskList() {
  const visible = getVisibleTasks();
  const fragment = document.createDocumentFragment();
  visible.forEach(task => fragment.append(createTaskRow(task)));
  taskList.replaceChildren(fragment);
  updateEmptyState(visible);
}
function makeChip(id, name, iconName, color, pressed) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "category-chip";
  button.dataset.category = id;
  button.setAttribute("aria-pressed", String(pressed));
  if (color) {
    button.style.setProperty("--chip-color", color);
    button.style.setProperty("--chip-foreground", "#161616");
  }
  if (iconName) button.append(makeIcon(iconName, "category-chip-icon"));
  const text = document.createElement("span");
  text.textContent = name;
  button.append(text);
  return button;
}
function renderChips() {
  const fragment = document.createDocumentFragment();
  fragment.append(makeChip("all", "All", "", "", state.prefs.categoryFilter === "all"));
  for (const category of state.categories) fragment.append(makeChip(category.id, category.name, category.icon, category.color, state.prefs.categoryFilter === category.id));
  fragment.append(makeChip("uncategorized", "Uncategorized", "circle", "", state.prefs.categoryFilter === "uncategorized"));
  categoryChips.replaceChildren(fragment);
}
function renderCategoryOptions(selected) {
  const fragment = document.createDocumentFragment();
  const uncategorized = document.createElement("option");
  uncategorized.value = "";
  uncategorized.textContent = "Uncategorized";
  fragment.append(uncategorized);
  for (const category of state.categories) {
    const option = document.createElement("option");
    option.value = category.id;
    option.textContent = category.name;
    fragment.append(option);
  }
  categorySelect.replaceChildren(fragment);
  categorySelect.value = selected === null ? "" : selected || (state.categories[0]?.id ?? "");
}
function renderSegments() {
  const segments = [...$("#statusFilters").querySelectorAll(".segment-button")];
  const current = state.prefs.statusFilter;
  const index = ["all", "active", "completed"].indexOf(current);
  $("#statusFilters").style.setProperty("--segment-index", String(Math.max(index, 0)));
  for (const button of segments) button.setAttribute("aria-pressed", String(button.dataset.status === current));
}
function render() {
  renderChips();
  renderSegments();
  updateCount();
  clearSearch.hidden = searchInput.value.length === 0;
  renderTaskList();
}

function setDateEnabled(enabled) {
  dateToggle.setAttribute("aria-checked", String(enabled));
  $(".date-row").hidden = !enabled;
  dateInput.disabled = !enabled;
  if (!enabled) dateInput.value = "";
}
function fillTaskForm(task = null) {
  taskError.hidden = true;
  taskError.textContent = "Please enter a title.";
  taskForm.classList.remove("shake");
  editingTaskId = task?.id || null;
  $("#sheetTitle").textContent = task ? "Edit Reminder" : "New Reminder";
  $("#saveTask").textContent = task ? "Done" : "Add";
  titleInput.value = task?.title || "";
  notesInput.value = task?.notes || "";
  renderCategoryOptions(task ? task.categoryId : (getCategory(state.prefs.categoryFilter)?.id || state.categories[0]?.id || null));
  prioritySelect.value = task?.priority || "none";
  dateInput.value = task?.dueDate || "";
  setDateEnabled(Boolean(task?.dueDate));
  $("#deleteTask").hidden = !task;
}
function openSheet(sheet, focusElement) {
  if (activeSheet) closeSheet();
  previousFocus = document.activeElement;
  activeSheet = sheet;
  sheetBackdrop.hidden = false;
  sheet.hidden = false;
  requestAnimationFrame(() => {
    sheetBackdrop.classList.add("is-open");
    sheet.classList.add("is-open");
    (focusElement || sheet.querySelector("button, input, select, textarea"))?.focus({ preventScroll: true });
  });
}
function closeSheet(focusTaskId = null) {
  if (!activeSheet) return;
  const closing = activeSheet;
  activeSheet = null;
  closing.classList.remove("is-open");
  sheetBackdrop.classList.remove("is-open");
  const focusTarget = previousFocus;
  previousFocus = null;
  window.setTimeout(() => {
    if (!activeSheet) {
      closing.hidden = true;
      sheetBackdrop.hidden = true;
    }
    const taskTarget = focusTaskId ? taskList.querySelector(`[data-task-id="${CSS.escape(focusTaskId)}"] .task-open`) : null;
    (focusTarget?.isConnected ? focusTarget : taskTarget || $("#newTask"))?.focus?.({ preventScroll: true });
  }, 370);
}
function openTaskSheet(task = null) {
  fillTaskForm(task);
  openSheet(taskSheet, titleInput);
}
function openCategorySheet() {
  renderCategoryManager();
  openSheet(categorySheet, $("#closeCategories"));
}
function saveTaskFromForm() {
  const title = titleInput.value.trim();
  if (!title) {
    taskError.textContent = "Please enter a title.";
    taskError.hidden = false;
    taskForm.classList.remove("shake");
    void taskForm.offsetWidth;
    taskForm.classList.add("shake");
    titleInput.focus();
    return;
  }
  if (dateToggle.getAttribute("aria-checked") === "true" && !dateInput.value) {
    taskError.textContent = "Choose a due date or turn off Add due date.";
    taskError.hidden = false;
    dateInput.focus();
    return;
  }
  const values = {
    title: title.slice(0, 200), notes: notesInput.value.trim().slice(0, 2000),
    categoryId: categorySelect.value || null,
    dueDate: dateToggle.getAttribute("aria-checked") === "true" ? dateInput.value : "",
    priority: prioritySelect.value
  };
  let savedTaskId = editingTaskId;
  if (editingTaskId) {
    state.tasks = state.tasks.map(task => task.id === editingTaskId ? { ...task, ...values } : task);
  } else {
    savedTaskId = newId();
    state.tasks.push({ id: savedTaskId, ...values, completed: false, createdAt: Date.now() });
  }
  saveState();
  closeSheet(savedTaskId);
  render();
}
function toggleTask(id) {
  const task = state.tasks.find(item => item.id === id);
  if (!task) return;
  task.completed = !task.completed;
  saveState();
  render();
  const button = taskList.querySelector(`[data-task-id="${CSS.escape(id)}"] .task-checkbox`);
  if (button) {
    button.classList.remove("just-toggled");
    void button.offsetWidth;
    button.classList.add("just-toggled");
    button.focus({ preventScroll: true });
  }
}
function deleteTask(id) {
  if (pendingDeletes.has(id)) return;
  pendingDeletes.add(id);
  const item = taskList.querySelector(`[data-task-id="${CSS.escape(id)}"]`);
  if (!item) {
    state.tasks = state.tasks.filter(task => task.id !== id);
    pendingDeletes.delete(id);
    saveState();
    render();
    return;
  }
  item.classList.add("is-removing");
  window.setTimeout(() => {
    state.tasks = state.tasks.filter(task => task.id !== id);
    pendingDeletes.delete(id);
    saveState();
    render();
  }, 230);
}

function makePalette(selected, groupLabel) {
  const fragment = document.createDocumentFragment();
  PALETTE.forEach(color => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "palette-color";
    button.style.setProperty("--swatch", color.value);
    button.dataset.color = color.value;
    button.setAttribute("aria-label", color.name);
    button.setAttribute("aria-pressed", String(selected === color.value));
    const checkmark = document.createElement("span");
    checkmark.className = "swatch-check";
    checkmark.setAttribute("aria-hidden", "true");
    button.append(checkmark);
    fragment.append(button);
  });
  return fragment;
}
function renderCategoryManager() {
  const fragment = document.createDocumentFragment();
  state.categories.forEach(category => {
    const row = document.createElement("div");
    row.className = "category-manager-row";
    row.dataset.categoryId = category.id;
    const top = document.createElement("div");
    top.className = "manager-row-top";
    const input = document.createElement("input");
    input.className = "category-name-input";
    input.value = category.name;
    input.maxLength = 30;
    input.setAttribute("aria-label", `Rename ${category.name}`);
    const preview = makeIcon(category.icon, "category-icon-preview");
    preview.style.setProperty("--row-color", category.color);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "delete-category";
    remove.dataset.action = "delete-category";
    remove.textContent = "−";
    remove.setAttribute("aria-label", `Delete ${category.name} list`);
    top.append(input, preview, remove);
    const palette = document.createElement("div");
    palette.className = "palette-row";
    palette.dataset.action = "palette";
    palette.setAttribute("role", "group");
    palette.setAttribute("aria-label", `${category.name} color`);
    palette.append(makePalette(category.color, `${category.name} color`));
    row.append(top, palette);
    fragment.append(row);
  });
  categoryManagerList.replaceChildren(fragment);
  categoryError.hidden = true;
  newCategoryColors.replaceChildren(makePalette(newCategoryColor, "New list color"));
}
function validateCategoryName(value, exceptId = null) {
  const name = value.trim();
  if (!name) return "Enter a list name.";
  if (["all", "uncategorized"].includes(name.toLocaleLowerCase())) return "That list name is reserved.";
  if (state.categories.some(category => category.id !== exceptId && category.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return "A list with that name already exists.";
  return "";
}
function commitCategoryName(input) {
  const row = input.closest(".category-manager-row");
  if (!row) return;
  const id = row.dataset.categoryId;
  const error = validateCategoryName(input.value, id);
  if (error) {
    categoryError.textContent = error;
    categoryError.hidden = false;
    input.setAttribute("aria-invalid", "true");
    const category = getCategory(id);
    input.value = category?.name || input.value;
    return;
  }
  input.removeAttribute("aria-invalid");
  const category = getCategory(id);
  if (category && category.name !== input.value.trim()) {
    category.name = input.value.trim();
    saveState();
    renderChips();
    updateCount();
    renderCategoryOptions(categorySelect.value || null);
  }
  categoryError.hidden = true;
}
function addCategory() {
  const name = newCategoryName.value.trim();
  const error = validateCategoryName(name);
  if (error) {
    categoryError.textContent = error;
    categoryError.hidden = false;
    newCategoryName.focus();
    return;
  }
  const id = newId();
  state.categories.push({ id, name: name.slice(0, 30), color: newCategoryColor, icon: "circle" });
  saveState();
  categoryError.hidden = true;
  newCategoryName.value = "";
  newCategoryColor = PALETTE[0].value;
  renderCategoryManager();
  renderChips();
  renderCategoryOptions(categorySelect.value || null);
  newCategoryName.focus();
}
function showConfirm({ title, message, actionLabel, onAccept }) {
  $("#confirmTitle").textContent = title;
  $("#confirmMessage").textContent = message;
  $("#confirmAccept").textContent = actionLabel;
  confirmAction = onAccept;
  previousFocus = document.activeElement;
  $("#confirmDialog").showModal();
  $("#confirmCancel").focus();
}
function closeConfirm(accept = false) {
  const dialog = $("#confirmDialog");
  const action = confirmAction;
  confirmAction = null;
  if (dialog.open) dialog.close();
  if (accept) action?.();
  else previousFocus?.focus?.({ preventScroll: true });
}
function requestDeleteCategory(id) {
  const category = getCategory(id);
  if (!category) return;
  const name = category.name;
  showConfirm({
    title: `Delete “${name}”?`,
    message: `Tasks in ${name} will move to Uncategorized.`,
    actionLabel: "Delete",
    onAccept: () => {
      state.tasks = state.tasks.map(task => task.categoryId === id ? { ...task, categoryId: null } : task);
      state.categories = state.categories.filter(item => item.id !== id);
      if (state.prefs.categoryFilter === id) state.prefs.categoryFilter = "all";
      saveState();
      render();
      if (activeSheet === categorySheet) {
        renderCategoryManager();
        $("#closeCategories").focus({ preventScroll: true });
      }
    }
  });
}
function clearCompleted() {
  const category = state.prefs.categoryFilter;
  const query = searchInput.value.trim();
  const categoryLabel = category === "all" ? "all lists" : category === "uncategorized" ? "Uncategorized" : (getCategory(category)?.name || "this list");
  const label = query ? (category === "all" ? "search results" : `${categoryLabel} search results`) : categoryLabel;
  const matches = getMatchingTasks().filter(task => task.completed);
  if (!matches.length) return;
  showConfirm({
    title: "Clear Completed?",
    message: `Completed tasks in ${label} will be permanently removed.`,
    actionLabel: "Clear",
    onAccept: () => {
      const ids = new Set(matches.map(task => task.id));
      state.tasks = state.tasks.filter(task => !ids.has(task.id));
      saveState();
      render();
    }
  });
}

/* Filter and search events update the same rendered view. */
categoryChips.addEventListener("click", event => {
  const chip = event.target.closest("[data-category]");
  if (!chip) return;
  state.prefs.categoryFilter = chip.dataset.category;
  saveState();
  render();
  categoryChips.querySelector(`[data-category="${CSS.escape(state.prefs.categoryFilter)}"]`)?.focus({ preventScroll: true });
  $("#filterAnnouncement").textContent = `Showing ${chip.textContent.trim()} tasks.`;
});
$("#statusFilters").addEventListener("click", event => {
  const button = event.target.closest("[data-status]");
  if (!button) return;
  state.prefs.statusFilter = button.dataset.status;
  saveState();
  render();
  $("#filterAnnouncement").textContent = `Showing ${button.textContent.trim()} tasks.`;
});
searchInput.addEventListener("input", () => render());
clearSearch.addEventListener("click", () => { searchInput.value = ""; searchInput.focus(); render(); });
taskList.addEventListener("click", event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const item = button.closest(".task-item");
  if (item?.dataset.swipeClick === "true") {
    delete item.dataset.swipeClick;
    event.preventDefault();
    return;
  }
  const id = item?.dataset.taskId;
  if (!id) return;
  if (button.dataset.action === "toggle") toggleTask(id);
  else if (button.dataset.action === "edit") openTaskSheet(state.tasks.find(task => task.id === id));
  else if (button.dataset.action === "delete") deleteTask(id);
});
$("#newTask").addEventListener("click", () => openTaskSheet());
$("#manageCategories").addEventListener("click", openCategorySheet);
$("#manageCategoriesInline").addEventListener("click", openCategorySheet);
$("#cancelTask").addEventListener("click", closeSheet);
$("#saveTask").addEventListener("click", saveTaskFromForm);
taskForm.addEventListener("submit", event => { event.preventDefault(); saveTaskFromForm(); });
dateToggle.addEventListener("click", () => setDateEnabled(dateToggle.getAttribute("aria-checked") !== "true"));
$("#deleteTask").addEventListener("click", () => {
  const id = editingTaskId;
  closeSheet();
  if (id) deleteTask(id);
});
$("#clearCompleted").addEventListener("click", clearCompleted);
$("#closeCategories").addEventListener("click", closeSheet);
$("#addCategoryForm").addEventListener("submit", event => { event.preventDefault(); addCategory(); });
categoryManagerList.addEventListener("input", event => {
  if (!event.target.matches(".category-name-input")) return;
  const error = validateCategoryName(event.target.value, event.target.closest(".category-manager-row").dataset.categoryId);
  categoryError.textContent = error;
  categoryError.hidden = !error;
  event.target.toggleAttribute("aria-invalid", Boolean(error));
});
categoryManagerList.addEventListener("change", event => {
  if (event.target.matches(".category-name-input")) commitCategoryName(event.target);
});
categoryManagerList.addEventListener("click", event => {
  const remove = event.target.closest('[data-action="delete-category"]');
  if (remove) {
    requestDeleteCategory(remove.closest(".category-manager-row").dataset.categoryId);
    return;
  }
  const colorButton = event.target.closest(".palette-color");
  if (!colorButton) return;
  const row = colorButton.closest(".category-manager-row");
  const category = row && getCategory(row.dataset.categoryId);
  if (!category) return;
  category.color = validColor(colorButton.dataset.color);
  saveState();
  renderCategoryManager();
  renderChips();
  renderTaskList();
  categoryManagerList.querySelector(`[data-category-id="${CSS.escape(category.id)}"] [data-color="${CSS.escape(category.color)}"]`)?.focus({ preventScroll: true });
});
newCategoryColors.addEventListener("click", event => {
  const button = event.target.closest(".palette-color");
  if (!button) return;
  newCategoryColor = validColor(button.dataset.color);
  renderCategoryManager();
  newCategoryName.focus();
});
$("#confirmCancel").addEventListener("click", () => closeConfirm(false));
$("#confirmAccept").addEventListener("click", () => closeConfirm(true));
$("#confirmDialog").addEventListener("cancel", event => { event.preventDefault(); closeConfirm(false); });
$("#confirmDialog").addEventListener("click", event => { if (event.target === event.currentTarget) closeConfirm(false); });
sheetBackdrop.addEventListener("click", closeSheet);

/* Focus is kept inside the active sheet; Escape and the backdrop dismiss it. */
document.addEventListener("keydown", event => {
  if ($("#confirmDialog").open) return;
  if (!activeSheet) return;
  if (event.key === "Escape") { event.preventDefault(); closeSheet(); return; }
  if (event.key !== "Tab") return;
  const focusable = [...activeSheet.querySelectorAll('button:not([disabled]):not([hidden]), input:not([disabled]):not([hidden]), textarea:not([disabled]):not([hidden]), select:not([disabled]):not([hidden]), [tabindex]:not([tabindex="-1"])')].filter(element => element.getClientRects().length);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
});

/* Vertical movement scrolls normally; only a clear horizontal drag reveals Delete. */
let swipe = null;
taskList.addEventListener("pointerdown", event => {
  const item = event.target.closest(".task-item");
  if (!item || event.target.closest(".task-checkbox, .task-delete")) return;
  swipe = { item, id: event.pointerId, x: event.clientX, y: event.clientY, horizontal: false };
  try { item.setPointerCapture(event.pointerId); } catch (error) { /* Pointer capture is optional. */ }
});
taskList.addEventListener("pointermove", event => {
  if (!swipe || swipe.id !== event.pointerId) return;
  const dx = event.clientX - swipe.x;
  const dy = event.clientY - swipe.y;
  if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) swipe.horizontal = true;
});
function finishSwipe(event) {
  if (!swipe || swipe.id !== event.pointerId) return;
  const item = swipe.item;
  const dx = event.clientX - swipe.x;
  if (swipe.horizontal) {
    item.dataset.swipeClick = "true";
    window.setTimeout(() => { delete item.dataset.swipeClick; }, 0);
  }
  if (swipe.horizontal && dx < -52) item.classList.add("is-swiped");
  else if (dx > 45 || !swipe.horizontal) item.classList.remove("is-swiped");
  const deleteButton = item.querySelector(".task-delete");
  const open = item.classList.contains("is-swiped");
  deleteButton.tabIndex = open ? 0 : -1;
  deleteButton.setAttribute("aria-hidden", String(!open));
  swipe = null;
}
taskList.addEventListener("pointerup", finishSwipe);
taskList.addEventListener("pointercancel", finishSwipe);

/* A downward drag from the grabber dismisses the sheet. */
for (const sheet of [taskSheet, categorySheet]) {
  const handle = sheet.querySelector("[data-drag-handle]");
  let drag = null;
  handle.addEventListener("pointerdown", event => {
    drag = { y: event.clientY, id: event.pointerId };
    sheet.classList.add("is-dragging");
    try { handle.setPointerCapture(event.pointerId); } catch (error) { /* Pointer capture is optional. */ }
  });
  handle.addEventListener("pointermove", event => {
    if (!drag || drag.id !== event.pointerId) return;
    const distance = Math.max(0, event.clientY - drag.y);
    sheet.style.transform = `translateY(${distance}px)`;
  });
  const end = event => {
    if (!drag || drag.id !== event.pointerId) return;
    const distance = Math.max(0, event.clientY - drag.y);
    sheet.classList.remove("is-dragging");
    sheet.style.removeProperty("transform");
    if (distance > 90) closeSheet();
    drag = null;
  };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}

const today = new Date();
$("#todayLabel").textContent = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(today);
window.addEventListener("scroll", () => $("#topbar").classList.toggle("is-scrolled", window.scrollY > 36), { passive: true });
render();

// Service workers need HTTPS, except for localhost development.
if ("serviceWorker" in navigator && (location.protocol === "https:" || ["localhost", "127.0.0.1"].includes(location.hostname))) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {});
  });
}
