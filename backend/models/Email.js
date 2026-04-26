const mongoose = require('mongoose');

const emailSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  recipientName: String,
  context: String,
  tone: String,
  details: String,
  generatedEmail: String,
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Email', emailSchema);
