// public/app.js
const chatEl = document.getElementById("chat");
const form = document.getElementById("form");
const input = document.getElementById("input");
const clearBtn = document.getElementById("clear");

// Helper: append a message div
function addMessage(role, text) {
  const div = document.createElement("div");
  div.className = `msg ${role}`;
  const stamp = document.createElement("span");
  stamp.className = "timestamp";
  stamp.textContent = new Date().toLocaleTimeString([], {hour: "2-digit", minute:"2-digit"});
  div.textContent = role === "assistant" ? "🤖 " + text : "🙋‍♂️ " + text;
  div.appendChild(stamp);
  chatEl.appendChild(div);
  chatEl.scrollTop = chatEl.scrollHeight;
  return div; // Return the created element for potential updates
}

// Helper: add typing indicator (only one at a time)
function showTyping() {
  const indicator = document.createElement("div");
  indicator.id = "typing-indicator";
  indicator.className = "typing-indicator";
  indicator.innerHTML = '<div class="dot"></div><div class="dot"></div><div class="dot"></div>';
  chatEl.appendChild(indicator);
  chatEl.scrollTop = chatEl.scrollHeight;
}

function hideTyping() {
  const el = document.getElementById("typing-indicator");
  if (el) el.remove();
}

// Helper: update existing assistant message
function updateAssistantMessage(messageEl, text) {
  if (messageEl && messageEl.classList.contains("assistant")) {
    messageEl.textContent = "🤖 " + text;
    const stamp = document.createElement("span");
    stamp.className = "timestamp";
    stamp.textContent = new Date().toLocaleTimeString([], {hour: "2-digit", minute:"2-digit"});
    messageEl.appendChild(stamp);
    chatEl.scrollTop = chatEl.scrollHeight;
  }
}

// Debounce user input to prevent rapid double‑sends
let submitting = false;
let currentAssistantMessage = null; // Track current assistant message

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (submitting) return;   // prevent double click
  const userMsg = input.value.trim();
  if (!userMsg) return;

  addMessage("user", userMsg);
  input.value = "";
  input.disabled = true;
  submitting = true;

  // Show animated typing dots
  showTyping();

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {"Content-Type":"application/json"},
      body: JSON.stringify({message: userMsg})
    });
    if (!response.ok) throw new Error(`Server ${response.status}`);

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let assistantMsg = "";

    // Process SSE stream
    while (true) {
      const {value, done} = await reader.read();
      if (value) {
        buffer += decoder.decode(value, {stream:true});
        let sepIdx;
        while ((sepIdx = buffer.indexOf("\n\n")) >= 0) {
          const raw = buffer.slice(0, sepIdx).trim();
          buffer = buffer.slice(sepIdx + 2);
          if (!raw) continue;
          if (raw.startsWith("event:")) {
            if (raw.includes("done")) {
              // Final event - hide typing and ensure message is complete
              hideTyping();
              if (!currentAssistantMessage && assistantMsg) {
                // Create final message if it wasn't created during streaming
                currentAssistantMessage = addMessage("assistant", assistantMsg);
              }
              break;
            }
          } else if (raw.startsWith("data:")) {
            const payload = JSON.parse(raw.slice(5));
            assistantMsg += payload.content;
            
            // Only create message on first content, then update existing one
            if (!currentAssistantMessage) {
              // First token - create the message
              currentAssistantMessage = addMessage("assistant", assistantMsg);
            } else {
              // Update existing message instead of creating new ones
              updateAssistantMessage(currentAssistantMessage, assistantMsg);
            }
          }
        }
      }
      if (done) break;
    }
  } catch (err) {
    console.error(err);
    hideTyping();
    if (!currentAssistantMessage) {
      currentAssistantMessage = addMessage("assistant", `❗️ Error: ${err.message}`);
    } else {
      updateAssistantMessage(currentAssistantMessage, `❗️ Error: ${err.message}`);
    }
  } finally {
    input.disabled = false;
    input.focus();
    submitting = false;
    hideTyping(); // safety net
    currentAssistantMessage = null; // Reset for next message
  }
});

clearBtn.addEventListener("click", () => {
  chatEl.innerHTML = "";
  currentAssistantMessage = null; // Reset assistant message tracker
});