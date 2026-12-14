
const GOOGLE_CLIENT_ID = "256842256431-h4b0h12f6igg6kcjmp9udh2n1p3vicip.apps.googleusercontent.com";

const chatArea = document.getElementById("chat-area");
const chatForm = document.getElementById("chat-form");
const questionInput = document.getElementById("question-input");
const sendBtn = document.getElementById("send-btn");

const plusBtn = document.getElementById("plus-btn");
const attachMenu = document.getElementById("attach-menu");
const cameraOptionBtn = document.getElementById("camera-option-btn");
const galleryOptionBtn = document.getElementById("gallery-option-btn");
const cameraInput = document.getElementById("camera-input");
const galleryInput = document.getElementById("gallery-input");

const imagePreviewBar = document.getElementById("image-preview-bar");
const imagePreviewThumb = document.getElementById("image-preview-thumb");
const imagePreviewName = document.getElementById("image-preview-name");
const removeImageBtn = document.getElementById("remove-image-btn");

const webcamModal = document.getElementById("webcam-modal");
const webcamVideo = document.getElementById("webcam-video");
const webcamCanvas = document.getElementById("webcam-canvas");
const webcamStatus = document.getElementById("webcam-status");
const capturePhotoBtn = document.getElementById("capture-photo-btn");
const closeWebcamBtn = document.getElementById("close-webcam-btn");

const authModal = document.getElementById("auth-modal");
const gsiContainer = document.getElementById("gsi-button-container");
const authStatus = document.getElementById("auth-status");
const guestLoginBtn = document.getElementById("guest-login-btn");
const closeModalBtn = document.getElementById("close-modal-btn");

const userBadge = document.getElementById("user-badge");
const loginHeaderBtn = document.getElementById("login-header-btn");
const logoutBtn = document.getElementById("logout-btn");
const clearChatBtn = document.getElementById("clear-chat-btn");

const STORAGE_KEY = "fhmha_ai_user";
let currentUser = loadSavedUser();
let pendingPayload = null;
let selectedImage = null; 
let webcamStream = null;
let isBusy = false;
let chatHistory = [];

/* ===== سجل المحادثات (محفوظ على جهاز الطالب فقط) ===== */
const CHATS_KEY = "fhmha_ai_chats";
const MAX_CHATS = 30;
const MAX_MSGS = 60;
const historyList = document.getElementById("history-list");
const newChatBtn = document.getElementById("new-chat-btn");
const clearAllBtn = document.getElementById("clear-all-btn");
const menuBtn = document.getElementById("menu-btn");
const sideOverlay = document.getElementById("side-overlay");
const sidebar = document.getElementById("sidebar");
let chats = loadChats();
let current = null;

function loadChats() {
  try {
    const raw = localStorage.getItem(CHATS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function persistChats() {
  chats = chats.slice(0, MAX_CHATS);
  for (let i = 0; i < 6; i++) {
    try {
      localStorage.setItem(CHATS_KEY, JSON.stringify(chats));
      return;
    } catch {
      // التخزين ممتلئ: احذف أقدم محادثة وحاول مرة أخرى
      if (chats.length <= 1) break;
      chats.pop();
    }
  }
}

function makeThumb(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(null);
    img.onload = () => {
      const max = 160;
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * r);
      c.height = Math.round(img.height * r);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL("image/jpeg", 0.6));
    };
    img.src = dataUrl;
  });
}

function relTime(ts) {
  const d = Math.floor((Date.now() - ts) / 60000);
  if (d < 1) return "الآن";
  if (d < 60) return `منذ ${d} د`;
  const h = Math.floor(d / 60);
  if (h < 24) return `منذ ${h} س`;
  return `منذ ${Math.floor(h / 24)} يوم`;
}

function renderHistoryList() {
  if (!historyList) return;
  historyList.innerHTML = "";
  if (chats.length === 0) {
    const empty = document.createElement("div");
    empty.className = "hist-empty";
    empty.textContent = "لسه مفيش محادثات محفوظة";
    historyList.appendChild(empty);
    return;
  }
  chats.forEach((c) => {
    const item = document.createElement("div");
    item.className = "hist-item" + (current && current.id === c.id ? " active" : "");
    const title = document.createElement("button");
    title.type = "button";
    title.className = "hist-title";
    title.textContent = c.title;
    const time = document.createElement("small");
    time.textContent = relTime(c.ts);
    const del = document.createElement("button");
    del.type = "button";
    del.className = "hist-del";
    del.title = "حذف المحادثة";
    del.textContent = "×";
    title.addEventListener("click", () => {
      openChat(c.id);
      closeSidebar();
    });
    del.addEventListener("click", (e) => {
      e.stopPropagation();
      chats = chats.filter((x) => x.id !== c.id);
      persistChats();
      if (current && current.id === c.id) startNewChat();
      else renderHistoryList();
    });
    item.append(title, time, del);
    historyList.appendChild(item);
  });
}

function welcomeHtml(title) {
  chatArea.innerHTML = "";
  const card = document.createElement("div");
  card.className = "welcome-card";
  const h = document.createElement("h2");
  h.textContent = title;
  const p = document.createElement("p");
  p.append("اكتب سؤالك أو اضغط على ");
  const st = document.createElement("strong");
  st.textContent = "+";
  p.append(st, " لتصوير مسألة أو رفع صورة وحلها خطوة بخطوة.");
  card.append(h, p);
  chatArea.appendChild(card);
}

function startNewChat() {
  current = null;
  chatHistory = [];
  clearSelectedImage();
  welcomeHtml("fhmha-ai»محادثة جديدة في » 👋");
  addSuggestions();
  renderHistoryList();
}

function openChat(id) {
  const c = chats.find((x) => x.id === id);
  if (!c) return;
  current = c;
  chatHistory = c.messages.filter((m) => m.text).map((m) => ({ role: m.role, text: m.text }));
  chatArea.innerHTML = "";
  c.messages.forEach((m, i) => {
    const row = appendMessage(m.text, m.role === "user" ? "user" : "bot", m.thumb || null);
    if (m.role !== "user" && i === c.messages.length - 1) addAnswerActions(row);
  });
  chatArea.scrollTop = chatArea.scrollHeight;
  renderHistoryList();
}

function saveTurn(userText, userThumb, answer) {
  if (!current) {
    current = { id: "c" + Date.now(), title: userText.slice(0, 40) || "سؤال بصورة", ts: Date.now(), messages: [] };
    chats.unshift(current);
  }
  current.ts = Date.now();
  current.messages.push({ role: "user", text: userText, thumb: userThumb || undefined });
  current.messages.push({ role: "model", text: answer });
  current.messages = current.messages.slice(-MAX_MSGS);
  chats = [current, ...chats.filter((x) => x.id !== current.id)];
  persistChats();
  renderHistoryList();
}

/* القائمة الجانبية في الموبايل */
function openSidebar() { sidebar && sidebar.classList.add("open"); sideOverlay && sideOverlay.classList.remove("hidden"); }
function closeSidebar() { sidebar && sidebar.classList.remove("open"); sideOverlay && sideOverlay.classList.add("hidden"); }
menuBtn && menuBtn.addEventListener("click", openSidebar);
sideOverlay && sideOverlay.addEventListener("click", closeSidebar);
newChatBtn && newChatBtn.addEventListener("click", () => { startNewChat(); closeSidebar(); });
clearAllBtn && clearAllBtn.addEventListener("click", () => {
  if (!chats.length) return;
  if (!confirm("مسح كل المحادثات المحفوظة من هذا الجهاز؟")) return;
  chats = [];
  try { localStorage.removeItem(CHATS_KEY); } catch {}
  startNewChat();
});

function loadSavedUser() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveUser(user) {
  currentUser = user;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
  } catch {}
  renderAuthUI();
}

function clearUser() {
  currentUser = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}
  renderAuthUI();
}

function renderAuthUI() {
  if (currentUser?.name) {
    userBadge.textContent = currentUser.name;
    userBadge.classList.remove("hidden");
    logoutBtn.classList.remove("hidden");
    loginHeaderBtn.classList.add("hidden");
  } else {
    userBadge.textContent = "";
    userBadge.classList.add("hidden");
    logoutBtn.classList.add("hidden");
    loginHeaderBtn.classList.remove("hidden");
  }
}

function decodeJwtPayload(token) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("رمز الدخول غير صالح");
  const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
  const jsonPayload = decodeURIComponent(
    atob(base64)
      .split("")
      .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
      .join("")
  );
  return JSON.parse(jsonPayload);
}

function handleGoogleCredentialResponse(response) {
  try {
    if (!response?.credential) {
      throw new Error("لم يتم استلام بيانات الحساب من Google");
    }
    const payload = decodeJwtPayload(response.credential);
    saveUser({
      name: payload.name || payload.email || "مستخدم Google",
      email: payload.email || "",
      provider: "google"
    });
    completePendingPayload();
  } catch (err) {
    authStatus.textContent = `تعذر إتمام دخول Google (${err.message}). يمكنك استخدام المتابعة السريعة.`;
  }
}

function initGoogleSignIn() {
  const hasRealClientId =
    GOOGLE_CLIENT_ID &&
    !GOOGLE_CLIENT_ID.includes("ضع_باقي_المعرف_هنا") &&
    GOOGLE_CLIENT_ID.trim().endsWith(".apps.googleusercontent.com");

  if (!hasRealClientId) {
    gsiContainer.classList.add("hidden");
    authStatus.textContent = "لم يتم وضع GOOGLE_CLIENT_ID الكامل بعد؛ استخدم المتابعة السريعة أدناه.";
    return;
  }

  let attempts = 0;
  const timer = setInterval(() => {
    attempts += 1;
    if (window.google?.accounts?.id) {
      clearInterval(timer);
      try {
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID.trim(),
          callback: handleGoogleCredentialResponse,
          ux_mode: "popup"
        });
        window.google.accounts.id.renderButton(gsiContainer, {
          theme: "outline",
          size: "large",
          text: "signin_with",
          shape: "pill",
          width: 290
        });
        authStatus.textContent = "";
      } catch {
        authStatus.textContent = "تعذر تهيئة زر Google؛ يمكنك استخدام المتابعة السريعة.";
      }
    } else if (attempts >= 30) {
      clearInterval(timer);
      authStatus.textContent = "تعذر تحميل خدمة Google؛ يمكنك استخدام المتابعة السريعة.";
    }
  }, 200);
}

function openAuthModal(payload = null) {
  pendingPayload = payload;
  authModal.classList.remove("hidden");
}

function closeAuthModal() {
  authModal.classList.add("hidden");
  pendingPayload = null;
}

/* ضغط الصورة لتقليل الحجم وضمان سرعة الرفع وحلها بدقة */
function compressAndReadImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("تعذر قراءة الصورة"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("ملف الصورة غير صالح"));
      img.onload = () => {
        const maxDim = 1280;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);

        const mimeType = "image/jpeg";
        const dataUrl = canvas.toDataURL(mimeType, 0.85);
        const base64Data = dataUrl.split(",")[1];
        resolve({
          data: base64Data,
          mimeType,
          dataUrl,
          name: file.name || "صورة مسألة"
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function setSelectedImage(imgObj) {
  selectedImage = imgObj;
  imagePreviewThumb.src = imgObj.dataUrl;
  imagePreviewName.textContent = imgObj.name;
  imagePreviewBar.classList.remove("hidden");
}

function clearSelectedImage() {
  selectedImage = null;
  imagePreviewThumb.src = "";
  imagePreviewBar.classList.add("hidden");
  cameraInput.value = "";
  galleryInput.value = "";
}

async function handleFileChosen(file) {
  if (!file) return;
  try {
    const compressed = await compressAndReadImage(file);
    setSelectedImage(compressed);
    questionInput.focus();
  } catch (err) {
    alert(err.message || "حدث خطأ أثناء تجهيز الصورة");
  }
}

/* فتح قائمة زر + */
plusBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  const isHidden = attachMenu.classList.toggle("hidden");
  plusBtn.setAttribute("aria-expanded", String(!isHidden));
});

document.addEventListener("click", (e) => {
  if (!attachMenu.contains(e.target) && e.target !== plusBtn) {
    attachMenu.classList.add("hidden");
    plusBtn.setAttribute("aria-expanded", "false");
  }
});

/* اختيار صورة من الجهاز */
galleryOptionBtn.addEventListener("click", () => {
  attachMenu.classList.add("hidden");
  galleryInput.click();
});

galleryInput.addEventListener("change", (e) => {
  handleFileChosen(e.target.files?.[0]);
});

/* تصوير بالكاميرا (موبايل أو كاميرا ويب للكمبيوتر) */

  cameraOptionBtn.addEventListener("click", async () => {
  attachMenu.classList.add("hidden");
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (false) {
    cameraInput.click();
    return;
  }

  if (navigator.mediaDevices?.getUserMedia) {
    try {
      webcamStatus.textContent = "";
      webcamStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" }
      });
      webcamVideo.srcObject = webcamStream;
      webcamModal.classList.remove("hidden");
    } catch {
      cameraInput.click();
    }
  } else {
    cameraInput.click();
  }
});

cameraInput.addEventListener("change", (e) => {
  handleFileChosen(e.target.files?.[0]);
});

function stopWebcam() {
  if (webcamStream) {
    webcamStream.getTracks().forEach((t) => t.stop());
    webcamStream = null;
  }
  webcamVideo.srcObject = null;
  webcamModal.classList.add("hidden");
}

capturePhotoBtn.addEventListener("click", () => {
  if (!webcamVideo.videoWidth) return;
  webcamCanvas.width = webcamVideo.videoWidth;
  webcamCanvas.height = webcamVideo.videoHeight;
  const ctx = webcamCanvas.getContext("2d");
  ctx.drawImage(webcamVideo, 0, 0);

  const mimeType = "image/jpeg";
  const dataUrl = webcamCanvas.toDataURL(mimeType, 0.85);
  const base64Data = dataUrl.split(",")[1];
  setSelectedImage({
    data: base64Data,
    mimeType,
    dataUrl,
    name: "لقطة كاميرا"
  });
  stopWebcam();
  questionInput.focus();
});

closeWebcamBtn.addEventListener("click", stopWebcam);
removeImageBtn.addEventListener("click", clearSelectedImage);

/* تنسيق آمن للرد: خطوات مرقمة ونقاط وخط عريض (بدون innerHTML) */
function addInline(parent, text) {
  text.split(/(\*\*[^*]+\*\*|https?:\/\/[^\s)]+)/g).forEach((part) => {
    if (!part) return;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      const b = document.createElement("strong");
      b.textContent = part.slice(2, -2);
      parent.appendChild(b);
    } else if (/^https?:\/\//.test(part)) {
      const a = document.createElement("a");
      a.href = part;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = part;
      a.style.color = "#8ab4ff";
      a.style.wordBreak = "break-all";
      parent.appendChild(a);
    } else {
      parent.appendChild(document.createTextNode(part.replace(/\*\*/g, "")));
    }
  });
}

function renderRichText(container, text) {
  text.split("\n").forEach((line) => {
    const t = line.trim();
    if (!t) return;
    const m = t.match(/^(\d+)[.)\-]\s+(.*)$/) || t.match(/^[-*•]\s+(.*)$/);
    const el = document.createElement("div");
    if (m && m.length === 3) {
      el.className = "step";
      const n = document.createElement("span");
      n.className = "num";
      n.textContent = m[1];
      const body = document.createElement("span");
      addInline(body, m[2]);
      el.append(n, body);
    } else if (m) {
      el.className = "step";
      const n = document.createElement("span");
      n.className = "num dot";
      n.textContent = "•";
      const body = document.createElement("span");
      addInline(body, m[1]);
      el.append(n, body);
    } else {
      el.className = "line";
      addInline(el, t);
    }
    container.appendChild(el);
  });
}

function appendMessage(text, role, imageDataUrl = null) {
  const row = document.createElement("div");
  row.className = `msg-row ${role}`;

  if (role === "bot") {
    const av = document.createElement("div");
    av.className = "avatar";
    av.textContent = "ف";
    row.appendChild(av);
  }

  const bubble = document.createElement("div");
  bubble.className = "msg-bubble";

  if (imageDataUrl) {
    const imgEl = document.createElement("img");
    imgEl.src = imageDataUrl;
    imgEl.alt = "صورة مرفوعة";
    imgEl.className = "chat-sent-image";
    bubble.appendChild(imgEl);
  }

  if (text) {
    const textEl = document.createElement("div");
    textEl.className = "msg-text";
    if (role === "bot") renderRichText(textEl, text);
    else textEl.textContent = text;
    bubble.appendChild(textEl);
  }

  row.appendChild(bubble);
  chatArea.appendChild(row);
  chatArea.scrollTop = chatArea.scrollHeight;
  return row;
}

function appendTyping() {
  const row = document.createElement("div");
  row.className = "msg-row bot";
  const av = document.createElement("div");
  av.className = "avatar";
  av.textContent = "ف";
  const bubble = document.createElement("div");
  bubble.className = "msg-bubble";
  bubble.innerHTML = '<div class="typing"><i></i><i></i><i></i></div>';
  row.append(av, bubble);
  chatArea.appendChild(row);
  chatArea.scrollTop = chatArea.scrollHeight;
  return row;
}

/* أزرار تحت آخر إجابة: اختبار + شرح بطريقة تانية */
function addAnswerActions(row) {
  chatArea.querySelectorAll(".answer-actions").forEach((n) => n.remove());
  const bubble = row.querySelector(".msg-bubble");
  if (!bubble) return;
  const box = document.createElement("div");
  box.className = "answer-actions";
  const mk = (label, q) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "act-btn";
    b.textContent = label;
    b.addEventListener("click", () => {
      const payload = { question: q, imageObj: null };
      if (!currentUser) { openAuthModal(payload); return; }
      runQuestion(payload);
    });
    return b;
  };
  box.append(
    mk("📝 اعملي اختبار على الموضوع ده", "اعمل لي اختبارًا قصيرًا من 3 أسئلة على نفس الموضوع الذي شرحته، ثم اكتب الإجابات الصحيحة في النهاية."),
    mk("🔁 اشرحها بطريقة تانية", "اشرح لي نفس النقطة بطريقة مختلفة وأبسط مع مثال جديد.")
  );
  bubble.appendChild(box);
}

function waitOneSecond() {
  return new Promise((resolve) => setTimeout(resolve, 1000));
}

async function fetchAnswerFromServer(question, imageObj) {
  const res = await fetch("/api/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question,
      image: imageObj ? { data: imageObj.data, mimeType: imageObj.mimeType } : null,
      history: chatHistory
    })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `خطأ في الاتصال بالخادم (${res.status})`);
  }
  if (!data.answer) {
    throw new Error("لم يرجع الخادم نص الإجابة");
  }
 return String(data.answer).replace(/\${1,2}/g,"").replace(/\\\(|\\\)|\\\[|\\\]/g,"").replace(/\\int/g,"∫").replace(/\\cdot/g,"·").replace(/\\times/g,"×").replace(/\\div/g,"÷").replace(/\\pm/g,"±").replace(/\\implies|\\Rightarrow/g,"⇒").replace(/\\left|\\right/g,"").replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g,"($1)/($2)").replace(/\\sqrt\s*\{([^{}]*)\}/g,"√($1)").replace(/\\(sinh|cosh|tanh|sin|cos|tan|log|ln|exp|max|min|lim)/g,"$1").replace(/\\[a-zA-Z]+/g,"").replace(/\\/g,"").replace(/\*\*/g,"").replace(/^#{1,6}\s*/gm,"");
}

async function runQuestion({ question, imageObj }) {
  if (isBusy) return;
  isBusy = true;
  sendBtn.disabled = true;

  const displayText = question || "حل هذه الصورة من فضلك";
  appendMessage(displayText, "user", imageObj?.dataUrl || null);
  chatArea.querySelectorAll(".answer-actions").forEach((n) => n.remove());
  const thinkingRow = appendTyping();

  try {
    const [answer] = await Promise.all([
      fetchAnswerFromServer(question, imageObj),
      waitOneSecond()
    ]);
    thinkingRow.remove();
    const answerRow = appendMessage(answer, "bot");
    addAnswerActions(answerRow);
    chatHistory.push({ role: "user", text: displayText });
    chatHistory.push({ role: "model", text: answer });
    const thumb = imageObj ? await makeThumb(imageObj.dataUrl) : null;
    saveTurn(displayText, thumb, answer);
  } catch (err) {
    await waitOneSecond();
    thinkingRow.remove();
    appendMessage(
      `حدثت مشكلة أثناء جلب الإجابة: ${err.message}\n\nهل فهمت ولا أعيدها تاني؟`,
      "bot"
    );
  } finally {
    isBusy = false;
    sendBtn.disabled = false;
    questionInput.focus();
  }
}

function completePendingPayload() {
  const payload = pendingPayload;
  closeAuthModal();
  if (payload) {
    runQuestion(payload);
  }
}

chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (isBusy) return;

  const question = questionInput.value.trim();
  const imageObj = selectedImage;

  if (!question && !imageObj) return;

  questionInput.value = "";
  questionInput.style.height = "auto";
  clearSelectedImage();

  const payload = { question, imageObj };

  if (!currentUser) {
    openAuthModal(payload);
    return;
  }

  runQuestion(payload);
});

questionInput.addEventListener("input", () => {
  questionInput.style.height = "auto";
  questionInput.style.height = `${Math.min(questionInput.scrollHeight, 140)}px`;
});

questionInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    chatForm.requestSubmit();
  }
});

loginHeaderBtn.addEventListener("click", () => openAuthModal(null));

guestLoginBtn.addEventListener("click", () => {
  saveUser({
    name: "طالب ذكاء اصطناعي",
    email: "",
    provider: "guest"
  });
  completePendingPayload();
});

closeModalBtn.addEventListener("click", closeAuthModal);

logoutBtn.addEventListener("click", () => {
  clearUser();
});

clearChatBtn.addEventListener("click", startNewChat);

/* اقتراحات البداية */
const SUGGESTIONS = [
  ["الفرق بين % و / في C++", "اشرح لي الفرق بين باقي القسمة % والقسمة العادية في C++ بمثال"],
  ["تحديد تعامد المتجهات", "إزاي أحسب ضرب متجهين وأعرف إذا كانوا متعامدين؟"],
  ["إيه هو الـ API ببساطة؟", "اشرح لي فكرة الـ API ببساطة كأني في سنة أولى"]
];
function addSuggestions() {
  const card = chatArea.querySelector(".welcome-card");
  if (!card) return;
  const box = document.createElement("div");
  box.className = "suggestions";
  SUGGESTIONS.forEach(([label, q]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.textContent = label;
    b.addEventListener("click", () => {
      const payload = { question: q, imageObj: null };
      if (!currentUser) { openAuthModal(payload); return; }
      runQuestion(payload);
    });
    box.appendChild(b);
  });
  card.appendChild(box);
}

renderAuthUI();
initGoogleSignIn();
renderHistoryList();
if (chats.length) openChat(chats[0].id);
else startNewChat();
