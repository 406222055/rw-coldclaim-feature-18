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

const claimForm = document.querySelector("#claimForm");
const formMessage = document.querySelector("#formMessage");
const claimList = document.querySelector("#claimList");
const statusFilter = document.querySelector("#statusFilter");
const eventFilter = document.querySelector("#eventFilter");
const template = document.querySelector("#claimTemplate");
const clearFiltersBtn = document.querySelector("#clearFiltersBtn");
const summaryScope = document.querySelector("#summaryScope");
const summaryScopeText = document.querySelector("#summaryScopeText");
const batchBar = document.querySelector("#batchBar");
const selectAllCheckbox = document.querySelector("#selectAllCheckbox");
const selectedCountEl = document.querySelector("#selectedCount");
const batchStatus = document.querySelector("#batchStatus");
const batchApprovedAmount = document.querySelector("#batchApprovedAmount");
const batchHandlerNote = document.querySelector("#batchHandlerNote");
const batchResolveBtn = document.querySelector("#batchResolveBtn");

claimForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(claimForm);
  const payload = {
    shipmentNo: form.get("shipmentNo"),
    storeName: form.get("storeName"),
    contactName: form.get("contactName"),
    eventType: form.get("eventType"),
    temperatureCelsius: Number(form.get("temperatureCelsius")),
    requestedAmount: Number(form.get("requestedAmount")),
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
    claimForm.elements.temperatureCelsius.value = "8.5";
    setMessage("赔付申请已创建。", "success");
    await loadClaims();
  } catch (error) {
    setMessage(error.message, "error");
  }
});

statusFilter.addEventListener("change", () => {
  state.filters.status = statusFilter.value;
  syncFiltersToURL();
  applyFiltersAndRender();
});

eventFilter.addEventListener("change", () => {
  state.filters.eventType = eventFilter.value;
  syncFiltersToURL();
  applyFiltersAndRender();
});

clearFiltersBtn.addEventListener("click", () => {
  state.filters.status = "";
  state.filters.eventType = "";
  statusFilter.value = "";
  eventFilter.value = "";
  syncFiltersToURL();
  state.selectedIds.clear();
  applyFiltersAndRender();
});

selectAllCheckbox.addEventListener("change", () => {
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

batchResolveBtn.addEventListener("click", () => {
  batchResolve();
});

batchStatus.addEventListener("change", () => {
  const isApproved = batchStatus.value === "approved";
  batchApprovedAmount.disabled = !isApproved;
  batchApprovedAmount.required = isApproved;
  if (!isApproved) {
    batchApprovedAmount.value = "";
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
  statusFilter.value = state.filters.status;
  eventFilter.value = state.filters.eventType;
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
    claimList.innerHTML = `<div class="empty">${escapeHTML(error.message)}</div>`;
  }
}

function updateBatchBar() {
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
    approvedAmount = Number(batchApprovedAmount.value);
    if (!Number.isFinite(approvedAmount) || approvedAmount <= 0) {
      setMessage("请填写有效的统一赔付金额。", "error");
      return;
    }
  }

  const items = Array.from(state.selectedIds)
    .map((id) => {
      const claim = state.allClaims.find((c) => String(c?.id ?? "") === id);
      if (!claim) return null;
      const claimStatus = String(claim.status ?? "pending").trim() || "pending";
      if (claimStatus !== "pending") return null;
      return {
        id,
        status,
        approvedAmount: isApproved ? approvedAmount : 0,
      };
    })
    .filter(Boolean);

  if (items.length === 0) {
    setMessage("所选申请中没有待处理状态的记录。", "error");
    return;
  }

  batchResolveBtn.disabled = true;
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
    batchHandlerNote.value = "";
    batchApprovedAmount.value = "";
    state.selectedIds.clear();
    await loadClaims();
  } catch (error) {
    setMessage(error.message, "error");
  } finally {
    batchResolveBtn.disabled = false;
  }
}

function renderClaims() {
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
    const requestedAmountRaw = claim?.requestedAmount;
    const requestedAmount = Number.isFinite(Number(requestedAmountRaw)) ? Number(requestedAmountRaw) : 0;
    const description = String(claim?.description ?? "").trim();
    const rawStatus = String(claim?.status ?? "pending").trim() || "pending";
    const status = Object.prototype.hasOwnProperty.call(statusLabels, rawStatus) ? rawStatus : "pending";
    const temperatureRaw = claim?.temperatureCelsius;
    const temperatureCelsius = Number.isFinite(Number(temperatureRaw)) ? Number(temperatureRaw) : 0;
    const approvedAmountRaw = claim?.approvedAmount;
    const approvedAmount = Number.isFinite(Number(approvedAmountRaw)) ? Number(approvedAmountRaw) : 0;
    const handlerNote = String(claim?.handlerNote ?? "").trim();
    const createdAt = String(claim?.createdAt ?? "");

    const checkbox = node.querySelector(".claim-checkbox");
    if (checkbox) {
      checkbox.dataset.claimId = claimId;
      checkbox.checked = state.selectedIds.has(claimId);
      checkbox.addEventListener("change", (e) => {
        if (e.target.checked) {
          state.selectedIds.add(claimId);
        } else {
          state.selectedIds.delete(claimId);
        }
        updateBatchBar();
      });
    }

    node.querySelector("h3").textContent = `${shipmentNo} · ${storeName}`;
    node.querySelector(".meta").textContent = `${eventLabels[eventType] || eventType} · ${contactName} · ${formatTime(createdAt)}`;
    node.querySelector(".amount-block strong").textContent = formatMoney(requestedAmount);
    node.querySelector(".description").textContent = description;

    const statusPill = node.querySelector(".status-pill");
    statusPill.textContent = statusLabels[status] || status;
    statusPill.classList.add(`status-${status}`);

    const details = node.querySelector(".details");
    details.append(
      detailItem("到货温度", `${temperatureCelsius.toFixed(1)} C`),
      detailItem("处理状态", statusLabels[status] || status),
      detailItem("赔付金额", formatMoney(approvedAmount)),
      detailItem("处理说明", handlerNote || "未处理")
    );

    const resolveForm = node.querySelector(".resolve-form");
    if (status !== "pending") {
      resolveForm.hidden = true;
    } else {
      resolveForm.addEventListener("submit", (event) => resolveClaim(event, claim.id));
      resolveForm.elements.status.addEventListener("change", () => syncApprovedAmount(resolveForm));
      syncApprovedAmount(resolveForm);
    }

    claimList.append(node);
  });
}

async function resolveClaim(event, id) {
  event.preventDefault();
  const form = event.currentTarget;
  const status = form.elements.status.value;
  const payload = {
    status,
    approvedAmount: status === "approved" ? Number(form.elements.approvedAmount.value) : 0,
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
  const approved = form.elements.status.value === "approved";
  form.elements.approvedAmount.disabled = !approved;
  form.elements.approvedAmount.required = approved;
  if (!approved) {
    form.elements.approvedAmount.value = "";
  }
}

function renderSummary() {
  const visibleClaims = state.claims;
  const safeClaimStatus = (claim) => {
    const s = String(claim?.status ?? "").trim();
    return s || "pending";
  };
  const safeEventType = (claim) => {
    const e = String(claim?.eventType ?? "").trim();
    return e || "temperature";
  };
  const safeApprovedAmount = (claim) => {
    const v = claim?.approvedAmount;
    if (v === null || v === undefined || v === "") return 0;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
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
    approvedAmount += safeApprovedAmount(claim);
    const req = claim?.requestedAmount;
    if (req !== null && req !== undefined && req !== "") {
      const rn = Number(req);
      requestedAmount += Number.isFinite(rn) ? rn : 0;
    }
  }

  const totalCount = visibleClaims.length;

  document.querySelector("#totalCount").textContent = String(totalCount);
  document.querySelector("#pendingCount").textContent = String(pending);
  document.querySelector("#approvedAmount").textContent = formatMoney(approvedAmount);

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

function setMessage(text, type) {
  formMessage.textContent = text;
  formMessage.className = `message ${type || ""}`.trim();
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
