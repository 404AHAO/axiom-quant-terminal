(() => {
  "use strict";

  const dom = {
    dialog: document.getElementById("adminDialog"),
    close: document.getElementById("closeAdminDialog"),
    list: document.getElementById("adminUserList"),
    status: document.getElementById("adminStatus"),
    userCount: document.getElementById("adminUserCount"),
    roleCount: document.getElementById("adminRoleCount")
  };
  let busyUserId = "";

  function escapeHtml(value) {
    return String(value || "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function setStatus(message = "", tone = "") {
    dom.status.textContent = message;
    dom.status.className = `admin-status${tone ? ` ${tone}` : ""}`;
  }

  function formatDate(value) {
    if (!value) return "--";
    return new Intl.DateTimeFormat("zh-CN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date(value));
  }

  function renderAccounts(accounts) {
    const admins = accounts.filter((account) => account.role === "admin");
    dom.userCount.textContent = String(accounts.length);
    dom.roleCount.textContent = String(admins.length);
    if (!accounts.length) {
      dom.list.innerHTML = '<div class="admin-empty">暂无账户</div>';
      return;
    }

    dom.list.innerHTML = accounts
      .map((account) => {
        const isSelf = account.id === window.AxiomAuth.user?.id;
        const nextRole = account.role === "admin" ? "member" : "admin";
        const actionText = account.role === "admin" ? "设为成员" : "设为管理员";
        return `
          <article class="admin-user-row">
            <span class="admin-user-avatar">${escapeHtml(
              (account.email || "A")[0].toUpperCase()
            )}</span>
            <div class="admin-user-copy">
              <strong>${escapeHtml(account.email || "未设置邮箱")}</strong>
              <span>${formatDate(account.created_at)} 加入</span>
            </div>
            <span class="admin-role ${escapeHtml(account.role)}">
              ${account.role === "admin" ? "管理员" : "成员"}
            </span>
            <button
              type="button"
              data-admin-user-id="${escapeHtml(account.id)}"
              data-next-role="${nextRole}"
              ${isSelf || busyUserId === account.id ? "disabled" : ""}
            >
              ${busyUserId === account.id ? "处理中…" : actionText}
            </button>
          </article>
        `;
      })
      .join("");
  }

  async function loadAccounts() {
    if (window.AxiomAuth.profile?.role !== "admin") {
      throw new Error("当前账户没有后台管理权限。");
    }

    if (window.AxiomAuth.isDemo) {
      const user = window.AxiomAuth.user;
      renderAccounts([
        {
          id: user.id,
          email: user.email,
          role: "admin",
          created_at: new Date().toISOString()
        }
      ]);
      setStatus("本地演示模式不连接云端账户目录。", "success");
      return;
    }

    const { data, error } = await window.AxiomAuth.client
      .from("profiles")
      .select("id,email,role,created_at,updated_at")
      .order("created_at", { ascending: true });
    if (error) throw error;
    renderAccounts(data || []);
    setStatus("");
  }

  async function updateRole(userId, nextRole) {
    if (!userId || !["admin", "member"].includes(nextRole)) return;
    busyUserId = userId;
    setStatus("正在更新账户权限。");
    try {
      const { error } = await window.AxiomAuth.client.rpc("set_user_role", {
        target_user: userId,
        new_role: nextRole
      });
      if (error) throw error;
      busyUserId = "";
      await loadAccounts();
      setStatus("账户权限已更新。", "success");
    } catch (error) {
      busyUserId = "";
      setStatus(error.message || "权限更新失败，请稍后重试。", "error");
    }
  }

  async function open() {
    if (window.AxiomAuth.profile?.role !== "admin") return;
    dom.list.innerHTML = '<div class="admin-empty">正在载入账户</div>';
    setStatus("");
    if (!dom.dialog.open) dom.dialog.showModal();
    try {
      await loadAccounts();
    } catch (error) {
      dom.list.innerHTML = '<div class="admin-empty">账户目录加载失败</div>';
      setStatus(error.message || "账户目录加载失败。", "error");
    }
  }

  function close() {
    if (dom.dialog.open) dom.dialog.close();
  }

  dom.close?.addEventListener("click", close);
  dom.list?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-admin-user-id]");
    if (!button || button.disabled) return;
    updateRole(button.dataset.adminUserId, button.dataset.nextRole);
  });
  dom.dialog?.addEventListener("click", (event) => {
    if (event.target === dom.dialog) close();
  });

  window.AxiomAdmin = { open, close };
})();
