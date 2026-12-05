const SUPABASE_URL = "https://cmvmrabjfnkcskvxthay.supabase.co";
const SUPABASE_KEY = "sb_publishable_o63L_fwHm_62iV7Ea2MvjA_kkzoDL1J";
const GEMINI_API_KEY = "AQ.Ab8RN6Io-jT0m-Dhw-QWQXGHUKtiVHXur7Y31luX0azXaef7xQ";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const DEFAULT_AVATAR = "data:image/svg+xml;utf8,<svg xmlns='http://w3.org' width='400' height='400'><rect width='400' height='400' fill='%23374151'/><text x='50%' y='52%' font-size='80' fill='%239ca3af' text-anchor='middle' dominant-baseline='middle'>🎓</text></svg>";

let currentUser = null;
let myProfile = null;
let candidateList = [];
let currentCandidateIndex = 0;
let activeChatPartner = null;
let chatInterval = null;

async function askGemini(promptText) {
  try {
    const endpoint = "https://generativelanguage.googleapis.com" + "/v1beta/models/gemini-2.5-flash:generateContent?key=" + GEMINI_API_KEY;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: promptText }] }] })
    });
    const data = await res.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim(0) || null;
  } catch (e) {
    return null;
  }
}

function showScreen(screenId) {
  document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
  document.getElementById(screenId).classList.add("active");
  document.getElementById("navSwipe").classList.toggle("active", screenId === "swipeScreen");
  document.getElementById("navMatches").classList.toggle("active", screenId === "matchesScreen" || screenId === "chatScreen");
  if (screenId !== "chatScreen" && chatInterval) clearInterval(chatInterval);
}

function showError(elId, msg) {
  const el = document.getElementById(elId);
  el.innerText = msg;
  el.style.display = "block";
}

async function handleAuth(isSignUp) {
  const email = document.getElementById("authEmail").value.trim();
  const password = document.getElementById("authPassword").value.trim();
  document.getElementById("authError").style.display = "none";

  if (!email || password.length < 6) {
    return showError("authError", "Enter a valid email and a password of at least 6 characters.");
  }

  const { data, error } = isSignUp
    ? await db.auth.signUp({ email, password })
    : await db.auth.signInWithPassword({ email, password });

  if (error) return showError("authError", error.message);
  currentUser = data.user;
  checkProfile();
}

async function checkProfile() {
  const { data } = await db.from("profiles").select("*").eq("id", currentUser.id).single();
  if (!data) {
    showScreen("profileScreen");
  } else {
    myProfile = data;
    document.getElementById("topNav").style.display = "flex";
    loadCandidates();
  }
}

function resizeImageToBase64(file) {
  return new Promise((resolve) => {
    if (!file) return resolve(DEFAULT_AVATAR);
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const maxW = 450;
        const scale = maxW / img.width;
        canvas.width = maxW;
        canvas.height = img.height * scale;
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.75));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

async function saveProfile() {
  const full_name = document.getElementById("profName").value.trim();
  const age = parseInt(document.getElementById("profAge").value);
  const gender = document.getElementById("profGender").value;
  const interested_in = document.getElementById("profInterest").value;
  const department = document.getElementById("profDept").value.trim();
  const level = document.getElementById("profLevel").value;
  const hostel_area = document.getElementById("profHostel").value;
  const bio = document.getElementById("profBio").value.trim();
  const photoFile = document.getElementById("profPhoto").files[0];

  if (!full_name || !department || isNaN(age) || age < 18) {
    return showError("profError", "Please enter your name, department, and confirm you are 18+.");
  }

  if (bio) {
    const check = await askGemini(`Reply ONLY with SAFE or UNSAFE. Is this dating profile bio safe and free of hate speech, scams, or explicit sexual content? Bio: "${bio}"`);
    if (check && check.toUpperCase().includes("UNSAFE")) {
      return showError("profError", "Please keep your bio respectful and appropriate for campus.");
    }
  }

  const photo_url = await resizeImageToBase64(photoFile);

  const { data, error } = await db.from("profiles").insert([{
    id: currentUser.id, full_name, age, gender, interested_in, department, level, hostel_area, bio, photo_url
  }]).select().single();

  if (error) return showError("profError", error.message);
  myProfile = data;
  document.getElementById("topNav").style.display = "flex";
  loadCandidates();
}

async function loadCandidates() {
  showScreen("swipeScreen");
  const { data: swipedRows } = await db.from("swipes").select("swiped_id").eq("swiper_id", currentUser.id);
  const swipedIds = (swipedRows || []).map(r => r.swiped_id);
  swipedIds.push(currentUser.id);

  let query = db.from("profiles").select("*");
  if (myProfile.interested_in !== "Everyone") {
    query = query.eq("gender", myProfile.interested_in);
  }

  const { data: allProfiles } = await query;
  candidateList = (allProfiles || []).filter(p => !swipedIds.includes(p.id));
  currentCandidateIndex = 0;
  renderCandidate();
}

function renderCandidate() {
  const container = document.getElementById("cardContainer");
  const controls = document.getElementById("swipeControls");

  if (currentCandidateIndex >= candidateList.length) {
    controls.style.display = "none";
    container.innerHTML = `
      <div class="empty-state">
        <h3>No more profiles right now!</h3>
        <p>Share your app link with more Auchi Poly students so new cards appear here.</p>
        <button class="primary-btn" style="margin-top:16px;" onclick="loadCandidates()">Refresh Deck</button>
      </div>`;
    return;
  }

  controls.style.display = "flex";
  const p = candidateList[currentCandidateIndex];
  container.innerHTML = `
    <div class="profile-card">
      <img src="${p.photo_url || DEFAULT_AVATAR}" class="profile-img" />
      <div class="profile-info">
        <div class="name-row"><h3>${p.full_name}</h3><span>${p.age}</span></div>
        <div class="dept">${p.level} • ${p.department}</div>
        <div class="hostel">📍 ${p.hostel_area}</div>
        <p class="bio">${p.bio || "Auchi Poly student"}</p>
      </div>
    </div>`;
}

async function submitSwipe(liked) {
  const target = candidateList[currentCandidateIndex];
  await db.from("swipes").insert([{ swiper_id: currentUser.id, swiped_id: target.id, liked }]);

  if (liked) {
    const { data: mutual } = await db.from("swipes")
      .select("*")
      .eq("swiper_id", target.id)
      .eq("swiped_id", currentUser.id)
      .eq("liked", true)
      .single();

    if (mutual) {
      alert(`🎉 IT'S A MATCH! You and ${target.full_name} liked each other! Go to Matches to chat.`);
    }
  }

  currentCandidateIndex++;
  renderCandidate();
}

async function loadMatches() {
  showScreen("matchesScreen");
  const listEl = document.getElementById("matchesList");
  listEl.innerHTML = "<p class='sub'>Loading matches...</p>";

  const { data: myLikes } = await db.from("swipes").select("swiped_id").eq("swiper_id", currentUser.id).eq("liked", true);
  const { data: likedMe } = await db.from("swipes").select("swiper_id").eq("swiped_id", currentUser.id).eq("liked", true);

  const myLikeIds = new Set((myLikes || []).map(x => x.swiped_id));
  const mutualIds = (likedMe || []).map(x => x.swiper_id).filter(id => myLikeIds.has(id));

  if (mutualIds.length === 0) {
    listEl.innerHTML = `<div class="empty-state">No matches yet. Keep swiping on Discover!</div>`;
    return;
  }

  const { data: matchedProfiles } = await db.from("profiles").select("*").in("id", mutualIds);
  listEl.innerHTML = "";
  matchedProfiles.forEach(partner => {
    const div = document.createElement("div");
    div.className = "match-item";
    div.innerHTML = `
      <img src="${partner.photo_url || DEFAULT_AVATAR}" class="match-avatar" />
      <div>
        <strong>${partner.full_name}, ${partner.age}</strong>
        <div style="font-size:12px; color:#9ca3af;">${partner.level} ${partner.department} • ${partner.hostel_area}</div>
      </div>`;
    div.onclick = () => openChat(partner);
    listEl.appendChild(div);
  });
}

async function openChat(partner) {
  activeChatPartner = partner;
  showScreen("chatScreen");
  document.getElementById("chatPartnerName").innerText = partner.full_name;
  const pill = document.getElementById("chatIcebreaker");
  pill.innerText = "✨ AI is writing a custom campus opener...";

  const prompt = `Write ONE short, friendly, flirty-but-respectful first message (under 20 words, no quotes) for a dating app at Auchi Polytechnic Nigeria. Sender: ${myProfile.full_name} (${myProfile.level} ${myProfile.department}, lives in ${myProfile.hostel_area}). Receiver: ${partner.full_name} (${partner.level} ${partner.department}, lives in ${partner.hostel_area}, bio: "${partner.bio || ""}").`;
  const aiLine = await askGemini(prompt);
  const finalStarter = aiLine || `Hey ${partner.full_name}! How are ${partner.department} lectures going around ${partner.hostel_area}?`;

  pill.innerText = `✨ AI Opener (tap to use): "${finalStarter}"`;
  pill.dataset.msg = finalStarter;
  fetchMessages();
  chatInterval = setInterval(fetchMessages, 3000);
}

function useIcebreaker() {
  document.getElementById("chatInput").value = document.getElementById("chatIcebreaker").dataset.msg || "";
}

async function fetchMessages() {
  if (!activeChatPartner) return;
