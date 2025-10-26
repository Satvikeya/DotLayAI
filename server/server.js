import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import connectDB from "./config/db.js";
import User from "./models/user.js";
import {
  initializeSessions,
  getAllAIResponses,
  closeSessions,
} from "./aiResponses.js";

dotenv.config();
connectDB();

const app = express();
app.use(cors());
app.use(express.json());

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(express.static(path.join(__dirname, "../client/dist")));

// Register API endpoint

app.post("/register", async (req, res) => {
  let { username, password } = req.body;
  username = username.trim().toLowerCase();

  //console.log("Received registration data:", { username, password });

  try {
    const userExists = await User.findOne({ username });
    if (userExists) {
      //console.log("Username already taken:", username);
      return res.status(400).json({ message: "Username already exists." });
    }
    //console.log("Username available:", username);
    const newUser = new User({ username, password });
    await newUser.save();
    //console.log("User registered successfully:", username);
    return res.status(201).json({ message: "Registration successful!" });
  } catch (err) {
    //console.error("Error registering user:", err);
    res.status(500).json({ message: "Server error" });
  }
});

// Login API endpoint

app.post("/login", async (req, res) => {
  let { username, password } = req.body;
  username = username.trim().toLowerCase();
  //console.log("Received login data:", { username, password });

  const checkuser = await User.findOne({ username });

  if (!checkuser) {
    //console.log("Username not found:", username);
    return res.status(400).json({ message: "Invalid username or password." });
  }

  if (checkuser.password !== password) {
    //console.log("Incorrect password.", username);
    return res.status(400).json({ message: "Invalid username or password." });
  }

  //console.log("Login successful for user:", username);
  return res.status(200).json({ message: "Login successful!" });
});

// Chat endpoint - get responses from all 3 AI models
app.post("/home", async (req, res) => {
  try {
    let { message } = req.body;

    if (!message || message.trim() === "") {
      return res.status(400).json({ message: "Message cannot be empty" });
    }

    //console.log(" Received message:", message);
    //console.log("Fetching responses from all AI models...");

    // Get responses from all 3 AI models in parallel
    const responses = await getAllAIResponses(message);
    console.log("--------------------------------------------");
    console.log("All responses received:-", responses);
    
    return res.status(200).json({
      success: true,
      data: responses,
    });
  } catch (err) {
    console.error(" Chat error:", err);
    res.status(500).json({
      success: false,
      message: "Error processing request",
      error: err.message,
    });
  }
});

// Health check endpoint
app.get("/health", (req, res) => {
  res.status(200).json({ status: "Server is running" });
});

app.get("/home", (req, res) => {
  res.redirect("/");
});
app.get("/register", (req, res) => {
  res.redirect("/");
});

const PORT = process.env.PORT || 5000;
const server = app.listen(PORT, async () => {
  //console.log(`✅ Server running on http://localhost:${PORT}`);

  try {
    //console.log(".............Initializing AI sessions...");
    await initializeSessions();
    //console.log("✅ All AI sessions are ready!");
  } catch (err) {
    console.error("❌ Failed to initialize AI sessions:", err);
  }
});

// Graceful shutdown
process.on("SIGINT", async () => {
  //console.log("\n Shutting down gracefully...");
  await closeSessions();
  server.close(() => {
    //console.log(" Server closed");
    process.exit(0);
  });
});