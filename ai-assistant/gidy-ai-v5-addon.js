
/* =========================================================
   GIDY AI — FRONTEND INTEGRATION V5.1
   Guest chat • Optional Supabase session • File uploads
   Provider-neutral interface • Friendly error messages
   ========================================================= */

(() => {
  "use strict";

  const API = "https://bold-smoke-695fgidy-ai-backend.gidynega.workers.dev";

  document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("chatForm");
    const input = document.getElementById("userInput");
    const sendButton = document.getElementById("sendBtn");
    const speakToggle = document.getElementById("speakReplies");
    const voiceButton = document.getElementById("voiceButton");
    const stopButton = document.getElementById("stopRecording");
    const recordingStatus = document.getElementById("recordingStatus");
    const attachmentPreview = document.getElementById("attachmentPreview");

    if (!form || !input) return;

    // Remove the original submit listener, which blocks guests.
    if (typeof sendMessage === "function") {
      form.removeEventListener("submit", sendMessage);
    }

    let sending = false;
    let recorder = null;
    let recordingStream = null;
    let recordingChunks = [];

    const friendlyError = () =>
      "I couldn't complete that request just now. Please try again in a moment. Your message is still here.";

    function selectedFiles() {
      return Array.isArray(attachments) ? attachments.slice() : [];
    }

    function clearFiles() {
      if (Array.isArray(attachments)) attachments.length = 0;

      if (attachmentPreview) {
        attachmentPreview.replaceChildren();
      }

      [
        "imageInput",
        "pdfInput",
        "documentInput",
        "audioInput",
        "videoInput"
      ].forEach(id => {
        const picker = document.getElementById(id);
        if (picker) picker.value = "";
      });
    }

    async function getAccessToken() {
      try {
        if (
          typeof supabaseClient === "undefined" ||
          !supabaseClient
        ) {
          return null;
        }

        const { data, error } =
          await supabaseClient.auth.getSession();

        if (error) {
          console.warn("Account session unavailable.");
          return null;
        }

        return data?.session?.access_token || null;

      } catch (error) {
        console.warn("Could not read account session.");
        return null;
      }
    }

    async function requestHeaders() {
      const headers = {};
      const token = await getAccessToken();

      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      return headers;
    }

    function showFriendlyFailure() {
      if (typeof addMessage === "function") {
        addMessage(
          "assistant",
          "⚠️ " + friendlyError()
        );
      }
    }

    // TEXT-TO-SPEECH
    async function speakReply(text) {
      if (!speakToggle?.checked || !text) return;

      try {
        const headers = await requestHeaders();

        headers["Content-Type"] = "application/json";

        const response = await fetch(API + "/speak", {
          method: "POST",
          headers,
          body: JSON.stringify({
            text: String(text).slice(0, 4500)
          })
        });

        if (!response.ok) {
          throw new Error("Speech unavailable");
        }

        const audioBlob = await response.blob();
        const audioUrl = URL.createObjectURL(audioBlob);
        const audio = new Audio(audioUrl);

        audio.onended = () => URL.revokeObjectURL(audioUrl);
        audio.onerror = () => URL.revokeObjectURL(audioUrl);

        await audio.play();

      } catch (error) {
        console.warn("Speech playback unavailable.");
      }
    }

    // SEND MESSAGE AND REAL FILE ATTACHMENTS
    async function sendCurrentMessage(event) {
      if (event) event.preventDefault();

      if (sending) return;

      const messageText = input.value.trim();
      const files = selectedFiles();

      if (!messageText && files.length === 0) return;

      // Maximum 8 files.
      if (files.length > 8) {
        addMessage?.(
          "assistant",
          "Please attach no more than 8 files in one message."
        );
        return;
      }

      // Maximum 10 MB per file and 20 MB combined.
      const totalBytes = files.reduce(
        (sum, file) => sum + (file?.size || 0),
        0
      );

      if (
        files.some(file => file.size > 10 * 1024 * 1024) ||
        totalBytes > 20 * 1024 * 1024
      ) {
        addMessage?.(
          "assistant",
          "Each file must be 10 MB or smaller, and all files together must be 20 MB or smaller."
        );
        return;
      }

      sending = true;

      if (sendButton) {
        sendButton.disabled = true;
        sendButton.textContent = "…";
      }

      addMessage?.(
        "user",
        messageText || "Please analyze the attached file(s)."
      );

      input.value = "";

      try {
        // Save conversation title in existing local history.
        if (
          typeof saveConversationToHistory === "function" &&
          typeof getStoredHistory === "function"
        ) {
          const history = getStoredHistory();

          if (!history.some(item => item.id === conversationId)) {
            const title = (
              messageText ||
              files[0]?.name ||
              "New conversation"
            ).slice(0, 42);

            saveConversationToHistory(conversationId, title);
          }
        }

        // Send actual file contents, not only file names.
        const payload = new FormData();

        payload.append("message", messageText);
        payload.append("conversationId", conversationId);

        files.forEach(file => {
          payload.append("files", file, file.name);
        });

        const headers = await requestHeaders();

        const response = await fetch(API + "/chat", {
          method: "POST",
          headers,
          body: payload
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.success === false) {
          console.error(
            "Gidy AI request failed:",
            response.status,
            result.error || "No server detail"
          );

          throw new Error("Request failed");
        }

        const answer = result.reply || result.response;

        if (!answer || typeof answer !== "string") {
          throw new Error("Empty response");
        }

        if (typeof streamTextResponse === "function") {
          await streamTextResponse(answer);
        } else {
          addMessage?.("assistant", answer);
        }

        clearFiles();

        await speakReply(answer);

      } catch (error) {
        console.error(
          "Gidy AI request could not be completed:",
          error
        );

        showFriendlyFailure();

      } finally {
        sending = false;

        if (sendButton) {
          sendButton.disabled = false;
          sendButton.textContent = "➤";
        }
      }
    }

    form.addEventListener("submit", sendCurrentMessage);

    // Prevent Enter from triggering two messages.
    input.addEventListener(
      "keydown",
      event => {
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          event.stopImmediatePropagation();
          sendCurrentMessage(event);
        }
      },
      true
    );

    // Keep the interface branded as Gidy AI.
    const statusLine = document.querySelector(".top-title span");

    if (statusLine) {
      statusLine.innerHTML =
        '<i class="online-dot"></i> Ready to help you learn';
    }

    const accountStatus = document.getElementById("authStatus");

    if (
      accountStatus &&
      !accountStatus.textContent.includes("Signed in:")
    ) {
      accountStatus.textContent =
        "Guest mode — sign in optionally to use your account";
    }

    // AUDIO TRANSCRIPTION
    async function transcribeRecording(blob) {
      const data = new FormData();

      const ext = blob.type.includes("ogg") ? "ogg" : "webm";

      data.append(
        "audio",
        blob,
        `gidy-recording.${ext}`
      );

      const headers = await requestHeaders();

      const response = await fetch(API + "/transcribe", {
        method: "POST",
        headers,
        body: data
      });

      const result = await response.json().catch(() => ({}));

      if (
        !response.ok ||
        !result.success ||
        !result.text
      ) {
        throw new Error("Transcription unavailable");
      }

      input.value =
        (input.value ? input.value + " " : "") +
        result.text;

      input.focus();
    }

    // START VOICE RECORDING
    async function startRecording() {
      if (
        !navigator.mediaDevices?.getUserMedia ||
        !window.MediaRecorder
      ) {
        throw new Error(
          "Voice recording is not supported in this browser."
        );
      }

      recordingStream =
        await navigator.mediaDevices.getUserMedia({
          audio: true
        });

      recordingChunks = [];

      recorder = new MediaRecorder(recordingStream);

      recorder.ondataavailable = event => {
        if (event.data?.size) {
          recordingChunks.push(event.data);
        }
      };

      recorder.onstop = async () => {
        try {
          const blob = new Blob(recordingChunks, {
            type: recorder?.mimeType || "audio/webm"
          });

          if (blob.size) {
            await transcribeRecording(blob);
          }

        } catch (error) {
          addMessage?.(
            "assistant",
            "⚠️ Voice transcription is temporarily unavailable. You can type your message instead."
          );

        } finally {
          recordingStream?.getTracks().forEach(track => {
            track.stop();
          });

          recordingStream = null;

          if (recordingStatus) {
            recordingStatus.hidden = true;
          }

          if (voiceButton) {
            voiceButton.textContent = "🎤";
          }
        }
      };

      recorder.start();

      if (recordingStatus) {
        recordingStatus.hidden = false;
      }

      if (voiceButton) {
        voiceButton.textContent = "⏹";
      }
    }

    // STOP VOICE RECORDING
    function stopRecording() {
      if (
        recorder &&
        recorder.state !== "inactive"
      ) {
        recorder.stop();
      }
    }

    voiceButton?.addEventListener(
      "click",
      async () => {
        try {
          if (recorder?.state === "recording") {
            stopRecording();
          } else {
            await startRecording();
          }

        } catch (error) {
          addMessage?.(
            "assistant",
            "⚠️ Microphone access is unavailable. Check your browser permission and try again."
          );
        }
      }
    );

    stopButton?.addEventListener(
      "click",
      stopRecording
    );

    console.log(
      "Gidy AI V5.1 frontend integration loaded."
    );
  });
})();
