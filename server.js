// ═══════════════════════════════════════════════════════════════
// server.js — This is the BRAIN of our app. It handles:
//   • Receiving requests from the browser
//   • Talking to the database (MongoDB)
//   • Sending responses back to the browser
// ═══════════════════════════════════════════════════════════════
const dns = require("dns");
dns.setServers(["1.1.1.1", "8.8.8.8"]);

// ──────────────────────────────────────────────
// SECTION 1: IMPORTS
// Think of these as "tools" we're bringing in.
// We installed them with npm install.
// ──────────────────────────────────────────────

// "express" is a framework that makes it easy to create a web server.
// Without it, we'd have to write hundreds of lines of raw Node.js code.
// It handles routing (what happens when someone visits /login, /signup, etc.)
const express = require("express");

// "mongoose" is a tool that lets us talk to MongoDB easily.
// Instead of writing raw database queries, we can use simple JavaScript.
// Example: User.findOne({ email: "a@b.com" }) instead of complex MongoDB commands.
const mongoose = require("mongoose");

// "bcryptjs" is a tool for hashing (scrambling) passwords.
// We NEVER store passwords as plain text like "hello123".
// Instead we store them as "$2a$10$xK9z..." which is unreadable.
// Even if a hacker steals the database, they can't see passwords.
const bcrypt = require("bcryptjs");

// "jsonwebtoken" (JWT) creates a special encoded token.
// Think of it like a movie ticket — it proves you bought a ticket (logged in).
// The server gives you this token when you login.
// You show it every time you want to access a protected page.
const jwt = require("jsonwebtoken");

// "cookie-parser" lets our server read cookies from the browser.
// Cookies are small pieces of data the browser stores and sends automatically.
// We store the JWT token inside a cookie.
const cookieParser = require("cookie-parser");

// "dotenv" loads variables from a file called ".env" into process.env
// This is where we keep secrets like database passwords and JWT secrets.
// We don't hardcode secrets in our code because:
//   1. If we share code on GitHub, everyone can see them.
//   2. Different environments (dev, production) need different values.
require("dotenv").config();
// After this line, we can use:
//   process.env.MONGODB_URI  → our MongoDB connection string
//   process.env.JWT_SECRET   → our secret key for JWT
//   process.env.PORT         → what port to run on


// ──────────────────────────────────────────────
// SECTION 2: CREATE THE SERVER
// ──────────────────────────────────────────────

// This creates our Express application.
// "app" is our server. We'll add routes and settings to it.
// Think of it as creating a blank restaurant — we'll add the menu next.
const app = express();


// ──────────────────────────────────────────────
// SECTION 3: MIDDLEWARE
// Middleware = functions that run BEFORE our route handlers.
// Every request passes through these first.
// Think of them as security guards at the restaurant door.
// ──────────────────────────────────────────────

// This middleware reads JSON data from incoming requests.
// When the frontend sends: { "email": "a@b.com", "password": "123" }
// This middleware parses it so we can access it as req.body.email, req.body.password
// Without this line, req.body would be undefined.
app.use(express.json());

// This middleware reads cookies from incoming requests.
// When browser sends a cookie named "token", this middleware parses it
// so we can access it as req.cookies.token
// Without this line, req.cookies would be undefined.
app.use(cookieParser());

// This middleware serves static files (HTML, CSS, JS) from the "public" folder.
// When someone visits http://localhost:3000, it automatically serves public/index.html
// When someone visits http://localhost:3000/dashboard.html, it serves public/dashboard.html
// Without this line, visiting the URL would show "Cannot GET /"
app.use(express.static("public"));


// ──────────────────────────────────────────────
// SECTION 4: DATABASE CONNECTION
// ──────────────────────────────────────────────

// mongoose.connect() opens a connection to our MongoDB database.
// process.env.MONGODB_URI is the connection string from our .env file.
// It looks like: mongodb+srv://user:pass@cluster.xxxxx.mongodb.net/authDB
mongoose
  .connect(process.env.MONGODB_URI)
  // .then() runs if the connection is SUCCESSFUL
  .then(() => console.log("✅ Connected to MongoDB"))
  // .catch() runs if the connection FAILS (wrong URI, network issue, etc.)
  .catch((err) => console.log("❌ MongoDB error:", err));


// ──────────────────────────────────────────────
// SECTION 5: USER SCHEMA & MODEL
// A Schema defines the STRUCTURE of our data.
// Think of it as a blueprint for what a "User" looks like.
// ──────────────────────────────────────────────

// Creating a new Schema — this defines the rules for user data
const userSchema = new mongoose.Schema({

  // The user's email address
  email: {
    type: String,       // Must be a string (text)
    required: true,     // Cannot be empty — signup will fail without it
    unique: true,       // No two users can have the same email
                        // MongoDB will reject duplicates automatically
    lowercase: true,    // "John@Gmail.COM" gets saved as "john@gmail.com"
                        // This prevents duplicate accounts with different casing
  },

  // The user's password (will be stored as a HASH, not plain text)
  password: {
    type: String,       // The hash is a string like "$2a$10$xK9z..."
    required: true,     // Cannot be empty
  },

  // When the user signed up
  createdAt: {
    type: Date,         // A date/time value
    default: Date.now,  // Automatically set to current date/time when user is created
                        // We don't need to manually set this
  },
});

// mongoose.model() creates a "model" from the schema.
// "User" → MongoDB will create a collection called "users" (lowercase + plural)
// We use this model to create, find, update, and delete users.
//
// Think of it this way:
//   Schema = the blueprint of a house
//   Model  = the construction company that builds houses using that blueprint
//
// Now we can do:
//   new User({...})           → create a new user
//   User.findOne({...})       → find one user
//   User.findById(id)         → find user by their ID
const User = mongoose.model("User", userSchema);


// ──────────────────────────────────────────────
// SECTION 6: ROUTES (API ENDPOINTS)
// These define WHAT HAPPENS when the frontend
// sends a request to a specific URL.
// ──────────────────────────────────────────────


// ┌─────────────────────────────────────────────┐
// │ ROUTE: POST /signup                         │
// │ PURPOSE: Create a new user account          │
// │ RECEIVES: { email, password } in body       │
// │ RETURNS: success message OR error           │
// └─────────────────────────────────────────────┘

// app.post() means this route only responds to POST requests (not GET).
// POST is used when the client is SENDING data to the server.
// "async" means this function can use "await" to wait for database operations.
app.post("/signup", async (req, res) => {
  // req = the incoming request (contains data from the browser)
  // res = the response object (we use it to send data back to the browser)

  // try/catch is for error handling.
  // If anything inside "try" fails, the code jumps to "catch".
  try {

    // STEP 1: Extract email and password from the request body.
    // The frontend sent: { "email": "a@b.com", "password": "hello123" }
    // This line uses "destructuring" to pull out those two values.
    // It's the same as:
    //   const email = req.body.email;
    //   const password = req.body.password;
    const { email, password } = req.body;

    // STEP 2: Check if a user with this email already exists in the database.
    // User.findOne() searches the "users" collection for ONE document
    // that matches { email: email }.
    // If found → returns the user object
    // If not found → returns null
    // "await" pauses the code here until the database responds.
    const existingUser = await User.findOne({ email });

    // If existingUser is NOT null, it means someone already signed up with this email.
    if (existingUser) {
      // res.status(400) sets the HTTP status code to 400 (Bad Request).
      // .json() sends a JSON response back to the frontend.
      // "return" stops the function here — we don't want to continue.
      return res.status(400).json({ error: "Email already registered" });
    }

    // STEP 3: Hash the password.
    // bcrypt.hash() takes the plain password and scrambles it.
    // First argument: the plain text password ("hello123")
    // Second argument: salt rounds (10) — how many times to scramble.
    //   Higher number = more secure but slower.
    //   10 is the standard recommendation.
    //
    // "hello123" → "$2a$10$xK9zLq3G5Nf8Yz2Ab1CdEeF..." (60 characters)
    //
    // This is ONE-WAY: you cannot convert the hash back to "hello123".
    // The only way to check is bcrypt.compare() which we use in /login.
    const hashedPassword = await bcrypt.hash(password, 10);

    // STEP 4: Create a new User instance using our model.
    // This creates a JavaScript object but does NOT save it to the database yet.
    // Notice we save hashedPassword, NOT the original password.
    const user = new User({ email, password: hashedPassword });
    // The above is shorthand for:
    // const user = new User({ email: email, password: hashedPassword });

    // STEP 5: Save the user to the database.
    // .save() inserts the document into the "users" collection in MongoDB.
    // "await" pauses until MongoDB confirms it's saved.
    // After this, the user exists in the database permanently.
    await user.save();

    // STEP 6: Send a success response.
    // Status 201 means "Created" — a new resource was created successfully.
    // The frontend will check response.ok (true for 200-299 status codes).
    res.status(201).json({ message: "User created successfully!" });

  } catch (err) {
    // If ANYTHING above fails (database error, network issue, etc.),
    // the code jumps here.
    // Status 500 means "Internal Server Error" — something went wrong on our end.
    res.status(500).json({ error: "Server error" });
  }
});


// ┌─────────────────────────────────────────────┐
// │ ROUTE: POST /login                          │
// │ PURPOSE: Verify user & give them a token    │
// │ RECEIVES: { email, password } in body       │
// │ RETURNS: JWT token as a cookie              │
// └─────────────────────────────────────────────┘

app.post("/login", async (req, res) => {
  try {

    // STEP 1: Extract email and password from the request body.
    const { email, password } = req.body;

    // STEP 2: Find the user in the database by their email.
    // If no user has this email, user will be null.
    const user = await User.findOne({ email });

    // STEP 3: If user is null, this email isn't registered.
    if (!user) {
      // 400 = Bad Request
      return res.status(400).json({ error: "User not found" });
    }

    // STEP 4: Compare the typed password with the stored hash.
    // bcrypt.compare() takes:
    //   1st arg: plain text password the user just typed ("hello123")
    //   2nd arg: the hashed password from the database ("$2a$10$xK9z...")
    //
    // It returns true if they match, false if they don't.
    // This is the ONLY way to check — you can't "unhash" the password.
    const isMatch = await bcrypt.compare(password, user.password);

    // STEP 5: If passwords don't match, reject the login.
    if (!isMatch) {
      return res.status(400).json({ error: "Wrong password" });
    }

    // STEP 6: If we reach here, the email exists AND the password matches.
    // Now we create a JWT token.
    //
    // jwt.sign() creates a token with:
    //   1st arg: PAYLOAD — data to store inside the token
    //            We store the user's MongoDB _id so we can identify them later.
    //            { userId: "507f1f77bcf86cd799439011" }
    //
    //   2nd arg: SECRET KEY — a string only our server knows.
    //            This is used to SIGN the token (like a wax seal on a letter).
    //            If anyone tries to modify the token, the signature won't match
    //            and we'll know it's been tampered with.
    //
    //   3rd arg: OPTIONS — we set expiresIn to "1h" (1 hour).
    //            After 1 hour, this token becomes invalid and user must login again.
    //
    // The resulting token looks like: "eyJhbGciOiJIUzI1NiIs..."
    const token = jwt.sign(
      { userId: user._id },        // payload: what's inside the token
      process.env.JWT_SECRET,       // secret: key to sign it
      { expiresIn: "1h" }          // options: expires in 1 hour
    );

    // STEP 7: Send the token to the browser as a COOKIE.
    //
    // res.cookie() sets a cookie on the browser:
    //   1st arg: name of the cookie ("token")
    //   2nd arg: value of the cookie (our JWT token string)
    //   3rd arg: options object:
    //
    //   httpOnly: true
    //     → This means JavaScript in the browser CANNOT access this cookie.
    //     → document.cookie will NOT show it.
    //     → This prevents XSS attacks where hackers inject JavaScript
    //       to steal your cookies.
    //     → Only the browser itself can send it with requests.
    //
    //   maxAge: 3600000
    //     → How long the cookie lives in MILLISECONDS.
    //     → 3600000 ms = 1000 * 60 * 60 = 1 hour (matches our JWT expiry).
    //     → After this time, the browser deletes the cookie automatically.
    res.cookie("token", token, {
      httpOnly: true,
      maxAge: 3600000,
    });

    // STEP 8: Send success response.
    // The cookie is attached to this response automatically.
    // The browser will store it and send it with ALL future requests to this server.
    res.json({ message: "Login successful!" });

  } catch (err) {
    res.status(500).json({ error: "Server error" });
  }
});


// ┌─────────────────────────────────────────────┐
// │ ROUTE: GET /dashboard                       │
// │ PURPOSE: Return user data (PROTECTED)       │
// │ RECEIVES: JWT token from cookie             │
// │ RETURNS: user data OR error                 │
// └─────────────────────────────────────────────┘

// app.get() means this route responds to GET requests.
// GET is used when the client wants to RETRIEVE data from the server.
app.get("/dashboard", async (req, res) => {
  try {

    // STEP 1: Get the token from the cookies.
    // Remember: the browser sends cookies automatically with every request.
    // cookieParser middleware already parsed them into req.cookies object.
    // req.cookies.token contains our JWT string (or undefined if not logged in).
    const token = req.cookies.token;

    // STEP 2: If there's no token, the user is NOT logged in.
    if (!token) {
      // 401 = Unauthorized (you need to login first)
      return res.status(401).json({ error: "Not logged in" });
    }

    // STEP 3: Verify the token.
    // jwt.verify() does two things:
    //   1. Checks if the token was signed with our JWT_SECRET
    //      (proves it came from our server, not a hacker)
    //   2. Checks if the token has expired
    //      (if more than 1 hour has passed)
    //
    // If valid: returns the payload we stored { userId: "507f1f..." }
    // If invalid/expired: THROWS an error (jumps to catch block)
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    // decoded = { userId: "507f1f77bcf86cd799439011", iat: 1699..., exp: 1699... }
    // iat = "issued at" (when token was created)
    // exp = "expires at" (when token expires)

    // STEP 4: Find the user in the database using the userId from the token.
    //
    // User.findById() searches for a document with this _id.
    //
    // .select("-password") means:
    //   "Give me ALL fields EXCEPT the password field."
    //   The minus sign (-) means EXCLUDE.
    //   We don't want to send the password hash to the frontend.
    //   Even though it's hashed, it's still sensitive data.
    const user = await User.findById(decoded.userId).select("-password");
    // user = { _id: "507f...", email: "a@b.com", createdAt: "2024-..." }
    // Notice: no password field!

    // STEP 5: Send the user data back.
    // The frontend will display this information on the dashboard.
    res.json({ message: "Welcome to dashboard!", user });
    // This sends: {
    //   message: "Welcome to dashboard!",
    //   user: { _id: "...", email: "a@b.com", createdAt: "..." }
    // }

  } catch (err) {
    // If jwt.verify() fails (invalid token or expired token),
    // the code jumps here.
    // 401 = Unauthorized
    res.status(401).json({ error: "Invalid token" });
  }
});


// ┌─────────────────────────────────────────────┐
// │ ROUTE: POST /logout                         │
// │ PURPOSE: Log the user out                   │
// │ RECEIVES: nothing                           │
// │ RETURNS: success message                    │
// └─────────────────────────────────────────────┘

// No "async" needed because we're not talking to the database.
app.post("/logout", (req, res) => {
  // res.clearCookie("token") tells the browser to DELETE the cookie named "token".
  // Without the token cookie, the user can no longer access /dashboard.
  // They'll have to login again to get a new token.
  res.clearCookie("token");

  // Send confirmation
  res.json({ message: "Logged out!" });
});


// ──────────────────────────────────────────────
// SECTION 7: START THE SERVER
// ──────────────────────────────────────────────

// Read the PORT from .env file, or use 3000 as default.
// process.env.PORT is a string, but Express handles the conversion.
// "|| 3000" means: if PORT is undefined (not set in .env), use 3000.
const PORT = process.env.PORT || 3000;

// app.listen() starts the server and makes it listen for incoming requests.
// It takes two arguments:
//   1st: The port number to listen on
//   2nd: A callback function that runs once the server starts successfully
//
// After this line, our server is LIVE and waiting for requests.
// Open http://localhost:3000 in your browser to see it.
app.listen(PORT, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
});