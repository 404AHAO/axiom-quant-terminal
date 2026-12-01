(() => {
  "use strict";

  const config = window.AXIOM_AUTH_CONFIG || {};
  const isLocalHost = ["localhost", "127.0.0.1", "::1"].includes(
    window.location.hostname
  );
  const isConfigured = Boolean(
    config.url &&
      config.anonKey &&
      !String(config.url).includes("YOUR_PROJECT") &&
      !String(config.anonKey).includes("YOUR_PUBLISHABLE")
  );
  const demoAllowed =
    !isConfigured && config.allowLocalDemo !== false && isLocalHost;

  const dom = {
    gate: document.getElementById("authGate"),
    app: document.getElementById("app"),
    form: document.getElementById("authForm"),
    title: document.getElementById("authTitle"),
    email: document.getElementById("authEmail"),
    password: document.getElementById("authPassword"),
    passwordField: document.getElementById("authPasswordField"),
    confirm: document.getElementById("authConfirmPassword"),
    confirmField: document.getElementById("authConfirmField"),
    status: document.getElementById("authStatus"),
    submit: document.getElementById("authSubmit"),
    modeToggle: document.getElementById("authModeToggle"),
    forgot: document.getElementById("authForgotPassword"),
    localNote: document.getElementById("authLocalNote"),
    accountButton: document.getElementById("accountButton"),
    accountInitial: document.getElementById("accountInitial"),
    accountPopover: document.getElementById("accountPopover"),
    accountEmail: document.getElementById("accountEmail"),
    openAdminButton: document.getElementById("openAdminButton"),
    signOutButton: document.getElementById("signOutButton")
  };

  let client = null;
  let currentUser = null;
  let currentProfile = null;
  let authMode = "login";
  let readyResolved = false;
  let resolvingSession = false;
  let resolveReady;
  let resolveReveal;
  let revealResolved = false;

  const ready = new Promise((resolve) => {
    resolveReady = resolve;
  });
  const revealed = new Promise((resolve) => {
    resolveReveal = resolve;
    if (!dom.app?.classList.contains("is-auth-pending")) {
      revealResolved = true;
      resolve();
    }
  });
  const authChannel =
    "BroadcastChannel" in window
      ? new BroadcastChannel("axiom-auth-sync-v1")
      : null;

  document.documentElement.classList.add("auth-pending");

  function setStatus(message = "", tone = "") {
    if (!dom.status) return;
    dom.status.textContent = message;
    dom.status.className = `auth-status${tone ? ` ${tone}` : ""}`;
  }

  function setBusy(busy, label = "") {
    if (!dom.submit) return;
    dom.submit.disabled = busy;
    dom.submit.textContent = busy ? label || "处理中…" : modeSubmitLabel();
  }

  function modeSubmitLabel() {
    if (authMode === "register") return "创建账户";
    if (authMode === "forgot") return "发送重置邮件";
    if (authMode === "recovery") return "保存新密码";
    return "登录";
  }

  function setMode(mode) {
    authMode = mode;
    const isRegister = mode === "register";
    const isForgot = mode === "forgot";
    const isRecovery = mode === "recovery";

    dom.title.textContent = isRegister
      ? "创建 AXIOM 账户"
      : isForgot
        ? "找回密码"
        : isRecovery
          ? "设置新密码"
          : "登录 AXIOM";
    dom.passwordField.classList.toggle("hidden", isForgot);
    dom.confirmField.classList.toggle(
      "hidden",
      !isRegister && !isRecovery
    );
    dom.password.autocomplete = isRecovery ? "new-password" : "current-password";
    dom.password.required = !isForgot;
    dom.confirm.required = isRegister || isRecovery;
    dom.modeToggle.textContent = isRegister ? "返回登录" : "创建账号";
    dom.modeToggle.classList.toggle("hidden", isForgot || isRecovery);
    dom.forgot.classList.toggle("hidden", isRegister || isForgot || isRecovery);
    dom.submit.textContent = modeSubmitLabel();
    setStatus("");
  }

  function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  function humanizeAuthError(error) {
    const message = String(error?.message || error || "").toLowerCase();
    if (
      message.includes("failed to fetch") ||
      message.includes("network") ||
      message.includes("fetch")
    ) {
      return "无法连接登录服务，请检查网络后重试。";
    }
    if (message.includes("invalid login")) return "邮箱或密码不正确。";
    if (message.includes("already registered")) return "该邮箱已经注册。";
    if (message.includes("email not confirmed")) return "请先完成邮箱验证。";
    if (message.includes("rate limit")) return "操作过于频繁，请稍后重试。";
    if (message.includes("password")) return "密码不符合要求，请至少输入 8 位。";
    return "账户操作未完成，请稍后重试。";
  }

  async function loadProfile(user) {
    if (!client || !user) return null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const { data, error } = await client
        .from("profiles")
        .select("id,email,role,created_at,updated_at")
        .eq("id", user.id)
        .maybeSingle();
      if (!error && data) return data;
      if (error && !/row|results|permission|policy/i.test(error.message)) {
        throw error;
      }
      await new Promise((resolve) => window.setTimeout(resolve, 250));
    }
    return {
      id: user.id,
      email: user.email || "",
      role: "member"
    };
  }

  function updateAccountUI() {
    const email = currentUser?.email || currentProfile?.email || "";
    if (dom.accountInitial) {
      dom.accountInitial.textContent = (email[0] || "A").toUpperCase();
    }
    if (dom.accountEmail) dom.accountEmail.textContent = email || "未登录";
    if (dom.openAdminButton) {
      dom.openAdminButton.hidden = currentProfile?.role !== "admin";
    }
  }

  function closeAccountPopover() {
    if (!dom.accountPopover) return;
    dom.accountPopover.hidden = true;
    dom.accountButton?.setAttribute("aria-expanded", "false");
  }

  function toggleAccountPopover() {
    if (!dom.accountPopover) return;
    const nextOpen = dom.accountPopover.hidden;
    dom.accountPopover.hidden = !nextOpen;
    dom.accountButton?.setAttribute("aria-expanded", String(nextOpen));
  }

  function authContext() {
    return {
      user: currentUser,
      profile: currentProfile,
      client,
      isDemo: !isConfigured
    };
  }

  async function completeSession(user) {
    if (!user || resolvingSession) return;
    resolvingSession = true;
    setBusy(true, "正在载入账户…");
    try {
      currentUser = user;
      currentProfile = isConfigured
        ? await loadProfile(user)
        : {
            id: user.id,
            email: user.email || "",
            role: "admin",
            demo: true
          };
      updateAccountUI();
      setStatus("账户已验证，正在同步研究数据。", "success");
      if (!readyResolved) {
        readyResolved = true;
        resolveReady(authContext());
      }
    } catch (error) {
      currentUser = null;
      currentProfile = null;
      setStatus(humanizeAuthError(error), "error");
      setBusy(false);
    } finally {
      resolvingSession = false;
    }
  }

  function revealApp() {
    if (!dom.gate || revealResolved) return;
    revealResolved = true;
    dom.gate.hidden = true;
    dom.gate.setAttribute("aria-hidden", "true");
    dom.app?.classList.remove("is-auth-pending");
    dom.app?.setAttribute("aria-hidden", "false");
    document.documentElement.classList.remove("auth-pending");
    resolveReveal();
  }

  function showBootstrapError(message) {
    dom.gate.hidden = false;
    dom.gate.removeAttribute("aria-hidden");
    dom.app?.classList.add("is-auth-pending");
    dom.app?.setAttribute("aria-hidden", "true");
    document.documentElement.classList.add("auth-pending");
    setStatus(message || "账户数据载入失败，请检查网络后重试。", "error");
    setBusy(false);
  }

  function createDemoUser(email) {
    const normalized = email.trim().toLowerCase();
    let suffix = "";
    for (let index = 0; index < normalized.length; index += 1) {
      suffix += normalized.charCodeAt(index).toString(16);
    }
    return {
      id: `local-${suffix.slice(0, 48)}`,
      email: normalized
    };
  }

  async function handleDemoSubmit(email, password) {
    if (!validEmail(email)) {
      throw new Error("请输入有效的邮箱地址。");
    }
    if (password.length < 8) {
      throw new Error("密码至少需要 8 位。");
    }
    const user = createDemoUser(email);
    sessionStorage.setItem(
      "axiom.localDemoUser",
      JSON.stringify({ id: user.id, email: user.email })
    );
    await completeSession(user);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const email = dom.email.value.trim();
    const password = dom.password.value;
    const confirmPassword = dom.confirm.value;
    const submitLabel = modeSubmitLabel();
    setStatus("");

    if (authMode !== "forgot" && password.length < 8) {
      setStatus("密码至少需要 8 位。", "error");
      return;
    }
    if (
      (authMode === "register" || authMode === "recovery") &&
      password !== confirmPassword
    ) {
      setStatus("两次输入的密码不一致。", "error");
      return;
    }
    if (!validEmail(email)) {
      setStatus("请输入有效的邮箱地址。", "error");
      return;
    }

    setBusy(true, submitLabel === "登录" ? "正在登录…" : "处理中…");
    try {
      if (!isConfigured) {
        if (!demoAllowed) {
          throw new Error("当前站点尚未配置 Supabase 登录服务。");
        }
        await handleDemoSubmit(email, password);
        return;
      }

      if (authMode === "forgot") {
        const redirectTo = `${window.location.origin}${window.location.pathname}`;
        const { error } = await client.auth.resetPasswordForEmail(email, {
          redirectTo
        });
        if (error) throw error;
        setStatus("重置邮件已发送，请查收邮箱。", "success");
      } else if (authMode === "recovery") {
        const { data, error } = await client.auth.updateUser({ password });
        if (error) throw error;
        if (data.user) await completeSession(data.user);
        setStatus("新密码已保存。", "success");
      } else if (authMode === "register") {
        const { data, error } = await client.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}${window.location.pathname}`
          }
        });
        if (error) throw error;
        if (data.session && data.user) {
          await completeSession(data.user);
        } else {
          setStatus("验证邮件已发送，请完成验证后登录。", "success");
        }
      } else {
        const { data, error } = await client.auth.signInWithPassword({
          email,
          password
        });
        if (error) throw error;
        if (data.user) await completeSession(data.user);
      }
    } catch (error) {
      const fallback = String(error?.message || "");
      setStatus(
        fallback.startsWith("请输入") ||
          fallback.startsWith("密码") ||
          fallback.startsWith("两次") ||
          fallback.startsWith("当前站点")
          ? fallback
          : humanizeAuthError(error),
        "error"
      );
    } finally {
      if (currentUser === null) setBusy(false);
    }
  }

  async function signOut() {
    closeAccountPopover();
    window.dispatchEvent(new CustomEvent("axiom:before-signout"));
    if (isConfigured && client) {
      await client.auth.signOut({ scope: "local" }).catch(() => {});
    }
    sessionStorage.removeItem("axiom.localDemoUser");
    authChannel?.postMessage({ type: "signed-out" });
    window.location.reload();
  }

  function bindEvents() {
    dom.form?.addEventListener("submit", handleSubmit);
    dom.modeToggle?.addEventListener("click", () => {
      setMode(authMode === "register" ? "login" : "register");
    });
    dom.forgot?.addEventListener("click", () => setMode("forgot"));
    dom.accountButton?.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleAccountPopover();
    });
    dom.signOutButton?.addEventListener("click", signOut);
    dom.openAdminButton?.addEventListener("click", () => {
      closeAccountPopover();
      window.AxiomAdmin?.open();
    });
    document.addEventListener("click", (event) => {
      if (
        !dom.accountPopover?.hidden &&
        !dom.accountPopover.contains(event.target) &&
        !dom.accountButton?.contains(event.target)
      ) {
        closeAccountPopover();
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeAccountPopover();
    });
    authChannel?.addEventListener("message", (event) => {
      if (event.data?.type === "signed-out" && currentUser) {
        sessionStorage.removeItem("axiom.localDemoUser");
        window.location.reload();
      }
    });
  }

  async function initialize() {
    bindEvents();
    setMode("login");
    dom.localNote.hidden = !demoAllowed;

    if (demoAllowed) {
      const storedDemo = sessionStorage.getItem("axiom.localDemoUser");
      if (storedDemo) {
        try {
          const user = JSON.parse(storedDemo);
          if (user?.id && user?.email) await completeSession(user);
        } catch {
          sessionStorage.removeItem("axiom.localDemoUser");
        }
      }
      return;
    }

    if (!isConfigured) {
      dom.submit.disabled = true;
      setStatus("当前站点尚未配置 Supabase 登录服务。", "error");
      return;
    }

    client = window.supabase.createClient(config.url, config.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });

    const {
      data: { session }
    } = await client.auth.getSession();
    if (session?.user) {
      const { data, error } = await client.auth.getUser();
      if (!error && data.user) {
        await completeSession(data.user);
      } else {
        setStatus("无法在线校验登录状态，请检查网络后重新登录。", "error");
      }
    }

    client.auth.onAuthStateChange((event, nextSession) => {
      window.setTimeout(() => {
        if (event === "PASSWORD_RECOVERY") {
          dom.gate.hidden = false;
          setMode("recovery");
          if (nextSession?.user?.email) dom.email.value = nextSession.user.email;
          return;
        }
        if (event === "SIGNED_OUT" && currentUser) {
          window.location.reload();
          return;
        }
        if (event === "SIGNED_IN" && nextSession?.user && !currentUser) {
          completeSession(nextSession.user);
        }
      }, 0);
    });
  }

  window.AxiomAuth = {
    ready,
    revealed,
    get client() {
      return client;
    },
    get user() {
      return currentUser;
    },
    get profile() {
      return currentProfile;
    },
    get isConfigured() {
      return isConfigured;
    },
    get isDemo() {
      return !isConfigured;
    },
    storageKey(baseKey) {
      return currentUser
        ? `axiom.u.${currentUser.id}.${baseKey}`
        : `axiom.pending-auth.${baseKey}`;
    },
    revealApp,
    showBootstrapError,
    signOut
  };

  initialize().catch((error) => {
    showBootstrapError(humanizeAuthError(error));
  });
})();
