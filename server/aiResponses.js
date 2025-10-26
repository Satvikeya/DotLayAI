import { chromium } from "playwright";
import dotenv from "dotenv";
dotenv.config();

let browser;
let chatgptSession;
let geminiSession;
let perplexitySession;

export const initializeSessions = async () => {
  browser = await chromium.launch({
    headless: true, // For login visibility — change to true later
    args: ["--disable-blink-features=AutomationControlled"],
  });

  //The best way and the fastest do not change this
  const pages = await Promise.all([
    browser.newPage(), // ChatGPT
    browser.newPage(), // Gemini
    browser.newPage(), // Perplexity
  ]);

  chatgptSession = pages[0];
  geminiSession = pages[1];
  perplexitySession = pages[2];

  await Promise.all([
    chatgptSession.goto("https://chat.openai.com/"),
    geminiSession.goto("https://gemini.google.com/app"),
    perplexitySession.goto("https://www.perplexity.ai/"),
  ]);

  console.log("✅ All AI sessions initialized!");
};

export const getAllAIResponses = async (message) => {
  const results = await Promise.all([
    askChatGPT(message),
    askGemini(message),
    askPerplexity(message),
  ]);

  return {
    chatGPT: results[0],
    gemini: results[1],
    perplexity: results[2],
  };
};

/* -------------------------
   ChatGPT — Login fallback
--------------------------*/
async function askChatGPT(message) {
  try {
    console.log("🔍 Checking login for ChatGPT…");
    if (await chatgptSession.$("button:has-text('Continue with email')")) {
      console.log("🔑 Logging in to ChatGPT...");
      await loginChatGPT();
    }

    console.log("✍️ Typing message…");
    
    const inputSelector = "div[contenteditable='true']";

    await chatgptSession.type(inputSelector, message);
    await chatgptSession.keyboard.press("Enter");
    
    if(await chatgptSession.$("button:has-text('Send')")) {
      await chatgptSession.click("button:has-text('Send')");
    }

    console.log("📤 Sent message to chatgpt, waiting for response...");

    // Wait for response to start (adjust timeout as needed)
    await chatgptSession.waitForTimeout(5000);

    // Wait for the "Stop generating" button to disappear (response finished)
    try {
      await chatgptSession.waitForSelector('button[aria-label*="Stop"]', { timeout: 5000 });
      console.log("⏳ Waiting for response to finish...");
      await chatgptSession.waitForSelector('button[aria-label*="Stop"]', { 
        state: 'hidden',
        timeout: 15000 
      });
    } catch (e) {
      console.log("⚠️ No stop button detected, assuming response is complete");
    }

    // Get the LAST assistant message
    const response = await chatgptSession.evaluate(() => {
      // Find all assistant messages
      const assistantMessages = document.querySelectorAll('[data-message-author-role="assistant"]');
      
      if (assistantMessages.length === 0) {
        return null;
      }
      
      // Get the very last one
      const lastMessage = assistantMessages[assistantMessages.length - 1];
      return lastMessage.innerText.trim();
    });

    if (!response) {
      throw new Error("Could not find assistant response");
    }
    
    console.log("✅ ChatGPT responded:", response);
    return response;

  } catch (err) {
    console.error("❌ askChatGPT error:", err);
    return "ChatGPT unavailable (login failed or UI changed)";
  }
}

async function loginChatGPT() {
  try {
    await chatgptSession.fill("input[type='email']", process.env.CHATGPT_EMAIL);
    await chatgptSession.click("button[type='submit']");
    await chatgptSession.waitForSelector("input[type='password']", { timeout: 15000 });
    await chatgptSession.fill("input[type='password']", process.env.CHATGPT_PASSWORD);
    await chatgptSession.click("button[type='submit']");
    console.log("✅ ChatGPT login success");
  } catch (err) {
    console.log("❌ ChatGPT Login Failed");
  }
}

/* -------------------------
   Gemini — Login fallback
--------------------------*/
async function askGemini(message) {
  try {
    console.log("🔍 Checking login for Gemini…");
    if (await geminiSession.$("button:has-text('Continue with email')")) {
      console.log("🔑 Logging in to Gemini...");
      await loginGemini();
    }
    
    console.log("✍️ Typing message…to Gemini");
    
    // Count existing responses BEFORE sending
    const beforeCount = await geminiSession.evaluate(() => {
      const allResponses = document.querySelectorAll('[class*="response"], [class*="message"], .model-response');
      return allResponses.length;
    });
    
    console.log(`📊 Gemini responses before sending: ${beforeCount}`);
    
    await geminiSession.fill("div[contenteditable='true']", message);
    await geminiSession.keyboard.press("Enter");
    
    //fallback for the enter statement
    if(await geminiSession.$("button:has-text('Send')")) {
      await geminiSession.click("button:has-text('Send')");
    }

    console.log("📤 Sent message to Gemini, waiting for NEW response...");
    
    // Wait for a NEW response to appear
    try {
      await geminiSession.waitForFunction(
        (oldCount) => {
          const allResponses = document.querySelectorAll('[class*="response"], [class*="message"], .model-response');
          return allResponses.length > oldCount;
        },
        { timeout: 5000 },
        beforeCount
      );
      console.log("✅ New response detected");
    } catch (e) {
      console.log("⚠️ Could not detect new response, continuing anyway...");
    }
    
    // Wait for generation to finish
    try {
      await geminiSession.waitForSelector('button[aria-label*="Stop"]', { timeout: 2000 });
      console.log("⏳ Waiting for response to finish in Gemini...");
      
      await geminiSession.waitForSelector('button[aria-label*="Stop"]', { 
        state: 'hidden',
        timeout: 10000 
      });
      console.log("✅ Gemini response finished generating");
    } catch (e) {
      console.log("⚠️ No stop button detected");
    }

    // Extract the LAST response
    const gemres = await geminiSession.evaluate(() => {
      const responseSelectors = [
        '.model-response-text',
        '[data-test-id="model-response"]',
        '.response-container',
        '[class*="response"]',
        '[class*="message"]'
      ];

      for (const selector of responseSelectors) {
        const elements = document.querySelectorAll(selector);
        if (elements.length > 0) {
          // Get the LAST element (most recent)
          const lastElement = elements[elements.length - 1];
          const text = lastElement.innerText.trim();
          if (text.length > 10) {
            return text;
          }
        }
      }

      return null;
    });

    if (!gemres) {
      throw new Error("Could not extract Gemini response text");
    }

    console.log("✅ Gemini responded:", gemres);
    return gemres;

  } catch (err) {
    console.error("❌ Gemini error:", err);
    return "Gemini unavailable";
  }
}


async function loginGemini() {
  try {
    await geminiSession.fill("input[type='email']", process.env.GOOGLE_EMAIL);
    await geminiSession.click("#identifierNext");
    await geminiSession.waitForSelector("input[type='password']", { timeout: 15000 });
    await geminiSession.fill("input[type='password']", process.env.GOOGLE_PASSWORD);
    await geminiSession.click("#passwordNext");
    console.log("✅ Gemini login success");
  } catch (err) {
    console.log("❌ Gemini Login Failed");
  }
}

/* -------------------------
   Perplexity — no login needed ✅
--------------------------*/
async function askPerplexity(message) {
  try {
    console.log("✍️ Typing message to Perplexity...");
    
    const inputSelector = '#ask-input';
    
    // Click to focus the input
    await perplexitySession.click(inputSelector);
    
    // Clear any existing text
    await perplexitySession.fill(inputSelector, '');
    
    // Type the message
    await perplexitySession.type(inputSelector, message);
    
    // Press Enter to send
    await perplexitySession.keyboard.press("Enter");

    console.log("📤 Sent message, waiting for response...");

    // Wait for response to appear
    await perplexitySession.waitForTimeout(5000);

    // Wait for generation to finish
    try {
      await perplexitySession.waitForSelector('[data-testid="stop-generating-response-button"]', { timeout: 5000 });
      console.log("⏳ Waiting for response to finish...");
      await perplexitySession.waitForSelector('[data-testid="stop-generating-response-button"]', { 
        state: 'hidden',
        timeout: 10000 
      });
    } catch (e) {
      console.log("⚠️ No stop button detected");
    }

    // Get the LAST prose element (actual response text)
    const response = await perplexitySession.evaluate(() => {
      // Find all prose elements (these contain the actual AI responses)
      const proseElements = document.querySelectorAll('.prose.dark\\:prose-invert');
      
      if (proseElements.length === 0) {
        return null;
      }
      
      // Get the LAST one (most recent response)
      const lastResponse = proseElements[proseElements.length - 1];
      return lastResponse.innerText.trim();
    });

    if (!response) {
      throw new Error("Could not extract Perplexity response");
    }

    console.log("✅ Perplexity responded:", response);
    return response;

  } catch (err) {
    console.error("❌ Perplexity error:", err);
    return "Perplexity UI changed — retry later.";
  }
}

export const closeSessions = async () => {
  if (browser) await browser.close();
};
