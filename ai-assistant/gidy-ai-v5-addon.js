/* GIDY AI FRONTEND V5 ADD-ON
   Load AFTER the existing script.js. Does not replace existing UI.
*/
(() => {
  "use strict";

  const API = "https://bold-smoke-695fgidy-ai-backend.gidynega.workers.dev";

  document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("chatForm");
    const input = document.getElementById("userInput");
    const send = document.getElementById("sendBtn");
    const status = document.getElementById("recordingStatus");
    const stopButton = document.getElementById("stopRecording");
    const voiceButton = document.getElementById("voiceButton");
    const speakToggle = document.getElementById("speakReplies");

    if (!form || !input) return;

    // Remove only the old submit handler. Keep all existing file-picker handlers.
    if (typeof sendMessage === "function") {
      form.removeEventListener("submit", sendMessage);
    }

    let sending = false;
    let recorder = null;
    let recordingChunks = [];
    let recordingStream = null;

    function currentFiles() {
      return Array.isArray(attachments) ? attachments : [];
    }

    function clearSelectedFiles() {
      if (Array.isArray(attachments)) attachments.length = 0;
      const preview = document.getElementById("attachmentPreview");
      if (preview) preview.innerHTML = "";
      ["imageInput", "pdfInput", "documentInput", "audioInput", "videoInput"]
        .forEach(id => {
          const el = document.getElementById(id);
          if (el) el.value = "";
        });
    }

    async function speak(text) {
      if (!speakToggle?.checked || !text) return;
      try {
        const response = await fetch(API + "/speak", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: String(text).slice(0, 5000) })
        });
        if (!response.ok) throw new Error("Speech service unavailable.");
        const audioBlob = await response.blob();
        const audioUrl = URL.createObjectURL(audioBlob);
        const audio = new Audio(audioUrl);
        audio.onended = () => URL.revokeObjectURL(audioUrl);
        await audio.play();
      } catch (error) {
        console.warn("Gidy AI speech:", error);
      }
    }

    async function sendCurrentMessage(event) {
      if (event) event.preventDefault();
      if (sending) return;

      const message = input.value.trim();
      const files = currentFiles().slice();
      if (!message && files.length === 0) return;

      sending = true;
      if (send) {
        send.disabled = true;
        send.textContent = "…";
      }

      if (typeof addMessage === "function") {
        addMessage("user", message || "Please analyze my attachments.");
      }

      input.value = "";
      try {
        if (typeof saveConversationToHistory === "function") {
          const sessions = typeof getStoredHistory === "function"
            ? getStoredHistory() : [];
          if (!sessions.some(item => item.id === conversationId)) {
            saveConversationToHistory(
              conversationId,
              (message || files[0]?.name || "New Chat").slice(0, 28)
            );
          }
        }

        const payload = new FormData();
        payload.append("message", message);
        payload.append("conversationId", conversationId);

        files.forEach(file => payload.append("files", file, file.name));

        const response = await fetch(API + "/chat", {
          method: "POST",
          body: payload
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.success) {
          throw new Error(data.error || `Server error ${response.status}`);
        }

        const answer = data.reply || data.response || "No response received.";
        if (typeof streamTextResponse === "function") {
          await streamTextResponse(answer);
        } else if (typeof addMessage === "function") {
          addMessage("assistant", answer);
        }

        if (data.attachments?.length && typeof saveConversationToHistory === "function") {
          saveConversationToHistory(conversationId, message.slice(0, 28) || data.attachments[0]);
        }
        clearSelectedFiles();
        await speak(answer);
      } catch (error) {
        if (typeof addMessage === "function") {
          addMessage("assistant", "⚠️ " + error.message);
        }
      } finally {
        sending = false;
        if (send) {
          send.disabled = false;
          send.textContent = "➤";
        }
      }
    }

    form.addEventListener("submit", sendCurrentMessage);

    // Intercept Enter before the old anonymous keydown handler.
    input.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        event.stopImmediatePropagation();
        sendCurrentMessage(event);
      }
    }, true);

    // Guest use is enabled. Email authentication remains optional.
    const authStatus = document.getElementById("authStatus");
    if (authStatus && !authStatus.textContent.includes("Signed in:")) {
      authStatus.textContent = "Guest mode — sign in to identify your account";
    }

    async function transcribeBlob(blob) {
      const data = new FormData();
      const extension = blob.type.includes("ogg") ? "ogg" : "webm";
      data.append("audio", blob, `gidy-recording.${extension}`);
      const response = await fetch(API + "/transcribe", {
        method: "POST",
        body: data
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Voice transcription failed.");
      }
      if (result.text) {
        input.value = (input.value ? input.value + " " : "") + result.text;
        input.focus();
      }
    }

    async function startRecording() {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error("Voice recording is not supported by this browser.");
      }
      recordingStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordingChunks = [];
      recorder = new MediaRecorder(recordingStream);
      recorder.ondataavailable = event => {
        if (event.data?.size) recordingChunks.push(event.data);
      };
      recorder.onstop = async () => {
        try {
          const blob = new Blob(recordingChunks, {
            type: recorder?.mimeType || "audio/webm"
          });
          if (blob.size) await transcribeBlob(blob);
        } catch (error) {
          if (typeof addMessage === "function") {
            addMessage("assistant", "⚠️ " + error.message);
          }
        } finally {
          recordingStream?.getTracks().forEach(track => track.stop());
          recordingStream = null;
          if (status) status.hidden = true;
          if (voiceButton) voiceButton.textContent = "🎤";
        }
      };
      recorder.start();
      if (status) status.hidden = false;
      if (voiceButton) voiceButton.textContent = "⏹";
    }

    function stopRecording() {
      if (recorder && recorder.state !== "inactive") recorder.stop();
    }

    voiceButton?.addEventListener("click", async () => {
      try {
        if (recorder && recorder.state === "recording") {
          stopRecording();
        } else {
          await startRecording();
        }
      } catch (error) {
        if (typeof addMessage === "function") {
          addMessage("assistant", "⚠️ " + error.message);
        }
      }
    });

    stopButton?.addEventListener("click", stopRecording);

    // Health check is informational only; it does not block guest use.
    fetch(API + "/health")
      .then(response => response.json())
      .then(data => {
        const title = document.querySelector(".top-title span");
        if (title && data.success) {
          title.innerHTML = '<i class="online-dot"></i> Gemini-powered learning companion';
        }
      })
      .catch(() => {});

    console.log("Gidy AI V5 frontend integration loaded.");
  });
})();
