import type { Update } from "https://deno.land/x/grammy_types@v3.22.1/mod.ts";

const BOT_TOKEN = Deno.env.get("TG_THIS_BOT_TOKEN");
const PHONE_API_KEY = Deno.env.get("PHONE_API_KEY")?.trim();
const PORT = Number(Deno.env.get("PORT") ?? 8000);

if (!BOT_TOKEN) {
  console.error("Missing TG_THIS_BOT_TOKEN environment variable.");
}

if (!PHONE_API_KEY) {
  console.error("Missing PHONE_API_KEY environment variable.");
}

Deno.serve({ port: PORT }, async (request: Request): Promise<Response> => {
  if (request.method === "GET") {
    return new Response("Bot is running.", { status: 200 });
  }

  if (request.method !== "POST") {
    return new Response(null, { status: 404 });
  }

  let update: Update | undefined;
  try {
    update = await request.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const message = update?.message;
  if (!message?.text) {
    return new Response("OK", { status: 200 });
  }

  const chatId = message.chat.id;
  const text = message.text.trim();

  if (text === "/start" || text === "/help") {
    return sendTgMessage(
      chatId,
      "Send any Indian mobile number (e.g. 9876543210 or +919876543210) to look up its carrier, location, and line details.",
    );
  }

  if (!PHONE_API_KEY) {
    return sendTgMessage(
      chatId,
      "Bot is not configured yet. Admin needs to set PHONE_API_KEY.",
    );
  }

  const cleaned = text.replace(/[\s\-()]/g, "");
  if (!/^\+?\d{10,15}$/.test(cleaned)) {
    return sendTgMessage(
      chatId,
      "Please send a valid mobile number (e.g. 9876543210 or +919876543210).",
    );
  }

  // Default 10-digit numbers to India (+91)
  const e164 = cleaned.startsWith("+")
    ? cleaned
    : cleaned.length === 10
    ? `+91${cleaned}`
    : `+${cleaned}`;

  await sendTypingIndicator(chatId);

  try {
    const url =
      `https://phonevalidation.abstractapi.com/v1/?api_key=${encodeURIComponent(PHONE_API_KEY)}&phone=${encodeURIComponent(e164)}`;
    const res = await fetch(url);

    if (!res.ok) {
      const errText = await res.text();
      console.error("API error:", res.status, errText);
      if (res.status === 401 || res.status === 403) {
        return sendTgMessage(chatId, "Invalid PHONE_API_KEY. Admin needs to check Railway Variables.");
      }
      if (res.status === 429) {
        return sendTgMessage(chatId, "Rate limit reached. Please try again later.");
      }
      return sendTgMessage(chatId, "Could not fetch details right now. Please try again later.");
    }

    const data = await res.json();
    if (!data?.valid) {
      return sendTgMessage(chatId, "This phone number appears to be invalid or inactive.");
    }

    const lines = [
      `Number: ${data.format?.international || e164}`,
      `Country: ${data.country?.name || "N/A"}`,
      `Location: ${data.location || "N/A"}`,
      `Carrier: ${data.carrier || "N/A"}`,
      `Type: ${data.type || "N/A"}`,
      `Valid: ${data.valid ? "Yes" : "No"}`,
    ];

    return sendTgMessage(chatId, lines.join("\n"));
  } catch (error) {
    console.error("Lookup failed:", error);
    return sendTgMessage(chatId, "Could not fetch details right now. Please try again later.");
  }
});

function sendTgMessage(chatId: number, text: string): Response {
  return new Response(
    JSON.stringify({
      method: "sendMessage",
      chat_id: chatId,
      text,
    }),
    {
      headers: { "Content-Type": "application/json" },
    },
  );
}

async function sendTypingIndicator(chatId: number): Promise<void> {
  if (!BOT_TOKEN) return;
  await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendChatAction`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, action: "typing" }),
  }).catch(() => {});
}
