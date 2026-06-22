const eventLabels = {
  temperature: "温度超标",
  delay: "配送延误",
  package_damage: "包装破损",
  shortage: "缺货少件",
};

const statusLabels = {
  pending: "待处理",
  approved: "已通过",
  rejected: "已驳回",
  more_info: "补充资料",
};

const state = {
  allClaims: [],
  claims: [],
  filters: {
    status: "",
    eventType: "",
  },
  selectedIds: new Set(),
};

const AMOUNT = {
  minRequested: 0.01,
  maxRequested: 100000,
  minApproved: 0,
  maxApproved: 100000,
  maxDecimals: 2,
};

function formatMoney(value) {
  return new Intl.NumberFormat("zh-CN", {
    style: "currency",
    currency: "CNY",
    maximumFractionDigits: 2,
  }).format(value || 0);
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function parseMoney(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }
  const n = Number(String(raw).trim());
  return Number.isFinite(n) ? n : null;
}

function toFixedMoney(value) {
  const n = parseMoney(value);
  if (n === null) return 0;
  const factor = Math.pow(10, AMOUNT.maxDecimals);
  return Math.round(n * factor) / factor;
}

function clampMoney(value, min, max) {
  const n = parseMoney(value);
  if (n === null) return min;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function validateRequestedAmount(value) {
  const n = parseMoney(value);
  if (n === null) return { valid: false, error: "请输入有效的金额数字。" };
  if (Number.isNaN(n) || !Number.isFinite(n)) return { valid: false, error: "金额格式不正确。" };
  if (n < AMOUNT.minRequested) return { valid: false, error: `申诉金额不能小于 ${formatMoney(AMOUNT.minRequested)}。` };
  if (n > AMOUNT.maxRequested) return { valid: false, error: `申诉金额不能大于 ${formatMoney(AMOUNT.maxRequested)}。` };
  const factor = Math.pow(10, AMOUNT.maxDecimals);
  if (Math.abs(Math.round(n * factor) / factor - n) > 1e-9) {
    return { valid: false, error: `金额最多保留 ${AMOUNT.maxDecimals} 位小数。` };
  }
  return { valid: true, value: n };
}

function validateApprovedAmount(value, requestedAmount) {
  const n = parseMoney(value);
  if (n === null) return { valid: false, error: "请输入有效的赔付金额。" };
  if (Number.isNaN(n) || !Number.isFinite(n)) return { valid: false, error: "赔付金额格式不正确。" };
  if (n < AMOUNT.minApproved) return { valid: false, error: `赔付金额不能小于 ${formatMoney(AMOUNT.minApproved)}。` };
  if (n > AMOUNT.maxApproved) return { valid: false, error: `赔付金额不能大于 ${formatMoney(AMOUNT.maxApproved)}。` };
  const factor = Math.pow(10, AMOUNT.maxDecimals);
  if (Math.abs(Math.round(n * factor) / factor - n) > 1e-9) {
    return { valid: false, error: `赔付金额最多保留 ${AMOUNT.maxDecimals} 位小数。` };
  }
  const req = parseMoney(requestedAmount);
  if (req !== null && n > req) {
    return { valid: false, error: "赔付金额不能超过申诉金额。" };
  }
  return { valid: true, value: n };
}

function $sel(selector) {
  return document.querySelector(selector);
}

function on(element, event, handler) {
  if (element && element.addEventListener) {
    element.addEventListener(event, handler);
  }
}

const claimForm = $sel("#claimForm");
const formMessage = $sel("#formMessage");
const claimList = $sel("#claimList");
const statusFilter = $sel("#statusFilter");
const eventFilter = $sel("#eventFilter");
const template = $sel("#claimTemplate");
const clearFiltersBtn = $sel("#clearFiltersBtn");
const summaryScope = $sel("#summaryScope");
const summaryScopeText = $sel("#summaryScopeText");
const batchBar = $sel("#batchBar");
const selectAllCheckbox = $sel("#selectAllCheckbox");
const selectedCountEl = $sel("#selectedCount");
const batchStatus = $sel("#batchStatus");
const batchApprovedAmount = $sel("#batchApprovedAmount");
const batchHandlerNote = $sel("#batchHandlerNote");
const batchResolveBtn = $sel("#batchResolveBtn");

on(claimForm, "submit", async (event) => {
  event.preventDefault();
  const form = new FormData(claimForm);
  const requestedAmountRaw = form.get("requestedAmount");
  const requestedCheck = validateRequestedAmount(requestedAmountRaw);
  if (!requestedCheck.valid) {
    setMessage(requestedCheck.error, "error");
    return;
  }

  const payload = {
    shipmentNo: form.get("shipmentNo"),
    storeName: form.get("storeName"),
    contactName: form.get("contactName"),
    eventType: form.get("eventType"),
    temperatureCelsius: Number(form.get("temperatureCelsius")),
    requestedAmount: requestedCheck.value,
    description: form.get("description"),
  };

  setMessage("正在提交...", "");
  try {
    const response = await fetch("/api/claims", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "提交失败");
    }
    claimForm.reset();
    if (claimForm.elements.temperatureCelsius) {
      claimForm.elements.temperatureCelsius.value = "8.5";
    }
    setMessage("赔付申请已创建。", "success");
    await loadClaims();
  } catch (error) {
    setMessage(error.message, "error");
  }
});

on(statusFilter, "change", () => {
  state.filters.status = statusFilter.value;
  syncFiltersToURL();
  applyFiltersAndRender();
});

on(eventFilter, "change", () => {
  state.filters.eventType = eventFilter.value;
  syncFiltersToURL();
  applyFiltersAndRender();
});

on(clearFiltersBtn, "click", () => {
  state.filters.status = "";
  state.filters.eventType = "";
  if (statusFilter) statusFilter.value = "";
  if (eventFilter) eventFilter.value = "";
  syncFiltersToURL();
  state.selectedIds.clear();
  applyFiltersAndRender();
});

on(selectAllCheckbox, "change", () => {
  const checked = selectAllCheckbox.checked;
  state.claims.forEach((claim) => {
    if (claim && claim.id) {
      if (checked) {
        state.selectedIds.add(String(claim.id));
      } else {
        state.selectedIds.delete(String(claim.id));
      }
    }
  });
  renderClaims();
  updateBatchBar();
});

on(batchResolveBtn, "click", () => {
  batchResolve();
});

on(batchStatus, "change", () => {
  const isApproved = batchStatus.value === "approved";
  if (batchApprovedAmount) {
    batchApprovedAmount.disabled = !isApproved;
    batchApprovedAmount.required = isApproved;
    if (!isApproved) {
      batchApprovedAmount.value = "";
    }
  }
});

window.addEventListener("popstate", () => {
  readFiltersFromURL();
  applyFiltersAndRender();
});

function readFiltersFromURL() {
  const params = new URLSearchParams(window.location.search);
  state.filters.status = params.get("status") || "";
  state.filters.eventType = params.get("eventType") || "";
  if (statusFilter) statusFilter.value = state.filters.status;
  if (eventFilter) eventFilter.value = state.filters.eventType;
}

function syncFiltersToURL() {
  const params = new URLSearchParams();
  if (state.filters.status) params.set("status", state.filters.status);
  if (state.filters.eventType) params.set("eventType", state.filters.eventType);
  const query = params.toString();
  const newURL = query
    ? `${window.location.pathname}?${query}`
    : window.location.pathname;
  window.history.replaceState({}, "", newURL);
}

function applyFiltersAndRender() {
  const hasStatusFilter = Boolean(state.filters.status);
  const hasEventTypeFilter = Boolean(state.filters.eventType);

  state.claims = state.allClaims.filter((claim) => {
    const claimStatus = String(claim.status ?? "").trim();
    const claimEventType = String(claim.eventType ?? "").trim();
    if (hasStatusFilter && claimStatus !== state.filters.status) {
      return false;
    }
    if (hasEventTypeFilter && claimEventType !== state.filters.eventType) {
      return false;
    }
    return true;
  });

  renderClaims();
  renderSummary();
  renderSummaryScope();
  updateBatchBar();
}

function renderSummaryScope() {
  if (!summaryScope || !summaryScopeText) return;
  const parts = [];
  if (state.filters.status) {
    parts.push(`状态：${statusLabels[state.filters.status] || state.filters.status}`);
  }
  if (state.filters.eventType) {
    parts.push(`异常：${eventLabels[state.filters.eventType] || state.filters.eventType}`);
  }
  if (parts.length > 0) {
    summaryScopeText.textContent = `当前筛选（${parts.join(" · ")}）· 共 ${state.allClaims.length} 条`;
    summaryScope.hidden = false;
  } else {
    summaryScope.hidden = true;
    summaryScopeText.textContent = "";
  }
}

async function loadClaims() {
  try {
    const response = await fetch("/api/claims");
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "读取失败");
    }
    state.allClaims = result;
    const validIds = new Set(state.allClaims.map((c) => String(c?.id ?? "")));
    const existingIds = Array.from(state.selectedIds);
    state.selectedIds = new Set(existingIds.filter((id) => validIds.has(id)));
    applyFiltersAndRender();
  } catch (error) {
    if (claimList) {
      claimList.innerHTML = `<div class="empty">${escapeHTML(error.message)}</div>`;
    }
  }
}

function updateBatchBar() {
  if (!batchBar || !selectAllCheckbox || !selectedCountEl || !batchResolveBtn) return;
  const visibleCount = state.claims.length;
  const visiblePendingCount = state.claims.filter(
    (c) => (String(c?.status ?? "pending").trim() || "pending") === "pending"
  ).length;
  const selectedVisibleCount = state.claims.filter(
    (c) => state.selectedIds.has(String(c?.id ?? ""))
  ).length;

  if (visibleCount === 0) {
    batchBar.hidden = true;
    return;
  }
  batchBar.hidden = false;

  selectAllCheckbox.checked = visibleCount > 0 && selectedVisibleCount === visibleCount;
  selectAllCheckbox.indeterminate = selectedVisibleCount > 0 && selectedVisibleCount < visibleCount;

  selectedCountEl.textContent = String(state.selectedIds.size);

  const hasPendingSelected = state.claims.some(
    (c) =>
      state.selectedIds.has(String(c?.id ?? "")) &&
      (String(c?.status ?? "pending").trim() || "pending") === "pending"
  );
  batchResolveBtn.disabled = state.selectedIds.size === 0 || !hasPendingSelected;
}

async function batchResolve() {
  if (state.selectedIds.size === 0) {
    setMessage("请先选择要处理的赔付申请。", "error");
    return;
  }

  const status = batchStatus.value;
  const handlerNote = batchHandlerNote.value.trim();
  if (!handlerNote) {
    setMessage("请填写统一处理说明。", "error");
    return;
  }

  const isApproved = status === "approved";
  let approvedAmount = 0;
  if (isApproved) {
    const globalCheck = validateApprovedAmount(batchApprovedAmount.value);
    if (!globalCheck.valid) {
      setMessage(globalCheck.error, "error");
      return;
    }
    if (globalCheck.value <= 0) {
      setMessage("请填写大于 0 的统一赔付金额。", "error");
      return;
    }
    approvedAmount = globalCheck.value;
  }

  const items = [];
  let minRequested = Infinity;
  let pendingCount = 0;

  for (const id of state.selectedIds) {
    const claim = state.allClaims.find((c) => String(c?.id ?? "") === String(id));
    if (!claim) continue;
    const claimStatus = String(claim.status ?? "pending").trim() || "pending";
    if (claimStatus !== "pending") continue;
    pendingCount++;

    const req = parseMoney(claim.requestedAmount);
    if (req !== null && req < minRequested) {
      minRequested = req;
    }

    items.push({
      id: String(id),
      status,
      approvedAmount: isApproved ? approvedAmount : 0,
    });
  }

  if (pendingCount === 0) {
    setMessage("所选申请中没有待处理状态的记录。", "error");
    return;
  }

  if (isApproved && isFinite(minRequested) && approvedAmount > minRequested) {
    setMessage(`统一赔付金额不能超过所选申请中的最低申诉金额（${formatMoney(minRequested)}）。`, "error");
    return;
  }

  if (batchResolveBtn) batchResolveBtn.disabled = true;
  setMessage("正在批量处理...", "");

  try {
    const response = await fetch("/api/claims/batch-resolve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items,
        status,
        approvedAmount,
        handlerNote,
      }),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "批量处理失败");
    }

    setMessage(`批量处理完成：成功 ${result.updated} 条，失败 ${result.failed} 条。`, "success");
    if (batchHandlerNote) batchHandlerNote.value = "";
    if (batchApprovedAmount) batchApprovedAmount.value = "";
    state.selectedIds.clear();
    await loadClaims();
  } catch (error) {
    setMessage(error.message, "error");
  } finally {
    if (batchResolveBtn) batchResolveBtn.disabled = false;
  }
}

function renderClaims() {
  if (!claimList || !template) return;
  claimList.replaceChildren();
  if (state.claims.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = state.filters.status || state.filters.eventType
      ? "当前筛选条件下无匹配的赔付申请"
      : "暂无赔付申请";
    claimList.append(empty);
    return;
  }

  state.claims.forEach((claim) => {
    const node = template.content.firstElementChild.cloneNode(true);
    const claimId = String(claim?.id ?? "");
    const shipmentNo = String(claim?.shipmentNo ?? "N/A").trim() || "N/A";
    const storeName = String(claim?.storeName ?? "N/A").trim() || "N/A";
    const rawEventType = String(claim?.eventType ?? "temperature").trim() || "temperature";
    const eventType = Object.prototype.hasOwnProperty.call(eventLabels, rawEventType) ? rawEventType : "temperature";
    const contactName = String(claim?.contactName ?? "N/A").trim() || "N/A";
    const requestedAmount = toFixedMoney(
      clampMoney(claim?.requestedAmount, AMOUNT.minRequested, AMOUNT.maxRequested)
    );
    const description = String(claim?.description ?? "").trim();
    const rawStatus = String(claim?.status ?? "pending").trim() || "pending";
    const status = Object.prototype.hasOwnProperty.call(statusLabels, rawStatus) ? rawStatus : "pending";
    const temperatureRaw = claim?.temperatureCelsius;
    const temperatureCelsius = Number.isFinite(Number(temperatureRaw)) ? Number(temperatureRaw) : 0;
    const approvedAmount = toFixedMoney(
      clampMoney(claim?.approvedAmount, AMOUNT.minApproved, AMOUNT.maxApproved)
    );
    const handlerNote = String(claim?.handlerNote ?? "").trim();
    const createdAt = String(claim?.createdAt ?? "");

    const checkbox = node.querySelector(".claim-checkbox");
    if (checkbox) {
      checkbox.dataset.claimId = claimId;
      checkbox.checked = state.selectedIds.has(claimId);
      on(checkbox, "change", (e) => {
        if (e.target.checked) {
          state.selectedIds.add(claimId);
        } else {
          state.selectedIds.delete(claimId);
        }
        updateBatchBar();
      });
    }

    const h3 = node.querySelector("h3");
    if (h3) h3.textContent = `${shipmentNo} · ${storeName}`;
    const meta = node.querySelector(".meta");
    if (meta) meta.textContent = `${eventLabels[eventType] || eventType} · ${contactName} · ${formatTime(createdAt)}`;
    const amountStrong = node.querySelector(".amount-block strong");
    if (amountStrong) amountStrong.textContent = formatMoney(requestedAmount);
    const desc = node.querySelector(".description");
    if (desc) desc.textContent = description;

    const statusPill = node.querySelector(".status-pill");
    if (statusPill) {
      statusPill.textContent = statusLabels[status] || status;
      statusPill.classList.add(`status-${status}`);
    }

    const details = node.querySelector(".details");
    if (details) {
      details.append(
        detailItem("到货温度", `${temperatureCelsius.toFixed(1)} C`),
        detailItem("处理状态", statusLabels[status] || status),
        detailItem("赔付金额", formatMoney(approvedAmount)),
        detailItem("处理说明", handlerNote || "未处理")
      );
    }

    const resolveForm = node.querySelector(".resolve-form");
    if (resolveForm) {
      if (status !== "pending") {
        resolveForm.hidden = true;
      } else {
        on(resolveForm, "submit", (event) => resolveClaim(event, claim.id));
        const statusSelect = resolveForm.elements.status;
        on(statusSelect, "change", () => syncApprovedAmount(resolveForm));
        syncApprovedAmount(resolveForm);
      }
    }

    if (claimList) claimList.append(node);
  });
}

async function resolveClaim(event, id) {
  event.preventDefault();
  const form = event.currentTarget;
  const status = form.elements.status.value;
  const isApproved = status === "approved";

  let approvedAmount = 0;
  if (isApproved) {
    const claim = state.allClaims.find((c) => String(c?.id ?? "") === String(id));
    const requestedAmount = claim?.requestedAmount;
    const check = validateApprovedAmount(form.elements.approvedAmount.value, requestedAmount);
    if (!check.valid) {
      setMessage(check.error, "error");
      return;
    }
    approvedAmount = check.value;
  }

  const payload = {
    status,
    approvedAmount,
    handlerNote: form.elements.handlerNote.value,
  };

  try {
    const response = await fetch(`/api/claims/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "处理失败");
    }
    setMessage("处理结果已保存。", "success");
    await loadClaims();
  } catch (error) {
    setMessage(error.message, "error");
  }
}

function syncApprovedAmount(form) {
  if (!form || !form.elements) return;
  const approved = form.elements.status && form.elements.status.value === "approved";
  const approvedInput = form.elements.approvedAmount;
  if (approvedInput) {
    approvedInput.disabled = !approved;
    approvedInput.required = approved;
    if (!approved) {
      approvedInput.value = "";
    }
  }
}

function renderSummary() {
  const totalCountEl = document.querySelector("#totalCount");
  const pendingCountEl = document.querySelector("#pendingCount");
  const approvedAmountEl = document.querySelector("#approvedAmount");
  if (!totalCountEl || !pendingCountEl || !approvedAmountEl) return;

  const visibleClaims = state.claims;
  const safeClaimStatus = (claim) => {
    const s = String(claim?.status ?? "").trim();
    return s || "pending";
  };

  let pending = 0;
  let approved = 0;
  let rejected = 0;
  let moreInfo = 0;
  let approvedAmount = 0;
  let requestedAmount = 0;

  for (const claim of visibleClaims) {
    const status = safeClaimStatus(claim);
    switch (status) {
      case "pending":
        pending++;
        break;
      case "approved":
        approved++;
        break;
      case "rejected":
        rejected++;
        break;
      case "more_info":
        moreInfo++;
        break;
    }
    approvedAmount += toFixedMoney(clampMoney(claim?.approvedAmount, AMOUNT.minApproved, AMOUNT.maxApproved));
    const req = parseMoney(claim?.requestedAmount);
    if (req !== null) {
      requestedAmount += toFixedMoney(clampMoney(req, AMOUNT.minRequested, AMOUNT.maxRequested));
    }
  }

  const totalCount = visibleClaims.length;

  totalCountEl.textContent = String(totalCount);
  pendingCountEl.textContent = String(pending);
  approvedAmountEl.textContent = formatMoney(approvedAmount);

  const counters = document.querySelectorAll(".summary > div");
  if (state.filters.status || state.filters.eventType) {
    counters.forEach((c) => c.classList.add("filtered"));
  } else {
    counters.forEach((c) => c.classList.remove("filtered"));
  }
}

function detailItem(label, value) {
  const item = document.createElement("span");
  const title = document.createElement("strong");
  title.textContent = label;
  item.append(title, document.createTextNode(value));
  return item;
}

function setMessage(text, type) {
  if (formMessage) {
    formMessage.textContent = text || "";
    formMessage.className = `message ${type || ""}`.trim();
  }
}

function escapeHTML(value) {
  return value.replace(/[&<>"']/g, (char) => {
    const replacements = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return replacements[char];
  });
}

readFiltersFromURL();
loadClaims();
