require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { GoogleGenerativeAI } = require("@google/generative-ai");
const OpenAI = require('openai');
const User = require('./models/User');
const Email = require('./models/Email');
const authMiddleware = require('./middleware/auth');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

mongoose.connect(process.env.MONGODB_URI)
  .then(() => console.log('Connected to MongoDB'))
  .catch(err => console.error('MongoDB connection error:', err));

// AI clients
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const geminiModel = genAI.getGenerativeModel({
  model: "gemini-flash-latest",
  generationConfig: { maxOutputTokens: 1000, temperature: 0.7 }
});
const openai = new OpenAI({ apiKey: process.env.GPT_API_KEY });

// ── Helpers ──────────────────────────────────────────────────────────────────

function buildPrompt(tone, context, recipientName, details, wordTarget) {
  return `Write a ${tone.toLowerCase()}, high-converting ${context.toLowerCase()} email to ${recipientName}.

Details to include:
${details}

Keep it around ${wordTarget} words. The email should feel personal and genuine, focused on getting a response.
Return ONLY the complete email body. No subject line, no labels, no extra commentary.`;
}

function parseModelError(error, modelName) {
  const msg = error?.message || '';
  const status = error?.status || error?.response?.status;

  if (modelName === 'gemini') {
    if (status === 429 || msg.includes('quota') || msg.includes('rate'))
      return { status: 429, error: 'Gemini rate limit reached. Switch to GPT-4o Mini or try again later.' };
    if (msg.includes('API_KEY') || status === 400)
      return { status: 401, error: 'Gemini API key is invalid or missing.' };
  }

  if (modelName === 'gpt') {
    if (status === 429) {
      const isQuota = msg.includes('quota') || msg.includes('billing') || msg.includes('insufficient_quota');
      return {
        status: 429,
        error: isQuota
          ? 'OpenAI quota exceeded. Check your billing or switch to Gemini Flash.'
          : 'GPT rate limit reached. Switch to Gemini Flash or try again later.',
      };
    }
    if (status === 401)
      return { status: 401, error: 'OpenAI API key is invalid or missing.' };
  }

  return { status: 500, error: `Failed to generate email (${modelName}).` };
}

// ── Auth routes ───────────────────────────────────────────────────────────────

app.post('/api/auth/register', async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password)
    return res.status(400).json({ error: 'Name, email and password are required.' });
  if (password.length < 6)
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });

  try {
    const existing = await User.findOne({ email });
    if (existing)
      return res.status(409).json({ error: 'An account with this email already exists.' });

    const hashed = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, password: hashed });
    const token = jwt.sign({ id: user._id, email: user.email, name: user.name }, process.env.JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ token, user: { id: user._id, name: user.name, email: user.email } });
  } catch (err) {
    console.error('[register] error:', err);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password)
    return res.status(400).json({ error: 'Email and password are required.' });

  try {
    const user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(password, user.password)))
      return res.status(401).json({ error: 'Invalid email or password.' });

    const token = jwt.sign({ id: user._id, email: user.email, name: user.name }, process.env.JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: user._id, name: user.name, email: user.email } });
  } catch (err) {
    console.error('[login] error:', err);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

// ── Protected routes ──────────────────────────────────────────────────────────

app.post('/api/generate', authMiddleware, async (req, res) => {
  const { recipientName, context, tone, length, details, aiModel = 'gemini' } = req.body;

  if (!recipientName || !context || !tone || !details)
    return res.status(400).json({ error: 'All fields are required.' });

  const wordTarget = { Short: 50, Medium: 100, Long: 200 }[length] || 100;
  const prompt = buildPrompt(tone, context, recipientName, details, wordTarget);

  try {
    let generatedEmail = '';

    if (aiModel === 'gpt') {
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 600,
        temperature: 0.7,
      });
      generatedEmail = completion.choices[0]?.message?.content?.trim() || '';
    } else {
      const result = await geminiModel.generateContent(prompt);
      generatedEmail = result.response.text().trim();
    }

    if (!generatedEmail)
      return res.status(500).json({ error: 'AI returned empty content. Please try again.' });

    const newEmail = new Email({ userId: req.user.id, recipientName, context, tone, details, generatedEmail });
    await newEmail.save();

    res.json({ generatedEmail });
  } catch (error) {
    console.error('[generate] error:', error);
    const { status, error: msg } = parseModelError(error, aiModel);
    res.status(status).json({ error: msg });
  }
});

app.post('/api/suggest-details', authMiddleware, async (req, res) => {
  const { context, tone, recipientName, aiModel = 'gemini' } = req.body;

  if (!context)
    return res.status(400).json({ error: 'Email context is required to generate details.' });

  const prompt = `You are helping someone write a "${context}" email${recipientName ? ` to ${recipientName}` : ''} with a "${tone || 'Professional'}" tone.

Generate 3–5 short, specific key details or talking points they should mention in this email.
Return them as plain text bullet points (use "•" as bullet), no extra explanation. Keep each point concise (under 15 words).`;

  try {
    let details = '';

    if (aiModel === 'gpt') {
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 200,
        temperature: 0.7,
      });
      details = completion.choices[0]?.message?.content?.trim() || '';
    } else {
      const result = await geminiModel.generateContent(prompt);
      details = result.response.text().trim();
    }

    res.json({ details });
  } catch (error) {
    console.error('[suggest-details] error:', error);
    const { status, error: msg } = parseModelError(error, aiModel);
    res.status(status).json({ error: msg });
  }
});

app.get('/api/history', authMiddleware, async (req, res) => {
  try {
    const emails = await Email.find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(20);
    const total = await Email.countDocuments({ userId: req.user.id });
    res.json({ emails, total });
  } catch (error) {
    console.error('[history] error:', error);
    res.status(500).json({ error: 'Failed to fetch history.' });
  }
});

app.delete('/api/history/:id', authMiddleware, async (req, res) => {
  try {
    const email = await Email.findOne({ _id: req.params.id, userId: req.user.id });
    if (!email)
      return res.status(404).json({ error: 'Email not found.' });
    await email.deleteOne();
    res.json({ success: true });
  } catch (error) {
    console.error('[delete] error:', error);
    res.status(500).json({ error: 'Failed to delete email.' });
  }
});

app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
